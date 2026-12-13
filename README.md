# SpendCircle 2.0
**One financial life. One intelligent ledger.**

Personal finance and daily financial intelligence for India (INR, Asia/Kolkata).

SpendCircle is a Next.js App Router application backed by Supabase Auth and PostgreSQL. Its UI reads the signed-in user’s rows; it does not seed sample users, transactions, or circles.

## Layout
- `apps/web` — Next.js routes, Supabase SSR auth, and `/api/v1` handlers.
- `packages/domain` — integer-paise financial engine (ledger, daily allowance, budgets, splits, reconciliation, and notification parsing).
- `packages/api-contracts` — shared Zod request schemas for `/api/v1`.
- `supabase/migrations` — ordered PostgreSQL schema and RLS migrations.
- `docs/` — engine and development documentation.

## Run the web app
```powershell
corepack enable
pnpm install
pnpm dev   # http://localhost:3000
```

## Configure Supabase
1. Copy `.env.example` to `apps/web/.env.local` and fill in the Supabase project URL and publishable/anon key. Never put a service-role key in a `NEXT_PUBLIC_*` variable.
2. Apply `supabase/migrations` to your Supabase project. Existing numbered migrations are kept intact; new schema changes are additive.
3. Enable Google in Supabase Auth and add `http://localhost:3000/auth/callback` to the allowed redirect URLs. Add the matching callback URL for each deployed origin.
4. Restart `pnpm dev`. Without project credentials, `/login` shows a setup message and protected pages redirect there.

## Run the domain tests
```powershell
pnpm --filter @spendcircle/domain test
```

Supabase, Vercel Hobby, and GitHub Actions free-tier limits can change. ₹0/month is a target, not a guarantee.
