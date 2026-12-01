import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "reserva-test-"));
process.env.LOCAL_DATABASE_PATH = dir;
const { handle } = await import("../lib/api.ts");
const { closeDatabase, database } = await import("../lib/database.ts");
const { zonedInstant } = await import("../lib/scheduling.ts");
async function request(
  path: string,
  method = "GET",
  body?: unknown,
  cookie = "",
) {
  return handle(
    new Request("http://localhost/api/" + path, {
      method,
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    path.split("/"),
  );
}
let cookie = "",
  state: Record<string, any>; // Test fixtures mirror JSON over the public API.
test("isolated demo authentication and role enforcement", async () => {
  assert.equal((await request("state")).status, 401);
  const r = await request("demo", "POST", {});
  assert.equal(r.status, 201);
  cookie = r.headers.get("set-cookie")!.split(";")[0];
  state = await (await request("state", "GET", undefined, cookie)).json();
  assert.equal(state.user.role, "customer");
  assert.equal(
    (
      await request(
        "settings",
        "PATCH",
        { timezone: "Asia/Jakarta", open_min: 540, close_min: 1080 },
        cookie,
      )
    ).status,
    403,
  );
});
test("concurrent overlapping booking is rejected and reschedule rollback preserves original", async () => {
  const staff = state.staff[0].id,
    service = state.services[0].id;
  const date = new Date(Date.now() + 2 * 86400000);
  if (date.getUTCDay() === 0) date.setUTCDate(date.getUTCDate() + 1);
  const day = date.toISOString().slice(0, 10);
  const r = await handle(
    new Request(
      `http://localhost/api/availability?staff=${staff}&service=${service}&date=${day}`,
      { headers: { Cookie: cookie } },
    ),
    ["availability"],
  );
  const slots = await r.json();
  assert(slots.length > 2);
  const body = {
    staff_id: staff,
    service_id: service,
    starts_at: slots[0].start,
  };
  const results = await Promise.all([
    request("appointments", "POST", body, cookie),
    request("appointments", "POST", body, cookie),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  const current = await (
    await request("state", "GET", undefined, cookie)
  ).json();
  const id = current.appointments[0].id;
  const conflict = await request(
    "appointments/" + id,
    "PATCH",
    { ...body, starts_at: "2020-01-01T00:00:00Z" },
    cookie,
  );
  assert.equal(conflict.status, 400);
  const check = await (await request("state", "GET", undefined, cookie)).json();
  assert.equal(
    check.appointments[0].starts_at,
    current.appointments[0].starts_at,
  );
  const other = await request("demo", "POST", {});
  const otherCookie = other.headers.get("set-cookie")!.split(";")[0];
  assert.equal(
    (
      await request(
        "appointments/" + id,
        "PATCH",
        { status: "cancelled" },
        otherCookie,
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await request(
        "appointments/" + id,
        "PATCH",
        { status: "cancelled" },
        cookie,
      )
    ).status,
    200,
  );
  assert.equal(
    (await request("appointments", "POST", body, cookie)).status,
    201,
  );
});
test("timezone conversion uses business zone", () => {
  assert.equal(
    zonedInstant("2027-01-01", 540, "Asia/Jakarta").toISOString(),
    "2027-01-01T02:00:00.000Z",
  );
  assert.equal(
    zonedInstant("2027-01-01", 540, "Asia/Tokyo").toISOString(),
    "2027-01-01T00:00:00.000Z",
  );
});
test("database failure does not accept booking", async () => {
  process.env.DATABASE_DISABLED = "1";
  assert.equal((await request("appointments", "POST", {}, cookie)).status, 503);
  delete process.env.DATABASE_DISABLED;
});
after(async () => {
  await closeDatabase();
  rmSync(dir, { recursive: true, force: true });
});
