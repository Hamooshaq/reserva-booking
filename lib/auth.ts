import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import type { Sql } from "./database.ts";
export type Identity = {
  id: string;
  workspace_id: string;
  name: string;
  email: string;
  role: "admin" | "staff" | "customer";
};
export function hashPassword(value: string) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + scryptSync(value, salt, 32).toString("hex");
}
export function verifyPassword(value: string, stored: string) {
  const [salt, digest] = stored.split(":");
  if (!salt || !digest) return false;
  const a = scryptSync(value, salt, 32),
    b = Buffer.from(digest, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
export const tokenHash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export async function session(db: Sql, userId: string) {
  const token = randomBytes(32).toString("hex");
  await db.query(
    "INSERT INTO reserva.sessions(hash,user_id,expires_at) VALUES($1,$2,now()+interval '8 hours')",
    [tokenHash(token), userId],
  );
  return token;
}
export async function identity(
  db: Sql,
  token: string,
): Promise<Identity | null> {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const r = await db.query(
    "SELECT u.id,u.workspace_id,u.name,u.email,u.role FROM reserva.sessions s JOIN reserva.users u ON u.id=s.user_id WHERE s.hash=$1 AND s.expires_at>now()",
    [tokenHash(token)],
  );
  return (r.rows[0] as Identity) || null;
}
export function requireAdmin(u: Identity) {
  if (u.role !== "admin")
    throw new AppError("Administrator access required.", 403);
}
export class AppError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
export function text(v: unknown, label: string, min = 1, max = 120) {
  if (typeof v !== "string" || v.trim().length < min || v.trim().length > max)
    throw new AppError(`${label} must contain ${min}–${max} characters.`);
  return v.trim();
}
export function integer(v: unknown, label: string, min = 0, max = 100000000) {
  if (!Number.isSafeInteger(v) || Number(v) < min || Number(v) > max)
    throw new AppError(`Invalid ${label}.`);
  return Number(v);
}
