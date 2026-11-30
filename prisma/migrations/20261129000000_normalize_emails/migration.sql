-- Sign-in, sign-up and reset now look emails up lowercased and trimmed, so stored values must match.
-- Fails on the User unique index if two accounts differ only by case: see task 11 in docs/todos.md first.
UPDATE "User" SET "email" = lower(trim("email")) WHERE "email" <> lower(trim("email"));
UPDATE "VerificationToken" SET "identifier" = lower(trim("identifier")) WHERE "identifier" <> lower(trim("identifier"));
UPDATE "PasswordResetToken" SET "email" = lower(trim("email")) WHERE "email" <> lower(trim("email"));
