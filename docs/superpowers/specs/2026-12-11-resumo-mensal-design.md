# Resumo do mês — desenho (11/12/2026)

## Por que

A dona entende o mês dela em 1 minuto e vê, em reais, o que a Zemana fez por
ela. O segundo ponto é o que segura o cancelamento. O Guilherme pediu que o
resumo fique **no painel, não no WhatsApp**, com "de onde entrou cada centavo
e de onde saiu" e uma comparação com outros negócios sem citar nomes.

## Objetivos

- Uma tela "Resumo" dentro do Financeiro do painel, um mês por vez, com setas
  para o mês anterior e o seguinte (nunca depois do mês atual).
- Os números da dona sempre corretos: calculados na hora, a partir dos dados
  que já existem.
- Uma comparação anônima com negócios do mesmo tipo, fechada uma vez por mês.
- Uma dica por mês, que aponta um recurso da Zemana.

## Fora do escopo

- Envio por WhatsApp ou e-mail.
- Comparação por cidade ou por região (fica para depois, ver "Depois").
- Exportar em PDF ou planilha.
- Limitar o resumo por plano: aparece em **todos os planos**.

## O que não pode acontecer (anti-objetivos)

- Uma dona conseguir descobrir os números de outra conta. A comparação só
  aparece quando houver **5 ou mais** negócios do mesmo tipo com dados no mês.
- Comparar o faturamento em reais com as outras. Só se comparam taxas e
  valores médios.
- Mostrar número inventado ou estimado como se fosse fato. "Faltas evitadas"
  não entra. O valor recuperado aparece com a palavra "estimado", como já
  acontece em Retornos.
- O resumo discordar do Caixa. Entrou e saiu usam exatamente a mesma regra do
  `financeSummary` (src/modules/finance/reports.ts).

## A tela

```
Resumo de novembro                        < outubro | dezembro >

  Entrou R$ 8.420   Saiu R$ 2.130   Sobrou R$ 6.290   (+12% que outubro)

DE ONDE ENTROU                      PARA ONDE SAIU
  Unha em gel     R$ 3.100  37%       Material      R$ 980
  Pé e mão        R$ 2.400  28%       Aluguel       R$ 800
  Produtos        R$   620   7%       Outros        R$ 350
  Pix 61% · Cartão 30% · Dinheiro 9%

O QUE A ZEMANA FEZ POR VOCÊ
  212 lembretes enviados · 9 clientes que sumiram voltaram (R$ 540 estimado)
  R$ 380 de sinal recebido antes do atendimento

VOCÊ E OUTRAS MANICURES DO BRASIL (sem nomes)
  Valor médio por atendimento   R$ 78   média R$ 65  ▲
  Clientes que faltaram          4%     média 11%    ▲
  Clientes que voltaram          58%    média 63%    ▼

DICA DO MÊS
  Menos clientes suas voltaram do que a média. Ligue o aviso de retorno.
```

Um bloco sem dados some, sem mostrar zero e sem mensagem de erro. Por
exemplo: sem sinal por Pix, a linha do sinal some.

## De onde sai cada número

Todos os meses seguem `CLINIC_TIME_ZONE` (America/Sao_Paulo), o mesmo fuso
fixo que `listCash` usa (src/modules/schedule/time.ts). Assim o resumo nunca
discorda do Caixa. `recoveredThisMonth` hoje usa `clinics.timezone`; no
resumo, o mês passa a ser calculado com o fuso fixo. _(Decisão minha, depois
da revisão.)_

O resumo fica dentro do Financeiro. Por isso só aparece para a clínica com o
módulo `finance` ligado (`requireModule("finance")`), que é independente do
plano.

| Número                                    | Fonte                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Entrou, Saiu, Sobrou, formas de pagamento | `financeSummary` / `listCash` (pagamentos de parcelas, recebimentos avulsos, estornos, despesas e cancelamentos)                                                                                                                                                                                                                                                      |
| Comparação com o mês anterior             | o **Entrou** dos dois meses. Se o Entrou do mês anterior for zero, a porcentagem não aparece. _(Decisão minha.)_                                                                                                                                                                                                                                                      |
| De onde entrou                            | um recebimento ligado a um atendimento conta no nome do serviço do atendimento. Um recebimento sem atendimento entra em "Outros recebimentos". O pagamento de uma parcela de venda é dividido entre os itens da venda (serviços e produtos), na proporção do valor de cada item. Todos os produtos ficam numa linha "Produtos". Estorno desconta da mesma linha.      |
| Para onde saiu                            | `expenses` agrupado por `expense_categories.name`, menos cancelamentos                                                                                                                                                                                                                                                                                                |
| Lembretes enviados                        | `whatsapp_messages` com `kind = 'reminder'` e `ok = true` no mês. Essa tabela só é lida por `app_platform`, então a leitura é feita no servidor com esse papel e devolve **apenas a contagem** da clínica da dona logada.                                                                                                                                             |
| Clientes que voltaram depois do contato   | `recoveredThisMonth` (src/modules/patients/returns.ts), que hoje só calcula o mês atual: ganha um parâmetro de mês                                                                                                                                                                                                                                                    |
| Sinal recebido                            | `asaas_deposits` com status `paid` ou `kept`, ligado por `payment_id` a `payments`, pela data `payments.paid_on`. A tabela de sinais não tem data de pagamento própria. O sinal já está dentro do Entrou, porque vira parcela de uma venda (src/modules/asaas/deposit-sale.ts). Por isso a linha diz "dentro do que entrou, R$ X vieram de sinal" e não soma de novo. |

### As três taxas comparadas

Contam só atendimentos com início dentro do mês.

- **Valor médio por atendimento** = Entrou do mês ÷ atendimentos `completed`.
  Se não houver nenhum, a taxa não aparece.
- **Clientes que faltaram** = `no_show` ÷ (`completed` + `no_show`).
- **Clientes que voltaram** = das clientes com um atendimento `completed` no
  mês, a parte que já tinha um atendimento `completed` antes desse mês.

Uma taxa só entra na comparação quando a clínica tiver **10 ou mais**
atendimentos no mês. Com menos, a dona vê a taxa dela, mas sem a média.

## A comparação (abordagem B)

Uma tabela nova, só de médias: `monthly_benchmarks` (migração 0053).

| Coluna          |                                                   |
| --------------- | ------------------------------------------------- |
| `month`         | date, primeiro dia do mês                         |
| `business_type` | o enum que já existe                              |
| `metric`        | `avg_ticket_cents`, `no_show_rate`, `return_rate` |
| `median`        | numeric                                           |
| `clinics_count` | int, quantos negócios entraram no cálculo         |

Chave: (`month`, `business_type`, `metric`). A tabela não guarda nenhum id de
clínica nem nenhum valor de uma conta só.

- Usa a **mediana**, não a média: uma conta muito grande não puxa o número.
  Na tela aparece escrito "média" porque é a palavra que a dona entende.
- A linha só é gravada com `clinics_count >= 5`. Com menos, o bloco não
  aparece.
- Entram só clínicas ativas (`is_active`), com pelo menos 10 atendimentos no
  mês. Contas de teste ficam fora: a migração cria em `clinics` a coluna
  `in_benchmarks boolean not null default true`, desliga na conta de slug
  `teste` e o root ganha um liga/desliga "entra na média". O Guilherme
  aprovou em 11/12 e não indicou outras contas de teste.
- Na média de **valor por atendimento** só entram clínicas com o módulo
  `finance` ligado e Entrou maior que zero no mês. Uma clínica que só usa a
  agenda puxaria a mediana para baixo. Ela continua contando nas outras duas
  taxas. _(Decisão minha.)_
- O tipo `other` não ganha comparação, porque junta negócios que não se
  parecem. Os outros três tipos ganham, com o título vindo de
  `BUSINESS_TYPE_LABELS` (src/modules/business-type/vocabulary.ts). Exemplo:
  "Você e outros negócios de Manicure e estética". _(Decisão minha.)_
- **Como a média lê todas as contas:** o `app_platform` não tem acesso a
  appointments, payments, receipts nem sale_items, e continua sem ter
  (drizzle/0040_platform_monitoring.sql:31). A migração cria uma função
  `SECURITY DEFINER`, no mesmo padrão de `platform_clinic_usage()`, que
  recebe o mês e devolve **só** (`business_type`, `metric`, `median`,
  `clinics_count`), já com o corte de 5 negócios aplicado. Nenhuma linha de
  uma conta sai da função. A regra do Entrou fica repetida em SQL dentro da
  função. Para essa cópia não se separar do Caixa, um teste de integração
  monta uma clínica e confere que o Entrou da função é igual ao do
  `financeSummary`. _(Decisão minha, depois da revisão.)_
- **Quem grava:** uma rota nova, `/api/cron/resumo`, protegida pelo mesmo
  `CRON_SECRET` de `/api/cron/lembretes`, agendada no `vercel.json` para o
  dia 1º às 03:00 de Brasília (`0 6 1 * *`). Ela chama a função com o papel
  `app_platform` e regrava as linhas do mês (pode rodar de novo sem
  duplicar). Também aceita `?month=2026-11` para fechar um mês passado.
- **Quem lê:** `app_panel` pode ler a tabela inteira, porque ela não tem nada
  de nenhuma conta.

Qual média aparece: a do mês que a dona está olhando, se ele já foi fechado.
Senão, a do último mês fechado antes dele, com o título "comparado com a
média de outubro". No mês atual, as taxas dela são parciais (o mês ainda não
acabou), e a tela diz isso. Se não houver nenhum mês fechado antes, o bloco
some. _(Decisão minha.)_

## A dica do mês

Uma regra simples, avaliada em ordem. Vale a primeira que bater:

1. Faltas acima da média e sinal por Pix desligado → "Ligue o sinal por Pix".
2. Voltaram abaixo da média e nenhum serviço com retorno configurado → "Ligue
   o aviso de retorno".
3. Lembretes desligados na clínica → "Ligue o lembrete do WhatsApp".
4. Nenhuma bateu → a dica some.

Cada dica tem um botão que leva à tela onde se liga o recurso. Se o recurso
for de um plano acima, a dica aparece do mesmo jeito: limitar por plano ainda
não existe no painel.

## Abordagens consideradas

- **A. Tudo na hora**, inclusive a média, lendo todas as contas a cada visita.
  Não precisa de migração, mas é a pior em privacidade e fica lenta com muitas
  contas. Descartada.
- **B. Os números dela na hora, a média fechada uma vez por mês.** Escolhida
  pelo Guilherme em 11/12: os números dela estão sempre corretos e a média
  nunca toca os dados de uma conta.
- **C. Fechar o mês inteiro de cada dona numa tabela.** Abre rápido, mas fica
  errado quando ela lança uma venda com data atrasada. Descartada.

## Restrições

- Migração 0053, rodada em produção **antes** do merge e conferida em
  `/admin/monitoramento` (regra do Guilherme). Pedir antes de rodar.
- Nenhum dado pessoal na tabela nova nem nos logs da rota.
- Textos em português, para a dona.

## Fica a cargo de quem construir

- O desenho visual, seguindo o kit do painel (o Financeiro já tem `ui.tsx`).
- Como passar o mês na URL (sugestão: `?mes=2026-11`).
- Arredondar porcentagens para inteiro, de modo que a soma dê 100%.

## Depois

- **Comparação por região:** a tabela `clinics` já tem latitude e longitude
  (vindas da busca de clínicas, PR #92). Dá para comparar com os negócios num
  raio de X km quando houver 5 ou mais, sem pedir a cidade no cadastro.
