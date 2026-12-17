# Limites por plano, entrega 1: recursos e troca de plano — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada clínica nova recebe só os recursos do plano que pagou, e a dona sobe ou desce de plano sozinha em Assinatura.

**Architecture:** O plano liga os módulos em `clinics.modules`, que telas, ações e funções SQL já obedecem. Dois módulos novos: `sales` (criar orçamento, pacote e parcela) e `team` (mais de um profissional ativo). A troca roda numa transação com a linha de `zemana_subscriptions` travada; a chamada à Asaas é o último passo antes do commit. A descida fica marcada e a rotina diária a aplica.

**Tech Stack:** Next 16 App Router (ler `node_modules/next/dist/docs/` antes de mexer em página ou rota), Drizzle + PostgreSQL com papéis e RLS, Vitest (unit + integration no Postgres local), Playwright, Luxon.

**Spec:** `docs/superpowers/specs/2026-12-16-limites-por-plano-design.md`

## Global Constraints

- Textos de tela em português simples. Comentários de código em inglês, como no resto do projeto.
- Preços só de `planPriceCents` / `pricing.ts`; nenhum número repetido.
- Ordem dos planos: `virgula` < `ponto` < `ponto-final`.
- Clínica sem linha em `zemana_subscriptions`: nada muda e nada aparece bloqueado.
- Quem já assinou mantém os módulos atuais até trocar de plano.
- `clinical` nunca é ligado nem desligado pelo plano.
- `sales` nunca esconde dinheiro a receber: abrir venda, receber, estornar e cancelar ficam só com `finance`.
- Logs: ids e códigos da Asaas, nunca nome, e-mail ou CPF.
- Datas de cobrança em `America/Sao_Paulo`.
- Migração `0055` (conferir o número antes). Em produção roda antes do merge.
- Push, PR, merge e migração em produção só com o ok do Guilherme. Nunca apagar worktree.
- Mensagens (contagem, extras) são a entrega 2: não tocar.

## Review Focus

1. Ponto com mais de 8 parcelas abertas, ou parcela sem data, sem a lista "A receber": todas continuam alcançáveis no início do Financeiro (Task 3).
2. Mensalidade paga antes do vencimento com descida marcada: `next_due_date` avança, mas a descida vale na data marcada no pedido (Task 6).
3. Vírgula que troca a pessoa que atende: ativar a nova é recusado pelo limite e desativar a atual é recusado por ser a última. Editar o nome da ativa tem de funcionar, e a tela diz isso (Task 4).
4. Descida marcada e assinatura recriada na Asaas (`ensureSubscription`): a cobrança sai com o preço do plano menor (Task 6).
5. Cadastro feito com o código antigo depois da migração: a clínica nasce sem `sales` e `team`; a publicação confere e corrige (Task 8).

---

### Task 1: Módulos `sales` e `team`, tabela de módulos por plano e migração

**Files:**

- Create: `src/modules/billing/plan-modules.ts`, `src/modules/billing/plan-modules.test.ts`, `drizzle/0055_limites_por_plano.sql` (gerada)
- Modify: `src/modules/clinics/modules.ts`, `src/db/schema/clinic.ts` (default e `clinics_modules_check`), `src/db/schema/billing.ts`, `src/app/admin/(root)/recursos/page.tsx` (`MODULE_HINTS`)
- Test: `src/modules/clinics/modules-drift.test.ts`, `tests/integration/billing-db.test.ts`

**Interfaces:**

- Produces:
  - `CLINIC_MODULES` = `products, finance, online_booking, loyalty, anamnesis, reviews, sales, team, clinical` (nesta ordem; `clinical` segue por último e fora do padrão)
  - `PLAN_ORDER: readonly PlanId[]`
  - `planRank(plan: PlanId): number`
  - `planModules(plan: PlanId): ClinicModule[]`
  - `modulesAfterChange(current: readonly ClinicModule[], from: PlanId, to: PlanId): ClinicModule[]`
  - `lowestPlanWith(key: ClinicModule): PlanId | null`
  - `zemanaSubscriptions`: `pendingPlan`, `planChangeOn`, `previousPlan`, `planChangedOn` (texto/data, todos nulos por padrão)

- [ ] **Step 1: Testes que falham** em `plan-modules.test.ts`

```ts
const BASE = ["online_booking", "loyalty", "reviews"];
it("módulos de cada plano", () => {
  expect(new Set(planModules("virgula"))).toEqual(new Set(BASE));
  expect(new Set(planModules("ponto"))).toEqual(
    new Set([...BASE, "finance", "team"]),
  );
  expect(new Set(planModules("ponto-final"))).toEqual(
    new Set([...BASE, "finance", "team", "sales", "anamnesis", "products"]),
  );
});
it("subir só acrescenta: mantém a exceção do root e o prontuário", () => {
  const next = modulesAfterChange(["products", "clinical"], "virgula", "ponto");
  expect(next).toEqual(["products", "finance", "team", "clinical"]);
});
it("descer ajusta só os módulos que dependem do plano", () => {
  // reviews was off by root's choice and stays off; clinical stays on.
  const next = modulesAfterChange(
    [
      "products",
      "finance",
      "online_booking",
      "loyalty",
      "sales",
      "team",
      "clinical",
    ],
    "ponto-final",
    "virgula",
  );
  expect(next).toEqual(["online_booking", "loyalty", "clinical"]);
});
it("diz o menor plano que tem o módulo", () => {
  expect(lowestPlanWith("finance")).toBe("ponto");
  expect(lowestPlanWith("sales")).toBe("ponto-final");
  expect(lowestPlanWith("clinical")).toBeNull();
});
```

- [ ] **Step 2:** `npx vitest run --project unit src/modules/billing/plan-modules.test.ts`. Esperado: FAIL, módulo inexistente.
- [ ] **Step 3: Implementar.** Módulos que dependem do plano: `finance`, `team`, `sales`, `anamnesis`, `products`. Subir acrescenta só estes; os de base não são religados. Resultado sempre passa por `modulesSchema`. Rótulos: `sales` = "Orçamentos e pacotes", `team` = "Mais de um profissional". Dicas em Recursos: `finance` = "Caixa, despesas e sinal por Pix", `sales` = "Orçamentos, pacotes e parcelas", `team` = "Mais de um profissional ativo".
- [ ] **Step 4: Esquema.** `pending_plan` e `previous_plan` com CHECK nos três planos; CHECK de que `pending_plan` e `plan_change_on` são nulos juntos, e o mesmo para `previous_plan` e `plan_changed_on`. Gerar com `npx drizzle-kit generate --name limites_por_plano` e acrescentar ao fim do SQL:

```sql
--> statement-breakpoint
UPDATE "clinics" SET "modules" = array_append("modules", 'sales')
  WHERE 'finance' = ANY("modules") AND NOT 'sales' = ANY("modules");--> statement-breakpoint
UPDATE "clinics" SET "modules" = array_append("modules", 'team')
  WHERE NOT 'team' = ANY("modules");
```

- [ ] **Step 5: Drift.** `modules-drift.test.ts` passa a ler padrão e CHECK de `0055_limites_por_plano.sql` (o padrão aparece ali como `SET DEFAULT`).
- [ ] **Step 6: Testes de banco** em `billing-db.test.ts`: `pending_plan` sem `plan_change_on` é recusado (23514); plano desconhecido em `pending_plan` é recusado; `app_panel` continua sem UPDATE em `zemana_subscriptions`; rodar os dois UPDATEs acima, lidos do arquivo, sobre clínicas com `{finance}`, `{}` e `{finance,sales,team}` dá `{finance,sales,team}`, `{team}` e sem repetição.
- [ ] **Step 7:** `npx vitest run` nos arquivos da tarefa e `npx tsc --noEmit`. Esperado: PASS. Corrigir testes que listam todos os módulos à mão.
- [ ] **Step 8: Commit** `feat(planos): módulos de vendas e equipe (migração 0055)`

### Task 2: O cadastro entrega os módulos do plano

**Files:** Modify `src/modules/billing/signup.ts` (`createAccount`). Test `tests/integration/signup.test.ts`.

**Interfaces:** Consumes `planModules`.

- [ ] **Step 1: Teste que falha**, com `it.each` nos três planos: cadastro pago com `plan` dá `new Set(clinic.modules)` igual a `new Set(planModules(plan))`.
- [ ] **Step 2:** rodar só `signup.test.ts`. Esperado: FAIL em `virgula` e `ponto`.
- [ ] **Step 3:** passar `modules: planModules(draft.plan as PlanId)` a `insertClinicTx`. O formulário do root segue com `DEFAULT_CLINIC_MODULES`.
- [ ] **Step 4:** rodar de novo. Esperado: PASS.
- [ ] **Step 5: Commit** `feat(cadastro): conta nova nasce com os recursos do plano`

### Task 3: `sales` trava a criação, não o recebimento

**Files:**

- Modify em `src/app/admin/(painel)/`: `financeiro/actions.ts`, `financeiro/ui.tsx`, `financeiro/page.tsx`, `financeiro/orcamentos/{page,novo/page,[id]/page,[id]/editar/page}.tsx`, `financeiro/vendas/page.tsx`, `financeiro/vendas/[id]/page.tsx`, `financeiro/receber/page.tsx`, `pacientes/[id]/page.tsx`, `pacientes/[id]/patient-finance.tsx`
- Modify: `src/modules/auth/session.ts`
- Test: criar `tests/integration/plan-limits.test.ts` (mock de sessão como em `read-only.test.ts`, com `clinic.modules`)

**Interfaces:**

- Produces: `requireSales(): Promise<PanelContext>` em `session.ts` (404 sem `finance` ou sem `sales`); `salesActive(ctx: PanelContext): boolean` (os dois ligados).

- [ ] **Step 1: Testes que falham.** Com módulos `["finance"]`:

```ts
it.each([
  ["salvar", () => saveQuoteAction(null, quoteInput)],
  ["situação", () => quoteStatusAction(ID, "sent")],
  ["duplicar", () => duplicateQuoteAction(ID)],
  ["aprovar", () => approveQuoteAction(ID, approveInput)],
  ["revisar venda", () => reviseSaleAction(ID, reviseInput)],
  ["agendar sessões", () => scheduleSessionsAction(sessionsInput)],
])("sem vendas, recusa %s", async (_n, act) => {
  expect(await act()).toEqual({ ok: false, formError: MODULE_OFF_ERROR });
});
it("sem vendas, recebe o restante de um sinal pago", async () => {
  // sale made with createDepositSale: R$ 100,00, deposit R$ 15,00
  expect(await receivePaymentAction(restOf(8500))).toMatchObject({ ok: true });
  expect(await outstanding(saleId)).toBe(0);
});
```

- [ ] **Step 2:** rodar o arquivo. Esperado: FAIL nas seis recusas; o recebimento já passa.
- [ ] **Step 3: Ações.** `salesSession()` ao lado de `financeSession()`, usada nas seis acima. As outras não mudam.
- [ ] **Step 4: Telas.** As quatro de orçamento, a lista Vendas e A receber usam `requireSales()`. Sem `sales`:
  - `FinanceTabs` vira componente assíncrono que lê `requireAdmin()` e esconde Orçamentos, Vendas e A receber (quem chama não muda).
  - Início do Financeiro: sem "Novo orçamento" e sem "Ver todas", mas com **todas** as parcelas abertas, inclusive as sem data. Com `sales`, segue com 8.
  - Venda: sem "Ver o orçamento", `ScheduleForm` e `ReviseForm`.
  - Ficha da cliente: sem "Novo orçamento" e sem a lista de orçamentos abertos; vendas e "Falta pagar" ficam.
- [ ] **Step 5:** extrair a escolha das parcelas para `openInstallmentsShown<T extends { dueDate: string | null }>(items: T[], salesOn: boolean): T[]` em `src/modules/finance/open-installments.ts`, com teste: 10 com data e 1 sem dão 8 com vendas ligadas e 11 sem.
- [ ] **Step 6:** `npx vitest run` nos arquivos da tarefa, mais `finance.test.ts`, `quote-products.test.ts` e `receipts.test.ts`. Esperado: PASS.
- [ ] **Step 7: Commit** `feat(planos): orçamentos e pacotes dependem do módulo de vendas`

### Task 4: `team` limita profissionais ativos

**Files:** Modify `src/modules/professionals/professionals.ts`, `src/app/admin/(painel)/equipe/{actions.ts,page.tsx}`. Test `tests/integration/professionals.test.ts`.

**Interfaces:** Produces `TEAM_LIMIT = "Seu plano permite uma profissional ativa. Para ter mais, mude para o plano Ponto."`. Assinaturas de `createProfessional` e `updateProfessional` não mudam.

- [ ] **Step 1: Testes que falham**, numa clínica sem `team` e com uma ativa:
  - criar ativa devolve `{ ok: false, fieldErrors: { isActive: TEAM_LIMIT } }`; criar inativa funciona
  - reativar a segunda devolve o mesmo erro; mudar o nome da ativa funciona
  - com duas já ativas (sobra de uma descida), editar o nome de qualquer uma funciona
  - com `team`, criar a segunda ativa funciona
- [ ] **Step 2:** rodar. Esperado: FAIL.
- [ ] **Step 3: Implementar** `teamLimitRefusal(tx: Tx, clinicId: string, id: string | null): Promise<string | null>`, que lê `clinics.modules` e conta as outras ativas na mesma transação. Em `updateProfessional`, só quando vai de inativa para ativa. Sem trava nova: a última ativa nunca é desativada, então com o limite toda ativação já encontra outra ativa e é recusada.
- [ ] **Step 4:** `createProfessionalAction` hoje ignora o resultado: devolver o erro como em `updateProfessionalAction`. Na página, sem `team`, mostrar `TEAM_LIMIT` e "Para trocar quem atende, edite o nome da profissional ativa." no lugar do texto de várias agendas, com link para `/admin/assinatura` só se houver assinatura.
- [ ] **Step 5:** rodar. Esperado: PASS.
- [ ] **Step 6: Commit** `feat(planos): limite de profissionais ativos por plano`

### Task 5: Sem `finance`, agendamento novo não cobra sinal

**Files:** Modify `src/modules/asaas/{accounts.ts,deposits.ts}`, `src/app/admin/(painel)/agenda/page.tsx`. Test `tests/integration/asaas-booking.test.ts`.

- [ ] **Step 1: Teste que falha**, no molde de "clinic without active deposit books confirmed": conta ativa e módulos sem `finance` dão `depositQuote` nulo, agendamento `confirmed`, nenhuma chamada à Asaas. Segundo teste: um sinal já pago, cancelado depois de desligar `finance`, ainda é devolvido.
- [ ] **Step 2:** rodar. Esperado: o primeiro FAIL, o segundo PASS.
- [ ] **Step 3:** `depositQuote` e `depositApiKey` devolvem `null` quando `clinics.modules` não tem `finance`. `accountApiKey`, usado para ler e devolver cobranças antigas, não muda.
- [ ] **Step 4:** na Agenda, os avisos da conta Asaas só aparecem com `finance` ligado, porque o link deles daria 404.
- [ ] **Step 5:** rodar `asaas-booking`, `asaas-cancel` e `asaas-webhook`. Esperado: PASS.
- [ ] **Step 6: Commit** `fix(sinal): não cobra sinal com o Financeiro desligado`

### Task 6: Troca de plano e descida marcada

**Files:**

- Create: `src/modules/billing/plan-change.ts`, `tests/integration/plan-change.test.ts`
- Modify: `src/modules/billing/subscriptions.ts`, `src/modules/billing/panel.ts`, `src/app/api/cron/assinaturas/route.ts`

**Interfaces:**

- Consumes: `planRank`, `modulesAfterChange`, `updateSubscription`, `planPriceCents`, `billingStage`, `listActiveProfessionals`.
- Produces:

```ts
export type PlanChangeResult =
  | { ok: true; kind: "upgraded" | "scheduled" | "kept"; on: string | null }
  | {
      ok: false;
      reason: "no_subscription" | "not_up_to_date" | "same_plan" | "team";
    };
export async function changePlan(
  clinicId: string,
  to: PlanId,
  actorUserId: string,
  opts?: { today?: string; fetchImpl?: Fetch },
): Promise<PlanChangeResult>; // Asaas errors are thrown, nothing saved
export async function applyDuePlanChanges(
  today: string,
): Promise<{ applied: number; failed: number }>;
```

- [ ] **Step 1: Testes que falham** (Asaas falsa com `PUT /subscriptions/:id`; linha com vencimento 2033-03-01, `today` 2033-02-10):
  - **subir** `virgula` → `ponto`: plano e módulos mudam na hora; PUT com `value: 69.9`; `previous_plan` `virgula`, `plan_changed_on` hoje; uma linha em `audit_logs`
  - **descer** `ponto-final` → `ponto`: `kind: "scheduled"`, `on: "2033-03-01"`; plano e módulos iguais; PUT com `value: 69.9`
  - **desistir**: pedir o plano atual com descida marcada dá `kept`, limpa a marca, PUT volta a `149.9`
  - subir com descida marcada limpa a marca
  - descer para `virgula` com duas ativas dá `team`, sem PUT
  - atrasada, vencendo hoje ou cancelada dá `not_up_to_date`; sem linha dá `no_subscription`; mesmo plano sem marca dá `same_plan`
  - Asaas responde 500: a promessa rejeita e linha, módulos e auditoria ficam iguais
  - sem `asaas_subscription_id`: troca sem PUT; `ensureSubscription` com descida marcada cria pelo preço do plano menor
  - duas subidas no mesmo mês, `virgula` → `ponto` → `ponto-final`: `previous_plan` fica `ponto`; `ponto-final` → `virgula` aplicada e depois `ponto` no mesmo mês: fica `ponto-final`
  - `applyDuePlanChanges`: na véspera não aplica; no dia aplica uma vez e, repetida, dá 0; aplica mesmo com `next_due_date` já em 2033-04-01; ignora cancelada; com duas ativas aplica e ninguém é desativado
  - cancelar, e assinatura apagada na Asaas, limpam a descida marcada
- [ ] **Step 2:** rodar. Esperado: FAIL.
- [ ] **Step 3: `changePlan`.** Conferir a equipe por `listActiveProfessionals` antes. Depois, numa transação de `platformDb`: travar a linha (`for update`), validar, gravar linha, módulos e auditoria (`subscription.plan_changed`, com `before`, `after` e `on`), e chamar `updateSubscription` por último. Preço: `planPriceCents(plano da próxima cobrança, nextDueDate)`.
- [ ] **Step 4: `previous_plan`** guarda o maior plano que deixou de valer no mês: se `plan_changed_on` é do mesmo mês, o maior entre o guardado e o que sai; senão, o que sai.
- [ ] **Step 5: `applyDuePlanChanges`.** Uma transação por clínica, travando a linha e relendo a marca; `plan_changed_on` recebe `plan_change_on`; auditoria com `actorType: "system"`. Uma falha não para as outras.
- [ ] **Step 6: Ligações.** `ensureSubscription` usa `row.pendingPlan ?? row.plan` em preço e descrição. `cancelZemanaSubscription` e `handleZemanaSubscriptionGone` limpam a marca. A rotina diária chama `applyDuePlanChanges` antes do resto e responde `planChanges`.
- [ ] **Step 7:** rodar `plan-change`, `signup`, `zemana-webhook` e `read-only`. Esperado: PASS.
- [ ] **Step 8: Commit** `feat(assinatura): subir e descer de plano`

### Task 7: Telas: escolher plano e recursos bloqueados

**Files:**

- Create: `src/app/admin/(painel)/assinatura/plan-picker.tsx`
- Modify em `src/app/admin/(painel)/`: `assinatura/{page.tsx,actions.ts}`, `layout.tsx`, `panel-nav.tsx`, `mobile-nav.tsx`, `financeiro/ui.tsx`
- Test: `tests/integration/plan-limits.test.ts`

**Interfaces:**

- Consumes: `changePlan`, `lowestPlanWith`, `listReceivables`.
- Produces: `changePlanAction(plan: string): Promise<SubscriptionActionResult>`; `NavItem.lockedLabel?: string`.

- [ ] **Step 1: Testes que falham** da ação: plano desconhecido é recusado; painel só para leitura dá `READ_ONLY_ERROR`; erro da Asaas dá "Não foi possível trocar de plano agora. Tente de novo em instantes."
- [ ] **Step 2: Ação**, com `isWritable` (exigido por `panel-actions-guard.test.ts`). Textos: `team` = "Deixe só uma profissional ativa na Equipe antes de mudar para o Vírgula."; `not_up_to_date` = "Pague a mensalidade em aberto antes de trocar de plano."; `same_plan` = "Este já é o seu plano."
- [ ] **Step 3: Cartões**, seção com `id="planos"`, um abaixo do outro no celular. Cada um: nome, preço por mês, `includes` de `pricingFor` e botão "Mudar para o Ponto", ou "Seu plano". Some quando cancelada.
  - Confirmar subida: "Os recursos são liberados agora. A próxima mensalidade, em 01/03/2033, será de R$ 69,90."
  - Confirmar descida: "Você usa o plano atual até 01/03/2033. A mensalidade desse dia já vem com o preço novo. Nada é apagado."
  - Com valores a receber, some à descida: "Você tem 3 parcelas a receber, no total de R$ 450,00." Para o Ponto: "Elas continuam no Financeiro." Para o Vírgula: "O Financeiro some do painel até você voltar para o Ponto."
  - Descida marcada: "Seu plano muda para Ponto em 01/03/2033." e botão "Continuar no Ponto Final".
- [ ] **Step 4: Bloqueados**, só com `billing.row`. Sem `finance`, item Financeiro com "Plano Ponto" e link `/admin/assinatura?plano=ponto#planos`; sem `products`, Produtos com "Plano Ponto Final" e `?plano=ponto-final#planos`. Em `FinanceTabs`, sem `sales`, um único item "Orçamentos e pacotes · Plano Ponto Final". `lockedLabel` aparece como texto ao lado do nome, no computador e no "Mais" do celular, e não só como cor ou cadeado.
- [ ] **Step 5:** `npx vitest run`, `npx tsc --noEmit`, `npx eslint . --max-warnings=0`. Esperado: PASS.
- [ ] **Step 6: Commit** `feat(assinatura): escolha de plano e recursos bloqueados no menu`

### Task 8: Ponta a ponta e publicação

**Files:** Create `e2e/plan-limits.spec.ts`, `../zemana/migrar-producao-0055.ps1`. Modify `e2e/asaas-stub.ts` (PUT de assinatura).

- [ ] **Step 1: e2e** com ids próprios (conferir colisão com as outras suítes): dona no Vírgula vê Financeiro com "Plano Ponto"; `/admin/financeiro` dá 404; sobe para o Ponto; abre o Caixa; Orçamentos segue bloqueado; marca descida para o Vírgula e desiste. Repetir a abertura do menu em 375 px.
- [ ] **Step 2: Suíte completa:** `lint`, `typecheck`, `format:check`, `test`, `build`, `test:e2e`. Esperado: tudo PASS. Olhar Assinatura, Financeiro e Equipe no navegador, claro e escuro.
- [ ] **Step 3: Asaas de testes**, se o Guilherme tiver a chave sandbox: confirmar que o PUT muda a mensalidade pendente. Sem a chave, dizer que não foi testado.
- [ ] **Step 4: Script** copiado de `migrar-producao-0054.ps1`, apontando para este worktree e para a 0055.
- [ ] **Step 5: Commit** `test(planos): limites e troca de plano de ponta a ponta`
- [ ] **Step 6: Publicar, com o ok do Guilherme em cada passo:**
  1. Ele roda o script. Conferir `/admin/monitoramento`.
  2. Entre a migração e a publicação, não mexer em Recursos: o código antigo não conhece os módulos novos.
  3. PR, CI verde e merge logo em seguida.
  4. Consulta de leitura: clínicas sem `team` criadas antes do deploy. Corrigir em Recursos as do Ponto (`team`) e do Ponto Final (`team` e `sales`).
  5. Conferir em produção, na clínica "teste", que nada sumiu, e se a aba Sinal por Pix aparece.
