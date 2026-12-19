# Importar agenda do celular — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A dona traz a agenda do celular (link ou arquivo .ics), confere a lista e os compromissos de hoje em diante viram atendimentos confirmados na Zemana, com desfazer por 24 horas.

**Architecture:** Um módulo novo `src/modules/agenda-import/` lê o .ics (`ical.js` + Luxon para fuso), lê o título, busca o link com proteção de rede, monta a lista de conferência e grava tudo numa transação com `lockAgenda`, uma savepoint por linha. Cada importação vira uma linha em `agenda_imports`; atendimentos e clientes criados levam `import_id`, e o desfazer apaga só o que continua intocado. As telas ficam em `/admin/agenda/importar`, montadas com os componentes do painel conforme o rascunho aprovado.

**Tech Stack:** Next 16 App Router (ler `node_modules/next/dist/docs/` antes de mexer em página, rota ou Server Action), Drizzle + PostgreSQL com papéis e RLS, Vitest (unit + integration), Playwright, Luxon, `ical.js` (dependência nova, sem dependências próprias). pnpm via `npx pnpm@10.28.0`.

**Spec:** `docs/superpowers/specs/2026-12-17-importar-agenda-design.md`. Rascunho das telas aprovado: `.superpowers/brainstorm/real/importar-agenda.html` (fora do git; servidor `rascunho-importar` no `.claude/launch.json` de `Desktop/Bakup-HD`).

## Global Constraints

- Textos de tela em português simples, os mesmos do rascunho aprovado. Comentários de código em inglês, como no resto do projeto.
- Só compromissos que começam a partir de agora; repetição expandida até 90 dias à frente.
- Até 500 compromissos e 2 MB por arquivo ou link. Acima de 500, fica com os 500 mais próximos e avisa ("vamos trazer só os próximos").
- Atendimento importado: `status = 'confirmed'`, `source = 'admin'`, `reminderLeadMinutes = 1440`, `whatsappReminder` = caixa marcada **e** cliente com telefone. A importação não manda mensagem nenhuma.
- Horários no fuso `clinics.timezone`. Compromisso sem fim usa a duração do serviço.
- Fora do expediente ou em bloqueio: importa mesmo assim, só com o aviso.
- Link: só `https://` (`webcal://` vira `https://`); recusa IP privado, local ou de metadados, inclusive depois de redirecionamento; 10 s; 2 MB; o link não é guardado.
- Desfazer vale 24 horas (`undo_until = created_at + interval '24 hours'`).
- Logs e `audit_logs`: ids e contagens, nunca nome, telefone, título ou link.
- Permissão: a mesma de criar atendimento (`requireAdmin` + `isWritable`).
- Migração `0056` (conferir o número antes). Em produção roda antes do merge.
- Push, PR, merge e migração em produção só com o ok do Guilherme. Nunca apagar worktree.

## Review Focus

1. Horário de verão e fuso estrangeiro: um compromisso com `TZID=America/New_York` ou em UTC (`Z`) cai na hora certa no fuso da clínica (Task 3).
2. Mesmo compromisso importado duas vezes ao mesmo tempo (duas abas): o índice único segura e a segunda vez devolve "já importado", sem erro geral (Task 7).
3. Cliente sem telefone que depois se cadastra online com o nome escrito com acento diferente ("Ines" × "Inês"): cai no "é a mesma pessoa?" porque o nome é normalizado dos dois lados (Task 1).
4. Desfazer depois que a dona remarcou um dos atendimentos ou recebeu pagamento: esse fica, os outros saem, e a tela diz quantos ficaram e por quê (Task 8).
5. Link que redireciona para `http://169.254.169.254/` ou para `localhost`: recusado sem nenhum pedido a esse endereço (Task 5).

---

### Task 1: Migração 0056 — telefone opcional, tabela de importações e cadastro online pelo nome

**Files:**

- Create: `drizzle/0056_importar_agenda.sql` (gerada por `db:generate` e completada à mão), `tests/integration/agenda-import-db.test.ts`
- Modify: `src/db/schema/clinic.ts` (patients, appointments, nova tabela `agendaImports`)

**Interfaces:**

- Produces:
  - `agendaImports` (`agenda_imports`): `id uuid pk`, `clinicId`, `createdByUserId` (→ users, restrict), `createdAt`, `undoUntil timestamptz not null`, `undoneAt timestamptz null`, `importedCount int`, `newPatientsCount int`, `skippedCount int`. Único `(clinic_id, id)` para as FKs compostas. Índice `(clinic_id, created_at)`. RLS como `return_contacts` (0050): `GRANT SELECT, INSERT, UPDATE` a `app_panel`, política por `app.clinic_id`.
  - `appointments.importUid text null`, `appointments.importId uuid null` (FK `(clinic_id, import_id)` → `agenda_imports(clinic_id, id)`, restrict). Único `appointments_import_uid_idx (clinic_id, import_uid) where import_uid is not null`.
  - `patients.importId uuid null`, mesma FK.
  - `patients_identity_check` passa a: `anonymized_at is not null or name_normalized is not null`.
  - `register_client_patient` (CREATE OR REPLACE, mesma assinatura e grants): se não achar por telefone, procura cliente da clínica com `phone is null`, `user_id is null`, não anonimizada, sem vínculo pendente e mesmo nome normalizado; a mais antiga vira `v_match`.

- [ ] **Step 1: Testes que falham** em `agenda-import-db.test.ts` (clínica própria, dados fictícios, e-mails em `@importar-agenda.example.test`):

```ts
it("accepts a patient without phone", ...);                 // insert { name: "Joana Teste", nameNormalized: "joana teste", phone: null } → id
it("refuses a patient without name and without anonymization", async () => {
  await expect(insertNoName()).rejects.toMatchObject({ constraint: "patients_identity_check" });
});
it("refuses the same import_uid twice in one clinic", async () => {
  await expect(insertTwice("uid-1@icloud")).rejects.toMatchObject({ constraint: "appointments_import_uid_idx" });
});
it("links an online signup to a phone-less patient with the same name", async () => {
  // existente "Inês Souza" sem telefone; registerClientPatient(..., "Ines  Souza", "+5511900005601")
  expect(provisional.pendingLinkPatientId).toBe(existing.id);
});
it("prefers the phone match over the name match", ...);
it("does not link to a phone-less patient that already has an account", ...);
it("panel role sees only its clinic's agenda_imports", ...);
```

- [ ] **Step 2:** `npx pnpm@10.28.0 test:integration -- agenda-import-db` → FAIL (tabela/coluna não existe).
- [ ] **Step 3:** Mudar o schema, `npx pnpm@10.28.0 db:generate`, renomear para `0056_importar_agenda.sql` (e a entrada em `drizzle/meta/_journal.json`), acrescentar à mão RLS/grants e o `CREATE OR REPLACE FUNCTION register_client_patient` (partir de `drizzle/0013_client_access.sql`; a busca pelo nome roda só quando a do telefone não achou nada). Rodar `db:migrate` no banco local.
- [ ] **Step 4:** Mesmo teste → PASS. Rodar também `patient-links`, `patients` e `database-rules` → PASS.
- [ ] **Step 5:** Commit `feat(importar-agenda): migração 0056 com telefone opcional e importações`.

### Task 2: Cliente sem telefone no painel

**Files:**

- Modify: `src/modules/patients/fields.ts` (`patientFormSchema.phone`), `src/modules/patients/patients.ts` (`findConflict`, `updatePatient`, nova função), `src/modules/patients/links.ts` (`confirmLink`), `src/app/admin/(painel)/pacientes/patient-form.tsx`, `src/app/admin/(painel)/pacientes/actions.ts`, `src/app/admin/(painel)/pacientes/[id]/page.tsx`, `src/app/admin/(painel)/pacientes/page.tsx` e as demais telas que o `typecheck` apontar
- Test: `src/modules/patients/fields.test.ts`, `tests/integration/patients.test.ts`, `tests/integration/patient-links.test.ts`

**Interfaces:**

- Produces:
  - `patientFormSchema.phone` → `string | null` (vazio = `null`; preenchido inválido continua com "Informe um telefone do Brasil com DDD.").
  - `updatePatient(...)`: quando o telefone passa de `null` para preenchido, devolve `{ ok: true, id, remindersOffer: number }` = atendimentos futuros confirmados dela com `whatsappReminder = false`.
  - `enableUpcomingReminders(clinicId: string, patientId: string, actorUserId: string, now?: Date): Promise<number>` em `patients.ts`: liga o lembrete (lead 1440 quando nulo) nos atendimentos futuros confirmados; 0 se a cliente não tem telefone. `audit_logs` `patient.reminders_enabled` com a contagem.
  - `confirmLink`: se a cliente que fica não tem telefone, recebe o telefone do cadastro provisório (depois de apagá-lo).

- [ ] **Step 1: Testes que falham:**

```ts
// fields.test.ts
expect(patientFormSchema.parse({ ...base, phone: "" }).phone).toBeNull();
expect(patientFormSchema.safeParse({ ...base, phone: "123" }).success).toBe(false);
// patients.test.ts
it("creates a patient without phone and skips the phone conflict check", ...);
it("offers reminders when the phone is filled for the first time", async () => {
  // sem telefone, 2 atendimentos futuros confirmados, 1 passado
  expect(result).toMatchObject({ ok: true, remindersOffer: 2 });
  expect(await enableUpcomingReminders(clinicId, id, ownerId, now)).toBe(2);
});
it("enables nothing for a patient without phone", ...);     // → 0
// patient-links.test.ts
it("gives the phone of the online signup to a phone-less patient on confirm", ...);
```

- [ ] **Step 2:** Rodar os três → FAIL.
- [ ] **Step 3:** Implementar. Campo: "Telefone (WhatsApp)" com "(opcional)". Ficha e lista: selo "sem telefone" (`Badge` neutro) no lugar do número. Na ficha, quando o salvamento devolver `remindersOffer > 0`: aviso amarelo "Ligar o lembrete pelo WhatsApp nos N próximos atendimentos dela?" com botão "Ligar lembretes" (Server Action `enableRemindersAction(patientId)`). Em toda tela que faz link `wa.me` ou mostra o número (busca, aniversariantes, retornos, sumidas, lembrete manual, painel inicial), esconder quando nulo.
- [ ] **Step 4:** Testes → PASS; `npx pnpm@10.28.0 typecheck` → sem erro.
- [ ] **Step 5:** Commit `feat(pacientes): cliente sem telefone e ligar lembretes depois`.

### Task 3: Ler o .ics

**Files:**

- Create: `src/modules/agenda-import/ics.ts`, `src/modules/agenda-import/ics.test.ts`, `src/modules/agenda-import/fixtures/{icloud,google,repeat,allday,many}.ics` (fictícios)
- Modify: `package.json` (`ical.js`)

**Interfaces:**

- Produces:
  - `type CalendarEvent = { uid: string; startsAt: Date; endsAt: Date | null; allDay: boolean; summary: string; description: string }` — `uid` = `UID`; na ocorrência de repetição, `` `${UID}#${início da ocorrência em ISO UTC}` ``.
  - `type ReadResult = { ok: true; events: CalendarEvent[]; total: number; truncated: boolean } | { ok: false; reason: "not_ics" | "empty" }`
  - `readCalendar(text: string, opts: { now: Date; timezone: string }): ReadResult` — por início, só `startsAt >= now` e até `now + 90 dias`, no máximo 500; `total` = quantos havia antes do corte. `empty` = calendário válido sem nenhum de hoje em diante.
  - `MAX_EVENTS = 500`, `HORIZON_DAYS = 90`.

- [ ] **Step 1: Testes que falham** (`now = 2026-12-17T12:00:00-03:00`, `timezone = "America/Sao_Paulo"`):

```ts
it("reads an iCloud event with TZID and VTIMEZONE", () => {
  expect(ev.startsAt.toISOString()).toBe("2026-12-18T17:00:00.000Z"); // 14:00 em São Paulo
});
it("reads a Google event in UTC", ...);
it("converts TZID=America/New_York to the right instant", ...);
it("reads a floating time in the clinic timezone", ...);
it("treats a date-only event as all-day", () => expect(ev.allDay).toBe(true));
it("expands a weekly RRULE up to 90 days with distinct uids", () => {
  expect(r.events.length).toBe(13);
  expect(new Set(r.events.map((e) => e.uid)).size).toBe(13);
});
it("skips EXDATE occurrences and STATUS:CANCELLED events", ...);
it("drops events that already started", ...);
it("caps at 500 and reports the total", () => expect(r).toMatchObject({ truncated: true, total: 620 }));
it("rejects text that is not a calendar", () => expect(readCalendar("<html>", o)).toEqual({ ok: false, reason: "not_ics" }));
```

- [ ] **Step 2:** `npx pnpm@10.28.0 test:unit -- ics` → FAIL.
- [ ] **Step 3:** `npx pnpm@10.28.0 add ical.js`. `ICAL.parse` + `ICAL.Event` e `event.iterator()` só para estrutura e repetição (parar no horizonte, nunca iterar sem limite); o instante sai de Luxon a partir dos campos da hora: `Z` = UTC; `TZID` que o Luxon reconhece = aquele fuso; flutuante ou `TZID` desconhecido = fuso da clínica.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(importar-agenda): leitura do arquivo de agenda`.

### Task 4: Ler o título

**Files:**

- Create: `src/modules/agenda-import/title.ts`, `src/modules/agenda-import/title.test.ts`

**Interfaces:**

- Consumes: `normalizeBrPhone`, `normalizeName` (`src/modules/patients/fields.ts`).
- Produces: `readTitle(summary: string, description: string, services: { id: string; name: string }[]): { name: string; phone: string | null; serviceId: string | null }`

- [ ] **Step 1: Testes que falham** (serviços "Manicure", "Pé e mão", "Design de sobrancelha", "Escova"):

```ts
expect(readTitle("Maria unha", "", S)).toEqual({
  name: "Maria unha",
  phone: null,
  serviceId: null,
});
expect(readTitle("Joana - pé e mão", "", S)).toEqual({
  name: "Joana",
  phone: null,
  serviceId: PE_E_MAO,
});
expect(readTitle("Bia 11 98765-4321 escova", "", S)).toEqual({
  name: "Bia",
  phone: "+5511987654321",
  serviceId: ESCOVA,
});
expect(readTitle("Lu", "tel (11) 97777-1212", S).phone).toBe("+5511977771212");
expect(readTitle("Ana sobrancelha", "", S).serviceId).toBe(DESIGN);
expect(
  readTitle("Carla manicure pé", "", [...S, { id: PE, name: "Pé" }]).serviceId,
).toBeNull(); // empate
expect(readTitle("manicure", "", S)).toMatchObject({
  name: "",
  serviceId: MANICURE,
});
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3:** Telefone: no título e depois na anotação, trechos com 10 a 13 dígitos (aceitando espaço, hífen, parênteses e `+`) que `normalizeBrPhone` aceite; o primeiro vale e sai do título. Serviço: palavras normalizadas do título contra as de cada serviço, ignorando "de", "da", "do", "e"; mais palavras em comum ganha; empate ou zero = `null`. Nome: o que sobra, sem as palavras do serviço escolhido e sem `- : /`, com a grafia original.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(importar-agenda): leitura do título`.

### Task 5: Buscar o link com segurança

**Files:**

- Create: `src/modules/agenda-import/link.ts` (`checkLink`, sem dependência de servidor, usado também no navegador), `src/modules/agenda-import/fetch-link.ts` (`import "server-only"`), `src/modules/agenda-import/fetch-link.test.ts`

**Interfaces:**

- Produces:
  - `type LinkReason = "invalid" | "google_page" | "private" | "too_big" | "timeout" | "unreachable"`
  - `checkLink(raw: string): { ok: true; url: URL; source: "icloud" | "google" | "other" } | { ok: false; reason: "invalid" | "google_page" }` — `webcal:` vira `https:`; `http:` e outros = `invalid`; `calendar.google.com` sem `/ical/` no caminho = `google_page`.
  - `fetchCalendar(raw: string, deps?: { lookup?: (host: string) => Promise<string[]>; fetch?: typeof fetch }): Promise<{ ok: true; text: string } | { ok: false; reason: LinkReason }>`
  - `MAX_BYTES = 2 * 1024 * 1024`, `TIMEOUT_MS = 10_000`, `MAX_REDIRECTS = 3`.

- [ ] **Step 1: Testes que falham** (com `lookup` e `fetch` falsos):

```ts
expect(checkLink("webcal://p57-caldav.icloud.com/published/2/abc")).toMatchObject({ ok: true, source: "icloud" });
expect(checkLink("https://calendar.google.com/calendar/u/0/r")).toEqual({ ok: false, reason: "google_page" });
expect(checkLink("http://x.test/a.ics")).toEqual({ ok: false, reason: "invalid" });
it.each(["127.0.0.1", "10.0.0.5", "192.168.1.1", "172.16.0.1", "169.254.169.254", "100.64.0.1", "::1", "fc00::1", "::ffff:127.0.0.1", "0.0.0.0"])(
  "refuses %s", async (ip) =>
    expect(await fetchCalendar(OK, { lookup: async () => [ip], fetch: neverCalled })).toEqual({ ok: false, reason: "private" }),
);
it("refuses a redirect to a private address without requesting it", ...);
it("stops reading past 2 MB", async () => expect(await fetchCalendar(OK, big)).toEqual({ ok: false, reason: "too_big" }));
it("times out after 10 s", ...);                             // vi.useFakeTimers
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3:** `dns.promises.lookup(host, { all: true })` e recusar se **qualquer** endereço for privado, local, CGNAT ou metadados; redirecionamento à mão (`redirect: "manual"`), cada destino passando pelas mesmas regras; corpo lido em stream contando bytes; `AbortSignal.timeout(TIMEOUT_MS)`. Comentário: `shortcut: lookup and connect are separate, so a DNS rebind between them is possible; upgrade to a pinned-IP agent if this is ever abused.`
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(importar-agenda): busca do link com proteção de rede`.

### Task 6: Montar a lista de conferência

**Files:**

- Create: `src/modules/agenda-import/review.ts`, `tests/integration/agenda-import-review.test.ts`

**Interfaces:**

- Consumes: `CalendarEvent` (Task 3), `readTitle` (Task 4), `listActiveServices`, `listActiveProfessionals`, `findBlocksAndHours` (`src/modules/schedule/schedule.ts`), `inClinic`.
- Produces:
  - `type ReviewProblem = "none" | "missing_service" | "missing_name" | "choose_patient" | "conflict" | "already_imported" | "all_day"`
  - `type ReviewRow = { uid: string; startsAt: string; endsAt: string; original: string; name: string; phone: string | null; serviceId: string | null; patientId: string | null; patientChoices: { id: string; name: string }[]; checked: boolean; problem: ReviewProblem; conflictWith: string | null; outsideHours: boolean }` (datas em ISO para atravessar a Server Action; `patientId` nulo e sem escolhas = cliente nova).
  - `buildReview(clinicId: string, events: CalendarEvent[], opts: { professionalId: string; now: Date }): Promise<{ rows: ReviewRow[]; services: { id: string; name: string; durationMinutes: number }[] }>`
  - `checkRows(clinicId: string, rows: ReviewRow[], opts: { professionalId: string }, tx?: Tx): Promise<ReviewRow[]>` — recalcula `problem`, `conflictWith`, `outsideHours` e as ligações de cliente depois das correções, sem reler o arquivo. Linha só fica marcada com `problem = "none"`; a dona pode desmarcar qualquer uma.

- [ ] **Step 1: Testes que falham:**

```ts
it("links a row to the only patient with that normalized name", ...);
it("offers a choice when two patients share the name", ...);       // "choose_patient", 2 escolhas
it("uses phone + name when the title has a phone", ...);
it("treats the same name twice in one import as one new patient", ...);
it("flags two overlapping rows and unchecks the later one", ...);
it("flags a row that overlaps an existing appointment of the professional", ...);
it("marks rows whose uid was already imported, unchecked", ...);
it("leaves all-day events unchecked", ...);
it("fills a missing end with the service duration", ...);
it("flags rows outside business hours but keeps them checked", ...);
it("ignores patientId and serviceId from another clinic", ...);    // a lista vem do navegador
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3:** Uma leitura por tabela (clientes não anonimizadas e sem vínculo pendente; atendimentos ativos da profissional no intervalo; `import_uid` já existentes).
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(importar-agenda): lista de conferência`.

### Task 7: Gravar a importação

**Files:**

- Create: `src/modules/agenda-import/run.ts`, `tests/integration/agenda-import-run.test.ts`
- Modify: `src/modules/appointments/appointments.ts` (nova exportação que reaproveita `occupiedRange`, `overlapRefusal`, `readService`, `professionalFor`)

**Interfaces:**

- Consumes: `ReviewRow`, `checkRows` (Task 6), `lockAgenda`.
- Produces:
  - Em `appointments.ts`: `insertImportedAppointment(tx: Tx, clinicId: string, input: { patientId: string; serviceId: string; professionalId: string; startsAt: Date; endsAt: Date; importId: string; importUid: string; whatsappReminder: boolean }, actorUserId: string): Promise<{ ok: true; id: string } | { ok: false; kind: "conflict" | "service" }>` — sem checar expediente; `audit_logs` `appointment.imported` com `importId`.
  - Em `run.ts`: `type ImportResult = { ok: true; importId: string; imported: number; newPatients: number; withoutPhone: number; skipped: number; failed: ReviewRow[] } | { ok: false; formError: string }`
  - `importAgenda(clinicId: string, actorUserId: string, input: { rows: ReviewRow[]; professionalId: string; reminders: boolean }, now?: Date): Promise<ImportResult>` — uma transação com `lockAgenda`; `checkRows` de novo dentro dela; cria a linha de `agenda_imports`; uma savepoint por linha marcada (cliente nova com `importId`, depois o atendimento); a linha que falha volta em `failed` com o `problem` novo e as outras ficam; no fim atualiza as contagens e grava `audit_logs` `agenda.imported` só com contagens.

- [ ] **Step 1: Testes que falham:**

```ts
it("imports checked rows as confirmed admin appointments with import_id and uid", ...);
it("creates new patients with import_id and without phone", ...);
it("turns reminders on only for rows with phone when asked", ...);
it("returns a row that conflicts meanwhile in failed and keeps the rest", ...);
it("returns already_imported for a uid imported by a concurrent run", ...);   // Review Focus 2
it("writes no patient data to audit_logs", async () => expect(JSON.stringify(logs)).not.toContain("Joana"));
it("ignores unchecked rows and rows with a problem", ...);
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3:** Implementar. Violação de `appointments_import_uid_idx` na savepoint = `already_imported`.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(importar-agenda): gravar a importação`.

### Task 8: Desfazer

**Files:**

- Create: `src/modules/agenda-import/undo.ts`, `tests/integration/agenda-import-undo.test.ts`

**Interfaces:**

- Produces:
  - `type UndoResult = { ok: true; removedAppointments: number; keptAppointments: number; removedPatients: number; keptPatients: number } | { ok: false; reason: "not_found" | "expired" | "already_undone" }`
  - `undoAgendaImport(clinicId: string, importId: string, actorUserId: string, now?: Date): Promise<UndoResult>`
  - `latestUndoableImport(clinicId: string, now?: Date): Promise<{ id: string; undoUntil: Date; imported: number } | null>`

- [ ] **Step 1: Testes que falham:**

```ts
it("removes untouched appointments and the new patients of the import", ...);
it("keeps an appointment that was rescheduled or changed status", ...);
it("keeps an appointment with a payment, sale or clinical note", ...);
it("keeps a new patient who has another appointment or an online account", ...);
it("never deletes a patient that existed before the import", ...);
it("refuses after 24 hours", () => expect(r).toEqual({ ok: false, reason: "expired" }));
it("refuses a second undo", ...);
it("marks undone_at and logs counts only", ...);
```

- [ ] **Step 2:** → FAIL.
- [ ] **Step 3:** Uma transação com `lockAgenda` e a linha de `agenda_imports` travada (`for update`). Atendimento sai se `status = 'confirmed'` e não há `audit_logs` dele com ação fora de `appointment.imported` e `appointment.reminder_sent`; cada exclusão numa savepoint, e erro de chave estrangeira = fica. Depois, cada cliente com aquele `import_id`, `user_id` nulo e sem cadastro provisório apontando para ela é apagada numa savepoint; chave estrangeira = fica.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(importar-agenda): desfazer em 24 horas`.

### Task 9: Telas

**Files:**

- Create: em `src/app/admin/(painel)/agenda/importar/`: `page.tsx`, `actions.ts`, `import-flow.tsx` (cliente, controla os passos), `bring-step.tsx`, `reading-step.tsx`, `review-step.tsx`, `review-row.tsx`, `done-step.tsx`, `phone-guide.tsx`, `steps.tsx` (indicador de passos); `e2e/agenda-import.spec.ts`, `e2e/fixtures/agenda-import.ics`
- Modify: `src/app/admin/(painel)/agenda/page.tsx` (botão de contorno "Importar do celular", destaque de agenda vazia, atalho "Desfazer importação" enquanto houver `latestUndoableImport`), `e2e/test-account.ts` (conta própria)

**Interfaces:**

- Consumes: `readCalendar`, `checkLink`, `fetchCalendar`, `buildReview`, `checkRows`, `importAgenda`, `undoAgendaImport`, `latestUndoableImport`.
- Produces (Server Actions em `actions.ts`, todas com `requireAdmin` + `isWritable`):
  - `readLinkAction(link: string, professionalId?: string)` e `readFileAction(form: FormData)` → `{ ok: true; rows: ReviewRow[]; services; professionals: ProfessionalOption[]; total: number; truncated: boolean } | { ok: false; reason: LinkReason | "not_ics" | "empty" }`
  - `recheckAction(rows: ReviewRow[], professionalId: string)` → `ReviewRow[]`
  - `importAction(input: { rows: ReviewRow[]; professionalId: string; reminders: boolean })` → `ImportResult`
  - `undoAction(importId: string)` → `UndoResult`

- [ ] **Step 1: E2E que falha** (clínica de teste sem atendimentos; arquivo fictício com 5 compromissos: 1 sem serviço, 2 que se chocam, 1 de dia inteiro, 1 normal):

```ts
test("imports a calendar file, fixes a row and undoes it", async ({ page }) => {
  // Agenda vazia → "Importar agenda do celular" → "Enviar um arquivo .ics" → "Ler minha agenda"
  await expect(page.getByRole("tab", { name: /Precisa de você/ })).toContainText("3");
  // abre "Joana", escolhe "Design de sobrancelha", Salvar; no choque: "Deixar a Bia de fora"
  await page.getByRole("button", { name: /Importar 2/ }).click();
  await expect(page.getByRole("heading", { name: /2 atendimentos na sua agenda/ })).toBeVisible();
  await page.getByRole("button", { name: "Desfazer importação" }).click();
  // confirma → "2 atendimentos saíram"
});
test("shows where to find the Google link when the page link is pasted", ...);
test("works on a phone-sized screen with the bottom action bar", ...);  // 375x812
```

- [ ] **Step 2:** `npx pnpm@10.28.0 test:e2e -- agenda-import` → FAIL.
- [ ] **Step 3:** Montar as telas peça por peça a partir do rascunho aprovado, com os componentes do painel (`Button`, `Input`, `NativeSelect`, `Switch`, `Badge`, `Checkbox`, `Skeleton`, `askConfirm`) e as classes que ele já usa (`corte-card`, `corte-dot`, cartão `rounded-[1.5rem] … shadow-[0_18px_40px_-28px_rgba(20,3,58,0.45)]`). O que o rascunho fez com CSS próprio (indicador de passos, cartões de escolha, passo a passo em linha do tempo, chave do iPhone, linha de revisão, barra fixa do celular, faixa de sucesso) vira Tailwind no componente. Comportamento:
  - Tela 2: arquivo vai por `FormData`; `checkLink` roda no navegador ao colar (verde "Link do iCloud reconhecido. Pode ler." ou o erro colado no campo).
  - Tela 3 aparece enquanto a Server Action roda (`useTransition`); os passos avançam por tempo só como animação, sem animação com `prefers-reduced-motion`.
  - Tela 4: abre em "Precisa de você"; sugestão em massa quando 2+ linhas sem serviço têm a mesma palavra que casa com um serviço; cada correção chama `recheckAction`; "De quem é esta agenda?" só com mais de uma profissional ativa; chave de lembrete desligada com "Para as N com telefone. R$ 0,17 cada."; resumo fixo à direita no `lg:` e barra presa acima do menu de baixo no celular.
  - Tela 5: números, a semana com os importados (`AgendaCalendar` só leitura), "Falta pouco" e "Desfazer importação" com o prazo.
  - Tela 1: destaque só quando a clínica não tem nenhum atendimento; o botão de contorno fica sempre.
- [ ] **Step 4:** E2E → PASS; conferir no navegador do app, no computador e no celular (375×812), cada tela ao lado do rascunho.
- [ ] **Step 5:** Commit `feat(importar-agenda): telas da importação`.

### Task 10: Fechamento

- [ ] **Step 1:** `npx pnpm@10.28.0 lint && npx pnpm@10.28.0 typecheck && npx pnpm@10.28.0 test && npx pnpm@10.28.0 test:e2e` → tudo verde.
- [ ] **Step 2:** Pedir ao Guilherme o ok para push e PR; a migração 0056 roda em produção antes do merge, também só com o ok dele.
