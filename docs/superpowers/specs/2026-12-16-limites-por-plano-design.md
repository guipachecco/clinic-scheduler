# Limites por plano: recursos, troca de plano e mensagens

Data: 16/12/2026. Estado: aprovado pelo Guilherme em 16/12/2026.

## Por quê

O `/comecar` vende três planos, mas toda clínica nova recebe os mesmos módulos
(`DEFAULT_CLINIC_MODULES`). Quem paga R$ 44,90 usa o que é vendido por
R$ 149,90. A landing promete 50/150/300 mensagens por mês e R$ 0,17 por
mensagem a mais na mensalidade seguinte, e nada no código conta nem cobra isso.

## Objetivos

- Cada plano entrega o que a landing promete.
- A dona vê quanto usou, troca de plano sozinha e não leva susto na cobrança.
- Nenhuma clínica que já usa perde recurso no dia da publicação.

Fora do escopo: pagamento no cartão, plano anual, acúmulo de mensagens,
pacote avulso de mensagens, cobrança proporcional na troca, atendente com IA.

Seria um fracasso: esconder dinheiro que a clínica tem a receber, apagar dados
ao descer de plano, ou cobrar a mesma mensagem duas vezes.

## Regra 1: o que cada plano libera

| Recurso                                | Módulo                                 | Vírgula        | Ponto          | Ponto Final    |
| -------------------------------------- | -------------------------------------- | -------------- | -------------- | -------------- |
| Agenda, fichas, serviços, página       | base                                   | sim            | sim            | sim            |
| Link, fidelidade, avaliações           | `online_booking`, `loyalty`, `reviews` | sim            | sim            | sim            |
| Mais de um profissional ativo          | `team` (novo)                          | não            | sim            | sim            |
| Caixa, despesas, resumo, sinal por Pix | `finance`                              | não            | sim            | sim            |
| Orçamento, pacote, parcela             | `sales` (novo)                         | não            | não            | sim            |
| Anamnese e produtos                    | `anamnesis`, `products`                | não            | não            | sim            |
| Prontuário                             | `clinical`                             | só o root liga | só o root liga | só o root liga |

### `sales` trava a criação, não o recebimento

O sinal por Pix cria uma venda com duas parcelas: o sinal pago e o restante
(`createDepositSale`). Por isso o Ponto precisa abrir essa venda e receber.

- Exigem `sales`: as telas de orçamentos, as listas "Vendas" e "A receber", os
  botões "Novo orçamento" e as ações de salvar, duplicar, aprovar e mudar a
  situação de orçamento, revisar venda e agendar sessões do pacote.
- Continuam só com `finance`: a tela de uma venda, receber, estornar, cancelar
  a venda, cobrança online e "Próximas parcelas" no início do Financeiro.

Toda tela ou ação que exige `sales` exige também `finance`.

### `team`

Sem `team`, a clínica tem no máximo um profissional ativo. Criar ou reativar o
segundo é recusado no servidor, dentro da mesma transação. Para trocar quem
atende, a dona edita o nome da profissional ativa.

### Recurso bloqueado

Para clínica com assinatura, o menu mostra o item com "Plano Ponto" ou
"Plano Ponto Final" e leva para Assinatura. O endereço direto da tela continua
respondendo 404 e a ação continua recusando. Clínica sem assinatura não vê
esses itens bloqueados.

## Regra 2: mensagens

- **Conta:** linha de `whatsapp_messages` com `kind = 'reminder'` e `ok = true`.
  Falha, ativação (`opt_in`) e resposta (`reply`) não contam.
- **Período:** mês do calendário em São Paulo. Não acumula. Quem entra no meio
  do mês recebe a cota inteira.
- **Cota:** a do maior plano que a clínica teve naquele mês, para a troca nunca
  criar mensagem extra para trás.
- **Aviso:** "Você usou 38 de 50 mensagens em janeiro" em Assinatura e na tela
  do lembrete. Destaque aos 80% e aos 100%, já com o valor das extras.
- **Passou da cota:** o lembrete continua saindo. Para não pagar extra, a dona
  desliga o lembrete automático, que já existe.
- **Preço:** `EXTRA_MESSAGE_CENTS` (17). Exemplo: 62 no Vírgula são 12 extras,
  R$ 2,04; a mensalidade de R$ 44,90 fica em R$ 46,94.
- **Texto do painel:** "Cada mensagem custa R$ 0,17" passa a explicar a cota
  para quem tem assinatura.

### Cobrança das extras

1. No dia 1, a rotina diária `/api/cron/assinaturas` fecha o mês anterior e
   grava uma linha por clínica e mês (chave única). Rodar de novo não duplica.
2. As extras entram na próxima mensalidade em aberto que vença pelo menos 5
   dias depois do fechamento. Se vencer antes, vão para a seguinte.
3. O valor enviado é sempre recalculado: preço do plano mais as extras ligadas
   àquela cobrança. Nunca se soma sobre o valor que está na Asaas.
4. Se a Asaas recusar ou não houver cobrança gerada, a linha fica pendente e a
   rotina tenta no dia seguinte.
5. Assinatura cancelada: extras pendentes são perdoadas.

O preço da assinatura não muda; só o daquela cobrança. Hoje
`updateSubscription` manda `updatePendingPayments: true` e sobrescreveria as
extras, então uma troca de plano reaplica o passo 3 logo depois.

Primeiro mês cobrado: o primeiro mês inteiro depois da publicação.

## Regra 3: troca de plano

Em Assinatura, com os três planos lado a lado.

- **Subir:** os recursos e a cota valem na hora. O preço novo vale a partir da
  próxima mensalidade, sem proporcional.
- **Descer:** a próxima mensalidade já vem com o preço menor, e os recursos
  mudam no dia desse vencimento. Até lá ela pode desistir.
- **Nada é apagado.** Os dados voltam se ela subir de novo.
- **Descer para o Vírgula** exige um só profissional ativo, conferido no pedido
  e no dia da mudança. Se no dia houver mais de um, ninguém é desativado: os
  que existem ficam e não dá para criar outro.
- **Parcelas a receber:** o painel mostra quantas e quanto antes de confirmar.
  No Ponto ela continua recebendo; no Vírgula o Financeiro some, e o aviso diz
  isso.
- **Sinal por Pix:** sem `finance`, agendamento novo não cobra sinal, mesmo com
  a conta conectada. Hoje `depositQuote` e `depositApiKey` não olham o módulo,
  então a checagem entra na entrega 1. Sinal já pago segue as regras atuais de
  devolução.
- **Mensalidade atrasada ou assinatura cancelada:** não troca de plano.
- **Quem desceu só volta a subir no próximo vencimento**, já com o preço maior
  (decidido por Guilherme em 16/12, para ninguém pagar o plano menor e usar o
  maior). Vale enquanto a última troca tiver sido uma descida.
- **Mudança já paga adiantado:** vale no dia marcado, sem outra troca até lá.
- Cancelar a assinatura cancela uma mudança marcada, menos se já foi paga.
- Toda troca fica em `audit_logs`.

Se a Asaas falhar ao mudar o preço, nada muda no painel e a dona vê o erro.

## Regra 4: quem já está dentro

- **Clínica sem assinatura:** tudo como hoje, sem cota e sem extras.
- **Quem já assinou pelo site:** mantém os recursos atuais até trocar de plano.
  A cota de mensagens vale.
- **Exceções do root** em Recursos continuam possíveis. Subir de plano só
  acrescenta módulos; descer ajusta para os do plano novo e desfaz a exceção
  nos módulos que dependem de plano. Prontuário nunca é mexido pela troca.

## Caminhos considerados

- **A. O plano liga os módulos (escolhido).** Usa `clinics.modules`, que telas,
  ações e funções do banco já obedecem, e mantém as exceções do root.
- **B. Calcular pelo plano a cada acesso.** Não guarda cópia, mas exige uma
  segunda regra para exceções e não alcança as funções SQL que leem `modules`.

## Banco

Entrega 1 (conferir o número da migração antes de criar):

- `clinics_modules_check` e o valor padrão aceitam `sales` e `team`.
- Toda clínica com `finance` ganha `sales`; toda clínica ganha `team`. É o que
  garante que ninguém perde nada. Roda em produção antes do merge.
- `zemana_subscriptions`: `pending_plan` e `plan_change_on` (descida marcada),
  `previous_plan` e `plan_changed_on` (cota do mês da troca). Em várias trocas
  no mesmo mês, `previous_plan` guarda o maior.

Entrega 2: tabela `zemana_message_months` com clínica, mês, enviadas, cota,
extras, valor, cobrança da Asaas e situação (pendente, lançada, perdoada).
Só `app_platform` escreve; `app_panel` lê a da própria clínica.

A lista de módulos por plano fica num só lugar, ao lado dos planos.

## Entregas

1. **Recursos e troca de plano.** Meta: antes de 12/01/2027, quando pode cair
   a primeira mensalidade cheia.
2. **Mensagens.** Se a contagem valer para janeiro, precisa estar no ar antes
   do fechamento de 01/02/2027.

Cada uma tem seu PR e sua migração.

## Testes

- Módulos por plano, subida, descida e exceção do root.
- Sinal por Pix no Ponto: abrir a venda e receber o restante sem `sales`.
- Cada ação que exige `sales` recusa chamada direta.
- Sem `finance`, o agendamento online não gera sinal.
- Segundo profissional recusado sem `team`; editar o nome da ativa funciona.
- Migração: clínica existente continua com tudo o que tinha.
- Extras: 50 e 51 mensagens, falhas, virada do mês em São Paulo, troca no mês,
  rotina rodada duas vezes, recusa da Asaas.

## A confirmar antes de publicar

- No ambiente de testes da Asaas: mudar o valor de uma única cobrança pendente,
  e o que acontece com um Pix que a dona já abriu.
- Se o sinal por Pix está ligado em produção (`asaasEnabled()`), já que o Ponto
  o promete.
- Landing: ajustar a dúvida das mensagens, porque a extra pode cair uma
  mensalidade depois quando o vencimento é nos primeiros dias do mês.

## Decidido por quem constrói

Textos exatos, visual dos itens bloqueados e nomes internos, seguindo os
padrões do painel.
