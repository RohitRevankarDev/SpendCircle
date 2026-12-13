# SpendCircle 2.0 — implementation status

## Implemented in this workspace
- App Router pages for `/`, `/login`, `/auth/callback`, `/onboarding`, `/ledger`, `/budgets`, `/insights`, `/circles`, and `/settings`.
- Supabase browser/server clients using `@supabase/ssr`, cookie `getAll`/`setAll`, verified-user middleware, Google OAuth, email/password auth, sign-out, onboarding, and circle invitation acceptance.
- `/api/v1` handlers for profile/settings, onboarding, accounts, categories, transactions, provisional confirmation/dismissal, budgets, circles, invitations, shared expenses, and settlements. Route auth accepts verified bearer JWTs and SSR cookies.
- An additive `0008_onboarding_and_app_api.sql` migration. The repository’s existing `0001`–`0007` migrations already define accounts, ledger, budgets, circles, and RLS; they were not rewritten.
- Dashboard and feature pages use authenticated Supabase data. No demo user, transaction, account, or circle fixture remains in the web UI or seed file.

## Environment and database status
- No Supabase project URL/key is configured in `apps/web/.env.local` in this workspace. The login page therefore displays setup guidance; live sign-in and database persistence need project credentials.
- Google OAuth must be enabled in Supabase Auth, with the local and deployed `/auth/callback` URLs allowlisted.
- Migrations `0001`–`0008` have not been applied to PostgreSQL here. Apply them to a local or Supabase project before using authenticated features.
- `supabase/tests/rls_cross_user.sql` has not been run against a database.

## Verification performed
- Dependencies installed with pnpm.
- The running Next.js dev server compiled the login surface; `GET /login` returned HTTP 200 and showed the Google button and missing-environment setup message.
- No Vitest suite, full build, database migration, OAuth flow, or live API call was run in this phase.

## Remaining work
- Configure Supabase and apply migrations, then verify auth and each persistence flow against a local database.
- Run the domain Vitest suite and add/extend financial edge-case coverage as features evolve.
- Review circle invite expiry/acceptance UX, deployment redirect URLs, and production security settings with a configured Supabase project.
