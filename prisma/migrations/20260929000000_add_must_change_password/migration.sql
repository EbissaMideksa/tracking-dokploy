-- Add the "default password must be changed" state to User.
--
-- mustChangePassword is set to true by every path that provisions an account
-- with the built-in default password:
--     prisma/seed.ts
--     POST /api/users                      (blank password => default)
--     PATCH /api/users/[id] {resetPassword} (SUPER_ADMIN only)
--     scripts/set-default-passwords.ts      (bulk, for accounts that predate this)
-- and cleared by PATCH /api/settings/password, which also stamps
-- passwordChangedAt and refuses to set the default password again.
--
-- Default false on purpose: existing rows are NOT on the built-in default, so
-- they keep working untouched. Use `make set-default-passwords` if you want to
-- move them onto the default and flag them.
--
-- SUPER_ADMIN is exempt (lib/defaultPassword.ts): it is never flagged and never
-- blocked by the gate, so a locked-out deployment always has a way back in.

ALTER TABLE "User" ADD COLUMN "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "passwordChangedAt" TIMESTAMP(3);
