# RESERVA — Booking & Appointment Platform

A reusable booking application demonstrated through **Ruang**, a fictional grooming studio. Customers can find services, choose a stylist, book, reschedule and cancel. Administrators manage the business; each visitor receives an isolated synthetic workspace.

## Run

Node 22.18+ recommended.

```sh
npm ci
cp .env.example .env.local
npm run dev
npm test
npm run lint
npm run build
npm start
```

Without `DATABASE_URL`, the application runs a real embedded PostgreSQL database using PGlite in `data/postgres`. Data persists across local process restarts. For Vercel, set a server-only PostgreSQL `DATABASE_URL`; the app refuses to use an ephemeral filesystem database on Vercel.

## Demo access

Click **Explore booking demo**. A random private workspace and HTTP-only session are created. Switch roles using `customer@reserva.demo`, `staff@reserva.demo`, or `admin@reserva.demo` and the intentionally public demo password `ReservaDemo!2026`. Credentials only address users inside your current sandbox; knowing another workspace ID grants no access. This is a demonstration identity flow, not public self-service signup or password recovery.

## Architecture

- `components/reserva.tsx`: customer booking, calendar/list views, management forms and settings.
- `lib/api.ts`: bounded requests, same-origin mutation checks, sessions and role enforcement.
- `lib/booking.ts`: transactional booking, rescheduling and status transitions.
- `lib/scheduling.ts`: centralized business-timezone conversion and 15-minute slot generation.
- `lib/database.ts`: PostgreSQL pool in hosted mode; persistent embedded PostgreSQL locally.
- `db/schema.sql`: additive, idempotent migration in the dedicated `reserva` schema.
- `lib/seed.ts`: synthetic private workspaces, hashed demo passwords and sample appointments.

## Concurrency and isolation

Each appointment reserves its complete duration in `booking_slots`. The `(workspace_id, staff_id, slot)` primary key rejects competing reservations at database level. Creation and rescheduling reserve all slots in one transaction; failure rolls back the entire change. PostgreSQL staff row locks serialize competing bookings; local PGlite transactions are queued. Services use 15-minute duration increments.

Every record query is scoped to the session's workspace. Composite foreign keys prevent cross-workspace relations. Customer routes additionally check ownership. SQL is parameterized; identifiers are selected from fixed server allowlists. Roles are stored on the server. Sessions are random 256-bit tokens, hashed in storage, with HTTP-only, SameSite cookies and an eight-hour expiry. All tables enable RLS without public policies; clients never get database credentials or direct table access. The server uses a trusted database role; application authorization remains mandatory.

## Safety and limits

Workspaces expire after 48 hours and are pruned when another demo starts. Up to 200 simultaneous synthetic workspaces and 500 appointments per workspace. No real payments, messages or bookings. Completed revenue is a synthetic service-value sum, not reconciled payments. Staff schedules and business hours intersect; existing appointments are preserved if hours change. Supported booking horizon: 60 days. Public-rate limiting and abuse controls need strengthening before a real business launch.

## Tests

`npm test` runs against a disposable embedded PostgreSQL database: session and role checks, concurrent overlap rejection, reschedule rollback, cancellation slot release, cross-workspace mutation denial, timezone conversion and database fail-closed behavior. Test databases are removed afterward.

## Deployment limitation

The existing Supabase account has exhausted free project capacity. A new Docker Space was rejected with HTTP 402 because the existing Hugging Face account lacks PRO. No subscription was purchased. A hosted PostgreSQL connection or approved isolated schema on an existing database is needed for the full public deployment. The local application remains fully functional. Do not advertise a database-less Vercel deployment as a working booking service.
