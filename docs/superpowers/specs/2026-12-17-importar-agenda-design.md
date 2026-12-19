# Importar agenda do celular

Data: 17/12/2026. Estado: aprovado pelo Guilherme em 17/12/2026 (regras,
telas e desfazer em 24 horas).

## Por quê

Quem está começando (manicure, cabeleireira, quem trabalha sozinha) marca as
clientes na agenda do celular. Para trocar pela Zemana, ela teria de digitar
de novo cada horário já marcado, e é aí que desiste. A importação faz com que
ela entre na Zemana e, no primeiro dia, já encontre os atendimentos dela lá,
como atendimentos de verdade (cliente, serviço, horário), não como bloqueios.

## Objetivos

- Funciona com qualquer celular: iPhone, Samsung, Motorola, Xiaomi e outros.
- Os compromissos de hoje em diante viram atendimentos na agenda da Zemana.
- Ela confere e corrige uma lista antes de importar; nada entra sem ela ver.
- Importar o mesmo arquivo ou link de novo não duplica nada.
- Se ela se arrepender, desfaz tudo em até 24 horas.

Fora do escopo: sincronizar de forma contínua (a importação é de uma vez só),
importar compromissos que já passaram, botão "Conectar com Google",
importar contatos do celular, exportar a agenda da Zemana para o celular.

Seria um fracasso: atendimento duplicado, cliente duplicada a cada importação,
mandar WhatsApp para alguém que não pediu, ou o servidor buscar um endereço
interno a partir de um link colado (segurança).

## Restrições do que existe hoje

- Um atendimento (`appointments`) exige cliente, serviço e profissional. A
  cliente (`patients`) hoje exige telefone e nome
  (`patients_identity_check`).
- `createAppointment` e `insertSessionAppointments`
  (`src/modules/appointments/appointments.ts`) já aceitam início e fim
  próprios e recusam choque de horário da mesma profissional
  (`overlapRefusal` + `appointments_no_overlap`). O lote de sessões já
  devolve um problema por linha, que é o mesmo padrão que a importação precisa.
- Fuso da clínica: `clinics.timezone` (padrão America/Sao_Paulo).
- Próxima migração livre: 0056 (a main está em 0055).

## Caminhos considerados

1. **Arquivo .ics**: universal, mas nenhum celular gera o arquivo sozinho
   (Google exige o site num computador; iPhone exige Mac ou iCloud).
2. **Link da agenda (.ics por endereço)**: no iPhone sai pelo próprio app
   (Calendário público → copiar link). No Google sai do site, em
   Configurações → "Endereço secreto no formato iCal" (pelo celular, abrindo
   o site em modo computador). Mesmo formato do arquivo.
3. **Conectar com Google (OAuth)**: um toque só, mas o Google exige
   verificação do app para ler agenda (semanas) e não cobre iPhone.

**Escolhido pelo Guilherme: 1 e 2 juntos na mesma tela.** O 3 fica para
depois, se muita gente travar no link.

## Decisões do Guilherme

- Importa atendimentos de verdade, não bloqueios.
- Arquivo e link juntos.
- **A cliente pode existir sem telefone.** Fica com aviso "falta telefone";
  o lembrete de WhatsApp só liga depois de preenchido.
- **Lembrete de WhatsApp: caixa na tela de importação, vindo desmarcada**
  ("Mandar lembrete pelo WhatsApp para quem tem telefone"). Marcada, os
  atendimentos importados de clientes com telefone entram com
  `whatsapp_reminder = true`; desmarcada, todos entram com `false`. Quando
  ela preencher depois o telefone de uma cliente sem telefone, a Zemana
  pergunta se quer ligar o lembrete nos próximos atendimentos dela.

- **Cliente duplicada depois: usar a tela "é a mesma pessoa?"** que já existe
  (`src/modules/patients/links.ts`, cadastro provisório). Quando alguém se
  cadastra online com telefone e o nome normalizado bate com uma cliente sem
  telefone da clínica, o novo cadastro fica pendente de vínculo com ela, como
  já acontece quando o telefone bate. "É a mesma" junta as duas (histórico
  incluso) e a cliente passa a ter o telefone; "Não é" vira cadastro comum.
  Decisão de Claude no mesmo espírito: quando a dona preenche um telefone que
  já pertence a outra cliente com o mesmo nome, em vez do erro de telefone em
  uso, a Zemana oferece juntar as duas.

## Como funciona para ela (telas aprovadas em 17/12/2026)

Rascunho aprovado, montado com o CSS e o HTML do painel em produção:
`.superpowers/brainstorm/real/importar-agenda.html` (fora do git; abrir pelo
servidor `rascunho-importar` do `.claude/launch.json` de `Desktop/Bakup-HD`).
Tudo usa os componentes que o painel já tem: cartão de atalho da Agenda,
cabeçalho "← Agenda" + título das telas de avisos, botões amarelo/contorno,
campos, `Switch`, quadrinhos de número (`corte-card`) e linhas no estilo da
lista de pacientes. Funciona igual no celular (menu de baixo) e no computador.

**Tela 1, Agenda.** Botão de contorno "Importar do celular" ao lado de "Novo
agendamento". Enquanto a clínica não tem nenhum atendimento, aparece acima
dos números um destaque: selo "Comece em 2 minutos", título "Sua agenda do
celular, inteira aqui dentro.", texto, botão amarelo e, no computador, o
antes/depois ("Maria unha" no celular → "Maria · Manicure · confirmado").
Depois do primeiro atendimento o destaque some e fica só o botão.

**Indicador de passos** no topo das telas seguintes: Trazer a agenda →
Conferir → Pronto (atual em amarelo, feitos em roxo com ✓; no celular só o
nome do atual aparece).

**Tela 2, Trazer** (`/admin/agenda/importar`).

- Duas opções grandes de escolha: "Colar o link da agenda" (selo
  Recomendado, "dá para fazer só pelo celular") e "Enviar um arquivo .ics".
  Arquivo abre uma área de soltar/escolher arquivo.
- Campo do link com validação na hora: link reconhecido (borda verde, "Link do
  iCloud reconhecido") ou erro colado no campo (tela de erro abaixo).
- Botão "Ler minha agenda" e a frase "A Zemana só lê. Nada muda no seu
  celular."
- Cartão "Como pegar o link" com abas iPhone / Android (Samsung, Motorola,
  Xiaomi), passos numerados em linha do tempo e, no iPhone, a chave
  "Calendário Público" desenhada como no aparelho. Aviso amarelo: desligar o
  Calendário Público depois de importar.

**Tela 2, erros** (mensagem colada no campo, com o que fazer):

- link da tela do Google em vez do endereço iCal (explica onde achar o certo);
- link privado/pede senha; agenda sem horário de hoje em diante;
- agenda grande demais (traz só os próximos 90 dias).
  Nesses casos o botão principal fica desligado e aparece "Prefiro enviar o
  arquivo".

**Tela 3, Lendo.** Contador de compromissos encontrados, barra de progresso
e lista do que já foi feito (baixada, separados os de hoje em diante,
reconhecendo clientes e serviços, procurando choques), mais linhas-esqueleto.
Respeita "reduzir movimento".

**Tela 4, Conferir.**

- Abas com contagem: **Precisa de você** (abre nesta), Prontos, Fora, Todos.
- **Sugestão em massa** quando várias linhas têm a mesma palavra sem
  serviço: "6 horários dizem 'sobrancelha'. Usar Design de sobrancelha em
  todos?" [Usar nos 6] [Escolher um por um].
- Linhas agrupadas por dia (cabeçalho do dia fixo ao rolar): caixa de marcar,
  horário, inicial da cliente (rosa = cliente nova), nome, serviço, selos
  (sem telefone, cliente nova, já é sua cliente) e "No celular: '…'" com o
  texto original.
- Tocar na linha abre a correção ali mesmo: nome, serviço, telefone
  (opcional, "sem telefone ela entra igual, só não recebe lembrete") e
  horário; [Salvar] [Cancelar]. Linha com falta fica amarela.
- Choque de horário fica vermelho e resolve na linha: [Mudar horário]
  [Deixar a Bia de fora].
- Resumo "Vai entrar na agenda": atendimentos (20 de 23), clientes novas,
  clientes que já tinha, sem telefone; o lembrete pelo WhatsApp como chave
  (desligada, "para as 8 com telefone, R$ 0,17 cada"); botão "Importar 20
  atendimentos"; "Nenhuma mensagem sai agora. Dá para desfazer em 24 horas."
  No computador fica fixo à direita; no celular vira barra presa embaixo
  ("20 de 23 vão entrar · 3 precisam de você · [Importar 20]").
- Linhas que falharem ao gravar (alguém marcou o horário no meio tempo)
  voltam para "Precisa de você" com o motivo; as outras ficam gravadas.

**Tela 5, Pronto.** Faixa de sucesso no estilo da marca ("20 atendimentos na
sua agenda."), quadrinhos (importados, clientes novas, sem telefone, ficaram
de fora), a semana no calendário já com os atendimentos importados, lista
"Falta pouco" (desligar o Calendário Público, completar N telefones, divulgar
seu link) e botão "Desfazer importação" com o prazo ("disponível até amanhã,
22:40").

## Desfazer (decisão do Guilherme, 17/12/2026)

- Por 24 horas depois de importar, "Desfazer importação" apaga o que aquela
  importação criou. Fica também acessível pela Agenda enquanto o prazo vale.
- Apaga os atendimentos daquela importação que continuam como entraram
  (confirmados, sem venda, pagamento, prontuário ou mudança de horário).
- Apaga as clientes criadas por ela que não têm mais nada (nenhum outro
  atendimento, venda, ficha, avaliação ou cadastro online). Clientes que já
  existiam nunca são apagadas.
- O que não pode sair fica, e a tela diz o quê e por quê ("2 atendimentos
  ficaram porque já têm pagamento").
- Lembrete já enviado não volta; desfazer só vale para o que ainda não
  aconteceu.
- Uma importação desfeita não pode ser refeita pelo botão; ela importa de
  novo se quiser (e o "não duplicar" continua valendo para o que ficou).

## Regras

- **Profissional:** a principal da clínica (a padrão), sem perguntar. Se a
  clínica tiver mais de uma profissional ativa, aparece um seletor único no
  topo do passo 2 ("de quem é esta agenda?").
- **Horário:** início e fim vêm do compromisso, convertidos para o fuso da
  clínica. Compromisso sem fim usa a duração do serviço.
- **Status:** `confirmed`, `source = 'admin'`. Lembrete conforme a caixa
  (acima), antecedência padrão de 1 dia (1440 min). A importação em si não
  manda mensagem nenhuma.
- **Fora do expediente ou em bloqueio:** importa mesmo assim (a agenda dela
  já estava marcada); só mostra o aviso que o painel já mostra hoje.
- **Repetição:** compromissos que se repetem (RRULE) são expandidos até
  90 dias à frente.
- **Não duplicar:** cada compromisso tem um identificador no .ics (UID, mais
  a data da ocorrência quando repete). A Zemana guarda esse identificador no
  atendimento importado; na segunda importação essas linhas aparecem como
  "já importado" e desmarcadas.
- **Achar cliente que já existe** (decisão de Claude): com telefone no
  compromisso, procura por telefone + nome normalizado, como o cadastro já
  faz; sem telefone, procura só pelo nome normalizado entre as clientes não
  anonimizadas. Uma só = liga nela; mais de uma = ela escolhe na linha.
  Dentro da mesma importação, mesmo nome = mesma cliente.
- **Um serviço por compromisso** (decisão de Claude): "pé e mão" casa com o
  serviço "Pé e mão" se existir; não usa `appointment_services`.
- **Limite:** até 500 compromissos e arquivo/link de até 2 MB por importação.

## Como ler o título

Título típico: "Maria unha", "Joana - pé e mão", "Bia 11 98765-4321 escova".

1. Telefone: qualquer sequência que vire telefone brasileiro válido (mesma
   normalização que o cadastro de cliente usa) sai do título ou da anotação.
2. Serviço: compara as palavras que sobraram com os nomes dos serviços ativos
   da clínica (sem acento, minúsculas). Fica o serviço com mais palavras em
   comum; empate ou nenhum = "escolher".
3. Nome: o que sobra, sem as palavras do serviço e sem separadores (-, :, /).
   Vazio = "escolher cliente".

A leitura é só uma sugestão; ela sempre pode corrigir na linha.

## Mudanças no banco (migração 0056)

- `patients`: telefone deixa de ser obrigatório. `patients_identity_check`
  passa a exigir só o nome normalizado (ou anonimizada). O índice único
  `patients_phone_name_idx` continua valendo para quem tem telefone.
- `appointments`: coluna `import_uid text` (nula), com índice único
  `(clinic_id, import_uid) where import_uid is not null`.
- Nova tabela `agenda_imports` (uma linha por importação): `id`,
  `clinic_id`, `created_by_user_id`, `created_at`, `undo_until`
  (`created_at + 24 h`), `undone_at`, contagens (importados, clientes novas,
  fora). Mesmas regras de acesso por clínica das outras tabelas do painel.
- `appointments.import_id` e `patients.import_id` (nulos, referência a
  `agenda_imports` da mesma clínica): marcam o que cada importação criou,
  para o desfazer saber o que apagar. Uma cliente que já existia nunca recebe
  `import_id`.
- O desfazer roda numa transação só e grava no registro de auditoria
  (`audit_logs`) quantos itens saíram e quantos ficaram, sem dados da
  cliente.
- Conferir antes: todo lugar que usa `patients.phone` como se nunca fosse
  nulo (lembretes, ficha, busca, cadastro online, mesclar cadastro
  provisório, telas da cliente). O tipo já é `string | null` por causa da
  anonimização, mas as telas podem não tratar "sem telefone" de uma cliente
  ativa.
- Ficha da cliente e lista de pacientes: aviso "falta telefone" e o lembrete
  de WhatsApp desligado enquanto faltar.

## Segurança do link

- Só `https://` (aceitar `webcal://` trocando por `https://`).
- Recusar endereço que resolva para IP privado, local ou de metadados; sem
  seguir redirecionamento para fora dessas regras; tempo limite de 10 s;
  máximo 2 MB.
- O link não é guardado (importação de uma vez só).
- Só dona ou equipe com acesso à agenda pode importar (mesma permissão de
  criar atendimento).

## O que fica com quem for construir

- Biblioteca para ler .ics (ou leitor próprio), contanto que trate fuso
  (TZID), dia inteiro e repetição.
- Como o passo 2 guarda o estado entre o envio e a confirmação (reenviar a
  lista no formulário é aceitável; nada é gravado antes de "Importar").
- Prints e texto do passo a passo de cada celular, conferidos num aparelho
  ou na documentação oficial no dia.
- Testes: leitor de título, conversão de fuso, não duplicar, cliente sem
  telefone, choque de horário, desfazer (o que sai e o que fica, prazo
  vencido), e um e2e da importação de um .ics de exemplo do começo ao
  desfazer.
- Classes que o CSS atual ainda não gera (o rascunho lista as que acrescentou
  à mão) saem naturalmente do build do Tailwind quando estiverem no código.
