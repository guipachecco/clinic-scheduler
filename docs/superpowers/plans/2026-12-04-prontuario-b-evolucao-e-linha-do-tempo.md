# Prontuário, entrega B: evolução por sessão e linha do tempo — plano

> **Para quem executa:** usar superpowers:executing-plans (execução na própria sessão, uma revisão independente no fim). Passos com `- [ ]`. **Nada de commit, push, merge ou migração em produção sem OK do Guilherme**, um de cada vez.

**Objetivo:** a profissional registra a evolução de cada atendimento (ou avulsa), conclui e ela trava; correção vira adendo. Na ficha, uma linha do tempo junta atendimentos, anamneses, evoluções e pagamentos.

**Arquitetura:** uma migração (`0051_clinical_notes.sql`) com duas tabelas (`clinical_notes`, `clinical_note_addenda`), RLS só para `app_panel`, gatilhos de trava e uma contagem nova em `platform_clinical_usage()`. Um módulo novo `src/modules/clinical-notes/` com as funções de dados (no jeito de `anamnesis.ts`: `clinicId` da sessão, `Actor`, `inClinic`, auditoria só com ids). Telas em `src/app/admin/(painel)/pacientes/[id]/evolucoes/`, um bloco na página do atendimento e um bloco "Linha do tempo" na ficha. Tudo só com o módulo `clinical` ligado.

**Tecnologia:** Next 16 (App Router, Server Actions), Drizzle + Postgres (Neon), Zod, Vitest (unit + integration), Playwright (Edge local).

**Desenho:** [2026-12-03-prontuario-e-diario-design.md](../specs/2026-12-03-prontuario-e-diario-design.md), seções 2, 7, "Regras do banco", "Guarda e LGPD" e "Testes". Plano anterior: [entrega A](2026-12-03-prontuario-a-anamnese-por-link.md).

## Conferência: o desenho ainda bate com o código?

Bate, com estes ajustes (nenhum muda decisão do Guilherme):

| Desenho diz                              | Código hoje                                                                      | O que o plano faz                                                                                                                     |
| ---------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| "Atendimento realizado"                  | `appointments.status = 'completed'`; de `completed` pode ir a `no_show` e voltar | "Registrar evolução" só com `completed`. Se o atendimento mudar depois, a evolução fica.                                              |
| "Puxa os produtos já baixados"           | `listAppointmentUsage()` em `src/modules/stock/stock.ts` (com `reversed`)        | Ao criar a evolução do atendimento, copia nome e quantidade das baixas **não desfeitas**; lote e validade em branco. Nada no estoque. |
| "Guarda a profissional escolhida"        | `professionals` tem `name` e `registration`; nunca é apagada (só inativada)      | Guarda `professional_id` (FK composta) **e** cópia de nome e registro, para a concluída não mudar se a profissional for renomeada.    |
| Migração "no próximo número livre"       | main termina em 0049; entrega E em paralelo                                      | Usa **0051**: a 0049 é do perfil da cliente (PR #85) e a 0050 é da entrega E (PR #86), que entrou antes.                                                   |
| "É a mesma" move tudo                    | `src/modules/patients/links.ts` move tabela por tabela                           | Acrescenta `clinical_notes`. Adendo não tem `patient_id`: vai junto pela evolução.                                                    |
| Anonimizar recusa com evolução concluída | `anonymizePatient` já recusa com `has_clinical_record` e apaga anamneses         | Acrescenta a checagem de evolução concluída e apaga os rascunhos de evolução. Mesma mensagem que já existe.                           |
| Monitoramento mostra "evoluções"         | `platform_clinical_usage()` com 4 contagens, mostradas em `/admin/monitoramento` | Função recriada com `notes_completed` (30 dias); uma coluna a mais.                                                                   |
| Linha do tempo: fotos, termos, check-ins | Tabelas ainda não existem (C e D)                                                | B mostra atendimentos, anamneses, evoluções e pagamentos (só com Financeiro). C e D acrescentam os seus.                              |

## Regras gerais (valem para todas as tarefas)

- Módulo `clinical` desligado: nada de evolução nem linha do tempo aparece; as funções devolvem `null` / `{ ok: false }`.
- `app_panel` só na própria clínica (RLS por `app.clinic_id`). `app_client`, `app_auth` e `app_platform`: **sem acesso** às tabelas novas.
- Root: lê dentro da clínica aberta; **criar, salvar, concluir, apagar e adendo recusam `isRoot`**. Cada abertura de evolução vai para `audit_logs` com `root: true`.
- Auditoria só com ids: `entity_type = 'clinical_note'`, `changes = { patientId }` (+ `root: true`). Texto da evolução **nunca** em log, auditoria, erro, URL, título de página ou armazenamento do navegador.
- Rascunho edita e apaga. Concluída trava no banco (gatilho). Adendo nunca muda nem some.
- Autoria: a tela diz **"Registrado pela conta da clínica"** (o login é compartilhado).
- Limites: cada texto até **4000** caracteres; até **30** produtos; produto até 120, lote até 60, validade até 20 (texto livre); adendo 1–4000.
- Comandos: `npx pnpm@10.28.0 …`; integração com `TEST_DATABASE_URL=postgres://clinic:clinic@localhost:5432/<banco>`; E2E com `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"`.

## Foco da revisão (o que pode morder e que os testes precisam fixar)

1. **Duas abas salvando o mesmo rascunho** (login compartilhado): a segunda recebe "conflito" e não sobrescreve → teste na Tarefa 2.
2. **Concluir e apagar ao mesmo tempo:** a concluída nunca some → gatilho (Tarefa 1) + teste na Tarefa 2.
3. **Dois cliques em "Registrar evolução":** abre a mesma, não cria outra → índice único (Tarefa 1) + teste na Tarefa 2.
4. **Atendimento de outra paciente ou clínica** como `appointmentId`: recusa → FK composta + teste na Tarefa 2.
5. **Profissional de outra clínica** no salvar: recusa → FK composta + teste na Tarefa 2.

---

### Tarefa 1: Migração 0051 e esquema

**Arquivos:**

- Criar: `src/db/schema/clinical-notes.ts`; exportar em `src/db/schema/index.ts`
- Criar: `drizzle/0051_clinical_notes.sql` (gerar com `db:generate`, depois acrescentar à mão RLS, grants, gatilhos e a função) + o `meta/` gerado
- Teste: `tests/integration/clinical-notes-db.test.ts`

**`clinical_notes`:** `id`, `clinic_id` (FK clinics, restrict), `patient_id`, `appointment_id` (nulo = avulsa), `professional_id`, `professional_name` (1–60), `professional_registration` (nulo, até 40), `performed_on` (date), `status` (`text` com CHECK `in ('draft','completed')`, sem enum novo), `procedure`, `complication`, `guidance`, `next_steps` (texto, default `''`, CHECK até 4000 cada), `products` (jsonb, default `'[]'`, CHECK array, até 30 itens, `pg_column_size <= 50000`), `completed_at`, `created_by_user_id`, `updated_by_user_id` (FK users, set null), `created_at`, `updated_at`.

- FKs compostas `restrict`: `(clinic_id, patient_id)` → patients; `(clinic_id, appointment_id)` → appointments; `(clinic_id, professional_id)` → professionals.
- `unique(clinic_id, id)`; índice único parcial `clinical_notes_appointment_idx` em `(appointment_id) where appointment_id is not null`; índice `(clinic_id, patient_id, performed_on desc)`.
- CHECK `(status = 'completed') = (completed_at is not null)`.

**`clinical_note_addenda`:** `id`, `clinic_id`, `note_id`, `body` (1–4000), `created_by_user_id` (set null), `created_at`. FK `(clinic_id, note_id)` → `clinical_notes(clinic_id, id)` restrict. Índice `(note_id, created_at)`.

**À mão no SQL:**

- RLS nas duas, política `FOR ALL TO app_panel` igual à de `clinical_links` (0048). `clinical_notes`: GRANT SELECT, INSERT, UPDATE, DELETE. `clinical_note_addenda`: GRANT SELECT, INSERT.
- Gatilho `clinical_notes_locked` (BEFORE UPDATE OR DELETE), no molde de `anamneses_locked`: rascunho passa; concluída só aceita UPDATE que mude `patient_id`/`updated_at` ou ponha `created_by_user_id`/`updated_by_user_id` em nulo. Erro `23514`, constraint `clinical_notes_locked`.
- Gatilho `clinical_note_addenda_locked`: recusa DELETE; UPDATE só se a única mudança for `created_by_user_id` virar nulo.
- Gatilho BEFORE INSERT no adendo: recusa se a evolução não estiver concluída (`23514`).
- `DROP FUNCTION platform_clinical_usage(); CREATE FUNCTION …` com as mesmas colunas **mais** `notes_completed integer` (concluídas nos últimos 30 dias). Mesmo REVOKE/GRANT da 0048.

- [ ] **Passo 1: testes que falham** em `clinical-notes-db.test.ts` (`db` de `@/db/owner`, `inClinic`, `otherClinic`, `pgCode`, como em `anamnesis-db.test.ts`):
  - `it.each(["app_client","app_auth","app_platform"])("%s não lê evolução nem adendo")` → `42501` nas duas tabelas.
  - "o painel de outra clínica não vê evolução" → lista vazia.
  - "evolução não aponta para atendimento, paciente ou profissional de outra clínica" → `23503` em cada.
  - "um atendimento tem uma evolução só" → segunda `23505`; duas avulsas da mesma paciente passam.
  - "rascunho edita e apaga".
  - "concluída recusa alterar e apagar" → `23514` ao mudar `procedure`, `status` para `draft` e no DELETE.
  - "concluída troca de paciente na mesma clínica" → passa.
  - "adendo só em concluída e nunca muda" → em rascunho `23514`; em concluída passa; dono: UPDATE do `body` e DELETE `23514`; painel: UPDATE/DELETE `42501`.
  - "monitoramento conta evoluções concluídas" → `platform_clinical_usage()` via `platformDb` traz `notes_completed = 1`.
- [ ] **Passo 2:** `npx pnpm@10.28.0 test:integration tests/integration/clinical-notes-db.test.ts` → falha (tabela não existe).
- [ ] **Passo 3:** esquema, `db:generate`, completar o SQL. Conferir que saiu `0051_…` e nenhum ALTER inesperado.
- [ ] **Passo 4:** rodar de novo → passa. `anamnesis-db.test.ts` e `platform-monitoring.test.ts` → continuam passando.

---

### Tarefa 2: Funções de dados da evolução

**Arquivos:**

- Criar: `src/modules/clinical-notes/fields.ts` (Zod puro) + `fields.test.ts`
- Criar: `src/modules/clinical-notes/notes.ts` (`import "server-only"`)
- Teste: `tests/integration/clinical-notes.test.ts`

**Interfaces (produz):**

```ts
// fields.ts
export type NoteProduct = {
  name: string;
  quantity: number | null;
  lot: string;
  expiry: string;
};
export type NoteInput = {
  professionalId: string;
  performedOn: string;
  procedure: string;
  complication: string;
  guidance: string;
  nextSteps: string;
  products: NoteProduct[];
};
export const noteInputSchema: z.ZodType<NoteInput>; // trim, limites das Regras gerais, quantity inteiro 1–999 ou null
export const NOTE_STATUS_LABELS: Record<"draft" | "completed", string>; // "Rascunho", "Concluída"

// notes.ts  (Actor vem de @/modules/anamnesis/anamnesis)
export type NoteListItem = {
  id: string;
  performedOn: string;
  status: "draft" | "completed";
  appointmentId: string | null;
  professionalName: string;
  updatedAt: Date;
};
export type NoteRecord = NoteListItem &
  NoteInput & {
    patientId: string;
    professionalRegistration: string | null;
    completedAt: Date | null;
    addenda: { id: string; body: string; createdAt: Date }[];
  };

export function listNotes(
  clinicId: string,
  patientId: string,
): Promise<NoteListItem[] | null>;
export function getNote(
  clinicId: string,
  patientId: string,
  id: string,
): Promise<NoteRecord | null>;
export function latestProcedure(
  clinicId: string,
  patientId: string,
): Promise<string | null>;
export function openNoteForAppointment(
  clinicId: string,
  appointmentId: string,
  actor: Actor,
): Promise<{ ok: true; id: string; patientId: string } | { ok: false }>;
export function createLooseNote(
  clinicId: string,
  patientId: string,
  actor: Actor,
  today: string,
): Promise<{ ok: true; id: string } | { ok: false }>;
export function saveNote(
  clinicId: string,
  patientId: string,
  id: string,
  input: { note: unknown; expectedUpdatedAt: string },
  actor: Actor,
  today: string,
): Promise<
  | { ok: true; updatedAt: string }
  | {
      ok: false;
      reason: "not_found" | "conflict" | "invalid";
      fieldErrors?: Record<string, string>;
    }
>;
export function completeNote(
  clinicId: string,
  patientId: string,
  id: string,
  expectedUpdatedAt: string,
  actor: Actor,
): Promise<{ ok: true } | { ok: false; reason?: "conflict" | "incomplete" }>;
export function deleteNote(
  clinicId: string,
  patientId: string,
  id: string,
  actor: Actor,
): Promise<{ ok: boolean }>;
export function addAddendum(
  clinicId: string,
  patientId: string,
  id: string,
  body: unknown,
  actor: Actor,
): Promise<{ ok: boolean }>;
export function recordNoteViewed(
  clinicId: string,
  patientId: string,
  id: string,
  actor: Actor,
): Promise<void>;
```

**O que o código decide:**

- Escopo: clínica com `clinical`, paciente da clínica e não anonimizada (papel de `templatesInScope`; escritas travam a paciente com `FOR SHARE`). Id que não é UUID → `null` / `{ ok: false }`.
- Root: toda escrita `{ ok: false }`; `openNoteForAppointment` só abre a existente.
- `openNoteForAppointment`: atendimento `completed`. Já existe → devolve. Senão cria rascunho com `performed_on` = dia do atendimento no fuso da clínica, profissional do atendimento, produtos de `listAppointmentUsage` não desfeitos (`{ name: productName, quantity, lot: "", expiry: "" }`). Dois cliques juntos: `ON CONFLICT DO NOTHING` no índice único e reler.
- `createLooseNote`: rascunho avulso com `performed_on = today` e a primeira profissional ativa.
- `saveNote`: só rascunho; versão por `updatedAt` como `saveAnamnesis` (com `nextUpdatedAt`); data real e não futura; profissional ativa ou a já gravada; copia nome e registro. `clinical_note.updated` no máximo a cada 30 min (exportar `auditedRecently` de `anamnesis.ts`).
- `completeNote`: só rascunho, mesma versão; `incomplete` se "O que foi feito" vazio. Grava `completed_at = now()`.
- `latestProcedure`: `procedure` da concluída mais recente (por `performed_on`, depois `completed_at`). Nunca lote, intercorrência nem conduta.
- `recordNoteViewed`: uma entrada por conta a cada 30 min.
- Ações auditadas: `clinical_note.created|updated|completed|deleted|addendum|viewed`.

- [ ] **Passo 1: unitários** em `fields.test.ts`: aceita entrada válida; recusa texto de 4001; recusa 31 produtos; `quantity` 0 recusa e `null` aceita; apara espaços.
- [ ] **Passo 2: integração** em `clinical-notes.test.ts` (dados fictícios criados e apagados no teste):
  - "módulo desligado: nada" → `listNotes` `null`; `openNoteForAppointment` `{ ok: false }`.
  - "abre a evolução do atendimento realizado com os produtos baixados" → uma baixa ativa e uma desfeita; vem só a ativa, `lot: ""`; estoque do produto igual.
  - "atendimento não realizado não abre evolução".
  - "dois cliques abrem a mesma evolução" → `Promise.all` de duas chamadas, mesmo id.
  - "atendimento de outra clínica" → `{ ok: false }`.
  - "salva, conflita com versão velha, conclui e trava" → versão antiga `conflict`; depois de concluir, `saveNote` e `deleteNote` `{ ok: false }`.
  - "concluir sem procedimento" → `incomplete`.
  - "profissional de outra clínica" → `invalid`.
  - "adendo só depois de concluir" → em rascunho `false`; depois `true`; `getNote` traz o adendo.
  - "usar a última como base copia só o procedimento" → devolve o texto da concluída e ignora o rascunho mais novo.
  - "root lê e registra, não grava" → `getNote` funciona; as 5 escritas recusam; `recordNoteViewed` grava `changes.root = true`; segunda abertura em 30 min não grava outra.
  - "auditoria só com ids" → nenhum `changes` de `clinical_note.*` contém o texto do procedimento.
- [ ] **Passo 3:** rodar → falham. **Passo 4:** implementar. **Passo 5:** rodar → passam.

---

### Tarefa 3: "É a mesma" e anonimização

**Arquivos:**

- Modificar: `src/modules/patients/links.ts` (junto do `update(anamneses)`, ~linha 200)
- Modificar: `src/modules/patients/patients.ts` (`anonymizePatient`, ~linhas 563–585)
- Teste: acrescentar em `tests/integration/clinical-notes.test.ts`

- [ ] **Passo 1: testes que falham:**
  - "É a mesma leva as evoluções, inclusive a concluída" → depois de confirmar o vínculo, `listNotes` da ficha existente traz as duas.
  - "anonimizar recusa com evolução concluída" → `{ ok: false, reason: "has_clinical_record" }`, nada apagado.
  - "anonimizar sem concluída apaga os rascunhos" → `ok: true`, zero evoluções da paciente.
- [ ] **Passo 2:** rodar → falham.
- [ ] **Passo 3:** `links.ts`: `update(clinicalNotes).set({ patientId: existingId })` com o filtro das anamneses. `patients.ts`: checar `clinical_notes` concluída junto da anamnese; apagar os rascunhos antes de anonimizar.
- [ ] **Passo 4:** rodar este teste, `patients.test.ts` e `patient-links.test.ts` → passam.

---

### Tarefa 4: Telas da evolução

**Arquivos:**

- Criar: `src/app/admin/(painel)/pacientes/[id]/evolucoes/actions.ts` (Server Actions no molde de `anamneses/actions.ts`: Zod nos ids, `getPanelContext` em salvar, nunca devolve erro interno)
- Criar: `src/app/admin/(painel)/pacientes/[id]/evolucoes/[evolucaoId]/page.tsx` (título fixo "Evolução"; chama `recordNoteViewed`)
- Criar: `…/evolucoes/[evolucaoId]/note-form.tsx` e `addendum-form.tsx` (cliente)
- Criar: `src/app/admin/(painel)/pacientes/[id]/evolucoes.tsx` (lista na ficha + "Nova evolução avulsa")
- Modificar: `src/app/admin/(painel)/pacientes/[id]/page.tsx` (mostra `Evolucoes` com `moduleActive(session, "clinical")`)
- Modificar: `src/app/admin/(painel)/agenda/[id]/page.tsx` (SectionCard "Evolução": "Registrar evolução", ou "Abrir evolução" se existe, com `clinical` ligado e status `completed`)

**Ações:** `openForAppointmentAction(appointmentId)` e `createLooseAction(patientId)` → `redirect` para a evolução; `saveNoteAction`, `completeNoteAction`, `deleteNoteAction` (redirect para a ficha), `addAddendumAction`. Root não vê botões de gravar.

**Rascunho:** "Profissional" (select), "Data", "O que foi feito", "Produtos e lotes" (produto, quantidade, lote, validade; adicionar/remover linha), "Intercorrência", "Orientação", "Próxima conduta". Botões "Salvar rascunho", "Concluir" (confirma: "Depois de concluída, a evolução não muda. Correções viram adendo."), "Apagar rascunho" (confirma). "Usar a última como base" só com `latestProcedure` não nulo; preenche "O que foi feito" (confirma se já houver texto). Salvar explícito, sem autosave. Conflito: "Alguém salvou esta evolução em outra aba. Recarregue para ver a versão nova." Texto fixo "Registrado pela conta da clínica".

**Concluída:** só leitura, "Concluída em dd/mm/aaaa hh:mm", adendos com data e "Adicionar adendo" (não para root).

- [ ] **Passo 1:** escrever telas e ações.
- [ ] **Passo 2:** `npx pnpm@10.28.0 typecheck` e `lint` → sem erros.
- [ ] **Passo 3:** conferir no navegador local (clínica "teste" com `clinical`): criar, salvar, concluir, adendo. O E2E da Tarefa 6 fixa isso.

---

### Tarefa 5: Linha do tempo da ficha

**Arquivos:**

- Criar: `src/modules/clinical-notes/timeline-merge.ts` (puro) + `timeline-merge.test.ts`
- Criar: `src/modules/clinical-notes/timeline.ts` (`server-only`)
- Criar: `src/app/admin/(painel)/pacientes/[id]/timeline.tsx`
- Modificar: `src/app/admin/(painel)/pacientes/[id]/page.tsx` (bloco "Linha do tempo" com `clinical`; lê `searchParams.linha`)
- Teste: `tests/integration/clinical-timeline.test.ts`

```ts
export type TimelineKind = "appointment" | "anamnesis" | "note" | "payment";
export type TimelineItem = {
  kind: TimelineKind;
  id: string;
  on: string /* yyyy-mm-dd */;
  at: Date;
  title: string;
  detail: string | null;
  href: string | null;
};
export function mergeTimeline(
  groups: TimelineItem[][],
  kind: TimelineKind | null,
  limit: number,
): TimelineItem[];
export function getTimeline(
  clinicId: string,
  patientId: string,
  options: {
    kind: TimelineKind | null;
    finance: boolean;
    limit?: number; /* 100 */
  },
): Promise<TimelineItem[] | null>;
```

- Só tabelas existentes: atendimentos (`title` = serviço, `detail` = status), anamneses dos modelos disponíveis (`title` = modelo, `detail` = situação), evoluções (`title` = "Evolução", `detail` = situação + profissional), pagamentos só com `finance` (`receipts` e `payments` não estornados; `title` = "Pagamento", `detail` = valor). **Nenhum texto clínico** entra na linha do tempo, por isso ela não precisa de auditoria própria.
- `mergeTimeline`: junta, filtra pelo tipo, ordena por `on` desc e `at` desc, corta em `limit`.
- Filtro: "Tudo · Atendimentos · Anamneses · Evoluções · Pagamentos" com `?linha=atendimentos|anamneses|evolucoes|pagamentos` (só o tipo vai na URL). "Pagamentos" some sem Financeiro. Ao cortar: "Mostrando os 100 mais recentes".

- [ ] **Passo 1: unitários** em `timeline-merge.test.ts`: ordena por data e hora; filtra por tipo; corta no limite.
- [ ] **Passo 2: integração** em `clinical-timeline.test.ts`: junta atendimento, anamnese, evolução e recebimento; sem `finance` não traz pagamento; estornado não aparece; módulo desligado e outra clínica `null`; nenhum `title`/`detail` contém o texto do procedimento.
- [ ] **Passo 3:** rodar → falham. **Passo 4:** implementar. **Passo 5:** rodar → passam.

---

### Tarefa 6: Monitoramento e E2E

**Arquivos:**

- Modificar: `src/modules/platform/monitoring.ts` (`ClinicalUsage.notesCompleted`, de `notes_completed`)
- Modificar: `src/app/admin/(root)/monitoramento/page.tsx` (coluna "Evoluções (30 dias)" ao lado de "Para revisar")
- Modificar: `tests/integration/platform-monitoring.test.ts` (campo novo)
- Criar: `e2e/evolucao.spec.ts` (clínica de `FICHA_CLINIC_SLUG` com `TEST_ADMIN_FICHA` e `TEST_ROOT_ANAMNESIS`, que já têm `clinical`; ids fictícios próprios)

- [ ] **Passo 1: E2E** (serial, dados fictícios):
  - "clínica registra e conclui a evolução do atendimento" → atendimento realizado com uma baixa; "Registrar evolução" traz o produto; preenche lote; "Concluir"; tela só leitura com "Registrado pela conta da clínica".
  - "correção vira adendo" → adendo aparece com a data.
  - "usar a última como base copia só o procedimento" → nova avulsa; o botão preenche "O que foi feito" e deixa lote e intercorrência vazios.
  - "linha do tempo filtra por tipo" → "Evoluções" mostra só evoluções.
  - "nada da evolução no navegador nem na URL" → `localStorage`/`sessionStorage` vazios, título "Evolução", URL só com ids.
  - "root lê e não grava" → abre a concluída sem botões de gravar.
  - "sem rolagem lateral a 360 px".
- [ ] **Passo 2:** `npx pnpm@10.28.0 test:e2e e2e/evolucao.spec.ts` (Edge) → passa. `ficha.spec.ts`, `anamnesis.spec.ts`, `root-monitoring.spec.ts` → continuam passando.

---

### Tarefa 7: Verificação final e revisão independente

- [ ] `lint`, `typecheck`, `format:check`, `test:unit`, `test:integration` (Postgres local) e E2E completo → verdes (ou listar o que falha e se já falhava na main).
- [ ] Revisão independente do diff inteiro (revisor novo, modelo mais capaz), com foco no "Foco da revisão", isolamento e root.
- [ ] Corrigir o que a revisão achar.
- [ ] Atualizar a linha de situação do desenho: "Entrega B construída em 04/12/2026 na branch `feat/evolucao-sessao`, ainda não publicada" e citar este plano.
- [ ] **Parar e pedir OK ao Guilherme** para o commit. Depois, um de cada vez: push; migração em produção (adaptar `zemana\migrar-producao-0048.ps1` para 0051, ele roda); conferir `/admin/monitoramento`; merge.

## Fora desta entrega

PDF da evolução (vem com "Exportar PDF" do prontuário), fotos, termos e check-ins na linha do tempo (C e D), "Meu acompanhamento" (D), autosave da evolução.
