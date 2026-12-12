# Resumo do mês Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nova aba "Resumo do mês" no Financeiro, com os números da dona calculados na hora e a comparação anônima fechada todo dia 1º.

**Architecture:** Os números da dona vêm de um módulo novo, `src/modules/finance/month-summary.ts`, que reaproveita `listCash` e `recoveredThisMonth` com `inClinic` (papel `app_panel`). As médias vêm da tabela `monthly_benchmarks`, gravada pela rota `/api/cron/resumo` com `platformDb`, que chama uma função `SECURITY DEFINER` (`platform_monthly_benchmarks(date)`) da migração 0053. Ela devolve só as medianas.

**Tech Stack:** Next 16 (App Router), Drizzle, PostgreSQL com papéis e RLS, Vitest (unit + integração no Postgres local), Luxon.

**Spec:** `docs/superpowers/specs/2026-12-11-resumo-mensal-design.md`

## Global Constraints

- Fuso `CLINIC_TIME_ZONE` (America/Sao_Paulo) para todos os meses.
- A comparação só existe com `clinics_count >= 5`. Uma clínica entra na conta com 10 ou mais atendimentos (`completed` + `no_show`) no mês.
- Na média de valor por atendimento só entram clínicas com o módulo `finance` e Entrou > 0.
- O tipo `other` nunca ganha comparação. Clínica com `in_benchmarks = false` ou `is_active = false` fica fora.
- Nenhuma linha de conta (id, nome, valor) na tabela nova, no retorno da função nem nos logs.
- Textos da tela em português.
- Migração 0053: pedir ao Guilherme antes de rodar em produção, rodar antes do merge e conferir `/admin/monitoramento`.

## Review Focus

- Mês sem nenhum lançamento: a tela abre só com os blocos que têm dado, sem quebrar e sem mostrar "NaN" nem "R$ 0" em todo lugar → teste de `getMonthSummary` com uma clínica vazia.
- Estorno no mês de uma parcela paga em outro mês: desconta da linha do item e o Entrou continua igual ao do Caixa → teste de integração.
- `?mes=` inválido ou futuro: cai no mês atual, nunca depois dele (`monthRange` já valida o formato, e a página limita o futuro).
- Rodar a rota duas vezes no mesmo mês: não duplica (upsert pela chave) → teste.
- Quatro clínicas de um tipo: a função não devolve nada para esse tipo → teste.

---

### Task 1: Migração 0053 (tabela, coluna e função)

**Files:**

- Modify: `src/db/schema/platform.ts` (tabela `monthlyBenchmarks`), `src/db/schema/clinic.ts` (`inBenchmarks`)
- Create: `drizzle/0053_monthly_benchmarks.sql` (gerada por `drizzle-kit generate`, mais o SQL à mão)
- Test: `tests/integration/monthly-benchmarks.test.ts`

**Interfaces:**

- Produces: tabela `monthly_benchmarks(month date, business_type business_type, metric text, median numeric, clinics_count int, pk(month, business_type, metric))`. `app_panel` só lê (SELECT, RLS `USING (true)`). `app_platform` lê e grava. Coluna `clinics.in_benchmarks boolean not null default true`, desligada no `UPDATE` da migração para o slug `teste`. A função `platform_monthly_benchmarks(p_month date) RETURNS TABLE(business_type business_type, metric text, median numeric, clinics_count int)` é `SECURITY DEFINER` e tem EXECUTE só para `app_platform`.

- [ ] Teste: com 5 clínicas `nail_salon` de 10 atendimentos cada (a 5ª com 3 `no_show`), a função devolve `no_show_rate`, `return_rate` e `avg_ticket_cents` com `clinics_count = 5`. Com uma delas `in_benchmarks = false`, não devolve nada para `nail_salon`. `app_panel` lê a tabela e não consegue inserir (erro 42501).
- [ ] Rodar e ver falhar.
- [ ] Schema e `drizzle-kit generate --name monthly_benchmarks`. Acrescentar ao fim da migração o RLS, os grants e a função. Na função, o Entrou de uma clínica usa a mesma soma de `listCash` (pagamentos menos estornos, recebimentos menos estornos, pelas datas no fuso de SP). Com uma CTE por clínica que passa nos cortes, `percentile_cont(0.5)` por tipo e `HAVING count(*) >= 5`.
- [ ] Rodar e ver passar. Commit.

### Task 2: `getMonthSummary` (os números da dona)

**Files:**

- Create: `src/modules/finance/month-summary.ts`, `src/modules/finance/month-summary-rules.ts` (funções puras: divisão por item, porcentagens, dica)
- Modify: `src/modules/patients/returns.ts` (`recoveredInMonth(clinicId, monthStart: string)`, e `recoveredThisMonth` passa a chamá-la)
- Test: `src/modules/finance/month-summary-rules.test.ts`, `tests/integration/month-summary.test.ts`

**Interfaces:**

- Produces:
  ```ts
  type MonthSummary = {
    month: { month: string; label: string; prev: string; next: string };
    inCents: number; outCents: number; balanceCents: number;
    changeVsPrevPct: number | null;           // null when prev Entrou is 0
    incomeLines: { label: string; cents: number; pct: number }[]; // desc
    expenseLines: { label: string; cents: number }[];             // desc
    byMethod: { methodName: string; pct: number }[];
    remindersSent: number;
    recovered: { count: number; cents: number };
    depositCents: number;
    rates: { avgTicketCents: number | null; noShowRate: number | null; returnRate: number | null; appointments: number };
  };
  getMonthSummary(clinicId: string, mes: string | undefined, today: string): Promise<MonthSummary>
  roundPercents(values: number[]): number[]   // inteiros que somam 100
  splitPayment(cents: number, items: { label: string; cents: number }[]): { label: string; cents: number }[]
  pickTip(input: TipInput): Tip | null
  ```
- [ ] Testes puros: `roundPercents([1,1,1])` → `[34,33,33]`. `splitPayment(1000, [{Gel,600},{Produtos,400}])` → 600/400, com o resto dos centavos no maior item. `pickTip` respeita a ordem das 3 regras e devolve `null` quando nenhuma bate.
- [ ] Teste de integração: `inCents`, `outCents` e `byMethod` iguais aos do `financeSummary` no mesmo mês. Recebimento ligado a atendimento cai no nome do serviço. Estorno desconta da mesma linha. Clínica vazia devolve listas vazias e taxas `null`.
- [ ] Implementar. Os lembretes vêm por `platformDb`: `count(*) where clinic_id = $1 and kind = 'reminder' and ok` no mês, e só a contagem sai. Commit.

### Task 3: Rota do dia 1º e liga/desliga no root

**Files:**

- Create: `src/app/api/cron/resumo/route.ts`, `src/modules/platform/benchmarks.ts` (`closeBenchmarkMonth(month: string): Promise<{ rows: number }>` e `getBenchmarks(businessType, upToMonth): Promise<{ month: string; values: Record<Metric, number> } | null>`)
- Modify: `vercel.json` (`{ "path": "/api/cron/resumo", "schedule": "0 6 1 * *" }`), `src/modules/clinics/clinics.ts` (`setClinicInBenchmarks(id, on, actorUserId)` com audit `clinic.benchmarks_on/off`; `inBenchmarks` em `listClinics`), `src/app/admin/(root)/clinicas/page.tsx` e `actions.ts` (botão "Tirar da média" / "Pôr na média")
- Test: no `tests/integration/monthly-benchmarks.test.ts`

- [ ] Testes: `closeBenchmarkMonth` duas vezes gera as mesmas linhas, sem duplicar. `getBenchmarks` devolve o último mês fechado ≤ o pedido, ou `null`. Sem `Bearer CRON_SECRET`, a rota responde 401.
- [ ] Implementar a rota no mesmo padrão de `/api/cron/lembretes`. Sem `?month`, ela fecha o mês anterior ao de hoje (SP). Commit.

### Task 4: Tela "Resumo do mês"

**Files:**

- Create: `src/app/admin/(painel)/financeiro/mes/page.tsx`
- Modify: `src/app/admin/(painel)/financeiro/ui.tsx` (aba `{ href: "/admin/financeiro/mes", label: "Resumo do mês" }`)
- Test: `e2e/finance.spec.ts` ou equivalente (abre a aba e vê "Entrou")

- [ ] A página segue o desenho do spec: navegação por mês como no Caixa, sem passar do mês atual, blocos vazios somem, a comparação vem de `getBenchmarks(clinic.businessType, month)` e o título usa `BUSINESS_TYPE_LABELS`. No mês atual aparece a nota "mês em andamento". A dica tem um link para a tela do recurso.
- [ ] Typecheck, lint, testes. Conferir no navegador. Commit.
