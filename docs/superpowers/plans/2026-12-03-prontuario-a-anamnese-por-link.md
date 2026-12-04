# Anamnese por especialidade e por link (entrega A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A clínica escolhe um modelo de anamnese, manda um link, a paciente responde pelo celular sem senha, e a profissional revisa com alertas de saúde à vista.

**Architecture:** Estende `src/modules/anamnesis`. Um módulo novo `clinical` libera quatro modelos. O link público roda como `app_client` por funções `SECURITY DEFINER` que recebem só hashes. Nenhum serviço nem dependência nova.

**Tech Stack:** Next 16, React, Drizzle, PostgreSQL com RLS, Zod, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-03-prontuario-e-diario-design.md` (itens 1, Links, Regras do banco, Guarda)

## Global Constraints

- Branch `feat/anamnese-por-link`, em worktree novo criado de `origin/main`. **Não usar** o checkout atual: ele tem trabalho não commitado de outra frente.
- **Cada commit, push, migração em produção e merge precisa do OK do Guilherme**, um de cada vez. Migração em produção **antes** do merge. Nunca apagar worktree.
- Migração: próximo número livre na hora (`git ls-tree origin/main drizzle/`). O perfil da cliente também quer a 0048. Abaixo, `NNNN`.
- `clinical` nasce **desligado**, inclusive em clínica nova.
- Respostas nunca vão para log, `audit_logs.changes`, mensagem de erro, URL ou armazenamento do navegador.
- O modelo `integrativa-ads-v1` e a Grais continuam exatamente como hoje.
- Código do link: 256 bits; banco guarda só SHA-256; validade 7 dias; um envio; 5 erros de nascimento travam.
- Um link nunca mostra dado antigo da paciente, nem o nome dela.
- Textos em português. Comentários no código em inglês, como no resto.
- Sem Docker nem pnpm nesta máquina: `node_modules/.bin/vitest run --project unit`, `tsc`, `eslint`. Integração e E2E rodam na CI. `prettier --write` só nos arquivos alterados (CRLF).
- Os modelos ficam em código, mas o módulo **não é ligado para clínica real** até uma profissional de cada área revisar as perguntas.

## Review Focus

- **Dois celulares com o mesmo link:** a segunda verificação derruba a primeira sessão; o celular antigo recebe "link não disponível" e não sobrescreve nada. (Tarefa 4)
- **Toque duplo em "Enviar":** uma submissão só, e a segunda resposta é sucesso, não erro. (Tarefa 4)
- **Conexão cai ao salvar uma parte:** o texto continua na tela e dá para tentar de novo. (Tarefa 6)
- **A clínica desliga o módulo, anonimiza ou cancela com a paciente preenchendo:** salvar é recusado e nada é gravado. (Tarefa 4)
- **Nascimento errado na ficha:** ao corrigir a data, o link travado não volta sozinho; a clínica gera outro. (Tarefa 4)

## Arquivos

| Arquivo                                       | Responsabilidade                                                          |
| --------------------------------------------- | ------------------------------------------------------------------------- |
| `src/modules/clinics/modules.ts`              | Módulo `clinical` e lista padrão                                          |
| `drizzle/NNNN_clinical_anamnesis.sql`         | Módulo, estados, colunas, `clinical_links`, trava, funções, monitoramento |
| `src/db/schema/anamnesis.ts`, `clinic.ts`     | Espelho da migração                                                       |
| `src/modules/anamnesis/template.ts`           | Tipo e registro de modelos                                                |
| `src/modules/anamnesis/clinical-templates.ts` | Os quatro modelos (dados puros)                                           |
| `src/modules/anamnesis/alerts.ts`             | Alertas (funções puras)                                                   |
| `src/modules/anamnesis/anamnesis.ts`          | Escopo por modelo, estados, root, trava                                   |
| `src/modules/anamnesis/links.ts`              | Lado da clínica: criar, renovar, cancelar                                 |
| `src/modules/anamnesis/public-link.ts`        | Lado da paciente                                                          |
| `src/app/[slug]/ficha/*`                      | Página pública                                                            |
| `src/components/anamnesis-question.tsx`       | `QuestionField` e `OptionPill`, extraídos do formulário do painel         |

---

### Task 1: Módulo `clinical`, modelos e alertas

**Files:**

- Modify: `src/modules/clinics/modules.ts`, `clinics.ts:195`, `fields.ts:47`, `src/app/admin/(root)/clinicas/clinic-form.tsx:33`, `src/modules/anamnesis/template.ts`
- Create: `src/modules/anamnesis/clinical-templates.ts`, `alerts.ts`
- Test: `modules.test.ts`, `modules-drift.test.ts`, `clinical-templates.test.ts`, `alerts.test.ts`, `fields.test.ts` (passa sem mudar)

**Interfaces — Produces:**

- `CLINIC_MODULES` ganha `"clinical"` no fim (rótulo "Prontuário"); `DEFAULT_CLINIC_MODULES: readonly ClinicModule[]` (os seis de hoje)
- `Option = { value: string; label: string; alert?: true }`
- `INTEGRATIVE_TEMPLATE_ID = "integrativa-ads-v1"` (mantém `CURRENT_TEMPLATE_ID` como o mesmo valor)
- `CLINICAL_TEMPLATE_IDS = ["facial-v1","corporal-v1","injetaveis-v1","odonto-v1"] as const`; `isClinicalTemplate(id: string): boolean`
- `availableTemplates(clinic: { anamnesisTemplate: string | null; modules: readonly string[] }): AnamnesisTemplate[]`
- `alertsOf(template: AnamnesisTemplate, answers: Answers): string[]`

- [ ] **Step 1: Testes que falham**

```ts
expect(CLINIC_MODULES.at(-1)).toBe("clinical");
expect(DEFAULT_CLINIC_MODULES).not.toContain("clinical");

// availableTemplates
expect(ids({ anamnesisTemplate: null, modules: [] })).toEqual([]);
expect(ids({ anamnesisTemplate: "integrativa-ads-v1", modules: [] })).toEqual([
  "integrativa-ads-v1",
]);
expect(ids({ anamnesisTemplate: null, modules: ["clinical"] })).toEqual([
  ...CLINICAL_TEMPLATE_IDS,
]);
expect(
  ids({ anamnesisTemplate: "integrativa-ads-v1", modules: ["clinical"] }),
).toHaveLength(5);

// each clinical template: unique section, question and option ids; has the question ids below
// alerts
expect(alertsOf(facial, { saude_gestante: "sim" })).toEqual([
  "Está grávida ou amamentando?: Sim",
]);
expect(alertsOf(facial, { saude_gestante: "nao" })).toEqual([]);
expect(alertsOf(facial, { saude_gestante: ["sim"] as never })).toEqual([]);
expect(alertsOf(facial, {})).toEqual([]);
```

O teste de drift passa a comparar o padrão com `DEFAULT_CLINIC_MODULES` e o CHECK com `CLINIC_MODULES`, no esquema e na migração `NNNN`. A 0027 já aplicada sai do teste.

- [ ] **Step 2:** `node_modules/.bin/vitest run --project unit src/modules/clinics src/modules/anamnesis`. Esperado: FAIL (nomes inexistentes; o drift só passa na Tarefa 2).

- [ ] **Step 3: Implementar.** Os três pontos que usam `CLINIC_MODULES` como padrão passam a `DEFAULT_CLINIC_MODULES`. Perguntas abaixo; (!) é `alert` em "sim"; "sim/não" é `single` com valores `sim` e `nao`.

Comum aos quatro, seção `saude` "Sua saúde", `copy: true`:

| id                     | Pergunta                                          | Tipo                                                                                                                                                                                                                        |
| ---------------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `saude_gestante`       | Está grávida ou amamentando?                      | sim/não (!)                                                                                                                                                                                                                 |
| `saude_alergia`        | Tem alguma alergia?                               | sim/não (!)                                                                                                                                                                                                                 |
| `saude_alergia_quais`  | A quê?                                            | long                                                                                                                                                                                                                        |
| `saude_anticoagulante` | Usa anticoagulante ou remédio que afina o sangue? | sim/não (!)                                                                                                                                                                                                                 |
| `saude_isotretinoina`  | Usou isotretinoína nos últimos 6 meses?           | sim/não (!)                                                                                                                                                                                                                 |
| `saude_medicamentos`   | Quais remédios e suplementos usa?                 | long                                                                                                                                                                                                                        |
| `saude_marcapasso`     | Tem marca-passo ou implante eletrônico?           | sim/não (!)                                                                                                                                                                                                                 |
| `saude_condicoes`      | Tem ou teve alguma destas condições?              | multi, todas (!): `diabetes` Diabetes, `pressao` Pressão alta, `coracao` Doença do coração, `epilepsia` Epilepsia, `cancer` Câncer, `autoimune` Doença autoimune, `trombose` Trombose, `queloide` Queloide, `herpes` Herpes |
| `saude_cirurgias`      | Já fez cirurgias? Quais e quando?                 | long                                                                                                                                                                                                                        |
| `saude_contato`        | Contato de emergência (nome e telefone)           | text                                                                                                                                                                                                                        |

Depois, uma seção própria, `copy: true`, e uma final `observacoes`, `copy: false`, com `observacoes_expectativa` "O que você espera do tratamento?" e `observacoes_outros` "Quer contar mais alguma coisa?" (long).

| Modelo (título)                            | Seção própria                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `facial-v1` (Anamnese facial)              | `facial_queixa` O que incomoda na sua pele? (long); `facial_rotina` Quais produtos usa no rosto? (long); `facial_acidos` Usa ácidos ou retinol? sim/não (!); `facial_sol` Tomou sol ou fez bronzeamento nos últimos 15 dias? sim/não (!); `facial_procedimentos` Quais procedimentos já fez no rosto? (long)                                                                                                                                               |
| `corporal-v1` (Anamnese corporal)          | `corporal_queixa` O que incomoda no seu corpo? (long); `corporal_protese` Tem prótese metálica ou DIU? sim/não (!); `corporal_varizes` Tem varizes ou má circulação? sim/não (!); `corporal_habitos` Como são sua alimentação, água, sono e exercícios? (long); `corporal_procedimentos` Quais procedimentos corporais já fez? (long)                                                                                                                      |
| `injetaveis-v1` (Anamnese para injetáveis) | `injetaveis_area` Quais áreas quer tratar? (long); `injetaveis_previos` Já fez toxina ou preenchimento? Quando e qual produto? (long); `injetaveis_reacao` Já teve reação a toxina, preenchedor ou anestésico? sim/não (!); `injetaveis_neuro` Tem doença neuromuscular? sim/não (!); `injetaveis_infeccao` Está com infecção ou ferida na área? sim/não (!); `injetaveis_vacina` Tomou vacina ou fez tratamento dentário nos últimos 15 dias? sim/não (!) |
| `odonto-v1` (Anamnese odontológica)        | `odonto_queixa` Qual é o motivo da consulta? (long); `odonto_anestesia` Já teve reação a anestesia? sim/não (!); `odonto_sangramento` Sangra muito em cortes ou extrações? sim/não (!); `odonto_bisfosfonato` Usa ou usou remédio para osteoporose? sim/não (!); `odonto_bruxismo` Range ou aperta os dentes? sim/não; `odonto_gengiva` A gengiva sangra ao escovar? sim/não; `odonto_fumo` Fuma? sim/não                                                  |

`alertsOf` devolve `"<pergunta>: <opção>"`, na ordem do modelo, e ignora valor de tipo errado.

- [ ] **Step 4:** Mesmo comando: passam todos, menos o drift. Rodar `tsc --noEmit`.
- [ ] **Step 5 (com OK):** `git commit -m "feat(anamnese): módulo prontuário, quatro modelos e alertas"`

---

### Task 2: Migração

**Files:**

- Create: `drizzle/NNNN_clinical_anamnesis.sql` (por `drizzle-kit generate`, completada à mão como as anteriores) e o snapshot
- Modify: `src/db/schema/anamnesis.ts`, `src/db/schema/clinic.ts` (CHECK)
- Test: `tests/integration/anamnesis-db.test.ts`, `clinic-modules-db.test.ts`, `db-roles.test.ts`, `client-access.test.ts`

**Interfaces — Produces:**

- `clinics_modules_check` com `clinical`; o DEFAULT não muda
- `anamnesis_status` ganha `awaiting_patient` e `to_review`. **Não usar esses valores em índice, CHECK ou função SQL da mesma migração** (o PostgreSQL recusa valor de enum novo na mesma transação); só em corpo `plpgsql`
- `anamneses`: `patient_answers jsonb` (o que ela enviou, intocado; mesmo teto de 200000 de `answers`) e `submitted_at timestamptz`; unique `(clinic_id, id)`
- `clinical_links`: `id`, `clinic_id`, `anamnesis_id` (FK composta, `on delete cascade`), `code_hash text unique`, `session_hash text unique null`, `attempts int default 0` (0..5), `expires_at`, `verified_at`, `used_at`, `cancelled_at`, `created_by_user_id` (set null), `created_at`. Índice único parcial: um por `anamnesis_id` com `used_at is null and cancelled_at is null`
- RLS ligada; `app_panel` SELECT/INSERT/UPDATE/DELETE só na clínica; `app_client`, `app_auth` e `app_platform` sem acesso direto
- Funções `plpgsql SECURITY DEFINER SET search_path = public, pg_temp`, `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE` só a `app_client`:
  - `clinical_link_verify(p_slug text, p_code_hash text, p_birth date, p_session_hash text) RETURNS text` → `ok | wrong | gone`
  - `clinical_link_read(p_slug text, p_session_hash text) RETURNS TABLE (template text, answers jsonb)`
  - `clinical_link_save(p_slug text, p_session_hash text, p_answers jsonb, p_submit boolean) RETURNS text` → `saved | submitted | gone`
- `platform_clinical_usage() RETURNS TABLE (clinic_id uuid, links_sent int, links_answered int, links_locked int, to_review int)`, só `app_platform`; contagens dos últimos 30 dias, menos `to_review`, que é o total atual
- Gatilho `anamneses_locked`: em modelo diferente de `integrativa-ads-v1` com `OLD.status = 'completed'`, recusa DELETE e qualquer UPDATE que mude algo além de `patient_id`; erro `23514`

Regras das funções:

- **Válido:** clínica do slug ativa e com `clinical`; link não usado, não cancelado, não vencido, menos de 5 tentativas; anamnese `awaiting_patient`; paciente não anonimizada, sem `pending_link_patient_id` e com `birth_date`. Senão `gone`.
- **Ordem de trava:** paciente `FOR SHARE`, depois anamnese, depois link, sempre relendo tudo após travar. É a mesma ordem de `anonymizePatient` e evita deadlock.
- `verify` errado soma 1 em `attempts`. Certo grava `session_hash` e `verified_at`, substituindo a sessão anterior.
- `read` e `save` valem até 2 h após `verified_at` e nunca além de `expires_at`.
- `save` com `p_submit` grava `answers`, `patient_answers`, `submitted_at = now()`, `to_review`, `used_at`, e uma linha em `audit_logs` (`system`, `anamnesis.submitted`, só `patientId`).
- **Reenvio:** `save` com submit numa sessão já usada devolve `submitted` e não grava nada.

- [ ] **Step 1: Testes que falham**, um `it` para cada:

```ts
it("clinical is off by default and accepted by the check");
it(
  "app_client, app_auth and app_platform cannot select clinical_links or anamneses",
); // 42501
it("the panel of another clinic sees no link");
it("a link cannot point at another clinic's anamnesis"); // 23503
it("a second active link for the same anamnesis is refused"); // 23505
it("a completed clinical anamnesis refuses update and delete"); // 23514
it("a completed clinical anamnesis accepts only a patient_id change");
it("a completed integrative anamnesis can be reopened and deleted, as before");
it(
  "only app_client executes clinical_link_*; only app_platform platform_clinical_usage",
);
```

- [ ] **Step 2:** rodar na CI (ou com Postgres local): FAIL.
- [ ] **Step 3:** escrever a migração e o esquema. Atualizar as listas esperadas em `db-roles` e `client-access`.
- [ ] **Step 4:** `vitest run --project integration` PASS; o drift da Tarefa 1 passa; `drizzle-kit generate` não gera nada novo.
- [ ] **Step 5 (com OK):** `git commit -m "feat(anamnese): migração NNNN, links e trava da anamnese"`

---

### Task 3: Regras do painel por modelo

**Files:**

- Modify: `src/modules/anamnesis/anamnesis.ts`, `.../anamneses/actions.ts`, `pdf/route.ts`, `src/modules/patients/patients.ts` (anonimizar), `pacientes/actions.ts` e `anonymize-form.tsx` (mensagem)
- Test: `tests/integration/anamnesis.test.ts`, `patients.test.ts`

**Interfaces — Produces:**

- `type AnamnesisStatus = "in_progress" | "awaiting_patient" | "to_review" | "completed"`
- `type Actor = { userId: string; isRoot: boolean }` (troca `actorUserId: string` nas funções deste módulo)
- `createAnamnesis(clinicId, patientId, templateId, actor, today)`
- `getPatientAlerts(clinicId, patientId, actor): Promise<{ text: string; takenOn: string }[]>`
- `recordAnamnesisViewed(clinicId, patientId, id, actor): Promise<void>`
- `AnamnesisRecord` e `AnamnesisListItem` ganham `submittedAt: Date | null`; o item de lista ganha `templateTitle: string`
- `anonymizePatient` ganha `reason: "has_clinical_record"`

Regras:

- `patientInScope` passa a olhar `availableTemplates(clinic)`. Cada linha só aparece se o modelo **dela** estiver disponível. Ligar e desligar nunca apaga.
- `createAnamnesis` copia só da mais recente **do mesmo modelo**.
- `saveAnamnesis` e status recusam `awaiting_patient`.
- Transições: modelo clínico `in_progress | to_review → completed`, sem volta. Integrativa como hoje. `setAnamnesisStatus` continua só com `in_progress | completed`.
- `deleteAnamnesis`: clínico concluído recusa.
- **Root:** em modelo clínico, toda gravação recusa com `not_found`; leitura e PDF permitidos. Integrativa como hoje.
- `recordAnamnesisViewed`: modelo clínico, `anamnesis.viewed`, um por conta e anamnese a cada 30 minutos, com `{ patientId, root: actor.isRoot }`.
- Alertas: `to_review` e `completed`, a mais recente **de cada modelo**, textos repetidos uma vez com a data mais nova. Root recebe `[]` (alerta só dentro da anamnese, que registra a abertura).
- Anonimizar: com anamnese clínica concluída, recusa antes de apagar qualquer coisa. Texto: "Esta paciente tem prontuário concluído. A clínica precisa avaliar o pedido antes de apagar os dados." O resto como hoje (os links caem por cascata).

- [ ] **Step 1: Testes que falham**

```ts
it("a clinic without clinical cannot create a clinical anamnesis");
it(
  "turning clinical off hides its anamneses and keeps the integrative one; on again shows them",
);
it("copies only from the same template");
it("awaiting_patient refuses save and status");
it("a completed clinical anamnesis refuses save, reopen and delete");
it(
  "root reads a clinical anamnesis, the view is audited with root true, and no write is accepted",
);
it("root still edits the integrative one");
it("two views in 30 minutes leave one audit row");
it(
  "alerts: newest per template, deduplicated, in_progress ignored, none for root",
);
it("anonymize refuses with a completed clinical anamnesis and changes nothing");
it("anonymize still deletes drafts, their links and the integrative ones");
```

- [ ] **Step 2:** FAIL. **Step 3:** implementar; as páginas passam `{ userId: session.user.id, isRoot: session.isRoot }`. **Step 4:** PASS e os testes antigos só mudam a assinatura.
- [ ] **Step 5 (com OK):** `git commit -m "feat(anamnese): regras por modelo, root só leitura e guarda"`

---

### Task 4: Links, dos dois lados

**Files:**

- Create: `src/modules/anamnesis/links.ts`, `src/modules/anamnesis/public-link.ts`
- Modify: `src/modules/patients/patients.ts` (telefone), `src/modules/patients/links.ts` ("É a mesma")
- Test: `tests/integration/anamnesis-links.test.ts`, `patient-links.test.ts`

**Interfaces — Produces:**

- `createAnamnesisLink(clinicId, patientId, templateId, actor, today, now?): Promise<{ ok: true; anamnesisId: string; code: string } | { ok: false; reason: "not_found" | "no_birth_date" | "no_phone" | "pending_link" }>` (anamnese em branco, `awaiting_patient`)
- `renewAnamnesisLink(clinicId, patientId, anamnesisId, actor, now?)`: mesmo retorno; cancela o anterior, mantém o que ela escreveu. O link novo só mostra esse rascunho depois do nascimento
- `cancelAnamnesisLink(clinicId, patientId, anamnesisId, actor): Promise<{ ok: boolean }>`: volta a `in_progress`
- `getLinkState(clinicId, anamnesisId): Promise<"active" | "expired" | "locked" | "cancelled" | "none">`
- `cancelActiveLinks(tx, clinicId, patientId): Promise<void>`
- `verifyLink(slug, code, birthDate, ip): Promise<{ ok: true; session: string } | { ok: false; reason: "wrong" | "gone" | "rate" }>`
- `readLink(slug, session): Promise<{ template: AnamnesisTemplate; answers: Answers } | null>`
- `saveLink(slug, session, answers: unknown, submit: boolean): Promise<"saved" | "submitted" | "gone" | "invalid">`

Regras:

- Código e sessão: `randomBytes(32).toString("base64url")`; formato conferido (`/^[A-Za-z0-9_-]{43}$/`) antes do banco.
- `verifyLink`: `consumeRateLimit("ficha:" + ip, { window: 600, max: 30 })`, com o IP pela função de `src/modules/clients/session.ts:101`.
- `saveLink` valida com `answersSchema` e `ANSWERS_MAX_BYTES` antes do banco. Envio sem nenhuma resposta é `invalid`.
- Mudou o telefone em `updatePatient`: `cancelActiveLinks` na mesma transação. `confirmLink`: antes de mover, cancela os da provisória.
- Auditoria: `anamnesis.link_created`, `link_renewed`, `link_cancelled`.

- [ ] **Step 1: Testes que falham**

```ts
it("the database holds only the hash of the code");
it(
  "happy path: verify, save a part, submit; to_review, patient_answers equals what she sent",
);
it("wrong birth date 5 times locks; the right one then answers gone");
it("fixing the birth date on the record does not unlock it; renew does");
it(
  "expired, used, cancelled, unknown code and another clinic's slug answer gone",
);
it("a second verify ends the first session");
it("a session older than 2 hours answers gone");
it("two submits at once leave one audit row and both answer submitted");
it(
  "module off, clinic off, anonymized or cancelled mid-way: save answers gone and writes nothing",
);
it("unknown question ids and oversized answers are invalid");
it("an empty submission is invalid");
it("no birth date, no phone, pending link and root are refused");
it("changing the phone cancels the active link; changing the name does not");
it("É a mesma moves the anamnesis and cancels its link");
it("a blank form: nothing from an earlier anamnesis reaches readLink");
it("31 verifies from one IP in 10 minutes answer rate");
```

- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS.
- [ ] **Step 5 (com OK):** `git commit -m "feat(anamnese): links da paciente"`

---

### Task 5: Telas da clínica

**Files:**

- Modify: `.../pacientes/[id]/page.tsx`, `anamneses.tsx`, `new-anamnesis-button.tsx`, `[anamneseId]/page.tsx`, `anamnesis-form.tsx`, `anamneses/actions.ts`, `agenda/[id]/page.tsx`, `src/modules/reminders/message.ts`
- Create: `anamneses/send-link-button.tsx`, `anamneses/link-panel.tsx`, `pacientes/[id]/health-alerts.tsx`, `src/components/anamnesis-question.tsx`
- Test: `message.test.ts`, `e2e/anamnesis.spec.ts`

**Interfaces:**

- Consumes: Tarefas 3 e 4
- Produces: `anamnesisLinkText(input: { patientName: string; clinicName: string; url: string }): string`; ações `sendLinkAction(patientId, templateId)`, `renewLinkAction(patientId, anamnesisId)` → `{ ok: true; whatsapp: string } | { ok: false; message: string }` e `cancelLinkAction(patientId, anamnesisId)`

Endereço: `${SITE_URL}/${slug}/ficha#${code}`. O código vai depois do `#`, então não chega a log de servidor nem à prévia do WhatsApp.

Texto fixo:

```
Olá, Maria! Para agilizar sua consulta na Clínica Exemplo, preencha sua ficha por este link: <url>

O link é só seu e vale por 7 dias.
```

Telas:

- "Nova anamnese" com um modelo disponível age como hoje; com mais de um, abre a escolha.
- "Enviar para a paciente" só com modelo clínico: escolhe, gera, mostra "Abrir WhatsApp". O código aparece uma vez; depois, só "Gerar novo link".
- Rótulos: "Em andamento", "Aguardando paciente", "Para revisar", "Concluída". Estados do link: "Link ativo até DD/MM", "Link vencido", "Link travado por erros".
- `to_review` mostra "A paciente respondeu em DD/MM às HH:MM".
- `awaiting_patient` mostra só o painel do link, sem o formulário.
- Concluir clínico pede confirmação: "Depois de concluída, esta anamnese não pode ser alterada nem apagada."
- Root em modelo clínico vê o formulário desabilitado e "Somente leitura", sem botões.
- Alertas na ficha e no atendimento: `role="status"`, "Paciente informou" e a lista com data. Nada quando vazio.
- Erros: `no_birth_date` "Preencha a data de nascimento antes de enviar a ficha."; `no_phone` "Preencha o celular antes de enviar a ficha."; `pending_link` "Confirme primeiro se este cadastro é da mesma pessoa."
- `page.tsx:156` mostra a seção com `availableTemplates(clinic).length > 0`; a linha 64 segue a mesma regra.
- `AnamnesisPage` chama `recordAnamnesisViewed`.

- [ ] **Step 1:** Teste unitário do texto (igual ao acima, só o primeiro nome) e E2E: com dois modelos a escolha aparece; enviar mostra o link `api.whatsapp.com`; cancelar volta a "Em andamento"; sem nascimento mostra o erro; concluída não mostra Reabrir nem Excluir; root vê "Somente leitura"; alerta na ficha e no atendimento. FAIL.
- [ ] **Step 2:** Extrair `QuestionField` e `OptionPill` sem mudar comportamento. Os E2E atuais continuam passando.
- [ ] **Step 3:** Implementar. **Step 4:** PASS; conferir 360 px, tema escuro e teclado no navegador.
- [ ] **Step 5 (com OK):** `git commit -m "feat(anamnese): enviar ficha e alertas no painel"`

---

### Task 6: Página da paciente

**Files:**

- Create: `src/app/[slug]/ficha/page.tsx`, `actions.ts`, `ficha-flow.tsx`, `src/components/site-analytics.tsx`
- Modify: `src/app/layout.tsx` (usa `SiteAnalytics`), `next.config.ts` (cabeçalhos)
- Test: `e2e/ficha.spec.ts`

**Interfaces — Produces:** `openFichaAction(slug, code, birthDate)`, `saveFichaAction(slug, answers, submit)`. Cookie `ficha`: só a sessão, `HttpOnly`, `Secure` em produção, `SameSite=Lax`, `Path=/<slug>/ficha`, 2 h.

Telas:

1. "Confirme sua data de nascimento". O cliente lê `location.hash`, guarda **só em memória** e limpa o endereço com `history.replaceState`.
2. Uma seção por vez, "Parte 2 de 3", "Voltar" e "Continuar" (salva). Falha de rede: "Não salvou. Confira a internet e tente de novo.", texto mantido.
3. "Enviar". Depois: "Pronto! A clínica recebeu sua ficha.", apaga o cookie e mostra o contato da clínica.

- Aviso acima das perguntas: "Suas respostas são vistas só pela equipe da clínica e pelo suporte da Zemana, quando necessário." com link para `/privacidade`. Cita o suporte porque o root tem acesso.
- `gone` em qualquer ponto: "Este link não está mais disponível. Peça outro à clínica." `wrong`: "A data não confere." `rate`: "Muitas tentativas. Tente de novo em alguns minutos."
- Nome da paciente nunca aparece. Título "Ficha".
- `/:slug/ficha`: `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`.
- `SiteAnalytics`: `"use client"`, `<Analytics beforeSend={(e) => (/\/ficha(\W|$)/.test(e.url) ? null : e)} />`; o layout mantém a condição `VERCEL === "1"`.

- [ ] **Step 1: E2E que falha**

```ts
test(
  "preenche no celular (360 px), envia, e a clínica vê Para revisar e o alerta",
);
test("o código some do endereço e não fica em localStorage nem sessionStorage");
test("recarregar depois de uma parte mantém as respostas salvas");
test("rede fora ao continuar mantém o texto e deixa tentar de novo");
test("reabrir o link enviado mostra não disponível");
test("a resposta tem no-store, noindex e no-referrer");
```

- [ ] **Step 2:** FAIL. **Step 3:** implementar com `AnamnesisQuestion`. **Step 4:** PASS; conferir teclado, foco no título ao trocar de parte e erro ligado ao campo.
- [ ] **Step 5 (com OK):** `git commit -m "feat(anamnese): ficha da paciente pelo celular"`

---

### Task 7: Monitoramento, privacidade e documentação

**Files:**

- Modify: `src/modules/platform/monitoring.ts`, `src/app/admin/(root)/monitoramento/page.tsx`, `src/app/(zemana)/privacidade/page.tsx`, `docs/anamnese.md`, `docs/multiclinica.md`, o desenho (situação)
- Test: `platform-monitoring.test.ts`

**Interfaces — Produces:** `getClinicalUsage(): Promise<Map<string, { linksSent: number; linksAnswered: number; linksLocked: number; toReview: number }>>`

- [ ] **Step 1:** Teste: conta por clínica, ignora link com mais de 30 dias e não devolve nome nem resposta. FAIL.
- [ ] **Step 2:** Implementar; em Monitoramento, um cartão "Prontuário" com os quatro números por clínica com o módulo ligado.
- [ ] **Step 3:** `/privacidade`: dados de saúde preenchidos por link, quem vê (clínica; suporte da Zemana, com registro de cada abertura) e que prontuário concluído pode precisar ser guardado. **Texto vai ao advogado antes de ligar o módulo.**
- [ ] **Step 4:** Docs: modelos, módulo, link, trava, root, anonimização.
- [ ] **Step 5:** Tudo: `tsc`, `eslint . --max-warnings=0`, `prettier --check`, unit, integração, E2E. PASS.
- [ ] **Step 6 (com OK):** `git commit -m "feat(root): monitoramento do prontuário e docs"`

---

## Publicação (cada passo com OK do Guilherme)

1. Push e PR; CI verde.
2. Conferir o número da migração; backup do Neon; migrar produção (`npx.cmd tsx scripts/db-migrate.ts`).
3. Merge. Nada muda para ninguém: o módulo está desligado.
4. Ligar numa **clínica de teste** e fazer o fluxo inteiro num celular de verdade.
5. Ligar para clientes só após as profissionais aprovarem as perguntas e o advogado ver a privacidade. A landing não muda nesta entrega.

**Voltar atrás:** desligar o módulo esconde tudo sem apagar. A migração só acrescenta, e o código antigo continua funcionando com ela.

## Fora desta entrega

Evolução, linha do tempo, termos, fotos, Diário e retornos (B a E); lembrete automático para quem não respondeu; modelos editáveis pela clínica.
