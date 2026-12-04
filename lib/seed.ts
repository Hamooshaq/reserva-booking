import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { database, transaction, type Sql } from "./database.ts";
import { localDate, zonedInstant, slotInstants } from "./scheduling.ts";
import { hashPassword, session } from "./auth.ts";
let initialized: Promise<void> | undefined;
export async function initialize() {
  if (!initialized)
    initialized = (async () => {
      const db = database();
      const statements = readFileSync("db/schema.sql", "utf8")
        .split(";")
        .map((s) => s.trim())
        .filter(Boolean);
      for (const sql of statements) await db.query(sql);
    })().catch((e) => {
      initialized = undefined;
      throw e;
    });
  await initialized;
}
export async function createDemo() {
  await initialize();
  return transaction(async (db: Sql) => {
    const expired = await db.query<{ id: string }>(
      "SELECT id FROM reserva.workspaces WHERE created_at<now()-interval '2 days' ORDER BY id FOR UPDATE",
    );

    const expiredIds = expired.rows.map((row) => row.id);

    if (expiredIds.length > 0) {
      await db.query(
        "DELETE FROM reserva.booking_slots WHERE workspace_id = ANY($1::text[])",
        [expiredIds],
      );
      await db.query(
        "DELETE FROM reserva.appointments WHERE workspace_id = ANY($1::text[])",
        [expiredIds],
      );
      await db.query(
        "DELETE FROM reserva.customers WHERE workspace_id = ANY($1::text[])",
        [expiredIds],
      );
      await db.query(
        "DELETE FROM reserva.workspaces WHERE id = ANY($1::text[])",
        [expiredIds],
      );
    }
    const count = await db.query(
      "SELECT count(*)::int AS count FROM reserva.workspaces",
    );
    if (Number(count.rows[0].count) >= 200)
      throw Error("Demo capacity reached. Please retry later.");
    const org = randomUUID();
    await db.query("INSERT INTO reserva.workspaces(id,name) VALUES($1,$2)", [
      org,
      "Ruang Grooming Studio",
    ]);
    let customer = "";
    for (const [role, name] of [
      ["admin", "Nadia — Studio manager"],
      ["staff", "Arif — Stylist"],
      ["customer", "Alex — Demo guest"],
    ]) {
      const id = randomUUID();
      await db.query(
        "INSERT INTO reserva.users(id,workspace_id,email,name,role,password_hash) VALUES($1,$2,$3,$4,$5,$6)",
        [
          id,
          org,
          role + "@reserva.demo",
          name,
          role,
          hashPassword("ReservaDemo!2026"),
        ],
      );
      if (role === "customer") {
        customer = id;
        await db.query(
          "INSERT INTO reserva.customers(id,workspace_id,user_id,name,email) VALUES($1,$2,$3,$4,$5)",
          [randomUUID(), org, id, "Alex Morgan", "alex@example.com"],
        );
      }
    }
    for (const [name, email] of [
      ["Dimas Pratama", "dimas@example.com"],
      ["Sofia Tan", "sofia@example.com"],
    ])
      await db.query(
        "INSERT INTO reserva.customers(id,workspace_id,name,email) VALUES($1,$2,$3,$4)",
        [randomUUID(), org, name, email],
      );
    for (const [name, description, price, duration] of [
      [
        "Signature cut",
        "Consultation, precision cut and a fresh finish.",
        150000,
        45,
      ],
      ["Beard & detail", "Shape, hot towel and careful finishing.", 90000, 30],
      [
        "The complete ritual",
        "Signature cut, beard detail and scalp care.",
        250000,
        90,
      ],
    ])
      await db.query(
        "INSERT INTO reserva.services(id,workspace_id,name,description,price,duration) VALUES($1,$2,$3,$4,$5,$6)",
        [randomUUID(), org, name, description, price, duration],
      );
    for (const [name, specialty] of [
      ["Arif", "Classic cuts & texture"],
      ["Raka", "Modern styles & finishing"],
      ["Nadia", "Consultation & complete rituals"],
    ])
      await db.query(
        "INSERT INTO reserva.staff(id,workspace_id,name,specialty) VALUES($1,$2,$3,$4)",
        [randomUUID(), org, name, specialty],
      );
    const people = (await db.query('SELECT id FROM reserva.customers WHERE workspace_id=$1 ORDER BY name',[org])).rows;
    const stylist = (await db.query('SELECT id FROM reserva.staff WHERE workspace_id=$1 ORDER BY name',[org])).rows[0];
    const svc = (await db.query('SELECT id,price,duration FROM reserva.services WHERE workspace_id=$1 ORDER BY price',[org])).rows[0];
    for(let i=0;i<3;i++){
      const day=new Date(Date.now()+(i===2?1:-i-1)*86400000); if(i===2 && new Date(localDate(day,'Asia/Jakarta')+'T12:00:00Z').getUTCDay()===0)day.setUTCDate(day.getUTCDate()+1);
      const start=zonedInstant(localDate(day,'Asia/Jakarta'),600,'Asia/Jakarta'); const id=randomUUID();const state=i===2?'confirmed':'completed';
      await db.query('INSERT INTO reserva.appointments(id,workspace_id,customer_id,staff_id,service_id,starts_at,ends_at,price,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,org,people[i%people.length].id,stylist.id,svc.id,start.toISOString(),new Date(start.getTime()+Number(svc.duration)*60000).toISOString(),svc.price,state]);
      if(state==='confirmed')for(const slot of slotInstants(start,Number(svc.duration)))await db.query('INSERT INTO reserva.booking_slots(workspace_id,staff_id,slot,appointment_id) VALUES($1,$2,$3,$4)',[org,stylist.id,slot,id]);
    }
    return { token: await session(db, customer), workspace: org };
  });
}
