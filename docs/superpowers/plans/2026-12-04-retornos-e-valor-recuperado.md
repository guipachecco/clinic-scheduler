# Retornos e valor recuperado (entrega E) — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** página "Retornos" com as pacientes cujo retorno sugerido venceu ou vence em 7 dias, botão de WhatsApp manual que grava o contato, e o "valor recuperado no mês (estimado)".

**Architecture:** uma tabela nova `return_contacts` (RLS do painel) e uma coluna `patients.no_return_contact`. Um arquivo de módulo `src/modules/patients/returns.ts` com três funções (listar, gravar contato, valor recuperado), no molde de `listLapsedPatients` ("Clientes sumidas") e de `markReminded`. Uma página `/admin/pacientes/retornos` no molde de `sumidas/page.tsx`. Nada automático: zero mensagem da franquia.

**Tech Stack:** Next.js (App Router, server actions), Drizzle + Postgres (RLS), Luxon, Vitest (unit + integração no Postgres local), Playwright (Edge).

**Spec:** `docs/superpowers/specs/2026-12-03-prontuario-e-diario-design.md`, seção "8. Retorno que se paga" e testes de "Retorno".

## Global Constraints

- Base `origin/main` em 0c51bd6 (entrega A e perfil, migração 0049). Migração nova: **0050** (a main já tem a 0049 do perfil). A entrega B também deve usar 0050: quem mesclar depois renumera.
- WhatsApp **manual** (link `wa.me` aberto pela clínica): não gasta franquia, nada sai sozinho.
- "Mensagem de WhatsApp citar procedimento ou sintoma" não pode acontecer: o texto do retorno não cita o serviço.
- O rótulo do valor é "estimado".
- "Não depende do consentimento do Diário, mas respeita 'não quero receber contato'".
- Root: lê; gravar contato recusa `isRoot`.
- `audit_logs.changes` só com ids, situações e horários.
- Nada de commit, push, merge ou migração em produção sem OK do Guilherme, um de cada vez.

## Decisões que peço ao Guilherme (o plano já segue a recomendada)

1. **Quem tem:** a página só aparece com o módulo `clinical` (Prontuário) ligado, como o resto do desenho. _Alternativa:_ liberar para todas.
2. **Valor do atendimento:** preço atual do serviço + extras (o mesmo cálculo do "Receber" e do resumo do dia), não o dinheiro recebido. Sessão ligada a um pacote (`sale_sessions`) conta **zero**, qualquer que seja a forma de pagar. Serviço sem preço conta zero.
3. **Base do retorno:** a última visita **realizada** da paciente. Se ela voltou depois (qualquer serviço), o retorno daquela visita some.
4. **Mês:** atendimentos realizados com início no mês corrente, no fuso da clínica.

## Regras exatas

- **Lista:** última visita realizada `v` da paciente; serviço principal de `v` tem `return_after_days = d`; vencimento = dia local de `v.starts_at + d`; entra se vencimento ≤ hoje + 7 dias; sem atendimento `requested`/`confirmed` com início ≥ agora; fora: anonimizada, ficha provisória (`pending_link_patient_id`), `no_return_contact`. Ordem: vencimento mais antigo primeiro, depois id. Limite 200 (mesmo atalho das sumidas). Cada linha traz o último contato (`max(contacted_at)`) para mostrar "Contatada em dd/mm".
- **Valor recuperado:** atendimentos `completed`, início no mês, e **existe** contato da mesma paciente com `contacted_at` entre `a.created_at − 30 dias` e `a.created_at`. Por `EXISTS`, então cada atendimento conta uma vez, mesmo com vários contatos. Soma = preço (decisão 2). Devolve `{ cents, count }`.
- **Contato:** grava `(clinic_id, patient_id, contacted_at = now, created_by_user_id)` e um `audit_logs` `patient.return_contacted`. Recusa: paciente de outra clínica, anonimizada, com `no_return_contact`, ou root.

## Review Focus

1. Paciente contatada duas vezes antes de marcar → o atendimento soma uma vez só (teste em Task 2).
2. Atendimento marcado **antes** do contato (já estava agendado) → não conta (Task 2).
3. Contato há 31 dias da marcação → não conta (Task 2).
4. Paciente que marca "não quero contato" depois de aparecer na lista → some da lista e o botão recusa (Task 2).
5. "É a mesma" com contato na ficha provisória → o contato vai junto e a ficha provisória pode ser apagada (Task 1).

---

### Task 1: Banco — tabela, coluna, RLS, "É a mesma" e anonimizar

**Files:**

- Modify: `src/db/schema/clinic.ts` (coluna `noReturnContact` em `patients`; tabela `returnContacts` depois de `appointments`)
- Create: `drizzle/0050_return_contacts.sql` (via `npx pnpm@10.28.0 db:generate`, depois acrescentar RLS à mão) + meta
- Modify: `src/modules/patients/links.ts` (merge move `return_contacts`)
- Modify: `src/modules/patients/patients.ts` (`anonymizePatient` apaga os contatos dela)
- Test: `tests/integration/returns.test.ts` (novo; o `db-roles.test.ts` já confere RLS de toda tabela com `clinic_id`)

**Interfaces:**

- Produces: `patients.noReturnContact: boolean` (`no_return_contact boolean not null default false`); tabela `returnContacts` com `id uuid pk`, `clinicId`, `patientId`, `contactedAt timestamptz not null default now()`, `createdByUserId uuid null → users ON DELETE set null`, `createdAt`; FK composta `(clinic_id, patient_id) → patients(clinic_id, id) ON DELETE cascade`; índice `(clinic_id, patient_id, contacted_at)`.

- [ ] **Step 1:** Teste de integração `"É a mesma" leva os contatos de retorno` (cria contato na ficha provisória, junta, espera o contato em `existingId`) e `anonimizar apaga os contatos de retorno`.
- [ ] **Step 2:** Rodar `TEST_DATABASE_URL=postgres://clinic:clinic@localhost:5432/<banco> npx pnpm@10.28.0 test:integration tests/integration/returns.test.ts` → FALHA (tabela não existe).
- [ ] **Step 3:** Schema + `db:generate` (nome `0050_return_contacts`) + no fim do SQL:
  ```sql
  ALTER TABLE "return_contacts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
  GRANT SELECT, INSERT, UPDATE, DELETE ON return_contacts TO app_panel;--> statement-breakpoint
  CREATE POLICY return_contacts_panel ON return_contacts FOR ALL TO app_panel
    USING (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid)
    WITH CHECK (clinic_id = nullif(current_setting('app.clinic_id', true), '')::uuid);
  ```
  No merge, `update(returnContacts).set({ patientId: existingId })` junto dos outros; no anonimizar, `delete(returnContacts)` junto das anamneses.
- [ ] **Step 4:** Rodar o teste de novo e `tests/integration/db-roles.test.ts` → PASSA.
- [ ] **Step 5:** Sem commit (esperar OK).

### Task 2: Módulo `returns.ts`

**Files:**

- Create: `src/modules/patients/returns.ts`
- Test: `tests/integration/returns.test.ts`, `src/modules/patients/returns.test.ts` (unit da mensagem)

**Interfaces:**

- Consumes: `extraPricesSql` / `ExtraPrices` de `src/modules/appointments/extras.ts`; `whatsappLink` de `src/modules/reminders/message.ts`.
- Produces:
  - `export const RETURN_AHEAD_DAYS = 7`
  - `type DueReturn = { patientId: string; name: string; nickname: string | null; phone: string | null; lastVisitAt: Date; serviceName: string; dueOn: string /* yyyy-mm-dd */; lastContactAt: Date | null }`
  - `listDueReturns(clinicId: string, now?: Date): Promise<DueReturn[]>`
  - `markReturnContacted(clinicId: string, patientId: string, actor: { userId: string; isRoot: boolean }, now?: Date): Promise<boolean>`
  - `recoveredThisMonth(clinicId: string, now?: Date): Promise<{ cents: number; count: number }>`
  - `returnMessage(input: { name: string; nickname: string | null; clinicName: string; bookingUrl: string }): string` (puro, sem banco) → `Oi, ${primeiro nome}! Tudo bem? Já está na hora do seu retorno aqui na ${clinicName}. Quer marcar? É só escolher o horário por aqui: ${bookingUrl}`

- [ ] **Step 1: Testes que falham** (integração, `NOW = 2026-12-15T13:00:00Z`, serviço com `returnAfterDays = 30`):
  - lista: visita realizada há 25 dias entra (vence em 5); há 20 dias não entra (vence em 10); com horário confirmado futuro não entra; `noReturnContact` não entra; anonimizada não entra; voltou depois (outra visita realizada mais nova, serviço sem retorno) não entra; serviço sem `returnAfterDays` não entra; `lastContactAt` preenchido depois do contato; ordenada por `dueOn`.
  - valor: contato em 01/12, atendimento criado em 03/12 e realizado em 10/12, preço 15000 → `{ cents: 15000, count: 1 }`; **dois contatos** antes → ainda 15000/1; **cancelado** → 0/0; **sessão de pacote** (linha em `sale_sessions`) → 0 e count 1; atendimento criado **antes** do contato → 0/0; contato 31 dias antes da marcação → 0/0; realizado em novembro → fora do mês; extras somam o preço.
  - contato: grava linha + audit; outra clínica → false; `noReturnContact` → false; `isRoot` → false e nada gravado.
  - unit: `returnMessage` usa o apelido quando há, primeiro nome, e **não contém** o nome do serviço (não recebe serviço).
- [ ] **Step 2:** Rodar → FALHA (módulo não existe).
- [ ] **Step 3:** Implementar em `inClinic`. Lista no molde de `listLapsedPatients` (`selectDistinctOn` da última realizada, `join services`, `notExists` do horário futuro, subconsulta do `max(contacted_at)`); `dueOn` calculado com Luxon no fuso da clínica (`CLINIC_TIME_ZONE`), filtro `dueOn ≤ hoje+7` em SQL. Valor: `sum(case when exists(sale_sessions) then 0 else coalesce(services.price_cents,0) + (extraPricesSql).cents end)` sobre o `EXISTS` do contato.
- [ ] **Step 4:** Rodar → PASSA.
- [ ] **Step 5:** Sem commit.

### Task 3: Ficha — "Não quer receber contato de retorno"

**Files:**

- Modify: `src/modules/patients/fields.ts` (campo `noReturnContact: boolean`, padrão false), `src/modules/patients/patients.ts` (create/update/get levam o campo), `src/app/admin/(painel)/pacientes/patient-form.tsx` (checkbox "Não quer receber contato de retorno")
- Test: `src/modules/patients/fields.test.ts`, `tests/integration/patients.test.ts`

- [ ] **Step 1:** Unit: o schema aceita `noReturnContact: "on"`/ausente como true/false (no mesmo jeito dos outros checkboxes do formulário). Integração: `updatePatient` grava e `getPatient` devolve.
- [ ] **Step 2:** Rodar → FALHA.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar → PASSA.
- [ ] **Step 5:** Sem commit.

### Task 4: Página "Retornos" + E2E

**Files:**

- Create: `src/app/admin/(painel)/pacientes/retornos/page.tsx`, `.../retornos/actions.ts`, `.../retornos/contact-button.tsx`
- Modify: `src/app/admin/(painel)/pacientes/page.tsx` (botão "Retornos" ao lado de "Sumidas", só com `clinical`)
- Test: `e2e/returns.spec.ts`

**Interfaces:**

- Consumes: Task 2 inteira; `hasModule(clinic, "clinical")` de `src/modules/clinics/modules.ts`.
- Produces: `markReturnContactedAction(patientId: unknown): Promise<{ ok: boolean }>` (`requireAdmin`, `z.uuid()`, passa `{ userId, isRoot }`, `revalidatePath`).

- [ ] **Step 1: E2E que falha:** com o módulo `clinical` ligado e uma paciente com retorno vencido, o painel mostra "Valor recuperado em <mês> (estimado)" e a paciente; o link "WhatsApp" tem `href` começando por `https://wa.me/` e não contém o nome do serviço; clicar mostra "Contatada em"; com o módulo desligado, `/admin/pacientes/retornos` dá 404 e o botão não aparece.
- [ ] **Step 2:** Rodar `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" npx pnpm@10.28.0 test:e2e e2e/returns.spec.ts` → FALHA.
- [ ] **Step 3:** Página no molde de `sumidas/page.tsx` (`notFound()` sem o módulo). Topo: `PageHeader` "Retornos", eyebrow "Retorno vencido ou nos próximos 7 dias, sem horário marcado"; cartão "Valor recuperado em dezembro (estimado): R$ X · N atendimentos" com a nota "Soma o que foi realizado por quem você chamou até 30 dias antes de marcar. Sessão de pacote conta zero." Cada linha: nome (link à ficha), "Retorno: dd/mm" ou "Retorno venceu em dd/mm", último serviço, "Contatada em dd/mm" se houver; botões "WhatsApp" (`contact-button.tsx`: `<a target="_blank">` cujo `onClick` chama a action sem impedir a abertura, para não cair no bloqueio de pop-up) e "Agendar". Sem telefone: sem botão. Root vê a página; o botão fica desativado.
- [ ] **Step 4:** Rodar E2E → PASSA; rodar `npx pnpm@10.28.0 lint`, `npx tsc --noEmit`, `test:unit`, `test:integration`.
- [ ] **Step 5:** Revisão final independente (um revisor em contexto novo sobre o diff inteiro). Sem commit: mostrar ao Guilherme e pedir OK.

## Fora desta entrega

Monitoramento do root para retornos, filtro por profissional, contar contatos na linha do tempo (entra com a B), e preço gravado no atendimento (hoje usa o preço atual do serviço, por isso "estimado").
