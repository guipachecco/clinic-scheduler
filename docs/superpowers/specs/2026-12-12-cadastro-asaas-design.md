# Cadastro sozinho com 1º mês por R$ 5 (Asaas) — desenho

Data: 12/12/2026. Frente 1 das "novas frentes" de 11/12.

## Por quê

Hoje o botão "Testar 1 mês grátis" da landing abre o WhatsApp do Guilherme, e
ele cria a clínica e a senha da dona à mão na área root. A Zemana precisa
crescer sem ele atender cada interessada, e cobrar a mensalidade sem ele
correr atrás de cada pagamento.

## Objetivos

- A dona cria a conta sozinha em zemana.com.br, paga R$ 5,00 no Pix e cai no
  painel já funcionando.
- Do 2º mês em diante a mensalidade é cobrada pela conta Asaas **da Zemana**,
  no Pix (padrão) ou no cartão, como ela escolher.
- Ela cancela quando quiser, pelo painel.
- Quem atrasa perde a edição do painel, não a agenda das clientes.

## Não-objetivos (agora)

- Limitar recursos por plano (o painel continua sem limite; fica para depois).
- Cobrar mensagens de WhatsApp a mais (R$ 0,17).
- Trocar de plano pelo painel (ela fala com o suporte; o root troca).
- Entrar com Google no cadastro da dona (o Google hoje é só das clientes).
- Nota fiscal.

## Anti-objetivos (seria um fracasso mesmo funcionando)

- Dados de cartão passando pelo servidor da Zemana.
- CPF/CNPJ guardado em texto puro na Zemana.
- A cliente final sem conseguir marcar porque a dona atrasou.
- Conta criada sem pagamento, ou pagamento sem conta criada.
- Apagar dados de quem cancelou ou atrasou.

## Decisões do Guilherme

- Depois do 1º mês, **ela escolhe** Pix ou cartão (Pix é o padrão).
- Atraso bloqueia **só o painel** (fica só leitura); a página de agendamento
  das clientes continua funcionando.
- Em **01/01/2027 todas passam para a tabela nova** (R$ 44,90 / 69,90 /
  149,90). Como todo cadastro a partir de agora tem o 2º mês depois dessa
  data, a landing e o cadastro já mostram o preço novo.
- Caminho **A**: assinatura da própria Asaas.

## Abordagens consideradas

- **A. Assinatura da Asaas (escolhida).** R$ 5 é uma cobrança Pix avulsa;
  pago, a Zemana cria uma assinatura mensal no valor do plano com o 1º
  vencimento um mês depois. A Asaas gera as cobranças e manda os avisos
  (pago, vencido, apagado). Menos código nosso.
- **B. Cobrança avulsa por mês, gerada por rotina da Zemana.** Controle total,
  mas cartão automático exigiria os dados do cartão passando pelo nosso
  servidor. Descartada.
- **C. Link de pagamento recorrente da Asaas.** Quase sem código, mas difícil
  amarrar à conta e cobrar R$ 5 só no 1º mês. Descartada.

## O caminho da dona

```
zemana.com.br → "Começar por R$ 5"  →  /comecar
  1. Nome do negócio, tipo (business_type), WhatsApp, endereço da página
     (zemana.com.br/<slug>, sugerido a partir do nome)
  2. Nome dela, CPF ou CNPJ
  3. E-mail e senha
  4. Plano: Vírgula / Ponto / Ponto Final (com o preço do 2º mês)
  5. Pix de R$ 5: QR code + copia-e-cola, a tela espera o pagamento
  6. Pagou → conta criada, sessão aberta, painel com os primeiros passos
Mês 2+: assinatura no valor do plano; no painel, aba "Assinatura"
```

## Como funciona

### Dados (migração 0054)

- `signup_drafts`: rascunho até o Pix pagar. Nome do negócio, tipo, WhatsApp,
  nome, e-mail, **hash da senha** (nunca a senha), plano, `cpf_cnpj_hash`,
  `cpf_cnpj_last4`, id do cliente e da cobrança na Asaas, status
  (`pending` / `paid` / `done` / `expired`), `expires_at` (24 h). O CPF/CNPJ
  completo só vai para a Asaas; aqui fica só o hash e os 4 últimos dígitos.
- `zemana_subscriptions` (uma por clínica): plano, forma de pagamento,
  id do cliente e da assinatura na Asaas, `status`
  (`active` / `overdue` / `cancelled`), `paid_through` (até quando está
  pago), `overdue_since`, `cpf_cnpj_hash`.
- Um CPF/CNPJ só ganha o R$ 5 uma vez: conferido contra rascunhos
  `paid`/`done` e assinaturas existentes, com índice único onde der.
- Hash do CPF/CNPJ com HMAC e um segredo do servidor, para não dar para
  descobrir o número a partir do hash.

### Asaas da Zemana

- Variáveis novas na Vercel: `ZEMANA_ASAAS_API_KEY` (a chave do Guilherme),
  `ZEMANA_ASAAS_WEBHOOK_TOKEN` e o segredo do HMAC. Mesma `ASAAS_BASE_URL`
  (sandbox ou produção).
- Reaproveita o cliente HTTP de `src/modules/asaas/api.ts` (`call`, que
  precisa ser exportado), com
  funções novas: criar cliente, criar cobrança Pix, ler QR do Pix, criar,
  alterar e apagar assinatura.
- Webhook novo `/api/webhooks/zemana-assinatura`, separado do webhook do
  sinal (outro token, outra conta). Como no sinal: só confia no token, pega
  só os ids, e **busca a cobrança na Asaas** antes de agir. Eventos:
  `PAYMENT_RECEIVED`, `PAYMENT_CONFIRMED`, `PAYMENT_OVERDUE`,
  `PAYMENT_DELETED`, `SUBSCRIPTION_DELETED`/`INACTIVATED`. A Asaas entrega
  "pelo menos uma vez": tudo tem que poder rodar duas vezes sem estragar.

### Pagamento do R$ 5 → conta

- Pix pago (aviso da Asaas, ou a tela de espera perguntando) → numa só
  transação: cria clínica, cria a dona, grava `zemana_subscriptions`, marca o
  rascunho `done`. `createClinic` e `createAdmin` hoje abrem cada um a sua
  própria transação, `createAdmin` recebe a senha pura e acha a clínica pelo
  slug, e `createClinic` grava o log como `admin` com um autor que ainda não
  existe: **separar o miolo dos dois** em funções que recebem a transação
  (e o hash pronto), mantendo as de hoje para o root. No log, autor `system`.
- Depois, fora da transação, cria a assinatura na Asaas (nextDueDate = hoje +
  1 mês, preço válido nessa data, PIX). Se a Asaas falhar, a conta existe e
  a criação é tentada de novo **ao abrir o painel e no próximo aviso da
  Asaas**, e também numa rotina diária (o plano atual da Vercel só garante
  cron diário). A dona nunca fica sem conta.
- Endereço da página (slug): **ela escolhe no cadastro**, com sugestão tirada
  do nome do negócio e aviso na hora se já existe. Hoje o slug nunca é
  editado depois (links antigos quebrariam), então a escolha é no cadastro.
  `comecar` entra em `RESERVED_SLUGS`.

### Cartão

- A documentação da Asaas não diz se, numa assinatura de cartão sem os dados
  do cartão, ela paga a 1ª no link da Asaas e as próximas saem sozinhas.
  **Antes de construir a parte do cartão, testar no sandbox.**
- Se funcionar: no painel, "Pagar no cartão" troca a assinatura para
  CREDIT_CARD e manda ela para a página da Asaas.
- Se não: o cartão vira "pagar com cartão na página da Asaas" a cada mês
  (sem débito automático), e a tela não promete automático.

### Atraso e bloqueio

```
vencimento        → faixa no painel: "Sua mensalidade vence hoje" + Pagar
3 dias de atraso  → faixa fixa no topo
7 dias de atraso  → painel só leitura (vê tudo, não cria nem edita)
pagou             → volta na hora (aviso da Asaas)
cancelou          → usa até paid_through, depois só leitura
```

- Só leitura em um lugar: um `requireWritable()` em
  `src/modules/auth/session.ts`, usado pelas Server Actions do painel que
  gravam. As actions hoje entram por `requireAdmin()`, `requireModule()` e
  `getPanelContext()`; o guarda e o teste cobrem as três portas. Um teste
  garante que nenhuma action do painel grava sem passar pelo guarda (ou por
  uma lista explícita de liberadas).
- **Continuam liberadas com atraso** (porque mexem com a cliente final):
  aprovar ou recusar pedido de horário, confirmar sinal, cancelar ou
  remarcar atendimento, marcar como atendido ou faltou. Também a aba
  "Assinatura" e o pagamento.
- O root, quando abre a clínica, **não** é bloqueado.
- Clínicas sem `zemana_subscriptions` (criadas pelo root, e as que já
  existem) **nunca** bloqueiam.
- A agenda pública das clientes não olha a assinatura.

### Cancelar

- Painel → Assinatura → Cancelar (com confirmação). Apaga a assinatura na
  Asaas (o que também apaga cobranças pendentes), status `cancelled`.
- Pode voltar: "Reativar" cria uma assinatura nova, cobrando já.

### Preço da assinatura

- A assinatura nasce com o preço válido **na data do 1º vencimento**
  (`LAUNCH_ENDS_AT` em `src/app/landing/pricing.ts`, a mesma fonte da
  landing). Como qualquer cadastro feito a partir de 12/12/2026 tem o 2º mês
  vencendo depois de 01/01/2027, na prática todas nascem no preço novo; por
  isso **não há rotina de virada de preço**. O passo 4 do cadastro mostra
  esse preço.

### Landing

- **Preço novo já em destaque** (decisão do Guilherme, 12/12): a landing e o
  cadastro mostram R$ 44,90 / 69,90 / 149,90 como preço do plano, sem o de
  lançamento riscado. Em `pricing.ts`, o preço mostrado passa a ser o
  `regularCents`.
- "Testar 1 mês grátis" vira "Começar por R$ 5" e leva a `/comecar`; o
  WhatsApp fica como "Falar com a gente". Trocar "1º mês grátis" (topo,
  preços, dúvidas) por "1º mês por R$ 5".

### Root

- `/admin/clinicas` mostra o plano e a situação da assinatura de cada uma.
- Criar clínica à mão continua igual, sem cobrança.

## Segurança

- Formulário público: limite de tentativas por IP (o projeto já tem rate
  limit) e validação de CPF/CNPJ (dígitos verificadores) antes de chamar a
  Asaas.
- E-mail já usado: `users.email` é único e cada conta tem um papel só
  (`admin`/`root`/`client`). Se o e-mail já é de uma dona → "Esse e-mail já
  tem conta. Entrar?" (leva a `/admin/entrar`). Se é de uma **cliente** (ela
  já marcou horário em algum lugar, até com Google) → "Esse e-mail já é usado
  na sua conta de cliente. Use outro e-mail para o seu negócio." Uma pessoa
  com as duas contas no mesmo e-mail fica para depois.
- Nenhum log com CPF, e-mail ou corpo da Asaas; só ids e códigos.

## Chamadas minhas (o Guilherme pode trocar)

- Sem confirmação de e-mail no cadastro: a sessão já abre depois do Pix. Mas
  hoje **não existe "esqueci a senha" para dona** (o `sendResetPassword` de
  `src/lib/auth.ts` só leva para `/<slug>/nova-senha`, da cliente, e
  `/admin/entrar` não tem o link). Este projeto **constrói o "esqueci a
  senha" da dona**; sem ele, quem paga e esquece a senha fica trancada.
- E-mail digitado no cadastro aparece de novo na tela do Pix ("vamos usar
  fulana@...") para ela conferir antes de pagar.
- Sem Google no cadastro da dona por enquanto.
- Rascunho expira em 24 h; Pix de R$ 5 também vence em 24 h.
- R$ 5 vale uma vez por CPF/CNPJ.
- 3 dias = faixa fixa; 7 dias = só leitura.
- Clínicas que já usam a Zemana ficam **fora** da cobrança automática; não há
  botão no root para passá-las para a Asaas agora (dá para fazer depois).

## Fica para quem constrói

- Nomes de arquivos e telas, textos finais (em português simples, revisados
  pelo robô `zemana-anti-ia`).
- Como a tela do Pix espera (perguntar a cada poucos segundos basta).
- Testes: unidade para as regras (atraso, bloqueio, preço do mês, slug),
  integração para webhook repetido, conta criada uma vez só, bloqueio, e2e
  para o caminho do cadastro com a Asaas simulada.
