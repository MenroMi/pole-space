-- Sign-in, sign-up and reset now look emails up lowercased and trimmed, so stored values must match.
-- Fails on the User unique index if two accounts differ only by case. Resolve those first: keep the verified or
-- OAuth-linked row and delete unverified duplicates, never keeping a password set on an unverified row.
-- Check: SELECT lower(trim(email)), count(*) FROM "User" GROUP BY 1 HAVING count(*) > 1;
-- If it failed in a deploy: fix the rows, then `prisma migrate resolve --rolled-back 20261129000000_normalize_emails`.
UPDATE "User" SET "email" = lower(trim("email")) WHERE "email" <> lower(trim("email"));
UPDATE "VerificationToken" SET "identifier" = lower(trim("identifier")) WHERE "identifier" <> lower(trim("identifier"));
UPDATE "PasswordResetToken" SET "email" = lower(trim("email")) WHERE "email" <> lower(trim("email"));
