import { randomUUID } from "node:crypto";
import { transaction, type Sql } from "./database.ts";
import { AppError, text, type Identity } from "./auth.ts";
import {
  localParts,
  localDate,
  zonedInstant,
  slotInstants,
} from "./scheduling.ts";
export async function availability(
  db: Sql,
  u: Identity,
  serviceId: string,
  staffId: string,
  date: string,
  ignoreId = "",
) {
  const org = u.workspace_id;
  const service = (
    await db.query(
      "SELECT * FROM reserva.services WHERE workspace_id=$1 AND id=$2 AND active=true",
      [org, serviceId],
    )
  ).rows[0];
  const staff = (
    await db.query(
      "SELECT * FROM reserva.staff WHERE workspace_id=$1 AND id=$2 AND active=true",
      [org, staffId],
    )
  ).rows[0];
  const settings = (
    await db.query("SELECT * FROM reserva.workspaces WHERE id=$1", [org])
  ).rows[0];
  if (!service || !staff)
    throw new AppError("Service or staff not found.", 404);
  const zone = String(settings.timezone),
    duration = Number(service.duration);
  const start = zonedInstant(date, 0, zone);
  if (
    start.getTime() > Date.now() + 61 * 86400000 ||
    date < localDate(new Date(), zone)
  )
    throw new AppError("Choose a date within the next 60 days.");
  const day = new Date(date + "T12:00:00Z").getUTCDay();
  if (!(staff.days as number[]).includes(day)) return [];
  const open = Math.max(Number(settings.open_min), Number(staff.start_min)),
    close = Math.min(Number(settings.close_min), Number(staff.end_min));
  const occupied = (
    await db.query(
      "SELECT slot FROM reserva.booking_slots WHERE workspace_id=$1 AND staff_id=$2 AND appointment_id<>$3",
      [org, staffId, ignoreId],
    )
  ).rows.map((r) => new Date(String(r.slot)).getTime());
  const busy = new Set(occupied);
  const slots = [];
  for (
    let minute = Math.ceil(open / 15) * 15;
    minute + duration <= close;
    minute += 15
  ) {
    const instant = zonedInstant(date, minute, zone);
    if (instant.getTime() < Date.now() + 15 * 60000) continue;
    if (slotInstants(instant, duration).some((s) => busy.has(Date.parse(s))))
      continue;
    slots.push({
      start: instant.toISOString(),
      label: `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`,
    });
  }
  return slots;
}
export async function book(
  u: Identity,
  input: Record<string, unknown>,
  appointmentId = "",
) {
  return transaction(async (db) => {
    const org = u.workspace_id;
    if(!appointmentId && Number((await db.query("SELECT count(*)::int AS count FROM reserva.appointments WHERE workspace_id=$1",[org])).rows[0].count)>=500)throw new AppError("This demo workspace has reached its appointment limit.",429);
    const staffId = text(input.staff_id, "Staff"),
      serviceId = text(input.service_id, "Service"),
      startRaw = text(input.starts_at, "Start");
    const start = new Date(startRaw);
    if (!Number.isFinite(start.getTime()))
      throw new AppError("Invalid appointment time.");
    await db.query(
      "SELECT id FROM reserva.staff WHERE workspace_id=$1 AND id=$2 FOR UPDATE",
      [org, staffId],
    );
    let old: Record<string, unknown> | undefined;
    if (appointmentId) {
      old = (
        await db.query(
          "SELECT * FROM reserva.appointments WHERE workspace_id=$1 AND id=$2 FOR UPDATE",
          [org, appointmentId],
        )
      ).rows[0];
      if (!old) throw new AppError("Appointment not found.", 404);
      if (old.status !== "confirmed")
        throw new AppError("Only confirmed appointments can be rescheduled.");
      if (u.role === "customer") {
        const own = (
          await db.query(
            "SELECT id FROM reserva.customers WHERE workspace_id=$1 AND user_id=$2",
            [org, u.id],
          )
        ).rows[0];
        if (old.customer_id !== own?.id)
          throw new AppError("Appointment not found.", 404);
      }
    }
    const settings = (
      await db.query("SELECT timezone FROM reserva.workspaces WHERE id=$1", [
        org,
      ])
    ).rows[0];
    const slots = await availability(
      db,
      u,
      serviceId,
      staffId,
      localDate(start, String(settings.timezone)),
      appointmentId,
    );
    if (!slots.some((s) => s.start === start.toISOString()))
      throw new AppError(
        "This time is no longer available. Choose another slot.",
        409,
      );
    const service = (
      await db.query(
        "SELECT * FROM reserva.services WHERE workspace_id=$1 AND id=$2",
        [org, serviceId],
      )
    ).rows[0];
    let customerId = old?.customer_id;
    if (!customerId) {
      if (u.role === "customer")
        customerId = (
          await db.query(
            "SELECT id FROM reserva.customers WHERE workspace_id=$1 AND user_id=$2",
            [org, u.id],
          )
        ).rows[0]?.id;
      else customerId = text(input.customer_id, "Customer");
    }
    if (
      !(
        await db.query(
          "SELECT id FROM reserva.customers WHERE workspace_id=$1 AND id=$2",
          [org, customerId],
        )
      ).rows.length
    )
      throw new AppError("Customer not found.", 404);
    const id = appointmentId || randomUUID();
    const end = new Date(
      start.getTime() + Number(service.duration) * 60000,
    ).toISOString();
    if (appointmentId) {
      await db.query(
        "DELETE FROM reserva.booking_slots WHERE workspace_id=$1 AND appointment_id=$2",
        [org, id],
      );
      await db.query(
        "UPDATE reserva.appointments SET staff_id=$1,service_id=$2,starts_at=$3,ends_at=$4,price=$5 WHERE workspace_id=$6 AND id=$7",
        [staffId, serviceId, start.toISOString(), end, service.price, org, id],
      );
    } else
      await db.query(
        "INSERT INTO reserva.appointments(id,workspace_id,customer_id,staff_id,service_id,starts_at,ends_at,price,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [
          id,
          org,
          customerId,
          staffId,
          serviceId,
          start.toISOString(),
          end,
          service.price,
          typeof input.notes === "string"
            ? text(input.notes, "Notes", 0, 500)
            : "",
        ],
      );
    try {
      for (const slot of slotInstants(start, Number(service.duration)))
        await db.query(
          "INSERT INTO reserva.booking_slots(workspace_id,staff_id,slot,appointment_id) VALUES($1,$2,$3,$4)",
          [org, staffId, slot, id],
        );
    } catch (e) {
      if ((e as { code?: string }).code === "23505")
        throw new AppError(
          "Someone just booked this slot. Choose another time.",
          409,
        );
      throw e;
    }
    return { id };
  });
}
export async function changeStatus(u: Identity, id: string, status: string) {
  if (!["completed", "cancelled", "no-show"].includes(status))
    throw new AppError("Invalid status.");
  return transaction(async (db) => {
    const a = (
      await db.query(
        "SELECT a.*,c.user_id FROM reserva.appointments a JOIN reserva.customers c ON c.id=a.customer_id WHERE a.workspace_id=$1 AND a.id=$2 FOR UPDATE",
        [u.workspace_id, id],
      )
    ).rows[0];
    if (!a) throw new AppError("Appointment not found.", 404);
    if (u.role === "customer" && (a.user_id !== u.id || status !== "cancelled"))
      throw new AppError("Not permitted.", 403);
    if (a.status !== "confirmed")
      throw new AppError("This appointment is already closed.", 409);
    if (
      u.role === "customer" &&
      new Date(String(a.starts_at)).getTime() < Date.now()
    )
      throw new AppError("Past appointments cannot be changed.");
    if (
      ["completed", "no-show"].includes(status) &&
      new Date(String(a.starts_at)).getTime() > Date.now()
    )
      throw new AppError(
        "A future appointment cannot be completed or marked absent.",
      );
    await db.query(
      "UPDATE reserva.appointments SET status=$1 WHERE workspace_id=$2 AND id=$3",
      [status, u.workspace_id, id],
    );
    if (status === "cancelled")
      await db.query(
        "DELETE FROM reserva.booking_slots WHERE workspace_id=$1 AND appointment_id=$2",
        [u.workspace_id, id],
      );
    return { ok: true };
  });
}
