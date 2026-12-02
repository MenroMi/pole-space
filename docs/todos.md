# Project TODOs

## 🎯 Priority queue — full project audit (2026-11-12)

Work top-down, one task at a time. Size: XS < S < M. 👤 = manual (dashboard), not code.

### P0 — security / broken functionality

- [x] **1. Bump vulnerable deps** ✅ PR #48 (2026-11-16) — (`npm audit`: 4 critical, 10 high) — `next` 16.4.5, `next-auth` 5.0.0-beta.32, `@auth/prisma-adapter` 2.11.3, `prisma` + `@prisma/client` + `@prisma/adapter-pg` 7.10.1, `zod` 4.6.7. Exact versions, npm only. Verify typecheck/lint/tests + `next build`; skim Next 16.3/16.4 changelog. — S
- [x] **2. 👤 Cloudflare: ACME Bypass + SSL Full (strict)** ✅ 2026-11-16 — — see Infrastructure → "Dev domain". Otherwise cert renewal fails → 526. — XS
- [x] **3. Re-check `role` / `blockedAt` from DB** ✅ branch `fix+auth-db-checks` — shared `getActiveSessionUser()` (`src/shared/lib/session-user.ts`) used by `requireAdmin`, `requireAuth`, admin + profile layouts; streak skips blocked users. Was: — `requireAdmin()` (`src/features/admin/actions.ts`) trusts JWT `role` (demoted admin keeps admin access); `requireAuth()` (`src/features/profile/actions.ts`) ignores `blockedAt`. Closes "Session revocation" below. — S
- [x] **4. Rate limiter must not take auth down when Redis is unavailable** ✅ branch `fix/rate-limiter-should-work-when-redis-is-not-available` — on a Redis error auth limiters (sign-in, sign-up, resend, verify, forgot-password) **fail closed** with `ServiceUnavailable` → users see «temporarily unavailable, contact support@pole-space.com» instead of a 500 or a false «check your inbox»; geocode fails open. Missing env: everything allowed + one `console.error` at server start in production (`src/instrumentation.ts`), no crash. 👤 Upstash DB recreate still pending. Was: Upstash free DB deleted for inactivity while `UPSTASH_REDIS_REST_*` stayed set → `limit()` throws → 500 digest. — S
- [x] **5. `UserProgress` relations without `onDelete: Cascade`** ✅ branch `fix/user-progress-cascade` — both FKs now `ON DELETE CASCADE` (migration `20261126000000_cascade_user_progress`), same as `UserFavourite`; deleting a user or move drops its progress rows. Was: `deleteUserAction` / `deleteMoveAction` failed with P2003 when progress rows existed (`ON DELETE RESTRICT` from baseline). — S
- [x] **6. Move detail `DYNAMIC_SERVER_USAGE`** ✅ branch `feat/dynamic-poses-with-500-error` — `export const dynamic = 'force-dynamic'`, `generateStaticParams` removed; reproduced (empty params → route `●` → 500 `DYNAMIC_SERVER_USAGE`) and verified (route `ƒ` → 200). See Known Bugs below. — S
- [x] **46. Auth rate limits let requests through when Upstash hangs** ✅ 2026-12-01 — `makeRatelimit` treats the library's `reason: 'timeout'` answer as Redis being unavailable: auth limiters fail closed (`ServiceUnavailable`) after 5 s, geocode and avatar still pass. Was: `Ratelimit` is created without `timeout`, so after its 5 s default it resolves `{ success: true, reason: 'timeout' }` instead of throwing, and `failClosed` never kicks in (`src/shared/lib/ratelimit.ts`). Pass `timeout: 0`, or treat `reason === 'timeout'` as unavailable. Impact: no brute-force limit on sign-in / signup / reset while Redis is unreachable. — XS

### P1 — important

- [x] **7. "Verify email" error string mismatch** ✅ — `EMAIL_NOT_VERIFIED` code (`src/shared/lib/error-codes.ts`) shared by `authorize`, `loginAction` and `LoginForm`; the form shows the translated message with the resend link. Was: — `src/shared/lib/auth.ts:50` throws `'Please verify your email first.'` (trailing dot), `src/features/auth/actions.ts:81` + `LoginForm.tsx:66` compare without it → resend-verification UI never shows. Tests mock the wrong string. Use a shared error-code constant. — XS
- [x] **8. 👤 `*.vercel.app` bypasses Cloudflare Access** ✅ 2026-11-30 — already closed: Vercel Authentication (on by default) answers the latest deployment URL with 302 → `vercel.com/sso-api`; so do the project aliases `pole-space-dev-menromis-projects.vercel.app` and `pole-space-dev-git-develop-…`; `pole-space-dev.vercel.app` is 404. Vercel team members logged in to vercel.com pass through — check logged out (incognito / `curl -sI`). When the prod project for `pole-space.com` is set up, check its Deployment Protection is on too. See Infrastructure → "Dev domain". — XS
- [ ] **9. `prisma/promote.ts` hardening + commit** — seed part ✅ 2026-11-30: `prisma/seed.ts` refuses to wipe until `SEED_CONFIRM_HOST` names the target host, and always refuses the `PROD_DATABASE_URL` endpoint, direct or `-pooler` (`prisma/lib/wipe-guard.ts`); `PROD_DATABASE_URL`, `SEED_USER_EMAIL`, `SEED_CONFIRM_HOST` are in `.env.example`. **Rest deferred until the prod `pole-space.com` is set up** (no prod DB to promote to yet; then it's stage → prod). Was: — tags upserted by `name_en` but created with dev `id` (P2002 on rename / `name_pl` clash); `.env.local` `override: true` + only `SOURCE === TARGET` guard (compare host/db, refuse prod as source); no transaction; cleared `relatedMoves` never cleared in prod. Also: prod guard in `prisma/seed.ts` (wipes any `DATABASE_URL`); add `PROD_DATABASE_URL`, `SEED_USER_EMAIL` to `.env.example`. — M
- [x] **10. Upload / rate-limit hardening** ✅ 2026-11-30 — `isImageBuffer` moved to `src/shared/lib/image-buffer.ts` and used by `uploadAvatarAction` too; `rl:avatar` 10/h per user (fail-open: signed-in users, Redis outage shouldn't block avatars); `AvatarUpload` maps server errors to `profile.*` keys (was raw English on `/pl`), new `profile.avatarTooManyUploads`. Was: — `uploadAvatarAction` has no magic-byte check (reuse `isImageBuffer`) and no rate limit (missing-env check moved to task 4). — S
- [x] **47. Move image focal point is measured on the box, not the image** ✅ 2026-12-01 — the preview frame takes the picture's aspect ratio once it loads (`FocalPointPicker.tsx`), and clicks are measured on the image itself; clicks on the black bars clamp to the edge. Points saved before this were measured on the box, so existing moves may need their point re-picked. Was: the preview `<img>` uses `objectFit: 'contain'` (letterboxed), but `pickFocal` divides by the whole box (`MoveModal.tsx`), so on wide/tall images the saved point is off and card crops miss the subject. Normalise the click and the marker to the rendered image rect (`naturalWidth` / `naturalHeight`). — S
- [x] **48. Replacing a move image keeps the old focal point** ✅ 2026-12-01 — `ImageDropZone` recentres the point (0.5, 0.5) when an accepted file is chosen; a rejected file keeps it. Was: `onFileSelect` only sets the pending file; `focalX/focalY` reset to 0.5 only in `onRemove`. Reset them on file select too. — XS

### P2 — hardening

- [x] **11. Auth hardening** ✅ branch `feat/minor-fixes-29-11-26` — emails trimmed + lowercased (`emailSchema`, `src/shared/lib/normalize-email.ts`) on sign-in, sign-up, resend, forgot, verify-email page; data migration `20261129000000_normalize_emails` lowercases stored emails — **before deploying it**, run `SELECT lower(trim(email)), count(*) FROM "User" GROUP BY 1 HAVING count(*) > 1;` on dev and prod; for any hit keep the verified or OAuth-linked row, delete unverified duplicates, never keep a password from an unverified row; if a deploy already failed on it, fix the rows and run `npx prisma migrate resolve --rolled-back 20261129000000_normalize_emails`; `checkEmailVerifiedAction` validates, rate-limits per IP (`rl:emailstatus`, 30/min) and answers `false` for every non-verified case; `resetPasswordAction` rate-limited (`rl:resetpw`) + `$transaction` with `deleteMany`. Was: — normalize email `.trim().toLowerCase()` in zod schemas (check prod for case-duplicates first); `checkEmailVerifiedAction` — rate limit + uniform response (account enumeration); `resetPasswordAction` — rate limit + `$transaction` with `deleteMany` (concurrent submits → 500). — M
- [x] **12. Misc correctness** ✅ branch `feat/minor-fixes-29-11-26` — profile `revalidatePath` now per locale (`/pl/…`, `/en/…`); streak day derived server-side from the IANA zone (`localDateIn`), client sends only the zone; `bodySizeLimit` 6mb; `src/features/moves/actions.ts` is `server-only`, user state split into `getMoveUserState`. Was: — `revalidatePath` calls in `src/features/profile/actions.ts` lack the `[locale]` segment (no-op); Day Streak `today`/`timezone` validated server-side (see "Day Streak — client-trusted day boundary"); `serverActions.bodySizeLimit` 5mb → 6mb (multipart overhead); `getMoveByIdAction` trusts caller `userId` in a `'use server'` file → make server-only. — S/M

### P3 — cleanup

- [x] **13. Dead code / duplication** ✅ branch `feat/minor-fixes-29-11-26` — removed `src/app/api/moves/route.ts`; `getClientIp` (`src/shared/lib/client-ip.ts`) and `getOAuthPicture` (`src/shared/lib/oauth-picture.ts`); move page reads the move once via `cache`. Kept `@@unique([identifier, token])`: `@auth/prisma-adapter`'s `useVerificationToken` queries `identifier_token`. Lint warning and `prisma/promote.ts` no longer exist (promote.ts → task 9). Was: — remove unused `src/app/api/moves/route.ts`; dedupe `x-forwarded-for` IP parsing (4 copies) and OAuth picture parsing (`auth.ts` / `auth.config.ts`); move page fetches the move twice (`cache` only used by metadata); redundant `@@unique([identifier, token])`; lint warning `src/test-setup.ts:1`; prettier on `prisma/promote.ts` + `specs/2026-05-30-dev-prod-environments-design.md`. — S
- [x] **14. Docs** ✅ branch `feat/minor-fixes-29-11-26` — real README; yarn → npm; `middleware.ts` → `src/proxy.ts`; `[locale]` paths; stale duplicates closed; plans/specs got a `Status` line instead of re-ticking checkboxes; `218fae8`; vitest excludes `.claude/worktrees/**`. Was: — README is create-next-app boilerplate (yarn/pnpm/bun, no setup); `yarn` in `specs/2026-05-29-day-streak-design.md` + this file; `middleware.ts` → `src/proxy.ts`; paths missing `[locale]`; stale/duplicate items in this file (Elite Member, related moves `orderBy`, Facebook picture, `localizeMove` casts, "in progress"/"not merged" labels); plan checkboxes + spec status headers; commit hash `5392a59` → `218fae8`; `vitest.config.ts` should also exclude `.claude/worktrees/**`. — M
- [x] **15. Forgot-password form: raw i18n key + no error feedback** ✅ with task 4 — `expiredAlert` moved to `auth.forgotPassword`; form shows `ServiceUnavailable` / generic errors; `src/i18n/messages/messages.test.ts` asserts required keys against real messages. — XS
- [x] **24. i18n keys are not type-checked** ✅ branch `feat/minor-fixes-29-11-26` — `AppConfig` augmentation; `RawMove.category` typed as the `Category` enum so `category.${…}` keys check. (`src/i18n/types.ts`) — it augments `IntlMessages` (next-intl v3); v4 reads `declare module 'next-intl' { interface AppConfig { Messages: typeof pl } }`, so `t('wrong.key')` compiles (that's how #15 slipped through). Switch to `AppConfig` and fix whatever `tsc` surfaces. — S
- [x] **25. Login rate-limit message is not translated** ✅ branch `feat/minor-fixes-29-11-26` — `TOO_MANY_REQUESTS` error code (sign-in, sign-up, reset) mapped to `auth.errors.tooManyRequests`. — `src/shared/lib/auth.ts` throws `'Too many login attempts. Please try again later.'`, which is missing from `CRED_ERROR_MAP` in `LoginForm.tsx` → raw English text on `/pl/login`. Shared error-code constant + `auth.errors.*` key + test. — XS
- [ ] **26. Missing move returns HTTP 200 instead of 404** (`src/app/[locale]/(main)/moves/[id]/`) — `loading.tsx` streams the response (status 200 already sent) before `notFound()` runs, so a missing move shows the not-found page with `noindex` but HTTP 200 (bots, monitoring). Options: drop `loading.tsx` for this route, or check the move exists before streaming starts; read Next 16 docs on `notFound` + streaming first. — S
- [x] **27. Account enumeration via sign-in and verify-email** ✅ 2026-11-30 — `authorize`: unknown / OAuth-only / wrong password all return `null` → `Invalid credentials` after one bcrypt compare (dummy hash), blocked / unverified only revealed after a correct password. Pending email moved from `?email=` to an encrypted httpOnly cookie (`src/features/auth/lib/pending-verification.ts`, `next-auth/jwt` `encode`); `/verify-email` never looks the account up; `resendVerificationAction` answers unknown / verified / unverified the same (`?sent=true`) and looks the account up and sends only in `after()`, so timing doesn't differ either (a failed send is logged, no `send-failed` screen any more); the sent screen says «confirm your email» when the cookie came from sign-in (nothing sent); `checkEmailVerifiedAction` reads the cookie and only reports a verification after the flow started. Kept on purpose: sign-up still says «Email already in use» (decision 2026-11-30); Was: (review 2026-11-29) — `authorize` throws distinct errors for unknown / no-password / wrong-password; `/verify-email?email=` redirects differently for unknown vs verified vs unverified with no rate limit; `resendVerificationAction` and sign-up ("Email already in use") leak too. Make the pre-password errors one generic code, rate-limit or cookie-bind the verify-email lookup, move the pending email out of the URL (it also lands in logs/history). Overlaps task 7 (also untranslated "We couldn't find your account"). — M
- [ ] **28. Sign-in rate limit is per email only** (review 2026-11-29) — no per-IP bucket, so password spraying is unthrottled, and 10 bad attempts lock the real owner out (fail-closed). Add `rl:signin-ip` before the per-email check, or key per-email on `email+ip`. — S
- [x] **29. `getClientIp` trusts the first `x-forwarded-for` hop** ✅ 2026-11-30 — when the Vercel-set `x-forwarded-for` peer is in Cloudflare's ranges (`net.BlockList`, list in `src/shared/lib/client-ip.ts`), `cf-connecting-ip` is used; otherwise the peer; no header → one `console.warn` in production. After deploy, check Upstash keys (`rl:*:<ip>`) show visitor IPs, not `172.64–71.x` / `162.158–159.x`. Was: (review 2026-11-29) — fine on Vercel (it overwrites the header); behind other proxies the client picks its bucket, and a missing header puts everyone in `''`. Prefer `x-real-ip` / `@vercel/functions` `ipAddress()`, warn when absent, check the Cloudflare → Vercel dev path. — S
- [x] **30. Password reset doesn't revoke existing sessions** ✅ 2026-11-30 — `User.passwordChangedAt` (migration `20261130000000_add_password_changed_at`) set in the reset transaction; JWT gets `authTime` at sign-in only (`iat` is re-stamped on refresh); `getActiveSessionUser` rejects sessions with `authTime` older than it (tokens without `authTime` count as older); the move page reads user state through it and the streak action checks the same rule (`src/shared/lib/session-freshness.ts`). The `jwt` callback applies it too (`isSessionAccountActive`, `src/shared/lib/session-account.ts`) and returns `null`, so next-auth clears the cookie; deleted and blocked accounts are signed out the same way. The header's layout isn't re-rendered on client navigation, so profile / admin send a rejected session to `/login?session=ended` (proxy lets it through, `EndRejectedSession` signs it out) and opening the account menu rechecks once (`src/shared/lib/session-ended.ts`). Was: (review 2026-11-29) — JWTs (7 days) survive a reset. Add `User.passwordChangedAt`, set it in the reset transaction, reject older tokens in `getActiveSessionUser`. — S/M
- [ ] **31. Uploads: Vercel rejects bodies over 4.5 MB** (review 2026-11-29) — UI and server allow 5 MB, so 4.5–5 MB images fail with 413 before Next. Lower the checks to ~4 MB or use signed direct uploads to Cloudinary. — S
- [ ] **32. `LoginForm.tsx` (≈300 lines) and `SignupForm.tsx` (≈350) exceed the 200-line component rule** — move the error maps into a hook/lib file and the OAuth buttons into their own component. (`MovePlayer.tsx` is back under 200 after `MoveMeta`, branch `fix/product-feedback-bugs`.) Planned as a separate branch. — S
- [ ] **33. Auth form errors: a11y** (review 2026-11-29) — root alerts (`role="alert"`) aren't tied to the form (`aria-describedby` / `aria-errormessage`); after submit focus can drop to `<body>` because the submit button is `disabled` (use `aria-disabled` or move focus to the alert / "request a new link"); no axe tests (`vitest-axe`) for login, signup, reset in error states; check contrast of `text-red-400` and `text-red-400/80` on the auth background (WCAG 1.4.3, 4.5:1). — S
- [ ] **34. Server actions throw 500 on non-string input** (review 2026-11-29) — `loginAction`, `resendVerificationAction` and the verify-email `?email=` array are fixed (PR #53); left: `resetPasswordAction` has no `typeof token === 'string'` check. — XS
- [ ] **35. Small follow-up from review** (2026-11-29) — `vitest.config.ts` aliases `server-only` to `node_modules/next/dist/compiled/server-only/empty.js`, a Next-internal path that may move on upgrade. — XS
- [x] **49. A newly promoted admin can't open `/admin` until re-login** ✅ 2026-12-01 — the proxy no longer checks the role (or `blockedAt`) from the JWT; the admin layout and `requireAdmin` check it in the DB. The `jwt` callback copies `role` from the `findSessionAccount` row it already loads, so `auth()` users (mobile nav) see the new role at once. Was: the header reads the role from the DB, the proxy from the JWT (set at sign-in), so the «Admin» link bounces to `/catalog`. In the `jwt` callback, refresh `token.role` from the `findSessionAccount` row it already loads (no extra query). — XS

### P4 — to check (lowest priority, from PR #53 and PR #55 reviews 2026-11-30)

Tasks 41–45 come from the PR #55 review. It also raised three already tracked items: profile password change (task 40), sign-up «Email already in use» (kept on purpose, task 27) and `LoginForm.tsx` size (task 32).

- [x] **36. Re-check the "verify email first" sign-in path** ✅ closed by task 7 (`LoginForm.test.tsx` covers the message + resend link). Was: — `authorize` throws `'Please verify your email first.'` (with a period), `loginAction` / `CRED_ERROR_MAP` compare without it, so unverified users get raw English and no resend link. Same bug as task 7 (P1); verify it's covered when 7 is done. — XS
- [ ] **37. `rl:emailstatus` vs shared IPs** — verify-email polls `checkEmailVerifiedAction` every 5 s per tab (12/min) against a 30/min per-IP, fail-closed limit; behind an office / carrier NAT the auto-redirect can lag, and with Redis down it never fires. Check in practice; options: key on IP+email, raise the limit, poll every 10 s. — XS
- [ ] **38. `localDateIn` relies on ICU `en-CA` formatting** (`src/features/profile/lib/streak.ts`) — on a Node build without full ICU the date may not be `YYYY-MM-DD`, `computeNewStreak` then throws and streaks silently stop. Verify on the Vercel runtime; option: build the string from `formatToParts`. — XS
- [ ] **39. `cf-connecting-ip` via someone else's Cloudflare** (from task 29) — `getClientIp` trusts `cf-connecting-ip` whenever the peer is a Cloudflare edge, but another Cloudflare account (e.g. a Worker fetching our Vercel origin) also arrives from those ranges. Check whether Cloudflare always overwrites a client-sent `cf-connecting-ip` (docs don't say so outright). Worst case: picking one's own rate-limit bucket (per-IP limits only). Fix if needed: Transform Rule adds a secret header (e.g. `x-cf-secret`), `CLOUDFLARE_ORIGIN_SECRET` in Vercel env, trust `cf-connecting-ip` only when it matches. — XS
- [ ] **40. Changing the password in profile settings doesn't revoke other sessions** (from task 30) — `changePasswordAction` doesn't set `passwordChangedAt`, because that would also reject the current session. Needs a way to re-stamp only the current session's `authTime` server-side (not via client `update()`, which anyone holding the token can call). — S
- [ ] **41. A link to `/login?session=ended` signs out a valid session** — the proxy lets any session through to `/login` with that marker, and `EndRejectedSession` calls `signOut()` without checking. Call `sessionEndedOnServer()` first and only sign out when it's true. Impact: logout by link only. — XS
- [ ] **42. Password reset in a signed-in browser loses the success message** — `resetPasswordAction` redirects to `/login?reset=true`; the proxy sees the old (now rejected) cookie and bounces to `/catalog`, and the cookie stays. Add the `session=ended` marker to that redirect. — XS
- [ ] **43. Resend after the pending-verification cookie expired says «sign up again»** — `resendVerificationAction()` without an email reads the cookie (24 h); when it's gone it redirects to `error=invalid`. Send it to `error=expired`, where the email can be typed. — XS
- [ ] **44. A failed resend send is silent** — sending runs in `after()` (task 27), so a provider outage still shows «check your inbox» and starts the countdown. Decide: keep and document, or add a neutral «didn't get it? try again» hint (doesn't reveal the account), or retry the send. — XS
- [ ] **45. Rejected avatar uploads use up the rate limit** — `avatarUploadRatelimit.limit()` runs before the file checks, so 10 rejected files block uploads for an hour. Move it after validation, right before Cloudinary. — XS

### Product feedback (2026-11-22)

Bugs:

- [x] **16. Pole-type filter hides multi-type moves** ✅ branch `fix/product-feedback-bugs` — `hasSome` on the selected types, exclusions dropped. Was: (`src/features/catalog/actions.ts` → `buildPoleTypeConditions`) — selecting "Spin" returns only moves whose `poleTypes` are exactly `[SPIN]`: `hasEvery` + `NOT has` for every unselected type excludes a `[STATIC, SPIN]` move. Expected: match moves that have any selected type (`hasSome`). Update the existing tests that pin the exact-match behaviour. — XS
- [x] **17. Favourite button needs two clicks** ✅ fixed by task 12 (PR #53): actions now revalidate `/{locale}/moves/{id}`; verified on dev 2026-11-30, one click adds/removes and survives a reload. Was: (`src/features/moves/components/MoveFavouriteButton.tsx`) — likely `useOptimistic` falls back to the stale `isFavourited` prop after the transition, because the move page is never revalidated (see task 12: `revalidatePath` without `[locale]`). Confirm the cause first. — S
- [x] **18. Progress status ("Chcę się nauczyć" etc.) needs two clicks to switch** ✅ same fix and check as task 17. Was: (`src/features/moves/components/MoveProgressPicker.tsx`) — same symptom; check together with task 17. — S
- [x] **19. Move breadcrumb links only to the catalog** ✅ branch `fix/product-feedback-bugs` — middle segment removed (`Katalog › move`): it showed the untranslated `Category` enum, and the catalog has had no category filter since PR #22 (2026-04-24). The category now shows on desktop too, next to the difficulty above the title (`MoveMeta`); category labels are English in both locales (`enums.category`, guarded by `messages.test.ts`). Was: (`src/features/moves/components/MoveBreadcrumb.tsx`) — the tag segment isn't a link; make it open the catalog filtered by that tag. — XS

Content / copy (`src/i18n/messages/pl.json`, `en.json`):

- [x] **20. Catalog copy** ✅ branch `fix/product-feedback-bugs` — catalog keys only; the profile (`searchMovesPlaceholder`) and admin (`admin.moves.search`) placeholders still say «ruchów».
  - filter label `catalog.filters.poleState`: «Stan słupa» → «Położenie rury»;
  - headline (`catalog.tagline` + `taglineHighlight`): en «Every move, indexed.» → «Every move. One space», pl «Każdy ruch, skatalogowany.» → «Wszystkie figury. Jedno miejsce»;
  - search placeholder (pl): «szukaj ruchów» → «znajdź element». Also check `searchMovesPlaceholder` / `searchMovesLabel` and the second `search` key (~line 322).

  — XS

Features:

- [x] **21. Home page: add a sign-in button** ✅ branch `fix/product-feedback-bugs` — «Masz już konto? Zaloguj się» line (`landing.haveAccount` + `landing.logIn`) under the «create account» hint. Was: (`src/app/[locale]/page.tsx`) — only «create account» (`/signup`) exists; add a link to `/login` next to it. — XS
- [x] **22. Move page: remove the tabs** ✅ branch `fix/product-feedback-bugs` — `MoveTabs` deleted; `MoveBreakdown` is a `<section>` with the same small label as «Specs»; `moves.muscles` / `safety` / `comingSoon` removed; skeleton updated. Was: (`src/features/moves/components/MoveTabs.tsx`, `moves/[id]/page.tsx` + `loading.tsx`) — drop «Muscles» and «Safety» (placeholders) and the «Breakdown» wrapper; render its content directly. Clean up the i18n keys and the skeleton. — S
- [ ] **23. Move page: «Next move / combo» section** — new feature, needs a design first: data model (reuse `relatedMoves`, or a new relation with an order?), admin UI, and placement on the page. — M

## ✅ Recently shipped — branch `fix+catalog-tx` (2026-06-30)

Three independent pieces, each squashed into one commit on the shared
`fix+catalog-tx` branch (off `develop`).

- **YouTube Shorts/live URLs** (`5c0ba0b`) — `extractVideoId` (`src/features/moves/lib/youtube.ts`) only matched `v=`/`youtu.be/`/`embed/`; `youtube.com/shorts/<id>` passed form validation but produced a `null` videoId → broken embed + thumbnails. Added `shorts/`, `live/`, `/v/` to the regex; unit tests cover all formats.
- **Admin-selectable image focal point** (`4336485`) — admin drags a focal marker on the upload preview in `MoveModal` (with a live 4:5 crop preview). Stored as `Move.focalX`/`focalY` `Float @default(0.5)` (migration `20260630082336_add_move_focal_point`; center = prior behavior, no data migration). Applied via CSS `object-position` (helper `focalToObjectPosition`) over the existing `object-cover` everywhere the image is cropped — `MoveCard`, `MoveHero`, `RelatedMoves`. Spec/plan under `docs/superpowers/{specs,plans}/2026-06-30-image-focal-point*`.
- **Instant navigation feedback (UI responsiveness)** (`218fae8`) — closes the silent gap between click and visible feedback. Per-segment `loading.tsx` skeletons (catalog / moves[id] / profile overview+progress+favourites+settings / admin), each mirroring its page's real block layout AND box sizes (real typography classes + inline shimmer → no CLS). Global `NavigationProgress` top bar (starts on internal `<a>` pathname-changing clicks; query/hash-only skipped; safety timeout; respects reduced-motion). Catalog filters/search: shared `useTransition` context dims the grid + shows a spinner only for search-originated pending (sidebar + mobile trigger). New shared `Skeleton`/`Spinner` primitives; `MoveModal` shimmer switched to `Skeleton`. Spec/plan under `docs/superpowers/{specs,plans}/2026-06-30-ui-responsiveness*`. 657 tests green. Two full-branch reviews resolved.

## ⚠️ Known Bugs — High Priority

### ~~Move detail page: `auth()` in a static route → `DYNAMIC_SERVER_USAGE` 500~~ ✅ Resolved (2026-11-29, priority task 6)

- **Cause:** `src/app/[locale]/(main)/moves/[id]/page.tsx` had `generateStaticParams` and called `auth()` (reads cookies). With moves in the DB at build, Next saw the dynamic read and marked the route `ƒ`, so prod worked. With an empty DB (dev, fresh environments) nothing was prerendered, the route stayed `●`, and the first visit threw `Page changed from static to dynamic at runtime` → 500.
- **Fix:** `export const dynamic = 'force-dynamic'`, `generateStaticParams` removed. Regression test in `page.test.tsx`.
- **Follow-up (optional, perf):** make the page static again by loading `currentProgress` / `isFavourited` client-side. Not a bug: almost every route is `ƒ` today anyway.
- **Side note:** a missing move returns the not-found page (`noindex`) with HTTP 200, because `loading.tsx` starts streaming before `notFound()`. Pre-existing. → task 26.

## ~~Error Boundaries (feat/error-boundaries)~~ ✅ Done — смерджено в main

- `src/app/global-error.tsx` — root error boundary (`'use client'`, включает `<html><body>`, заменяет root layout при краше; импортирует globals.css для CSS vars)
- `src/app/[locale]/(main)/error.tsx` — error boundary для main route group (каталог, профиль и т.д.); пропы: `error`, `unstable_retry` (Next.js 16 API)
- `src/app/[locale]/(auth)/error.tsx` — error boundary для auth route group; минималистичная карточка внутри split-panel layout
- **Email в URL** (`route.ts` + `verify-email/page.tsx` + `ExpiredEmailForm.tsx`) — email убран из `?error=expired`, добавлен email input на expired-экране

## Security

### ~~Auth guards in Server Actions~~ ✅ Resolved (2026-04-19)

~~**`src/features/admin/actions.ts`**~~

- ~~`createMoveAction` and `deleteMoveAction` have no role check~~
- `requireAdmin()` guard added — throws `Unauthorized` if session is null or role ≠ ADMIN; 6 unit tests

~~**`src/features/profile/actions.ts`**~~

- ~~`updateProgressAction` takes `userId` as a parameter — caller could pass any userId~~
- `userId` removed from `getUserProgressAction` and `updateProgressAction`; derived from `auth()` session via `requireAuth()` helper; 4 unit tests

## Post-Features Security Hardening

> Implement after core feature set is complete, before public launch.

### ~~`/api/geocode` unauthenticated~~ ✅ Resolved (PR #29)

- `geocodeRatelimit`: 20 req/1min per IP via Upstash. Graceful degradation when env vars absent.

### ~~Rate limiting on auth endpoints~~ ✅ Resolved (PR #29)

- `signinRatelimit` (10/15m), `signupRatelimit` (5/1h), `resendRatelimit` (5/1h), `forgotPasswordRatelimit` (5/1h), `verifyRatelimit` (10/15m) — all in `src/shared/lib/ratelimit.ts`

### CAA DNS records (suggestion, low priority)

- No CAA records on the domain — any Certificate Authority can issue a certificate for it
- Fix: add via Vercel Domains → DNS Records:
  - `CAA @ 0 issue "letsencrypt.org"` — only Let's Encrypt can issue certs (Vercel uses it)
  - `CAA @ 0 issuewild ";"` — block wildcard certs from any CA
  - `CAA @ 0 iodef "mailto:owner@email.com"` — notify on unauthorized issuance attempts

### SSL Labs validation (suggestion, low priority)

- One-time check: run `ssllabs.com/ssltest/` on the production domain after first deploy
- Expected result: A+ (Vercel handles TLS config automatically)
- Confirms: TLS 1.2/1.3 only, correct cipher suites, HSTS, no known vulnerabilities

### Auth edge cases

- OAuth user tries to login via credentials (no password set) — returns generic error, no helpful message
- Expired session doesn't preserve `callbackUrl` on redirect to login
- No account lockout after N failed login attempts

### ~~Session revocation — deleted/blocked user keeps access mid-session~~ ✅ Resolved (2026-11-16, priority task 3)

- **Fix:** every server-side guard re-reads the user from the DB via `getActiveSessionUser()` (`src/shared/lib/session-user.ts`): `requireAdmin` (also requires DB `role === 'ADMIN'`), `requireAuth`, admin layout, profile layout (→ `/catalog`), streak action (silent no-op). The JWT itself is not revoked (no forced sign-out) — a revoked user just can't do anything protected with it; public pages stay visible. `proxy.ts` still uses JWT claims as a fast pre-filter only.

Original report (2026-05-30):

- JWT session strategy: proxy (`src/proxy.ts`) and `auth()` validate only the token's signature + expiry (`maxAge` 7 days), never that the user still exists or isn't `blockedAt` in the DB. So a user deleted (or blocked) **after** login keeps a valid JWT and can navigate the app for up to 7 days. Confirmed by experiment: deleting a logged-in user does not interrupt their browsing.
- Existing checks only fire at **login** (`authorize` in `auth.ts`) and in `Header` for `role` (UI-only, doesn't gate access).
- Symptom-level note: after the Header DB-source fix, a valid session with a missing DB row also makes `UserMenu` render the logged-out menu — cosmetic, the real issue is access not being revoked.
- Proper fix (later): a per-request DB check (in `src/proxy.ts` or a shared guard) that the user exists and `blockedAt == null` — trades the DB-free JWT benefit for immediate revocation. Same class as the Day Streak hardening item above.

### ~~Day Streak — client-trusted day boundary~~ ✅ Resolved (2026-11-29, task 12) — server derives the day from the client's IANA zone, and a new zone is adopted only when it gives the same date as the stored one (`resolveStreakDay`), so zone hopping can't skip ahead or bridge a missed day.

_Original note (2026-05-30):_

- `recordStreakActivityAction` (`src/features/profile/actions.ts`) only validates the _format_ of the client-supplied `today` (`/^\d{4}-\d{2}-\d{2}$/`); it never checks it against server time or the supplied `timezone`. The `timezone` column is persisted but `computeNewStreak` never uses it.
- Consequences: the streak is **spoofable** (a crafted client can pass tomorrow's date to inflate `currentStreak`/`longestStreak`, or yesterday's to never break it) and **unearnable** for JS-disabled clients / bots.
- Accepted for now: the streak is cosmetic (no rewards), so abuse is harmless. Documented as a known tradeoff (the spec chose a client-supplied local date for timezone correctness).
- Proper fix (later): derive `today` **server-side** from the client-supplied IANA `timezone` via `Intl.DateTimeFormat('en-CA', { timeZone })` — removes `today` spoofing and gives the `timezone` column a real consumer. Stronger still: derive the streak server-side from trusted time + `UserProgress` timestamps and drop the client `StreakPing` ping.

### session.user.id type mismatch (minor)

- `src/shared/types/next-auth.d.ts` augments `Session.user.id` as `string` (inherited from `DefaultSession`)
- `src/shared/lib/auth.config.ts` only sets `session.user.id = token.sub` when `token.sub` is truthy — so technically it could remain `undefined` at runtime even though the type says `string`
- Root cause: TypeScript intersection types cannot override a required field with optional; full module augmentation would require redeclaring the entire `User` interface
- Risk: very low — `token.sub` is always set by NextAuth JWT strategy. But the type lies slightly.
- Fix (post-MVP): augment `id` as `string | undefined` in a full `User` interface redeclaration and update all call sites to handle undefined

### Timing oracle in email verification (suggestion, low priority)

- `src/app/api/auth/verify/route.ts` — expired token branch does an extra DB delete before redirecting; missing token returns immediately
- An attacker can theoretically distinguish "token never existed" from "token existed but expired" by response time
- In practice: network jitter (50–200ms) dwarfs the single DB delete latency; information gained is low-value
- Fix (if desired): fire-and-forget the delete (`void deleteVerificationToken(token)`) — note that in serverless the operation may not complete before the runtime terminates

### ~~Email in verification URL~~ ✅ Resolved (2026-05-02) — `feat/error-boundaries`

- `route.ts` no longer includes email in `?error=expired` redirect
- `ExpiredEmailForm` prompts user to re-enter email on the expired page

### ~~E2e / browser tests (Playwright)~~ ✅ Auth smoke set done (2026-12-01, branch `test/playwright-e2e`)

- `@playwright/test` 1.65.2, Chromium only, `npm run e2e:db` + `npm run test:e2e`; CI job `E2E` on every PR. Spec/plan: `docs/superpowers/{specs,plans}/2026-12-01-playwright-e2e*`.
- Covered (`e2e/auth.spec.ts`): signed-out `/pl/profile` → login; signup → email (fake Resend) → verify → login → profile; sign-in before verifying (#7); sign-out → profile redirects again.
- Left: return to `callbackUrl` after password sign-in (blocked by #57); catalog, favourites, progress, admin, avatar — add one by one.
- Follow-ups from the PR #58 reviews (low risk, all XS):
  - [ ] Env guard reads `.env*` line by line, but Next's dotenv first turns lone `\r` into `\n` and lets `KEY:` take its value from the next line (`(?:\s*=\s*?|:\s+?)`), so a CR-only file or `KEY:⏎value` hides keys from the guard. Fix: normalise `/\r\n?/g` → `\n` and match over the whole file with the same regex.
  - [ ] Shell env reaches the e2e server unchecked: Playwright spawns it with `{...process.env, ...env}`, and the guard only checks keys from files (`AUTH_SECRET` / `AUTH_URL` / `DOTENV_CONFIG_OVERRIDE` are already pinned; e.g. `AUTH_GOOGLE_ID` isn't). Fix: allowlist shell keys (`PATH`, `HOME`, `CI`, …) and blank the rest, or refuse risky ones.
  - [ ] A local `npm run test:e2e` overwrites the production build in `.next` with one built from the e2e env (`NEXT_PUBLIC_FACEBOOK_ENABLED=false` inlined); a later `npm start` serves it. Fix: build e2e into its own `distDir` via an env var read by `next.config.ts`.
  - [ ] An empty `E2E_DATABASE_URL` fails with a bare `Invalid URL` (`??` keeps `''`); use `||` or name the key in the error.
  - [ ] Fake Resend's async handler throws on a non-string `to` element → unhandled rejection stops the server; wrap it and answer 500 (the SDK always sends strings).
  - [ ] Scenario 3 checks the resend link's text, not its `href`.

### ~~Proxy matcher scope (minor)~~ ✅ Resolved (2026-04-19)

- ~~`src/proxy.ts` matcher runs on every route; only `/profile` and `/admin` are actually protected~~
- ~~Fix: narrow matcher to `['/profile/:path*', '/admin/:path*']` for explicitness, or keep broad if adding more protected routes soon~~
- Narrowed to `['/profile/:path*', '/admin/:path*']`; `getProtectedRedirect` extracted for testability; 5 unit tests added

### ~~Email sender domain~~ ✅ Partially resolved (2026-04-19)

- ~~`src/features/auth/lib/email.ts` uses `onboarding@resend.dev` (Resend shared test domain)~~
- Code: `FROM` now reads from `RESEND_FROM` env var (fallback: `onboarding@resend.dev`)
- **Action required:** configure a verified sender domain in Resend dashboard, then set `RESEND_FROM=noreply@yourdomain.com` in `.env.local` and Vercel env vars

## Auth Sync

~~**Cross-tab auth sync**~~ ✅ Resolved (2026-04-23) — `feature/cross-tab-auth-sync`

- ~~resendVerificationAction redirected already-verified users to `?error=invalid`~~ → now redirects to `/login`
- `SessionProvider refetchOnWindowFocus` in root layout (`src/shared/components/Providers.tsx`)
- `ResendForm`: 5s polling + `visibilitychange` → `checkEmailVerifiedAction` → auto-redirect to `/catalog`; `redirectingRef` prevents double-redirect
- `ResendForm` `handleAction`: pre-check before `startCountdown` — fixes React 19 hydration error when resending after email already verified in another tab
- `SessionGuard` in `/profile` layout for cross-tab logout sync (`src/shared/components/SessionGuard.tsx`)
- Note: add `SessionGuard` to `/admin` layout when admin feature is built

## UX / Validation

**`src/features/profile/components/SettingsForm.tsx` — PasswordField unit tests missing** (2026-04-23)

- `PasswordField` (private component in SettingsForm) duplicates the logic of `PasswordInput` but has no dedicated unit tests
- Logic is covered indirectly by `PasswordInput.test.tsx`, but any drift between the two won't be caught automatically
- Fix: extract `PasswordField` tests (toggle show/hide, caps lock, error display, `onKeyDown`/`onKeyUp`/`onBlur` forwarding) or extract `PasswordField` to a shared file and reuse `PasswordInput.test.tsx`

**`src/features/profile/components/SettingsForm.tsx` — duplicate SVG icons** (2026-04-23)

- `EyeIcon` and `EyeOffIcon` are defined both in `SettingsForm.tsx` and `PasswordInput.tsx`
- Fix: re-export from `PasswordInput.tsx` or move to a shared `icons.tsx`; low priority until a third usage site appears

~~**`src/features/auth/components/SignupForm.tsx` — geolocation timing**~~ ✅ Resolved (2026-05-04)

- `getCurrentPosition` had no options and no error callback — on desktop without GPS it could block for 30+ seconds or never resolve, causing a race condition where the user submits the form before `detectedLocation` is set
- Fix: added `{ enableHighAccuracy: false, timeout: 5000, maximumAge: 60000 }` options (uses fast IP/Wi-Fi positioning, enforces 5s deadline, accepts cached position) and a silent error callback

~~**`src/features/auth/components/SignupForm.tsx`**~~ ✅ Resolved (2026-04-22)

- ~~`name` field uses Zod defaults (`"String must contain at least 2 character(s)"`) — inconsistent with password field which has a custom message~~
- ~~`name` minimum was 2 chars — too low for real names~~
- ~~Password had no complexity requirements — `qwerty123` was accepted~~
- `signupSchema.name`: min 5 chars, custom messages; consistent with `password` field
- `signupSchema.password`: `.superRefine()` enforces uppercase + lowercase + digit + special char, reports all failures simultaneously

~~**`src/features/auth/components/SignupForm.test.tsx`**~~ ✅ Resolved (2026-04-19)

- ~~`name` field validation is not tested (empty name, name < 2 chars)~~
- ~~Fix: add a test case for short/empty name before shipping to production~~
- 3 tests added: 2 in `validation.test.ts` (min/max message strings), 1 in `SignupForm.test.tsx` (UI render)

~~**Move Detail Redesign**~~ ✅ Done (2026-04-28)

**Spec:** `docs/superpowers/specs/2026-04-28-move-detail-redesign.md`
**Plan:** `docs/superpowers/plans/2026-04-28-move-detail-redesign.md`

- [x] Task 1: Data layer — `currentProgress: LearnStatus | null` в `MoveDetail` + `getMoveByIdAction`
- [x] Task 2: `MoveProgressPicker` — client wrapper над `ProgressStatusPicker`; toggle-to-null (повторный клик снимает статус); pill fade-in-place анимация
- [x] Task 3: `MoveHero` — `h-[65vh]` → `aspect-[16/9]`
- [x] Task 4: `MovePlayer` — 2-col hero grid + info panel (title, difficulty chip, desc, tags, actions)
- [x] Task 5: `MoveSpecs` — добавить "SPECS" section label
- [x] Task 6: `MoveTabs` — gradient underline `from-primary to-[#8458b3]`
- [x] Task 7: `RelatedMoves` — горизонтальные карточки (letter icon + title + difficulty)
- [x] Task 8: `page.tsx` — подключить `currentProgress`, `MoveProgressPicker`; SEO `generateMetadata`; `generateStaticParams` (take: 1000); `React.cache()` для дедупликации DB-запроса

**Дополнительно (в рамках той же серии):**

- Related moves теперь подбираются по тегам (не по категории); `revalidatePath('/profile')` после обновления прогресса
- `removeProgressAction` — удаление прогресса + revalidate
- `ProgressCard`: optimistic update + rollback при ошибке
- `extractVideoId` вынесен в `src/features/moves/lib/youtube.ts`

## Design System (feat/design-system — merged, 2026-04-27)

~~**Design system integration**~~ ✅ Done

- CSS tokens, `.glass`, `.kinetic-gradient` fixes in `globals.css`
- Header: 3-col grid, `FavouritesButton`, pill nav, search removed
- MoveCard: hairline border, violet hover, Ken Burns image zoom
- MoveGrid: editorial header + `minmax(240px, 1fr)` auto-fill grid
- MoveBreadcrumb + RelatedMoves + Coach's Note in Move Detail
- Auth layout: editorial left panel with animated blobs and pole silhouette
- ProfileHero: dark gradient card with violet radial glow
- Names: `capitalize` (was `lowercase`)
- Layout: `max-w-[2560px]` on header/footer/main content
- FavouriteMovesGallery: fixed invalid token (`bg-surface-container-low` → `bg-surface-low`), auto-fill grid
- Fixed invalid tokens in MoveBreakdown: `surface-container-low` → `surface-low`, `surface-container-highest` → `surface-highest`

~~**Coach's Note — hardcoded placeholder**~~ ✅ Resolved (2026-04-28)

- `coachNote: String?` и `coachNoteAuthor: String?` добавлены в Prisma `Move` (migration `20260428203347_add_coach_note`)
- `MoveBreakdown` рендерит aside условно; `MoveTabs` принимает `breakdown: ReactNode` вместо пробрасывания 4 пропсов
- `prisma/seed-coach-notes.ts` — 6 движений засеяны с реальными нотами тренеров

~~**`getRelatedMovesAction` — non-deterministic order**~~ Won't fix (2026-11-29) — duplicate of the resolved item under UX: explicit related moves come first, and the tag fallback is capped at 4, so order doesn't matter.

## Feature Gaps

~~**Admin panel — UI not implemented**~~ ✅ Done — `feat/admin-ui` PR #36 (2026-05-17)

- Dashboard с live DB stats, Moves CRUD, Tags CRUD, Users management
- 592 тестов passing, TypeScript + ESLint чистые, HEAD `46abe26`
- 9 раундов ревью пройдено; CI + CodeQL зелёные
- Security: next 16.2.6, fast-uri override, XSS sanitization (blob:/cloudinary whitelist)
- barrel exports, i18n error boundary, tRef/useWatch паттерны — все замечания финального ревью исправлены
- `SessionGuard` в `/admin` layout — отложено (низкий приоритет, `requireAdmin()` покрывает безопасность)

**Profile Settings — Preferences section not implemented** (2026-04-24)

- Секция Preferences (тема, язык, уведомления и пр.) пропущена при Settings redesign — в дизайне Stitch присутствует, но требования не определены
- Fix: добавить секцию после финализации требований: какие настройки нужны, где хранятся (поля User или отдельная таблица UserPreferences), UX (toggles, select-ы)

**Profile — полная мобильная версия** (2026-04-24)

- Профиль не адаптирован для мобильных устройств: aside скрыт, Hero и Stats карточки не оптимизированы под маленькие экраны
- Нужно: мобильная навигация (bottom bar или drawer), адаптация ProfileHero (вертикальная компоновка, меньший шрифт), адаптация кнопок Share/Edit Profile
- Бенто карточки: ниже 1280px идут в одну колонку — приемлемо, но стоит рассмотреть 2-колоночный лейаут для планшетов (768–1279px)

~~**Profile — Current Streak stub**~~ ✅ Resolved (2026-05-30) — Day Streak feature, branch `worktree-feat+profile-completeness`

- 4 new `User` columns (`timezone`, `lastActiveDate`, `currentStreak`, `longestStreak`) + migration `20260530065313_add_user_streak_fields`
- `computeNewStreak` pure fn (`src/features/profile/lib/streak.ts`, 15 tests) — increment on +1 day, reset to 1 on gap, no-op same-day / clock-skew
- `recordStreakActivityAction` (`src/features/profile/actions.ts`, 11 tests) — idempotent per-day, `revalidatePath('/profile')` only on real change, errors swallowed
- `StreakPing` client component (`src/features/profile/components/StreakPing.tsx`, 6 tests) mounted in `(main)/layout` — pings on mount / nav / `visibilitychange→visible`
- `ProfileStats` 4th card → Day Streak (Flame icon), `bestStreak` subtitle shown only when `longestStreak > currentStreak`
- Spec/Plan: `docs/superpowers/{specs,plans}/2026-05-29-day-streak*.md`
- ⚠️ Known tradeoff in backlog: client-trusted day boundary (see "Day Streak — client-trusted day boundary" under Security Hardening)

**Profile — Skill Tier stub** (2026-04-24)

- `ProfileStats` renders `"—"` for Skill Tier — no tier classification logic exists
- Needs: tier thresholds based on mastered moves count and/or difficulty spread (e.g. Beginner → Intermediate → Advanced → Elite)
- Design decision pending: formula, display name, icon per tier

~~**Favourite Moves gallery**~~ ✅ Resolved (2026-04-25)

- Full redesign: responsive 4-col gallery, client-side search, `useOptimistic` removal
- AlertDialog confirmation (same pattern as logout), `onCloseAutoFocus` prevents jump
- `revalidatePath` on add/remove for both `/profile/favourite-moves` and `/profile`
- Catalog sort fixed: `orderBy: { title: 'asc' }` (was `createdAt: desc`)
- ProfileAside: Favourite Moves icon changed Star → Heart
- e2e test cases written (Playwright not installed yet)

~~**Profile — Elite Member badge stub**~~ ✅ Resolved (2026-05-30) — branch `worktree-feat+profile-completeness`

- Hardcoded badge removed from `SettingsForm` (Day Streak branch, Task 11); `BadgeCheck` import dropped, `eliteMember` i18n key removed from en/pl
- Confirmed no `"Elite Member"`/`eliteMember` references remain anywhere in `src/`
- If a membership/achievement tier is wanted later, it needs proper criteria + conditional rendering (was misleading as a hardcoded stub)

~~**Password reset (`/forgot-password`)**~~ ✅ Resolved (PR #29)

- `PasswordResetToken` Prisma model, `forgotPasswordAction`, `resetPasswordAction`, `/forgot-password` + `/reset-password` pages — смёржено в pre-launch blockers

~~**OAuth login buttons (Google / Facebook)**~~ ✅ Done — `feat/google-oauth` (2026-05-07)

- Spec: `docs/superpowers/specs/2026-05-06-google-oauth-design.md`
- Plan: `docs/superpowers/plans/2026-05-06-google-oauth.md` (6 tasks completed)
- Google: fully functional; Facebook: env-guarded (`NEXT_PUBLIC_FACEBOOK_ENABLED=true`), blocked by Meta account restrictions
- `signInWithOAuthAction` с open-redirect защитой; JWT/session callbacks (OAuth/credentials ветки, picture); `signIn` callback (firstName+image sync, new-user guard); custom adapter `createUser` (name→firstName); loading states + spinners; OAuth error banner; i18n
- `Header.tsx` читает `firstName`/`lastName`/`image` из DB напрямую; `revalidatePath('/', 'layout')` в profile actions — гарантирует актуальность хедера после любых изменений профиля
- `AvatarUpload`: кнопка «Remove photo» + `removeAvatarAction`; `session.update({ picture })` синхронизирует JWT после смены/удаления аватара
- 506 тестов passing

**Facebook OAuth — полная реализация** (отложено — нет доступа к Meta Business Portfolio)

- Facebook-провайдер уже добавлен в `auth.ts` и env-guarded (`NEXT_PUBLIC_FACEBOOK_ENABLED=true`)
- Для активации нужно: создать приложение в Meta for Developers, привязать Business Portfolio, получить `FACEBOOK_CLIENT_ID` + `FACEBOOK_CLIENT_SECRET`
- Заблокировано: аккаунт k.shchasny@gmail.com имеет ограничение рекламного доступа → невозможно создать Business Portfolio
- Код готов, включая обработку вложенного формата `profile.picture.data.url`
- После получения ключей: убрать env-guard, добавить тест с `'facebook'` провайдером в `signInWithOAuthAction`, задокументировать redirect URI в Meta Dashboard
- ~~**Известный баг:** JWT callback хранил `profile.picture` напрямую (Facebook → `"[object Object]"`)~~ ✅ Resolved — оба callback'а используют `getOAuthPicture` (`src/shared/lib/oauth-picture.ts`).

**Tech-debt: `signInWithOAuthAction` — неполное покрытие тестами**

- `src/features/auth/actions.test.ts` — нет теста с провайдером `'facebook'` (trivial passthrough, но документирует контракт)
- ~~Нет теста для пустой строки `callbackUrl = ''`~~ ✅ Resolved (ccc4079)
- Fix: добавить тест с `'facebook'` провайдером после реализации Facebook OAuth

~~**`src/features/catalog/actions.ts`**~~ ✅ Resolved (2026-04-24)

- ~~`getMovesAction` ignores `filters.tags` — tag-based filtering not implemented~~
- ~~`MoveFilters.tags` field in `src/shared/types/index.ts` is misleadingly present~~
- Implemented: `tags: { some: { name: { in: [...] } } }` Prisma WHERE clause; `getTagsAction` added; URL uses tag names (`?tags=aerial,flexibility`)

**`src/features/auth/actions.ts`**

- `signupAction` doesn't return the created user
- Fix: return `prisma.user.create(...)` result if callers need the user ID

~~**Multi-select filters in catalog**~~ ✅ Resolved (2026-04-24)

- Implemented variant A: `poleType: PoleType[]`, `difficulty: Difficulty[]`, `tags: string[]`
- URL format: `?poleType=STATIC,SPIN&difficulty=BEGINNER&tags=id1,id2` (commas unencoded, human-readable)
- Accordion `type="multiple"` with all sections open by default; OR within group, AND between groups
- Category filter removed; replaced by Pole state (STATIC/SPIN) from new nullable `PoleType?` schema field
- `getTagsAction` fetches all tags ordered by name for the Tags accordion
- Tag `color` field admin-settable; chips use `${color}28` tinted bg + colored text
- `buildQuery()` centralises URL construction; tag names URL-encoded per token
- 236 unit tests passing

## Architecture Notes

**`src/app/[locale]/(main)/catalog/page.tsx`**

- When filling in UI, call `getMovesAction` directly in the Server Component — do NOT fetch via `/api/moves`
- Fetching your own API route from a Server Component is an RSC anti-pattern (unnecessary network hop)

**PageShell usage pattern**

- Pages that need an aside (filters, related content, etc.) wrap their content in `<PageShell aside={...}>`
- Pages without an aside render `{children}` directly — no PageShell needed
- The aside content is page-specific: e.g. CatalogFilters on /catalog, related moves on /moves/[id]
- `(main)/layout.tsx` provides only Header + Footer — PageShell lives at the page level, not the layout level

**Font utilities**

- `font-display` → Space Grotesk (headings, wordmark, move titles)
- `font-sans` → Manrope (body text, labels, form fields)
- Both defined as `@utility` in `globals.css` (Tailwind v4 does not auto-generate font utilities beyond sans/serif/mono)

## Infrastructure

### Dev domain `dev.pole-space.com` — Cloudflare Zero Trust Access in front of Vercel (2026-10-22)

Role: `dev.pole-space.com` is effectively **staging** (the Vercel project's "Production" environment, real dev DB); the future public prod will be the bare `pole-space.com` (not set up yet, 2026-11-30).

Setup: DNS in Cloudflare, CNAME `dev` → Vercel, **proxied (orange cloud) on purpose** — Access (team `pole-space-team.cloudflareaccess.com`) only works on proxied traffic. Vercel shows "Invalid Configuration" for this domain (it sees Cloudflare IPs) — **expected, do not disable the proxy**.

- [x] ✅ 2026-11-16: Access app `dev ACME bypass` (Bypass/Everyone) added; `/.well-known/acme-challenge/test` → 404 from Vercel over HTTP and HTTPS, `/` still → Access. **ACME challenge blocked by Access (IMPORTANT).** Verified 2026-11-09: `curl -I https://dev.pole-space.com/.well-known/acme-challenge/test` → 302 to the Access login. Vercel renews its Let's Encrypt cert via HTTP-01 on this path → renewal will fail → once the origin cert expires Cloudflare (Full strict) returns **526** and dev goes down. Fix: Zero Trust → Access → add an application for path `dev.pole-space.com/.well-known/acme-challenge/*` with a **Bypass / Everyone** policy. Re-check with the same `curl` (expect a non-Access response).
- [x] ✅ 2026-11-16: confirmed Full (strict). **Verify SSL/TLS mode = Full (strict).** Cloudflare dashboard → SSL/TLS → Overview. Flexible → redirect loop with Vercel; Full (non-strict) does not validate the origin cert. Not checkable from outside.
- [x] ✅ 2026-11-30: not open — deployment URLs already redirect to the Vercel login (priority task 8). **`*.vercel.app` / preview URLs bypass Access.** Deployment URLs go straight to Vercel, skipping Cloudflare → anyone with the URL reaches the dev env (real DB) without Access. Options:
  - **Vercel Deployment Protection** (Standard Protection) — dashboard only, no code; check whether it also covers the production `*.vercel.app` alias. Preferred first step.
  - **Verify the Access JWT in `src/proxy.ts`** — require `Cf-Access-Jwt-Assertion` (verify signature against the team JWKS + app AUD) → 403 otherwise. Bulletproof, but must fit the `next-auth` + `next-intl` chain, and the current `matcher` skips `/api` and static files. Read `node_modules/next/dist/docs/` on proxy before implementing.

~~**Catalog listing — `$transaction` times out on Neon cold start (P2028)**~~ ✅ Resolved (2026-06-27, commit `fdaa133`, branch `fix+catalog-tx`)

- **Symptom:** `getMovesAction` threw `Transaction API error: Unable to start a transaction in the given time` — intermittently, on the first request after the DB had been idle.
- **Root cause:** `src/features/catalog/actions.ts` wrapped `move.findMany` + `move.count` in `prisma.$transaction([...])`. The transaction must acquire a connection within `maxWait` (default 2000ms). Neon autosuspends compute after inactivity; the cold start exceeds 2s → P2028. (`prisma.move.findMany` alone with `include` already runs an implicit transaction, but the explicit `$transaction` is what surfaced the timeout here.)
- **Fix:** replaced `$transaction` with `Promise.all` — a read-only listing needs no transactional consistency, so the "start transaction" step (and its 2s window) disappears. Test mock switched from `$transaction` to direct `findMany`/`count` mocks. 628 tests green.
- **Grabla / rule:** on Neon, do **not** wrap read-only reads in `$transaction`. The other real `$transaction` (`src/app/api/auth/verify/route.ts:42`) is a write — left as-is (atomicity needed); raise its `maxWait` if it ever cold-starts.

~~**Neon DB not connected**~~ ✅ Resolved — DB connected, schema pushed (2026-04-19)

~~**Vitest picks up .worktrees/ test files**~~ ✅ Resolved (2026-04-20) — added `'.worktrees/**'` to `exclude` in `vitest.config.ts`

~~**Prettier + ESLint not configured**~~ ✅ Resolved (2026-04-21)

- Prettier 3 + `prettier-plugin-tailwindcss`, ESLint 9 flat config with `eslint-config-next/core-web-vitals` + TypeScript + import/unused-imports plugins, Husky 9 + lint-staged. Pre-commit auto-formats staged files and blocks on errors. `.git-blame-ignore-revs` masks the formatting baseline commit.

## UX

~~**Catalog filters UX — требует ресёрча и возможного редизайна**~~ ✅ Resolved (2026-04-24)

- Redesigned: 3-accordion multi-select sidebar (Pole state, Difficulty, Tags)
- Old single-select category accordion removed; replaced with Pole state + Tags
- Remaining open question: mobile UX (bottom-sheet vs sidebar collapse) — deferred until mobile layout pass

~~**i18n (feat/i18n)**~~ ✅ Done (2026-05-04) — все 12 задач + post-launch fixes завершены

- next-intl 4.11.0, routing config (`pl` default, `en` second), ~150 ключей в en.json/pl.json
- i18n routing in `src/proxy.ts` (createMiddleware + createNavigation); Next 16 renamed `middleware.ts` → `proxy.ts`
- Prisma schema: `_pl`/`_en` columns на Move и Tag, `locale` field на токенах
- `localizeMove`/`localizeTag` helpers (TDD, 8 тестов)
- App directory под `src/app/[locale]/`, navigation imports → `@/i18n/navigation`
- Catalog + moves actions принимают `locale` param
- Email localization: locale-aware subjects, токены хранят locale, `verify/route.ts` редиректит по `token.locale`
- Task 9: `LocaleSwitcher` — Globe dropdown, `router.replace(pathname, { locale })`, мок Radix для тестов
- Task 10: Auth UI strings — LoginForm, SignupForm, verifyEmail, forgotPassword, resetPassword через `useTranslations`
- Task 11: Nav + filters + errors — HeaderNav, UserMenu, CatalogFilters, not-found, error boundaries, admin через `useTranslations`/`getTranslations`
- Task 12: Валидация структуры en/pl; e2e кейсы ниже
- Post-launch: SettingsForm, AvatarUpload, MoveCard difficulty badges, FavouriteMovesGallery дата, auth layout, SignupForm placeholders полностью переведены
- Post-launch: `PasswordInput`, `FavouritesButton`, `MoveHero`, `ProfileAside`, `ProfileHero` — aria-labels и fallback-строки переведены
- Post-launch: `ResetPasswordForm` — Zod-сообщения через `t()`, схема внутри компонента
- Post-launch: `SignupForm` геолокация — `timeout: 5000`, `enableHighAccuracy: false` (фикс гонки submit vs detectedLocation)
- Финальный аудит: структура en/pl синхронизирована, битых ключей нет, 469/469 тестов
- `global-error.tsx` — намеренно оставлен на английском (вне `[locale]` роутинга)
- `LocaleSwitcher`: `useSearchParams` → query params сохраняются при смене locale; unit-тест добавлен (`LocaleSwitcher.test.tsx`)
- `checkedLocale(raw): Locale` в `src/i18n/routing.ts` — дупликация из 5 мест убрана
- `RATELIMIT_FALLBACK_IP=127.0.0.1` в `.env.example`; IP-фоллбэк через env var во всех трёх route handlers
- CI фиксы: `admin/actions.ts` + `types.ts` обновлены под bilingual schema (`title_pl/en`, `name_pl/en`); `IntlMessages` augmentation с `eslint-disable-next-line`
- Переводы: capitalize `auth.resetPassword.*`, `catalog.empty`; опечатка `profile.emptyFavourites` (pl) исправлена
- Шрифты: CSS vars перенесены на `<html>` в root layout — font mismatch на 404 исправлен
- 470 тестов, TypeScript чистый (2 pre-existing ошибки в LoginForm/SignupForm)

**Manual e2e — i18n (feat/i18n)**

_Positive:_

- [ ] Открыть `/` — редирект на `/pl/catalog`, весь UI на польском (заголовки фильтров, кнопки навигации)
- [ ] Открыть `/en/catalog` напрямую — UI на английском без переключателя
- [ ] В LocaleSwitcher нажать «English» — URL меняется на `/en/catalog`, UI переключается на английский; «English» отмечен галочкой (aria-checked=true)
- [ ] Переключиться обратно на «Polski» — URL `/pl/catalog`, UI на польском; «Polski» отмечен
- [ ] На `/pl/moves/[slug]` переключить locale — переход на `/en/moves/[slug]`, тот же элемент, язык изменён
- [ ] Фильтры каталога (Pole state / Difficulty / Tags) отображают переводы: pl=«Stan słupa / Poziom trudności / Tagi», en=«Pole state / Difficulty / Tags»
- [ ] Enum-значения в фильтрах: pl=«Statyczny / Wirujący», en=«Static / Spin»; аналогично Difficulty
- [ ] Auth: страница `/pl/login` — все лейблы на польском; `/en/login` — на английском
- [ ] Forgot password / reset password — форма отображает переводы под текущей локалью
- [ ] Ошибка верификации email — страница `/pl/verify-email?error=expired` показывает польский текст
- [ ] 404 страница (`/pl/unknown-path`) — «straciłeś momentum?» на польском
- [ ] Admin: `/pl/admin` при ADMIN-роли показывает польский заголовок дашборда

_Negative:_

- [ ] Переключение locale сохраняет путь: `/pl/catalog?poleType=STATIC` → `/en/catalog?poleType=STATIC` (query не теряется) _(фикс реализован + unit-тест; ждёт browser-верификации)_
- [ ] `/invalid-locale/catalog` — должен вернуть 404 или редирект на `/pl/catalog`
- [ ] Переключение locale на залогиненном пользователе не разлогинивает (сессия сохраняется)

**`Move.title_en` — отсутствует `@unique` constraint** (2026-05-03)

- `seed-move-detail.ts`, `seed-coach-notes.ts`, `seed-tags.ts` ищут moves через `findFirst({ where: { title_en } })` — без уникального индекса это ненадёжно при дублях
- Fix: добавить `@unique` к `title_en` в `schema.prisma` + новая миграция
- Приоритет: низкий — в dev-базе дублей не будет, но стоит закрыть до merge

**`poleTypes` — нет DB-дефолта несмотря на миграцию** (2026-05-03)

- Миграция добавляла `NOT NULL DEFAULT '{}'`, но Neon/PostgreSQL не сохраняет default для enum-массивов в `information_schema.columns`
- Workaround в `seed.ts`: явный `poleTypes: []` в create-цикле
- Если кто-то напишет новый seed без этого — получит тихий P2011
- Fix: создать дополнительную миграцию с `ALTER TABLE "Move" ALTER COLUMN "poleTypes" SET DEFAULT '{}'`; после проверки — убрать workaround

~~**i18n — orphan-ключи в messages**~~ ✅ Resolved (2026-05-05)

Все 5 orphan-ключей удалены из `en.json` и `pl.json`:

- `nav.admin`, `profile.noProgress`, `profile.noFavourites`, `profile.editAvatar`, `profile.inProgress`

**Контентные вопросы — подтвердить** (2026-05-03)

- `gripType_pl: 'Split grip'` у Chair Spin и Carousel Spin — оставлен на английском (все остальные переведены). Уточнить: это принятый польский термин или пропуск?
- `title_pl: 'Wejście na Słup'` для Basic Climb — в плане было `'Podstawowe Wspinanie'`. Другая семантика ("Getting on the Pole" vs "Basic Climb"). Подтвердить итоговый вариант.

**`next.config.ts` — паттерн `/settings(.*)` удалён как мёртвый** (2026-05-03)

- Оригинальный `Cache-Control: no-store` паттерн `/settings(.*)` не совпадал ни с одним реальным роутом (settings живёт на `/profile/settings`, покрыт правилом `/profile/(.*)`)
- Удалён при исправлении паттернов для i18n. Если появится отдельный роут `/settings`, добавить `/:locale([a-z]{2})/settings(.*)` обратно

~~**`getRelatedMovesAction` — `orderBy: { title: 'asc' }` сломан**~~ ✅ Resolved (Task 7, 2026-05-03)

- Реализация заменена на `select`-проекцию только нужных полей + ручная локализация; `orderBy` убран (related moves — небольшой лимит 4 элемента, порядок несущественен)

~~**`localizeMove`/`localizeTag` — хрупкие `as Parameters<typeof ...>[0]` касты**~~ ✅ Resolved — `RawMove.stepsData_*` типизированы `Prisma.JsonValue`, `category` — enum `Category`; кастов в `src/` не осталось.

## Database

~~**`PoleType` on existing moves**~~ ✅ Resolved (2026-04-25) — `prisma/seed-progress.ts`

- Seeded via `seed-progress.ts`: SPIN for all spin-category moves, STATIC for climbs/holds/combos/floorwork
- Run: `SEED_USER_EMAIL=<email> npx tsx prisma/seed-progress.ts`
- Script also seeds `UserProgress` (18 records) and `UserFavourite` (5 records) for the given user

~~**`prisma/schema.prisma` — `UserProgress` relations missing `onDelete: Cascade`**~~ ✅ Resolved

- Both `UserProgress.user` and `UserProgress.move` have `onDelete: Cascade` in schema.prisma

**`prisma/migrations/` — baseline uses `"public".` schema qualifier, subsequent migrations do not**

- Baseline migration (20240101000000) uses explicit `"public".` schema qualifier on all table/type names (Prisma introspection output)
- New migrations (e.g. add_user_favourite) omit the qualifier — they rely on PostgreSQL's default `search_path = public`
- Safe on Neon and standard PostgreSQL setups; could break if `search_path` is non-default
- No action needed unless the project moves to a non-default schema

## CI/CD

**Dependabot `open-pull-requests-limit` не задан** (2026-04-22)

- Дефолт GitHub: 5 открытых PR на ecosystem. Если накопится больше 5 ожидающих обновлений npm — Dependabot молча перестанет открывать новые PR без каких-либо уведомлений.
- Fix: добавить `open-pull-requests-limit: 10` в каждый ecosystem-блок `.github/dependabot.yml`.
- Приоритет: низкий — актуально только при большом количестве одновременных обновлений зависимостей.

## Profile

**`username` column — deferred feature** (2026-04-24)

- `prisma/schema.prisma` has `username String? @unique` and it is selected in `getProfileUserAction`
- No UI exists to set it; no signup/settings path writes it — every row has `username = NULL`
- Fix: build a username settings field or remove the column entirely before public launch
- Priority: low — harmless while all values are NULL, but confusing for future contributors

~~**`"Elite Member"` badge — hardcoded stub**~~ ✅ Resolved (2026-05-30) — duplicate, see "Profile — Elite Member badge stub" under Feature Gaps.

~~**App Redesign — Progress page + animations + layout**~~ ✅ Done (2026-04-30)

**Spec/Plan:** `docs/superpowers/plans/2026-04-30-progress-page.md`

**Progress page (Tasks 1–6):**

- `revalidatePath('/profile/progress')` added to `updateProgressAction` + `removeProgressAction`
- `ProgressCard` refactored to accept `onStatusChange` + `isPending` callbacks (no internal server calls)
- `WantToLearnRow` — compact horizontal row with status picker for Want to Learn tab
- `LearnedCard` — portrait achievement card (4:5 ratio, YouTube thumb fallback, naturalWidth guard)
- `ProgressTracker` — client component with 3-tab layout, `useOptimistic`, search, empty states, 7 unit tests
- Progress page RSC wired up; ProfileAside nav link unlocked

**framer-motion animations (post-plan):**

- `src/shared/lib/motion.ts` — shared `cardVariants` + `tabContentVariants` extracted (DRY)
- `ProgressTracker`: `AnimatePresence` + `motion.div layout="position"` on cards; `tabContentVariants` on tab panels; `pointerEvents: 'none'` on exit to prevent click-blocking; instant exit guard for last card
- `FavouriteMovesGallery`: same `AnimatePresence initial={false}` pattern; `useCallback` on `handleOpenRemoveDialog` to prevent new function per render during FLIP
- `MoveGrid`: `motion.div` entrance animation on each card
- `src/test-setup.ts`: framer-motion mock extended to strip `variants`, `layout`, `whileHover`, `whileTap`, `onAnimationStart`, `onAnimationComplete`
- `ProgressStatusPicker`: null-status pill comment restored

**Profile overview layout fixes (post-plan):**

- `getProfileOverviewAction`: removed `take` limit on `currentlyLearning` (was truncating list silently)
- `ProfileCurrentlyLearning`: `min-h-0 flex-col overflow-hidden` on root + `shrink-0` on header + `flex min-h-0 flex-1 overflow-y-auto` on list — scrollable within card without inflating grid row height
- `ProfileFavouritesPreview`: `flex-1` on root — fills right column height when grid row is stretched

**Sticky sidebar:**

- `PageShell`: `aside` gets `self-start sticky top-[60px] h-[calc(100vh-120px)] overflow-y-auto` — `self-start` prevents CSS grid stretch so sticky has room to scroll

## Mobile Design (feat/mobile-design — merged, 2026-05-19)

### ~~Full responsive redesign~~ ✅ Done (commits a5d9746, 3cddeab, 8b67f4b)

- Nav, catalog, profile, admin shell responsive pass
- Admin tables as cards on mobile; MoveModal as bottom sheet
- Catalog `CatalogFilters` `mode="trigger"`: search row flex-row layout (icon in flow, not absolute), filter button 42×42px
- Filter sheet: `createPortal` z-[61] > bottom nav z-50; sticky header (`sticky top-0 shrink-0`); scrollable body (`flex-1 overflow-y-auto`); fixed apply button (`shrink-0` footer, gradient bg, white text)
- `MoveCard`: `h-full flex-col` on Link + `flex-1` on card body → equal-height rows via CSS Grid `align-items: stretch`; works on both mobile (2-col) and desktop (auto-fill)
- `MoveGrid`: `motion.div className="h-full"` wrapper so framer-motion doesn't break height propagation
- i18n: `applyFilters`, `all`, `sheetTitle` added to `en.json` and `pl.json`

### ~~Auth layout mobile brand overlap~~ ✅ Done (2026-05-18)

- `src/app/[locale]/(auth)/layout.tsx`: mobile brand was `absolute top-10 left-8` — overlapped form when `justify-center` vertically centered tall forms
- Fix: brand moved to normal flow (`shrink-0 pt-10 pb-6 lg:hidden`); centering wrapper `flex flex-1 flex-col items-center justify-center py-8 lg:py-16` wraps `{children}`

### ~~Profile — navigation, hero, header~~ ✅ Done (2026-05-18, commits 28e0fb3 → 772907d)

- `ProfileMobileNav`: sticky pill-tab nav (`lg:hidden`, `top-14 sm:top-[60px]`), `aria-current`, gradient active state; `profileNavLabel` i18n key added
- `ProfileHero`: mobile vertical stack, desktop enhancements (second glow, dot-grid texture, `md:ring-2` avatar, `md:text-[60px]` name); name `capitalize`
- `Header`: removed mobile avatar circle (ProfileMobileNav covers profile access on mobile)
- `ProfileAside` + `ProfileMobileNav`: 4 entries (overview/progress/favourites/settings), aligned mobile + desktop; Settings re-added in round 4 (hero gear icon was unreachable from sub-pages)

### ~~Profile — Progress page mobile redesign~~ ✅ Done (2026-05-19, commits 6ac6c01, 6991faf)

- `ProgressCard`: 46×46 thumbnail + Play fallback; title+DiffBadge inline (`justify-between`); category italic below; bottom 3-button status strip (WANT_TO_LEARN / IN_PROGRESS / LEARNED) with 1px dividers and `rgba(220,184,255,0.06)` active bg
- `ProgressTracker`: mobile header (`sm:hidden`) = overline + h1; tab picker always visible — neutral active state (`bg-[#2a2a2a]`), no count badges; search desktop-only (`hidden sm:block`); all tabs use `ProgressCard` (removed `WantToLearnRow` conditional)

### ~~Profile — Favourites page mobile redesign~~ ✅ Done (2026-05-19, commit 528be76)

- `FavouriteMovesGallery`: mobile header (accent line + count overline + h1 + subtitle); mobile search with `bg-surface-container` container; breadcrumb/desktop-header/sort wrapped in `hidden sm:*`
- `FavouriteCard`: `aspect-[16/9] sm:aspect-[4/5]`; mobile body = compact (title + DiffBadge + category); desktop body = full (description, addedDate); difficulty chip hidden on mobile (moves to card body)

### Pending

- [ ] `username` always NULL — no UI to set it
- [x] ~~Elite Member badge — hardcoded stub~~ ✅ removed (Day Streak branch, 2026-05-30)
- [x] ~~Playwright e2e tests~~ ✅ auth smoke set (2026-12-01), see «E2e / browser tests» under Post-Features Security Hardening
- [ ] `buildTagConditions` cross-locale OR — latent risk (no current data triggers it): if two distinct tags ever share `name_pl` of one and `name_en` of another, the filter will silently merge them. Long-term fix: resolve URL-tag → id server-side instead of OR-fallback.

~~**Profile Overview — mobile polish**~~ ✅ Done (2026-05-28, commit 9777924)

- `ProfileOverview`: bento grid 2-col from `md` (768px) instead of `lg`
- `ProfileFavouritesPreview`: `grid-cols-2` on mobile, `grid-cols-3` from `sm`

~~**Profile Settings — mobile pass**~~ ✅ Done (2026-05-28, commit 0fc717b)

- Accent line (`sm:hidden`) before heading, matching ProgressTracker/FavouriteMovesGallery pattern
- `h1`: `text-[28px]` + `text-on-surface` on mobile, `sm:text-primary` on desktop
- Action buttons: `w-full` on mobile, `lg:w-auto` on desktop

~~**Profile: 2-col tablet layout**~~ ✅ Done (2026-05-28, commit 9777924)

~~**Tech Debt — admin + mobile**~~ ✅ All resolved (2026-05-28, commits dbb43c9, 238cbd5, c696afa)

~~**`admin/page.tsx` — always-fresh name/image**~~ ✅ Fixed (238cbd5)

- `admin/page.tsx` now reads `firstName`/`lastName`/`image` from DB directly — shows updated profile immediately after settings save
- `SettingsForm` calls `update({ name })` after save — JWT synced for client-side `useSession()` consumers

~~**`Header` + `MobileBottomNav` — redundant DB calls for role**~~ ✅ Fixed (c696afa)

- Both now read `role` from `session.user.role` (already in JWT via auth.config.ts) — eliminates 2 DB queries per main-layout page load

~~**`AdminShell` — `isMobile` JS detection causes CLS**~~ ✅ Fixed (dbb43c9)

- Replaced with CSS-only (`hidden lg:flex` / `flex lg:hidden`); `paddingBottom` via Tailwind `pb-[calc(56px+env(safe-area-inset-bottom,0px))] lg:pb-0`

~~**`AdminUserMenu` — ghost AlertDialog portal on breakpoint resize**~~ ✅ Fixed (c696afa)

- `useEffect` closes `confirmOpen` on `matchMedia('(min-width: 1024px)')` change — Radix portal can't stay open after CSS-hidden instance transitions away

~~**`AdminUserMenu` — missing `type="button"`, `collapsed` required**~~ ✅ Fixed (dbb43c9)

---

## Code Review Fixes (feat/mobile-design, 2026-05-28)

### Round 1 (commit 7b7ba66)

~~**`AdminShell` mobile bottom nav — missing `type="button"`**~~ ✅

~~**`ProgressStatusPicker` — `flex-2` invalid Tailwind class**~~ ✅ → `flex-[2]` then → `flex-1` (see round 2)

~~**`catalog/actions.ts` — old Polish-locale tag bookmarks silently return 0 results**~~ ✅

- `buildTagConditions` now uses `OR [name_en, name_pl]` for backward-compat

### Round 2 (commit c696afa)

~~**`AdminUserMenu` — ghost AlertDialog on breakpoint resize**~~ ✅ (see tech debt above)

~~**`Header` + `MobileBottomNav` — redundant DB queries for role**~~ ✅ (see tech debt above)

~~**`MoveFavouriteButton` — toggle race: closed-over `isFavourited` prop**~~ ✅

- Toggle now branches on `optimisticFav` — fixes double-add/remove on rapid taps

~~**`MoveCard` — local `extractVideoId` misses `embed/` URLs**~~ ✅

- Replaced with shared `extractVideoId` from `features/moves/lib/youtube.ts`

~~**`ProgressStatusPicker` — pill flash on first render**~~ ✅

- `useEffect` → `useLayoutEffect` for pill sync (no first-paint jump)

~~**`ProgressStatusPicker` — `flex-[2]` breaks WantToLearnRow pill geometry**~~ ✅

- All buttons now `flex-1` (equal width)

### Round 3 (commit 1a5b4b6)

~~**4× duplicate `isMobile` resize listeners**~~ ✅

- Extracted `src/shared/hooks/useIsMobile.ts` (matchMedia-based, lazy init, no debounce)
- Replaced ad-hoc `useState+useEffect` in `AdminMoves`, `AdminUsers`, `AdminTags`, `MoveModal`

~~**`AdminShell` safe-area `calc()` — missing whitespace**~~ ✅

- Missing whitespace inside `calc(56px+env(safe-area-inset-bottom,0px))`; Tailwind v4 requires literal `_+_` (underscore-plus-underscore) in arbitrary values to represent a space. Real fix in `AdminShell.tsx` uses the underscore form.

~~**`CatalogFilters` mobile sheet — no Escape key handler**~~ ✅

- `useEffect` closes sheet on `Escape`; cleanup removes listener

~~**`CatalogFilters` `toggleTag` — OR-fallback missing for tag display**~~ ✅

- `active` check: `selectedTags.includes(tag.nameEn) || selectedTags.includes(tag.name)` — consistent with backend `buildTagConditions`

~~**`SettingsForm` — `update()` called before password validation**~~ ✅

- `await update({ name: newName })` moved to after password action succeeds

~~**`SettingsForm` — `watch()` incompatible with React Compiler**~~ ✅

- `profileForm.watch('firstName')` → `useWatch({ control, name: 'firstName' })`

~~**`admin/page.tsx` — `image: true` in DB select**~~ ✅

- Removed `image` from `findUnique` select; reads from `session.user.image` instead

### Round 4 — full-branch review (commit f052a66, 2026-05-29)

10 findings from a 3-angle / 1-verifier review pass over `main...HEAD`.

~~**`auth.config.ts` — Facebook `profile.picture` not unwrapped in JWT callback**~~ ✅

- Facebook returns `picture: { data: { url } }`; previous code stored the raw object as `token.picture`, which then crashed `next/image` in Header on any FB-authenticated session.
- Fix: same unwrap logic as `signIn` callback in `auth.ts` — checks if string vs nested-object shape.

~~**`MovePlayer` — `MoveSpecs` hidden on mobile (`hidden sm:block`)**~~ ✅

- Mobile users lost visibility of PoleType (key decision info: does my pole support this move?), gripType, entry, duration.
- Fix: removed the wrapper; `MoveSpecs` already responsive (`grid-cols-2 md:grid-cols-4`).
- Also tightened `MoveSpecs` spacing for mobile: `p-3 sm:p-6`, `text-sm sm:text-lg` for values, `gap-2.5 sm:gap-4` grid.

~~**`ProgressCard` + `FavouriteMovesGallery` — raw enum `category` rendered without `te()`**~~ ✅

- Both showed `'SPINS'`/`'CLIMBS'` etc instead of localized labels (`'Spiny'`/`'Wspinaczki'`).
- Fix: wrap in `te(\`category.${category}\`)`— keys already exist in`en.json`+`pl.json`.

~~**`Header` — stale role from JWT (7-day window)**~~ ✅

- Role was read from `session.user.role` (cached in JWT); admin demotion stayed invisible to UI until token expiry or re-login.
- Fix: per-request `prisma.user.findUnique({ select: { role: true } })` for authenticated users. Single indexed query; image still from session (synced via `session.update({ picture })` from `AvatarUpload`).
- Trade-off accepted vs round 2 optimization (DB-free header) — security-UI correctness wins.

~~**`ProfileAside` + `ProfileMobileNav` — Settings unreachable from sub-pages**~~ ✅

- The hero gear icon was the only entry, but `ProfileHero` renders only on `/profile` (overview), not on sub-pages.
- Fix: added 4th `settings` entry to both navs (uses existing `profile.settings` i18n key + `Settings` lucide icon).

~~**`useIsMobile` — SSR hydration mismatch + lint warning**~~ ✅

- Lazy init `typeof window !== 'undefined' && window.innerWidth < bp` gave `false` on server but `true` on mobile clients → React hydration warnings for admin table-vs-card branch.
- Also `setState` directly inside `useEffect` tripped `react-hooks/set-state-in-effect`.
- Fix: rewrote with `useSyncExternalStore` — tolerates SSR=`false` / client=`true` without warning, and idiomatic for matchMedia subscription.

~~**`ProgressStatusPicker` + `MoveTabs` — pill/indicator stale on viewport resize**~~ ✅

- Pill/underline measurement (`offsetLeft`/`offsetWidth`) ran only on `active` change; viewport rotation or breakpoint cross left geometry misaligned.
- Fix: `ResizeObserver` on container in both components; jsdom stub added to `test-setup.ts`.

~~**`AvatarUpload` — 32×32 hit target below iOS HIG / WCAG AAA**~~ ✅

- Camera icon button was `h-8 w-8` (32×32), positioned partially over avatar edge; first-time users had no visible CTA.
- Fix: `h-11 w-11 sm:h-8 sm:w-8` (44×44 on mobile, 32×32 desktop). Icon scales `h-5 sm:h-4`. `aria-label` already present.

~~**`MoveTabs` — phantom scrollbar from undefined `scrollbar-none`**~~ ✅

- Used `overflow-x-auto` + `scrollbar-none`, but the latter was never defined as a utility — browser scrollbar showed up.
- Fix: removed `overflow-x-auto` (3 tabs always fit). Added real `@utility scrollbar-none` in `globals.css` (Firefox + WebKit) for `ProfileMobileNav` which has 4 entries and may need horizontal scroll.
- Also resized `MoveTabs` for mobile: `text-sm sm:text-lg`, `gap-5 sm:gap-8`, `pb-3 sm:pb-4`, `mb-6 sm:mb-8`.

~~**`globals.css` — Turbopack CSS parse error from docs/todos.md being scanned by Tailwind**~~ ✅

- Tailwind v4 scans all source files including markdown. An example arbitrary-value class with a literal ellipsis placeholder inside `env()` was being picked up — Tailwind generated an invalid CSS rule, `yarn build` warned, `next dev --turbo` failed hard.
- Attempted fix: `@source not "../../docs/**/*";` directive at top of `globals.css`. Works for `npm run build` but **Turbopack dev does not honor this directive in Tailwind v4.2.2**.
- Real fix: rewrite the docs prose so it does not contain the literal Tailwind class token. Avoid showing broken `[...]` examples inside docs; describe in prose instead.

### Round 5 — mobile move detail polish (commit 5971582, 2026-05-29)

~~**`MovePlayer` — mobile page header not sticky**~~ ✅

- Mobile header (back arrow · title · favourite) scrolled out of view, losing the navigation surface.
- Fix: `sticky top-14 z-40` (below global Header `h-14`); `-mx-4 px-4` extends bg to viewport edges (parent has `px-4`); `bg-surface/80 backdrop-blur-md` + subtle `border-b` for separation. Matches `ProfileMobileNav` visual pattern.

---

## Profile Completeness branch (worktree-feat+profile-completeness, 2026-05-30)

Day Streak feature + Header fix. 628 tests, typecheck/lint/build clean. Not yet merged.

~~**Header dropdown shows stale initials/name after profile edit**~~ ✅ Fixed (commit 58d8218)

- `Header` read name/image from the JWT session, but `update({ name })` in `SettingsForm` updates the JWT only AFTER `updateProfileAction`'s `revalidatePath('/', 'layout')` has already re-rendered the layout with the old token → stale dropdown (overview was fine — it reads from DB).
- Fix: `Header` reads `firstName`/`lastName`/`image` from the same `findUnique` already used for `role` (no extra query). Header is now fresh immediately after the DB write + revalidate, independent of JWT timing. `Header.test.tsx` updated + regression test ("name from DB, not stale session").

**Full-branch code review (high effort, 2026-05-30) — outcomes:**

- #1 OAuth provider field changes not reflected in header → **accepted** (DB is source of truth; in-app edits win — intended).
- #2 deleted/blocked user keeps mid-session access → **backlog** (see "Session revocation" under Security Hardening).
- #3 client-trusted streak day boundary → **backlog** (see "Day Streak — client-trusted day boundary" under Security Hardening).
- #4 `bestStreak` subtitle shown at personal best → **fixed** (commit c9484b9): gated on `longestStreak > currentStreak`, +1 test.
- #5 stat card shows `0` for new users → **accepted** (honest value, consistent with other cards).
- #6 Header fix is a per-component bandaid; JWT/`useSession` stays stale → **accepted after verification**: grepped all `useSession()` consumers — none read `session.user.name`/`image` (SettingsForm/AvatarUpload use only `update`; StreakPing/SessionGuard only `status`; UserMenu reads name/image from a prop fed by Header→DB; admin reads from DB objects). The fresh-on-server/stale-on-client split has no actual victim, so no fix needed.
- #7 + #8 StreakPing placement + no daily ping guard → **backlog** (see "StreakPing — daily client-side ping guard" below).
- #9 `fullName()` / `DATE_RE` dedup → **deferred** (not touching now; low drift risk).
- #10 StreakPing re-registers `visibilitychange` listener per nav; `computeNewStreak` null branch duplicates reset path → **backlog** (folded into the StreakPing optimization task below).

### StreakPing — daily client-side ping guard + listener cleanup (2026-05-30)

- Not blocking and negligible perf impact on a low-traffic app — deferred by decision.
- `StreakPing` (`src/features/profile/components/StreakPing.tsx`) fires `recordStreakActivityAction` (→ `auth()` + `prisma.user.findUnique`) on every mount, every client navigation (pathname dep), and every `visibilitychange→visible`, even though the streak changes at most once/day. Compounds with `SessionProvider refetchOnWindowFocus` (double server chatter on tab focus).
- Fix (later): add a `localStorage` flag `streak-pinged:YYYY-MM-DD`; after the first successful ping of the day, skip all subsequent pings until midnight. This also neutralizes the #7 altitude concern (it stops firing app-wide on every interaction).
- While editing the file (#10): split the effect into `[status, pathname]` (calls ping) and `[status]` (owns the `visibilitychange` listener) so the listener isn't torn down/re-added on every navigation.
