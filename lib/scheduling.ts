import { AppError } from "./auth.ts";
export function localParts(value: Date, zone: string) {
  return Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(value)
      .map((p) => [p.type, p.value]),
  );
}
export function localDate(value: Date, zone: string) {
  const p = localParts(value, zone);
  return `${p.year}-${p.month}-${p.day}`;
}
export function zonedInstant(date: string, minute: number, zone: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || minute < 0 || minute >= 1440)
    throw new AppError("Invalid booking date.");
  const desired = Date.parse(
    `${date}T${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}:00Z`,
  );
  let guess = desired;
  for (let i = 0; i < 3; i++) {
    const p = localParts(new Date(guess), zone);
    const seen = Date.parse(
      `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`,
    );
    guess += desired - seen;
  }
  const result = new Date(guess);
  const p = localParts(result, zone);
  if (
    localDate(result, zone) !== date ||
    Number(p.hour) * 60 + Number(p.minute) !== minute
  )
    throw new AppError("That local time does not exist in this timezone.");
  return result;
}
export function slotInstants(start: Date, duration: number) {
  return Array.from({ length: duration / 15 }, (_, i) =>
    new Date(start.getTime() + i * 900000).toISOString(),
  );
}
