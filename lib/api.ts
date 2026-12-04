import { randomUUID } from "node:crypto";
import { database, transaction } from "./database.ts";
import { createDemo, initialize } from "./seed.ts";
import {
  identity,
  session,
  verifyPassword,
  tokenHash,
  AppError,
  requireAdmin,
  text,
  integer,
} from "./auth.ts";
import { availability, book, changeStatus } from "./booking.ts";
const cookieName = "reserva_session";
function cookie(token: string, request: Request, max = 28800) {
  return `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${max}${new URL(request.url).protocol === "https:" ? "; Secure" : ""}`;
}
const json = (
  value: unknown,
  status = 200,
  headers: Record<string, string> = {},
) =>
  Response.json(value, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
export async function handle(request: Request, path: string[]) {
  try {
    if (request.method !== "GET") {
      const origin = request.headers.get("origin");
      if (origin && origin !== new URL(request.url).origin)
        throw new AppError("Invalid request origin.", 403);
      if (!request.headers.get("content-type")?.includes("application/json"))
        throw new AppError("JSON required.", 415);
    }
    let input: Record<string, unknown> = {};
    if (request.method !== "GET") {
      const raw = await request.text();
      if (raw.length > 16000) throw new AppError("Request too large.", 413);
      try {
        input = JSON.parse(raw || "{}");
      } catch {
        throw new AppError("Invalid JSON.");
      }
      if (!input || typeof input !== "object" || Array.isArray(input))
        throw new AppError("Invalid input.");
    }
    await initialize();
    const db = database();
    const token =
      request.headers
        .get("cookie")
        ?.split(";")
        .map((s) => s.trim())
        .find((s) => s.startsWith(cookieName + "="))
        ?.slice(cookieName.length + 1) || "";
    const u = await identity(db, token);
    if (path[0] === "demo" && request.method === "POST") {
      if (u) return json({ ok: true });
      const d = await createDemo();
      return json({ ok: true }, 201, {
        "Set-Cookie": cookie(d.token, request),
      });
    }
    if (!u)
      throw new AppError("Start a private demo session to continue.", 401);
    if (path[0] === "login" && request.method === "POST") {
      const email = text(input.email, "Email").toLowerCase(),
        password = text(input.password, "Password", 1, 100);
      const row = (
        await db.query(
          "SELECT id,password_hash FROM reserva.users WHERE workspace_id=$1 AND email=$2",
          [u.workspace_id, email],
        )
      ).rows[0];
      if (!row || !verifyPassword(password, String(row.password_hash)))
        throw new AppError("Invalid demo credentials.", 401);
      await db.query("DELETE FROM reserva.sessions WHERE hash=$1", [
        tokenHash(token),
      ]);
      return json({ ok: true }, 200, {
        "Set-Cookie": cookie(await session(db, String(row.id)), request),
      });
    }
    if (path[0] === "logout" && request.method === "POST") {
      await db.query("DELETE FROM reserva.sessions WHERE hash=$1", [
        tokenHash(token),
      ]);
      return json({ ok: true }, 200, { "Set-Cookie": cookie("", request, 0) });
    }
    if (path[0] === "state" && request.method === "GET") {
      const org = u.workspace_id;
      const own = u.role === "customer";
      const [workspace, services, staff, customers, appointments] =
        await Promise.all([
          db.query("SELECT * FROM reserva.workspaces WHERE id=$1", [org]),
          db.query(
            "SELECT * FROM reserva.services WHERE workspace_id=$1 ORDER BY price",
            [org],
          ),
          db.query(
            "SELECT * FROM reserva.staff WHERE workspace_id=$1 ORDER BY name",
            [org],
          ),
          db.query(
            `SELECT id,name,email FROM reserva.customers WHERE workspace_id=$1 ${own ? "AND user_id=$2" : ""} ORDER BY name`,
            own ? [org, u.id] : [org],
          ),
          db.query(
            `SELECT a.*,s.name AS service_name,t.name AS staff_name,c.name AS customer_name FROM reserva.appointments a JOIN reserva.services s ON s.id=a.service_id JOIN reserva.staff t ON t.id=a.staff_id JOIN reserva.customers c ON c.id=a.customer_id WHERE a.workspace_id=$1 ${own ? "AND c.user_id=$2" : ""} ORDER BY a.starts_at DESC LIMIT 500`,
            own ? [org, u.id] : [org],
          ),
        ]);
      return json({
        user: u,
        workspace: workspace.rows[0],
        services: services.rows,
        staff: staff.rows,
        customers: customers.rows,
        appointments: appointments.rows,
      });
    }
    if (path[0] === "availability" && request.method === "GET") {
      const q = new URL(request.url).searchParams;
      return json(
        await availability(
          db,
          u,
          q.get("service") || "",
          q.get("staff") || "",
          q.get("date") || "",
          q.get("ignore") || "",
        ),
      );
    }
    if (path[0] === "appointments" && request.method === "POST")
      return json(await book(u, input), 201);
    if (path[0] === "appointments" && request.method === "PATCH") {
      const id = text(path[1], "Appointment");
      return json(
        input.status
          ? await changeStatus(u, id, text(input.status, "Status"))
          : await book(u, input, id),
      );
    }
    requireAdmin(u);
    if (path[0] === "settings" && request.method === "PATCH") {
      const zone = text(input.timezone, "Timezone");
      try {
        new Intl.DateTimeFormat("en", { timeZone: zone }).format();
      } catch {
        throw new AppError("Invalid timezone.");
      }
      const open = integer(input.open_min, "Opening time", 0, 1425),
        close = integer(input.close_min, "Closing time", 15, 1440);
      if (open >= close || open % 15 || close % 15)
        throw new AppError("Hours must use 15-minute intervals.");
      await db.query(
        "UPDATE reserva.workspaces SET timezone=$1,open_min=$2,close_min=$3 WHERE id=$4",
        [zone, open, close, u.workspace_id],
      );
      return json({ ok: true });
    }
    if (
      ["services", "staff", "customers"].includes(path[0]) &&
      ["POST", "PATCH"].includes(request.method)
    ) {
      const kind = path[0],
        id = request.method === "POST" ? randomUUID() : text(path[1], "Record");
      const name = text(input.name, "Name", 2, 80);
      let fields: string[], values: unknown[];
      if (kind === "services") {
        const duration = integer(input.duration, "Duration", 15, 180);
        if (duration % 15)
          throw new AppError("Duration must be a multiple of 15.");
        fields = ["name", "description", "price", "duration", "active"];
        values = [
          name,
          text(input.description, "Description", 5, 300),
          integer(input.price, "Price"),
          duration,
          input.active !== false,
        ];
      } else if (kind === "staff") {
        const start = integer(input.start_min, "Start", 0, 1425),
          end = integer(input.end_min, "End", 15, 1440);
        if (start >= end || start % 15 || end % 15)
          throw new AppError("Invalid staff hours.");
        if (
          !Array.isArray(input.days) ||
          !input.days.length ||
          input.days.some(
            (v) => !Number.isInteger(v) || Number(v) < 0 || Number(v) > 6,
          )
        )
          throw new AppError("Choose working days.");
        fields = [
          "name",
          "specialty",
          "start_min",
          "end_min",
          "days",
          "active",
        ];
        values = [
          name,
          text(input.specialty, "Specialty", 2, 100),
          start,
          end,
          input.days,
          input.active !== false,
        ];
      } else {
        const email = text(input.email, "Email", 3, 254);
        if (!/^\S+@\S+\.\S+$/.test(email)) throw new AppError("Invalid email.");
        fields = ["name", "email"];
        values = [name, email];
      }
      if (request.method === "POST")
        await db.query(
          `INSERT INTO reserva.${kind}(id,workspace_id,${fields.join(",")}) VALUES(${[id, u.workspace_id, ...values].map((_, i) => "$" + (i + 1)).join(",")})`,
          [id, u.workspace_id, ...values],
        );
      else {
        const r = await db.query(
          `UPDATE reserva.${kind} SET ${fields.map((f, i) => `${f}=$${i + 1}`).join(",")} WHERE workspace_id=$${values.length + 1} AND id=$${values.length + 2} RETURNING id`,
          [...values, u.workspace_id, id],
        );
        if (!r.rows.length) throw new AppError("Record not found.", 404);
      }
      return json({ id });
    }
    throw new AppError("Route not found.", 404);
  } catch (e) {
    if (e instanceof AppError) return json({ error: e.message }, e.status);
    console.error(
      "reserva request failed",
      {
        name: e instanceof Error ? e.name : "Error",
        code: (e as { code?: string })?.code ?? "UNKNOWN",
        route: path[0] ?? "unknown",
      },
    );
    return json(
      {
        error:
          "The database is temporarily unavailable. No booking has been accepted. Please retry.",
      },
      503,
    );
  }
}
