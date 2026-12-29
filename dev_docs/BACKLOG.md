# Anandhi Stores — Backlog (single live to-do list)

**Last updated:** 2026-12-29 (Claude review)

This is the **one place** for open work. Reviews (`history/review.md`) and work entries (`history/worklog.md`) are history; anything still open from them belongs here.

**How to use**
- Add new items under the right section with a short ID, file path and source.
- When an item is done: tick it `[x]`, add the date, and log the change in `history/worklog.md`.
- Owner decisions (cash/QR only, phone + PIN, no SMS OTP, no paid services) are in `PROJECT_CONTEXT.md` and take priority over any suggestion here.

**Priority:** P0 = before real customers or real data · P1 = before a wider pilot · P2 = improvement / scale · Deferred = owner has put it off on purpose.

**Status of planned features:** all build-guide phases P0–P29 are done (see `guides/BUILD_GUIDE.md`). New features should be added there as P30+ and tracked here.

---

## 0. Go-live plan (owner decision 2026-12-29)

**Budget:** ₹500–700 per month for Firebase after go-live. **Expected load:** 10–15 orders/day at launch, growing to 100–400/day within about a year.
**Estimated Firebase cost:** ₹0 now · ₹0–50/month at 10–15 orders/day · about ₹100–400/month at 100–400 orders/day. These are estimates; re-check at firebase.google.com/pricing before upgrading.

### Stage A — Now (development, free Spark plan, ₹0)
- [x] Keep Firestore rules open and use the three test profiles (admin, agent, customer). Owner decision.
- [ ] Do not deploy `functions/` — Cloud Functions need the paid Blaze plan. The three demo profiles already skip the functions for PIN reset, agent create and phone change.
- [ ] Watch Firebase Console → Usage once a week (free limit: 50,000 reads and 20,000 writes per day).
- [ ] Keep product/offer photos small and stored in Firestore (max 1 MB per document). No Firebase Storage bucket.
- [ ] **App builds (₹0):** use the Expo EAS free plan (about 15 Android builds/month, check expo.dev/pricing) for occasional APKs. For unlimited free builds, set up a local build on this laptop (Android Studio, or `eas build --local` inside WSL) or a GitHub Actions workflow. Day-to-day testing uses Expo Go and needs no build.

### Stage B — Before the first real customer (must be done in this order)
- [ ] **GO-1 Lock the database first.** Replace open `firestore.rules` with the fail-closed `firestore.production.rules` and test it in the emulator (BACKLOG SEC-1, SEC-4, TEST-2). Open rules on a paid plan mean anyone could run up the bill.
- [ ] **GO-2 Switch the Firebase project to the Blaze plan** (add a card in Firebase Console → Usage and billing).
- [ ] **GO-3 Set a budget alert at ₹500** in Google Cloud Console → Billing → Budgets & alerts (alerts at 50%, 90%, 100%). Note: this only emails a warning; it does not stop charges.
- [ ] **GO-4 Deploy `functions/`** and give the admin account the `admin: true` claim (BACKLOG OPS-1, OPS-2).
- [ ] **GO-5 Turn on Email/Password sign-in** in Firebase Console → Authentication (free) so real customers can register (BACKLOG OPS-4).
- [ ] **GO-6 Hide developer screens and demo logins** in the release build (BACKLOG SEC-5).
- [ ] **GO-7 Run one full test** with all three roles on a real phone: sign up → approve → order → deliver → can return → reports (BACKLOG TEST-4, TEST-5).
- [ ] **GO-8 Take a backup** of the Firestore data before opening to customers (BACKLOG OPS-6).

### Stage C — After go-live
- [ ] Check the Firebase bill and Usage tab every month for the first 3 months.
- [ ] At about 100 orders/day: add "load more" paging (BACKLOG PERF-2) and re-check the monthly cost against the ₹700 budget.
- [ ] Optional one-time costs: Google Play developer account (about ₹2,100, once) to publish on the Play Store; Apple developer account (about ₹8,500/year) only if iPhone users need it.

---

## 1. Security and trusted backend (P0)

- [ ] **SEC-1 Lock down Firestore rules.** `firestore.rules` still has `allow read, write: if true` on users, orders, counters, account_help and others (lines ~59–158). `firestore.production.rules` is fail-closed but not deployed. *Source: release checklist, Codex, Codexpro.* Owner kept rules open for development — do this before real data.
- [ ] **SEC-2 Move order writes to Cloud Functions.** Order creation, assignment, status changes, payment confirmation, can ledger and stats are written from the app (`mobile/services/orders.ts`). `functions/index.js` currently has only PIN, agent, phone and push functions. *Source: Codex P0.*
- [ ] **SEC-3 Calculate checkout totals on the server.** *Partly done 2026-12-29:* `createOrder` in `mobile/services/orders.ts` now re-reads every item and the store settings inside the order transaction, rebuilds the line prices and rejects the order if the total changed. It still runs in the app, so moving it to a Cloud Function (with SEC-2) remains for go-live.
- [ ] **SEC-4 Move PIN check to the server.** PIN is verified in the app against profile data, which is why user reads must stay open. Keep the phone + PIN experience, but verify it in a function and stop storing the PIN hash where clients can read it. *Source: release checklist, Codex.*
- [ ] **SEC-5 Hide developer routes in production builds.** `mobile/app/_layout.tsx` (~line 66) lets `/dev/*` through for logged-out users; `mobile/app/dev/ui.tsx` and `dev/logs.tsx` ship in builds. Gate with `__DEV__` and remove demo credentials from preview/production APKs. *Source: Codex P0; confirmed 2026-12-29.*
- [ ] **SEC-6 Redact and cap stored logs** (`mobile/utils/logger.ts`): no phone, address, PIN or token in persisted logs. *Source: Codex.*
- [x] **SEC-7 Stop sending UPI details to an outside QR website.** Done 2026-12-29: admin and agent screens already show the admin-uploaded QR image; the unused `getQRCodeImageUrl` (api.qrserver.com) helper was removed from `mobile/services/qr.ts`.

## 2. Deployment and environment (P0)

- [ ] **OPS-1 Install and deploy `functions/`** to Firebase. *Source: release checklist.*
- [ ] **OPS-2 Give the admin account the `admin: true` claim** with `functions/scripts/set-admin-claim.js`, then sign out and back in. *Source: release checklist.*
- [ ] **OPS-3 Deploy Firestore indexes** and record the evidence. *Source: Codexpro.*
- [ ] **OPS-4 Choose and enable the Firebase Auth sign-in provider** (Email/Password is currently disabled → `auth/operation-not-allowed`). *Source: Codex.*
- [ ] **OPS-5 Make the Firebase project explicit.** Remove the hard-coded fallback config in `mobile/config/firebase.ts`; fail if config is missing. Create a separate production project when going live. *Source: Codex.*
- [ ] **OPS-6 Backup and restore procedure** — write it down and test it once. *Source: Codexpro.*
- [ ] **OPS-7 Clean up duplicate profiles and old PIN fields** before importing real customers. *Source: Codex, Codexpro.*

## 3. Testing (P0/P1 — device testing deferred by owner)

- [ ] **TEST-0 Run the tests after the 2026-12-29 bug fixes** (needs Node.js): `npm test` and `npm run test:actions:update` in `mobile/`, then try a checkout, admin Store Settings → Support Phone, and the agent QR screen on a phone.
- [ ] **TEST-1 Device UI checks:** 631 rows in `Testing/*/cases.json` are still `pending`; `npm run test:prebuild` fails until they are filled. See `testing/TESTING.md`.
- [ ] **TEST-2 Firestore rules emulator tests:** anonymous and cross-role access must be denied. See `archive/PERMISSIONS_TEST.md` for the old matrix.
- [ ] **TEST-3 Cloud Function tests:** claims, PIN reset, agent create, order transitions, duplicate taps.
- [ ] **TEST-4 End-to-end run after deployment:** register → approve → login → order → assign → pack → deliver → can recovery → totals on all three roles.
- [ ] **TEST-5 Push notifications on a real phone** (app open, background and closed).
- [ ] **TEST-6 Extend Maestro flows** beyond the 3 login/home smoke flows in `Testing/Native/`.
- [ ] **TEST-7 Load test** for the target 30–500 orders/day and 2–3 agents; measure Firestore reads/writes and cost. *Source: Codex.*

## 4. Product features

### Open (P1)
- [ ] **FEAT-1 Agent earnings and payout tracker.** `mobile/app/agent/dashboard.tsx` shows cash collected and runs, but not fees earned or payouts. *Source: Codexpro "G-MONEY unmet".*
- [ ] **FEAT-2 Cash handover sign-off.** Record when an agent hands cash to admin, and have admin confirm it. Today there is only a notice. *Source: Codexpro.*
- [ ] **FEAT-3 Lost, damaged and deposit records for water cans.** *Source: Codexpro.*
- [ ] **FEAT-4 Failed delivery and retry** status (customer not home, wrong address). *Source: Codexpro.*
- [ ] **FEAT-5 Receipts** (shareable order receipt for customer, e.g. via WhatsApp). *Source: Codexpro.*

### Deferred by owner
- [ ] **FEAT-6 Delivery areas and slot limits per day.**
- [ ] **FEAT-7 Item substitution and partial orders.**
- [ ] **FEAT-8 Tamil language.** No translation setup exists yet (no i18n library in `mobile/`).
- [ ] **FEAT-9 SMS OTP** — only if the owner accepts per-SMS charges.
- [ ] **FEAT-10 Push when all apps are closed** needs the optional server worker; kept off to avoid billing.

## 5. Scale and performance (P2)

- [ ] **PERF-1 Keep product/offer images small inside Firestore.** `mobile/app/admin/inventory.tsx`, `admin/offers.tsx` and `services/photos.ts` save base64 images inside Firestore documents. This is the right choice on the free plan (a new Firebase Storage bucket needs Blaze). Make sure each photo is compressed well under the 1 MB document limit; revisit Storage only if the catalogue grows large after go-live.
- [ ] **PERF-2 Add "load more" paging** for customer history, admin orders, recovery history and profiles. Lists stop at ~200 orders / 500 recovery jobs. *Source: release checklist.*
- [ ] **PERF-3 Reduce duplicate listeners** on admin screens (layout + alerts both listen to orders). *Source: Codex.*

## 6. Code quality and bugs (P1/P2)

- [ ] **CODE-1 Split very large screens:** `mobile/app/(customer)/index.tsx` (~2,360 lines), `mobile/app/admin/alerts.tsx` (~2,400), `mobile/app/agent/dashboard.tsx` (~1,660), `agent/delivery/[id].tsx`. *Source: Codex.*
- [ ] **CODE-2 Turn on TypeScript strict mode step by step** (`mobile/tsconfig.json` has `"strict": false`).
- [x] **CODE-3 Notification bell time and repeat banner.** Done 2026-12-29: the drawer date now uses India time; the unused phone-time `isToday` check was removed (the bell intentionally lists all recent notices); the new-notice banner no longer re-triggers for the same notice (`mobile/components/ui/NotificationBell.tsx`).
- [x] **CODE-4 Support phone comes from Store Settings.** Done 2026-12-29: admin edits it in Store Settings → Customer Support; customer Home, Account and sign-in help read it through `mobile/hooks/useSupportPhone.ts` (falls back to the default number).
- [ ] **CODE-5 Show listener errors with a retry button** instead of blank lists or endless spinners (`mobile/hooks/useOrder.ts`, `useAuthUser.ts`, admin layout). *Source: Codex — re-check, partly addressed by Codexpro.*
- [ ] **CODE-6 Add lint/format and a CI pipeline** (typecheck, `npm test`, rules emulator, secret scan). *Source: Codex.*
- [x] **CODE-9 Trust-blue rebrand and design clean-up.** Done 2026-12-29 (not yet seen on a phone): new colour roles, text scale, touch size, motion and Ionicons in `mobile/theme/index.ts`; shared components, tab bars and all customer, admin, agent, tracking and sign-in screens moved to theme tokens; admin tab-swipe no longer steals swipes from lists/sliders; cart bar hide animation and header overlap fixed. See `design/THEME_GUIDE.md`.
- [x] **CODE-10 Remove all emojis.** Done 2026-12-29: admin Dashboard and Profiles icons are Ionicons; emojis also removed from toasts, alert buttons, the agent greeting, the signup notification title and promo banners (`utils/bannerPalette.ts` now has an Ionicons `icon`; default banner gradient is brand blue).
- [ ] **CODE-11 Visual check on a real phone** after the rebrand: narrow screens (~320–360 wide) for product grid price + ADD button, inventory add-product modal footer, WhatsApp/Call pair on Home, QR modal height on short phones. Also replace the green app icon/splash artwork if it is green (only the background colour was changed in `mobile/app.json`).
- [ ] **CODE-7 Accessibility pass:** labels on icon buttons, contrast, touch target size, larger text. *Source: Codex.*
- [ ] **CODE-8 Small clean-ups:** `aquarush-mobile` package name, old admin-login comment in `mobile/app/auth/login.tsx`, unused styles. *Source: Codexpro.*

## 7. Documentation

- [x] **DOC-1 Reorganise `dev_docs/` into folders and create this backlog.** Done 2026-12-29.
- [x] **DOC-2 Remove old `mobile/AUDIT.md` and `mobile/PROJECT_CONTEXT.md`.** Already gone; the old audit lives in `archive/AUDIT-2026-09-30.md`. Checked 2026-12-29.
- [ ] **DOC-3 Refresh the data model section** of `PROJECT_CONTEXT.md` against `mobile/types/index.ts` (the type file claims to match it "exactly").
