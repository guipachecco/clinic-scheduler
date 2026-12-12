# Cadastro sozinho com 1º mês por R$ 5 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A business owner signs up alone at `/comecar`, pays R$ 5 by Pix to the Zemana Asaas account, gets her clinic and panel, and from month 2 is billed monthly by an Asaas subscription (Pix by default, card optional); late payers get a read-only panel.

**Architecture:** A `signup_drafts` row holds the form until the R$ 5 Pix is paid. Confirming it (from the waiting screen's polling or the Asaas webhook; idempotent, row-locked) creates clinic + owner + `zemana_subscriptions` in one transaction, then creates the Asaas subscription outside it (retried). A new webhook route feeds subscription payments into `zemana_subscriptions`; a pure `billingStage()` decides banner and read-only, enforced by `requireWritable()` in the panel's Server Actions.

**Tech Stack:** Next 16 App Router (read `node_modules/next/dist/docs/` before writing route/page code), Drizzle + PostgreSQL roles/RLS, Better Auth, Vitest (unit + integration on local docker Postgres), Playwright e2e, Luxon (`America/Sao_Paulo`).

**Spec:** `docs/superpowers/specs/2026-12-12-cadastro-asaas-design.md`

## Global Constraints

- All UI text in Portuguese, plain words; no "grátis" left on the landing.
- Prices from `src/app/landing/pricing.ts` only; landing and signup show `regularCents` (R$ 44,90 / 69,90 / 149,90). Subscription value = price valid on its first due date.
- First month: R$ 5,00 (`500` cents), Pix, due in 24 h; draft expires in 24 h. Once per CPF/CNPJ.
- Full CPF/CNPJ never stored by Zemana: HMAC-SHA256 with `ZEMANA_BILLING_SECRET` + last 4 digits only. Never logged; logs carry ids and Asaas error codes only.
- Card data never touches Zemana servers.
- Clinics without a `zemana_subscriptions` row never block. Root is never blocked. Public booking never reads billing.
- Stages: 0–2 days late (incl. due day) → "vence hoje / venceu" banner; 3–6 days late → fixed top bar; ≥7 days late → read-only; cancelled → read-only after `paid_through`.
- Still allowed while read-only: approve/refuse booking request, confirm deposit, cancel/reschedule appointment, mark attended/no-show, the Assinatura tab and paying.
- Env vars (optional, all-or-nothing, same pattern as `ASAAS_WEBHOOK_TOKEN` in `src/lib/env.ts`): `ZEMANA_ASAAS_API_KEY`, `ZEMANA_ASAAS_WEBHOOK_TOKEN` (≥32 chars), `ZEMANA_BILLING_SECRET` (≥32 chars). Without them `/comecar` shows "cadastro indisponível, fale com a gente" and the webhook answers 503.
- Migration is `0054`; production migration runs before merge (Guilherme's rule). No commit, push or merge without asking him.
- Owner password reset by e-mail: `admin` role only, never `root`.
- No e-mail or other personal data in URLs.

## Review Focus

1. Pix paid after the draft expired → the account must still be created (money was taken); expiry only stops showing the QR.
2. Two confirmations at once (polling tab + webhook) → exactly one clinic and one owner (row lock on the draft).
3. E-mail or slug taken between form and payment → slug gets a numeric suffix; e-mail taken → refund the R$ 5 (`refundPayment`), draft `refunded`, screen says so. Never a paid draft with no outcome.
4. Webhook delivered twice or out of order (OVERDUE after RECEIVED for the same payment) → `getPayment` is the truth; a paid payment is never undone by a late OVERDUE.
5. Asaas down when creating the subscription → account exists, `asaas_subscription_id` null, retried on panel open, on next webhook and by the daily cron; never two subscriptions for one clinic.

---

### Task 1: Billing rules (pure)

**Files:**

- Create: `src/modules/billing/rules.ts`, `src/modules/billing/rules.test.ts`
- Modify: `src/app/landing/pricing.ts` (export a `planCents(plan)` returning `{ launchCents, regularCents }`; no duplicated numbers)

**Interfaces:**

- Produces:
  - `FIRST_MONTH_CENTS = 500`, `DRAFT_TTL_HOURS = 24`, `LATE_BANNER_DAYS = 3`, `READ_ONLY_DAYS = 7`
  - `planPriceCents(plan: PlanId, dueDate: string /* yyyy-mm-dd */): number` — launch price if `dueDate` is before `LAUNCH_ENDS_AT` in São Paulo, else regular.
  - `addOneMonth(date: string): string` — Luxon `plus({ months: 1 })`.
  - `type BillingRow = { status: "active" | "overdue" | "cancelled"; paidThrough: string | null; overdueSince: string | null; nextDueDate: string | null }`
  - `type BillingStage = "ok" | "due" | "late" | "read_only"`
  - `billingStage(row: BillingRow | null, today: string): BillingStage`
  - `slugFromName(name: string): string` — lowercase, accents removed, `[a-z0-9-]`, fits `SLUG_PATTERN` (`src/modules/clinics/fields.ts`).
  - `withSuffix(slug: string, n: number): string` → `"${slug}-${n}"`, trimmed to fit the max length.

- [ ] **Step 1: Write the failing tests** in `rules.test.ts`:
  - `planPriceCents("virgula", "2026-12-31") === 2990`; `planPriceCents("virgula", "2027-01-01") === 4490`; `planPriceCents("ponto-final", "2027-01-12") === 14990`.
  - `addOneMonth("2027-01-31") === "2027-02-28"`; `addOneMonth("2026-12-12") === "2027-01-12"`.
  - `billingStage(null, "2027-01-20") === "ok"`.
  - active, `nextDueDate "2027-01-12"`: today `"2027-01-11"` → `"ok"`; today `"2027-01-12"` → `"due"`.
  - overdue, `overdueSince "2027-01-12"`: `"2027-01-14"` → `"due"`; `"2027-01-15"` → `"late"`; `"2027-01-18"` → `"late"`; `"2027-01-19"` → `"read_only"`.
  - cancelled, `paidThrough "2027-02-12"`: `"2027-02-12"` → `"ok"`; `"2027-02-13"` → `"read_only"`.
  - `slugFromName("Studio Ângela Nails!") === "studio-angela-nails"`; `withSuffix("studio", 2) === "studio-2"`.
- [ ] **Step 2: Run** `npx pnpm@10.28.0 vitest run src/modules/billing/rules.test.ts` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `rules.ts` and `planCents`.
- [ ] **Step 4: Run** the same command and `npx pnpm@10.28.0 vitest run src/app/landing` — Expected: PASS.
- [ ] **Step 5: Commit** — only after Guilherme approves committing on this branch (standing rule).

### Task 2: Schema, migration 0054, env, reserved slug

**Files:**

- Create: `src/db/schema/billing.ts`; generated `drizzle/0054_*.sql` + meta; `tests/integration/billing-db.test.ts`
- Modify: `src/db/schema/index.ts`, `src/lib/env.ts` (+ `src/lib/env.test.ts`), `src/modules/clinics/fields.ts` (`"comecar"` in `RESERVED_SLUGS`)

**Interfaces:**

- Produces tables:
  - `signup_drafts`: `id uuid pk`, `business_name`, `business_type` (existing `businessType` enum), `whatsapp_phone`, `slug`, `owner_name`, `email`, `password_hash`, `plan text check in ('virgula','ponto','ponto-final')`, `cpf_cnpj_hash`, `cpf_cnpj_last4`, `asaas_customer_id`, `asaas_payment_id unique`, `status` enum `signup_draft_status ('pending','paid','done','refunded','expired')`, `clinic_id uuid null fk clinics`, `expires_at`, `created_at`, `updated_at`.
  - `zemana_subscriptions`: `clinic_id uuid pk fk clinics restrict`, `plan`, `billing_type text check in ('PIX','CREDIT_CARD') default 'PIX'`, `asaas_customer_id not null`, `asaas_subscription_id unique null`, `status` enum `zemana_subscription_status ('active','overdue','cancelled')`, `next_due_date date`, `paid_through date`, `overdue_since date`, `cpf_cnpj_hash not null unique`, timestamps.
  - Partial unique index `signup_drafts(cpf_cnpj_hash) where status in ('paid','done')`.
- Hand-written SQL in the migration (pattern of 0053): RLS on both; `app_platform` full access, policy `true`; `app_panel` SELECT on `zemana_subscriptions` only for its own clinic (use the same clinic setting `inClinic` sets — see `src/db/client.ts`); no `app_panel` grant on `signup_drafts`.
- Env: the three vars optional; if any is set all three must be; the two secrets ≥32 chars; `ASAAS_BASE_URL` required in production when they are set.

- [ ] **Step 1: Write the failing tests:** in `env.test.ts`, only one of the three set → error; short secret → error. In `billing-db.test.ts`: panel in clinic A cannot read clinic B's `zemana_subscriptions` row; panel selecting `signup_drafts` → 42501; two `paid` drafts with the same hash → unique violation; `RESERVED_SLUGS.has("comecar")`.
- [ ] **Step 2: Run** `npx pnpm@10.28.0 vitest run src/lib/env.test.ts` and `npx pnpm@10.28.0 vitest run --project integration tests/integration/billing-db.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** schema, `npx pnpm@10.28.0 drizzle-kit generate`, append the SQL, env rules, reserved slug.
- [ ] **Step 4: Run** the same + `tests/integration/db-roles.test.ts` — Expected: PASS.
- [ ] **Step 5: Commit** (with approval).

### Task 3: Asaas subscription calls

**Files:**

- Modify: `src/modules/asaas/api.ts`, `src/modules/asaas/api.test.ts`

**Interfaces:**

- Produces (same style as `createPixPayment`: `apiKey` first, `fetchImpl` last):
  - `createSubscription(apiKey, { customer: string; billingType: "PIX" | "CREDIT_CARD"; valueCents: number; nextDueDate: string; externalReference: string /* clinicId */; description: string }, fetchImpl?): Promise<{ id: string }>` — POST `/subscriptions`, `cycle: "MONTHLY"`.
  - `updateSubscription(apiKey, id, { billingType?: "PIX" | "CREDIT_CARD"; valueCents?: number }, fetchImpl?): Promise<void>` — PUT, `updatePendingPayments: true`.
  - `deleteSubscription(apiKey, id, fetchImpl?): Promise<void>` — 404 counts as deleted (like `deletePayment`).
  - `listSubscriptionPayments(apiKey, id, fetchImpl?): Promise<AsaasPayment[]>`
  - `AsaasPayment` gains `subscription: string | null`, `dueDate: string | null`, `invoiceUrl: string | null` (read in `readPayment`; existing callers unaffected).
- [ ] **Step 1: Write the failing tests** with a fake `fetchImpl` that records requests: `createSubscription` body has `value: 44.9`, `cycle: "MONTHLY"`, `billingType: "PIX"`; `updateSubscription` sends `updatePendingPayments: true`; `deleteSubscription` resolves on 404; no error message contains the api key.
- [ ] **Step 2: Run** `npx pnpm@10.28.0 vitest run src/modules/asaas/api.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** (with approval).

### Task 4: Clinic and owner creation inside a caller's transaction

**Files:**

- Modify: `src/modules/clinics/clinics.ts`, `src/modules/auth/admin-accounts.ts`, `tests/integration/admin-accounts.test.ts`

**Interfaces:**

- Produces:
  - `insertClinicTx(tx, values: ClinicFormInput, actor: { type: "admin"; userId: string } | { type: "system" }): Promise<ClinicResult>` — today's `createClinic` body; `createClinic` keeps its signature and wraps it in `platformDb.transaction`.
  - `insertAdminTx(tx, { clinicId: string; email: string; name: string; passwordHash: string }): Promise<{ id: string }>` — throws `AdminAccountError("Já existe uma conta com esse e-mail.")` if taken; audit `admin.created`, actor `system`. `createAdmin` keeps its signature and calls it.
  - The `tx` type: reuse whatever the project already uses for platform transactions; do not invent one.
- [ ] **Step 1: Write the failing test:** inside one `platformDb.transaction`, `insertClinicTx` + `insertAdminTx`, then throw → neither clinic nor user exists afterwards.
- [ ] **Step 2: Run** `npx pnpm@10.28.0 vitest run --project integration tests/integration/admin-accounts.test.ts` — Expected: FAIL (functions missing).
- [ ] **Step 3: Implement** by moving code, not rewriting it.
- [ ] **Step 4: Run** `admin-accounts` and the `clinic-*` integration tests — Expected: PASS.
- [ ] **Step 5: Commit** (with approval).

### Task 5: Signup module

**Files:**

- Create: `src/modules/billing/zemana-asaas.ts` (`zemanaAsaasConfigured(): boolean`, `zemanaApiKey(): string`), `src/modules/billing/cpf-hash.ts` (`hashCpfCnpj(digits: string): string`), `src/modules/billing/fields.ts` (zod `signupSchema`), `src/modules/billing/signup.ts`, `src/modules/billing/subscriptions.ts`, `tests/integration/signup.test.ts`

**Interfaces:**

- Consumes: Task 1 rules, Task 2 tables, Task 3 calls, Task 4 `insertClinicTx`/`insertAdminTx`, `isValidCpfCnpj` (`src/modules/asaas/rules.ts`), `hashPassword` (`admin-accounts.ts`), `consumeRateLimit` (`src/modules/platform/rate-limit.ts`), `createCustomer`, `createPixPayment`, `getPayment`, `getPixQrCode`, `refundPayment`.
- Produces:
  - `SIGNUP_START_LIMIT: RateLimit = { window: 600, max: 5 }` (per IP).
  - `startSignup(input: SignupInput, ip: string, fetchImpl?): Promise<{ ok: true; draftId: string } | { ok: false; fieldErrors?: Record<string, string>; formError?: string }>` — validates CPF/CNPJ, slug (pattern, reserved, taken), e-mail (owner → "Esse e-mail já tem conta. Entrar?"; client → "Esse e-mail já é usado na sua conta de cliente. Use outro e-mail para o seu negócio."), CPF hash not used ("Esse CPF/CNPJ já usou o primeiro mês por R$ 5."); then Asaas customer + Pix of `FIRST_MONTH_CENTS`, due tomorrow, `externalReference = "signup:<draftId>"`; stores the draft (hash of the password, never the password).
  - `getSignupPix(draftId): Promise<{ status: DraftStatus; email: string; pix: { payload: string; encodedImage: string } | null } | null>`
  - `confirmSignup(draftId, fetchImpl?): Promise<"pending" | "done" | "refunded" | "not_found">` — `SELECT … FOR UPDATE` on the draft; `done`/`refunded` return as is; payment must be RECEIVED/CONFIRMED else `"pending"` (expired drafts are still confirmed when paid); slug taken → `withSuffix` 2, 3…; e-mail taken → `refundPayment`, status `refunded`; else one transaction: `insertClinicTx` (actor system), `insertAdminTx`, `zemana_subscriptions` (`active`, `paid_through = next_due_date = addOneMonth(today SP)`), draft `done` + `clinic_id`. After commit → `ensureSubscription(clinicId)`.
  - `ensureSubscription(clinicId, fetchImpl?): Promise<void>` — row lock; if `asaas_subscription_id` is null: `createSubscription` with `planPriceCents(plan, next_due_date)`, store the id; on `AsaasError` log the code only and return.
- [ ] **Step 1: Write the failing integration tests** (fake Asaas through `fetchImpl`; fictitious data; dates far in the future like the other tests): happy path creates clinic, owner (role admin, password verifies), subscription row with the Asaas id; `confirmSignup` twice in parallel → one clinic; payment PENDING → `"pending"`, nothing created; draft expired but paid → `"done"`; e-mail registered meanwhile → refund called, `"refunded"`; slug taken meanwhile → `-2`; Asaas fails on subscription → account exists with null id, a second `ensureSubscription` fills it, never two; reused CPF → error; no full CPF anywhere in `signup_drafts`.
- [ ] **Step 2: Run** `npx pnpm@10.28.0 vitest run --project integration tests/integration/signup.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** (with approval).

### Task 6: Webhook and daily cron

**Files:**

- Create: `src/app/api/webhooks/zemana-assinatura/route.ts`, `src/app/api/cron/assinaturas/route.ts`, `tests/integration/zemana-webhook.test.ts`
- Modify: `src/modules/billing/subscriptions.ts`, `vercel.json` (add `{ "path": "/api/cron/assinaturas", "schedule": "0 9 * * *" }`)

**Interfaces:**

- Produces:
  - `handleZemanaPayment(paymentId: string, fetchImpl?): Promise<"ignored" | "signup" | "updated">` — `getPayment` is the truth. `externalReference` `signup:<id>` → `confirmSignup`. Subscription payment (match `zemana_subscriptions` by `asaas_subscription_id`): RECEIVED/CONFIRMED → `active`, `overdue_since null`, `paid_through = max(paid_through, addOneMonth(dueDate))`, `next_due_date = addOneMonth(dueDate)`; OVERDUE (payment not paid) → `overdue`, `overdue_since = coalesce(overdue_since, dueDate)`. Then `ensureSubscription`.
  - `handleZemanaSubscriptionGone(subscriptionId: string): Promise<void>` → `cancelled`.
  - Route: token check copied from `src/app/api/webhooks/asaas/route.ts` (`sameToken`, header `asaas-access-token`, `ZEMANA_ASAAS_WEBHOOK_TOKEN`); reads only `event`, `payment.id`, `subscription.id`; answers 200/401/503/500 like the deposit webhook.
  - Cron: Bearer `CRON_SECRET` as in `src/app/api/cron/resumo/route.ts`; `ensureSubscription` for rows with null id; `pending` drafts past `expires_at` → `confirmSignup` once, then `expired` + `deletePayment` if still unpaid.
- [ ] **Step 1: Write the failing tests:** wrong token → 401; RECEIVED twice → same `paid_through`; OVERDUE after RECEIVED for the same payment → stays active; OVERDUE → overdue with `overdue_since = dueDate`; SUBSCRIPTION_DELETED → cancelled; signup payment → account created; cron without secret → 401; cron expires an unpaid old draft.
- [ ] **Step 2: Run** `npx pnpm@10.28.0 vitest run --project integration tests/integration/zemana-webhook.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** (with approval).

### Task 7: `/comecar` pages

**Files:**

- Create: `src/app/(zemana)/comecar/page.tsx`, `actions.ts`, `signup-form.tsx`, `src/app/(zemana)/comecar/pix/[id]/page.tsx` (+ small client poller), `e2e/signup.spec.ts`

**Interfaces:**

- Consumes: `startSignup`, `getSignupPix`, `confirmSignup`, `zemanaAsaasConfigured`, plans and `formatBRL` from `pricing.ts`, `BUSINESS_TYPE_LABELS`, the project's password policy.
- Behavior: form steps from the spec (business + slug with "já existe" feedback; owner + CPF/CNPJ; e-mail + password; plan cards with `regularCents`). Pix screen: QR + copia-e-cola + "vamos usar <e-mail>". Poller calls a Server Action every 5 s that runs `confirmSignup`. On `done`: "Conta criada!" + button to `/admin/entrar` — she types the password again (the draft only has the hash; deviation from the spec's "sessão aberta", recorded as a ruling). On `refunded`: refund message + "Falar com a gente". Without env: "cadastro indisponível".
- [ ] **Step 1: Write the failing e2e** (`e2e/signup.spec.ts`): first check `e2e/global-setup` for how external APIs are faked; if nothing exists, add a tiny local Asaas stub served by the e2e setup and point `ASAAS_BASE_URL` at it. Fill form → Pix screen shows "vamos usar"; mark payment paid in the stub → "Conta criada!"; sign in → panel.
- [ ] **Step 2: Run** `npx pnpm@10.28.0 playwright test e2e/signup.spec.ts` (pnpm shim + Edge, as in the resumo branch) — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** (with approval).

### Task 8: Panel — read-only guard, banner, Assinatura tab

**Files:**

- Modify: `src/modules/auth/session.ts`, every panel `actions.ts` that writes, `src/app/admin/(painel)/layout.tsx`, `src/app/admin/(painel)/panel-nav.tsx`
- Create: `src/modules/billing/panel.ts`, `src/app/admin/(painel)/assinatura/page.tsx` + `actions.ts`, `src/modules/billing/panel-actions-guard.test.ts`, `tests/integration/read-only.test.ts`

**Interfaces:**

- Produces:
  - `getBillingStage(ctx: PanelContext): Promise<BillingStage>` — `"ok"` for root or no row; reads through `inClinic`; when the subscription id is null, triggers `ensureSubscription` (errors logged, never thrown).
  - `requireWritable(): Promise<PanelContext>` and `isWritable(ctx: PanelContext): Promise<boolean>` (for actions entering via `getPanelContext()` or `requireModule()`).
  - `READ_ONLY_ERROR = "Seu painel está só para leitura até a mensalidade ser paga."` — actions that already return errors return it; others `redirect("/admin/assinatura")`.
  - `READ_ONLY_ALLOWED: ReadonlySet<string>` — names of actions allowed while read-only (spec list + assinatura actions).
  - Assinatura page: plan, price, next due date, stage; "Pagar agora" → `invoiceUrl` of the oldest unpaid payment; "Cancelar assinatura" (confirm dialog → `deleteSubscription`, `cancelled`); "Reativar" (new subscription due today); card button per the gate below. Nav item only when the clinic has a row.
- **Card gate:** before building the card button, test in the Asaas **sandbox** (a sandbox key in a local, uncommitted `.env.local`; never the production key): create a CREDIT_CARD subscription without card data, pay the first invoice on `invoiceUrl` with Asaas's published sandbox test card, and check whether the 2nd charge is attempted automatically. Record the result as a ruling. Automatic → button runs `updateSubscription({ billingType: "CREDIT_CARD" })` and opens `invoiceUrl`. Not automatic, or no sandbox key available → button only opens the invoice page ("pague com cartão nesta página") and no text says "automático".
- [ ] **Step 1: Write the failing tests:** unit test that reads every `src/app/admin/(painel)/**/actions.ts`: each exported action calls `requireWritable`/`isWritable` or is in `READ_ONLY_ALLOWED`. Integration: clinic overdue for 8 days → creating a service refused with `READ_ONLY_ERROR`; approving a booking request allowed; root on the same clinic allowed; clinic without a row allowed.
- [ ] **Step 2: Run** both — Expected: FAIL.
- [ ] **Step 3: Implement** guard, swap calls in actions, banner in the layout (`due`: "Sua mensalidade vence hoje" / "venceu" + Pagar; `late`: fixed top bar; `read_only`: bar + "só leitura").
- [ ] **Step 4: Run** unit + integration suites — Expected: PASS.
- [ ] **Step 5: Commit** (with approval).

### Task 9: Owner "esqueci a senha"

**Files:**

- Create: `src/app/admin/(acesso)/esqueci-senha/page.tsx`, `src/app/admin/(acesso)/nova-senha/page.tsx`
- Modify: `src/modules/clients/auth-emails.ts` (`deliverResetPasswordEmail` handles `role === "admin"` with callback `/admin/nova-senha`; still returns for `root`; update the comment saying panel accounts never reset by e-mail), `src/lib/auth.ts` comment, `src/app/admin/(acesso)/entrar/*` (link "Esqueci a senha"); tests next to the existing auth-email tests.
- [ ] **Step 1: Write the failing tests:** admin reset request sends one e-mail with `/admin/nova-senha?token=`; root request sends none; unknown e-mail gets the same answer as a known one.
- [ ] **Step 2: Run** the affected test files — Expected: FAIL.
- [ ] **Step 3: Implement** with Better Auth's request/reset password calls, as the client pages do.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** (with approval).

### Task 10: Landing and root list

**Files:**

- Modify: `src/app/landing/pricing.ts` (+ `pricing.test.ts`), `ui.tsx` (`QuoteButton` → link to `/comecar` "Começar por R$ 5"; WhatsApp button "Falar com a gente"), `hero.tsx`, `pricing-section.tsx`, `faq.tsx`, `src/modules/clinics/clinics.ts` (`listClinics` + plan/status), `src/app/admin/(root)/clinicas/page.tsx`
- [ ] **Step 1: Write the failing tests:** `pricing.test.ts` — shown price is `regularCents` (`"R$ 44,90"`) and `regularPrice` is null; no file in `src/app/landing` contains "grátis".
- [ ] **Step 2: Run** `npx pnpm@10.28.0 vitest run src/app/landing` — Expected: FAIL.
- [ ] **Step 3: Implement**; root list shows e.g. "Vírgula · em dia / atrasada / cancelada" or "sem assinatura".
- [ ] **Step 4: Run** unit tests, `npx pnpm@10.28.0 tsc --noEmit`, eslint on touched files — Expected: PASS / 0 errors.
- [ ] **Step 5: Commit** (with approval).

### Task 11: Full check and hand-off

- [ ] `npx vitest run` — Expected: all pass.
- [ ] `npx pnpm@10.28.0 playwright test e2e/signup.spec.ts e2e/month-summary.spec.ts` — Expected: pass.
- [ ] Write `zemana\migrar-producao-0054.ps1` (copy of 0053's, pointing at `clinic-scheduler-cadastro`). Do not run it.
- [ ] Hand-off note for Guilherme: set the three env vars in Vercel; in his Asaas account register the webhook `https://zemana.com.br/api/webhooks/zemana-assinatura` with `ZEMANA_ASAAS_WEBHOOK_TOKEN`, events PAYMENT_* and SUBSCRIPTION_*.
