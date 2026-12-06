# Prontuário e Diário da paciente (pacotes 1 e 2)

Data: 03/12/2026. Situação: **aprovado em 03/12/2026**. Base: `origin/main` em e4f646b. Entrega A publicada em 04/12/2026 (PR #84, migração 0048). Entrega B construída em 06/12/2026 na branch `feat/evolucao-sessao` ([plano](../plans/2026-12-04-prontuario-b-evolucao-e-linha-do-tempo.md), migração 0051), ainda não publicada. Entrega E publicada em 06/12/2026 (PR #86, migração 0050). C e D por construir. Estende o [desenho da anamnese](2026-11-10-anamnese-design.md).

## Por quê

O Ponto Final vai a R$ 149,90 em 01/01/2027. Na parte clínica, o Zemana só tem um questionário (o integrativo da Grais), preenchido pela dona. Concorrentes nessa faixa já oferecem prontuário, anamnese e assinatura. Falta o básico (pacote 1) e um motivo para escolher o Zemana (pacote 2).

**Objetivo:** a história da paciente num lugar só, e a clínica presente depois que ela vai embora.

**Fora (decisão do Guilherme):** mapa facial, odontograma, plano de tratamento, comissão, lista de espera e IA. Também ficam fora: simulador de sorriso, telemedicina, NFS-e, convênio, receita e login por profissional.

**Não pode acontecer:**

- Outra clínica, ou outra paciente, ver dado de saúde de alguém.
- Registro concluído mudar ou sumir.
- O sistema dar diagnóstico ou orientar tratamento.
- Mensagem de WhatsApp citar procedimento ou sintoma.

## Caminhos

| Decisão                  | Escolhido (proposta)                  | Descartados                                                                                             |
| ------------------------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Como a paciente responde | Link secreto, sem senha               | Só com login: muitas fichas são criadas pela dona e não têm conta. Código por SMS: custo e serviço novo |
| Onde ficam as fotos      | Armazenamento privado externo         | Neon: 3 fotos de 250 KB em 100 atendimentos dão uns 75 MB por mês por clínica                           |
| Ordem de entrega         | Cinco entregas                        | Tudo de uma vez: um PR enorme, com cinco riscos juntos                                                  |
| Quem tem                 | Módulo novo `clinical` ("Prontuário") | Usar o módulo `anamnesis`: ele nasce ligado, então valeria para todo mundo                              |

O módulo nasce **desligado**. O root liga em Recursos. O painel não limita por plano, e este desenho não muda isso.

---

# Pacote 1: prontuário

## 1. Anamnese por especialidade, com link

**Paciente:** recebe "Preencha sua ficha antes da consulta", abre no celular, confirma o nascimento, responde por partes e envia.

**Clínica:** em Anamneses, "Enviar para a paciente" abre o WhatsApp da clínica com a mensagem pronta. É o envio manual que já existe, **sem gastar a franquia**. Também dá para preencher no painel. A resposta chega como "Para revisar", e a profissional confere e conclui.

- **Modelos:** facial, corporal, injetáveis e odontológico básico. Ficam em `template.ts`, junto do integrativo, que continua só com quem já tem. Uma profissional de cada área revisa as perguntas antes de publicar. `createAnamnesis` passa a receber o modelo.
- **Alertas:** opções marcadas com `alert` no modelo (alergia, gestação, anticoagulante, marca-passo, isotretinoína etc.) viram um aviso na ficha e no atendimento, com a data da resposta. O texto é "Paciente informou: …".
- **Situações:** em andamento, aguardando paciente, para revisar, concluída. Enquanto o link está ativo, só a paciente edita; "Cancelar link" devolve a edição à clínica.
- **Cópia:** anamnese enviada por link começa em branco. Nada antigo aparece no link.
- **Rascunho:** cada parte é salva no servidor ao continuar. Nada fica no navegador.

## 2. Evolução por sessão

No atendimento realizado, "Registrar evolução": profissional, o que foi feito, produtos e lotes, intercorrência, orientação e próxima conduta.

- Uma evolução por atendimento, e pode haver evolução avulsa.
- **Rascunho** edita e apaga. **Concluída** trava no banco. Correção é um **adendo** datado.
- **Produtos e lotes:** puxa os produtos já baixados no atendimento. Lote e validade são texto. **Não mexe no estoque.**
- "Usar a última como base" copia só o procedimento, nunca lote, intercorrência ou conduta.
- **Autoria:** guarda a profissional escolhida e a conta que registrou. A equipe usa o mesmo login, então isso **não prova quem escreveu**. A tela diz "Registrado pela conta da clínica".

## 3. Fotos antes e depois

- Etiquetas: antes, depois ou acompanhamento; região; data; sessão, se houver.
- Comparação de duas fotos lado a lado, ou uma sobre a outra com controle deslizante.
- O celular reduz a imagem antes de enviar, porque a hospedagem limita o tamanho do envio. O servidor passa por `reencodeImage` (lado máximo 1600 px), que remove a localização.
- Até 12 por sessão. O banco guarda só o caminho e os dados da foto.
- **Visível para a paciente** começa desligado em cada foto.
- **Uso em divulgação** depende de autorização própria (item 4). Baixar para divulgar só aparece com ela ativa.

## 4. Termos e autorizações

A clínica cadastra os próprios textos. O Zemana fornece um exemplo para o advogado dela revisar.

Tipos separados, nunca no mesmo aceite:

1. **Procedimento:** ciência e consentimento.
2. **Uso de dados e acompanhamento:** autoriza o Diário e o WhatsApp. Pode ser retirado.
3. **Divulgação de imagem:** opcional, por finalidade. Pode ser retirada.

- Assina no aparelho da clínica ou por link: lê, marca o aceite, escreve o nome e desenha a assinatura.
- Guarda o texto exato, a versão, o SHA-256, a data, o IP e o navegador. Gera PDF e trava.
- **Menor de idade:** exige nome, CPF e vínculo do responsável. Sem data de nascimento, pede antes.
- Mudar o modelo cria outra versão. Retirar a autorização cria um registro e não apaga o original.
- **Limite:** é assinatura eletrônica simples, com provas. O produto **não** pode anunciar "assinatura avançada" nem "ICP-Brasil".

---

# Pacote 2: Diário da paciente

## 5. Acompanhamento automático

**Configuração no serviço:** "Acompanhar nos dias" (até 4, por exemplo 1, 3 e 7). Vazio é desligado, e é o padrão.

Ao marcar o atendimento como realizado, criam-se os check-ins, só se a paciente autorizou (item 4, tipo 2). Às 10h do dia, a Zemana envia:

> Olá, Maria. A Clínica Exemplo enviou um acompanhamento para você. [Responder]

- **Paciente:** dor de 0 a 10; inchaço e vermelhidão (nada, leve, médio, forte); febre; secreção; "estou melhor, igual ou pior"; comentário; até 2 fotos.
- **Clínica:** vê as respostas na ficha. Vira **alerta** no início do painel se houver dor 7 ou mais, sinal forte, febre, secreção ou "pior". Vai também um e-mail sem dado de saúde: "Há um acompanhamento para ver". A profissional marca "Visto" e pode escrever a conduta.
- **Sem resposta:** aparece como "Não respondeu". Não repete a mensagem.
- **Aviso fixo no formulário:** "A clínica não acompanha em tempo real. Em emergência, ligue 192." O telefone da clínica aparece depois do envio, com ou sem alerta.
- Os limites dos alertas são fixos e precisam da aprovação de uma profissional antes de lançar.
- **Uma mensagem por paciente por dia**, mesmo com dois atendimentos.
- Reabrir ou cancelar o atendimento cancela o que não saiu. Passou de 24 h do horário, não envia atrasado.
- Clínica desligada, módulo desligado, autorização retirada ou paciente anonimizada: não envia.

**Custo:** cada check-in é 1 mensagem da franquia. Dias 1, 3 e 7 em 100 atendimentos gastam **300**, toda a franquia do Ponto Final. A tela do serviço mostra "cerca de N mensagens por mês" com base nos últimos 30 dias. Como o painel ainda não limita nem cobra o excedente, há um **teto por clínica de 100 check-ins por mês**, e o que passar fica para envio manual (grátis).

**Modelo da Meta:** precisa de um modelo novo, na categoria Utilidade, aprovado por ela. A categoria não é garantida. Se recusar, usa só o envio manual.

## 6. Cuidados antes e depois

- **Antes:** usa `preparationInstructions`, que já existe e aparece ao marcar. Passa a aparecer também em "Meus horários".
- **Depois:** campo novo no serviço, "Cuidados depois". Aparece em "Meus horários", no Diário e no formulário do check-in. Nenhuma mensagem a mais.
- O texto fica gravado com o atendimento quando ele é realizado, para mudanças futuras não alterarem o que ela recebeu.

## 7. Linha do tempo

**Painel:** na ficha, atendimentos, anamneses, evoluções, fotos, termos, check-ins e pagamentos por data, com filtro. É uma consulta das tabelas existentes, sem tabela nova. Cada tipo entra com a sua entrega. Pagamento só com o módulo Financeiro.

**Paciente com login:** página "Meu acompanhamento" em `/[slug]/acompanhamento`, com sessões do pacote ("4 de 10"), cuidados, próprias respostas, termos assinados e fotos liberadas. **Evoluções não aparecem**; o pedido de cópia do prontuário é feito à clínica, que tem "Exportar PDF".

## 8. Retorno que se paga

Página "Retornos": pacientes com retorno sugerido (`returnAfterDays`) vencido ou nos próximos 7 dias e sem horário futuro. Botão abre o WhatsApp da clínica (manual, sem custo) e grava o contato.

**Valor recuperado no mês:** soma o valor dos atendimentos **realizados** por quem foi contatada nos 30 dias anteriores à marcação. Cada atendimento conta uma vez, pelo contato mais recente. Sessão de pacote já paga conta zero. O rótulo é "estimado", porque não prova que o contato causou a volta. Não depende do consentimento do Diário, mas respeita "não quero receber contato", opção nova na ficha.

---

# Como por dentro

## Dados

Tabelas novas, todas com `clinic_id`, RLS e, onde houver paciente ou atendimento, chave composta:

| Tabela                  | Guarda                                                       |
| ----------------------- | ------------------------------------------------------------ |
| `clinical_links`        | Hash do código, finalidade, alvo, validade, uso e tentativas |
| `clinical_notes`        | Evolução, situação, produtos e lotes                         |
| `clinical_note_addenda` | Adendos                                                      |
| `clinical_photos`       | Caminho no armazenamento, etiquetas e visibilidade           |
| `consent_templates`     | Textos e versões da clínica                                  |
| `consent_records`       | Cópia do texto, assinatura, provas e retirada                |
| `followups`             | Check-in: dia previsto, envio, resposta, alerta e visto      |
| `return_contacts`       | Contato de retorno                                           |
| `storage_deletions`     | Arquivos a apagar no armazenamento                           |

Colunas novas: `services.followup_days` e `aftercare_instructions`; `appointments.aftercare_snapshot`; `patients.no_return_contact`. Mais `clinical` em `clinics_modules_check` e os estados novos em `anamnesis_status`. Migrações no próximo número livre (o perfil da cliente também quer a 0048).

## Regras do banco

- `app_panel` só na própria clínica. `app_client` lê só o que é liberado e da própria ficha. `app_auth` e `app_platform` sem acesso aos dados clínicos.
- **Root (decisão do Guilherme: precisa monitorar):** acessa as telas clínicas novas ao abrir uma clínica, **só para leitura**. As ações de gravar, concluir, assinar e apagar recusam `isRoot`. Cada abertura fica em `audit_logs` como root. Em Monitoramento, sem abrir ficha, vê por clínica: links enviados e respondidos, evoluções, fotos e espaço usado, check-ins enviados, falhas, alertas sem "Visto" e uso do teto. O acesso precisa constar no contrato com a clínica e em `/privacidade`.
- Gatilhos impedem alterar ou apagar evolução concluída, adendo e termo. A exceção é trocar `patient_id` na mesma clínica, para "É a mesma" funcionar.
- **"É a mesma"** move todas as tabelas novas e cancela os links da ficha provisória. O vínculo pendente não vê dados antigos.
- Cada abertura de prontuário e foto vai para `audit_logs`, só com ids. Os logs nunca levam respostas.

## Links

- Código de 256 bits; o banco guarda só o SHA-256. Vale 7 dias (check-in: 3) e um envio. Dá para cancelar.
- Pede a data de nascimento. São 5 erros e o link trava. Sem nascimento na ficha, nenhum link clínico é criado, inclusive o do check-in: o painel pede o dado antes.
- Funções `SECURITY DEFINER` recebem o hash e tocam só o alvo. Página com `noindex`, `no-store` e sem analytics; o código sai do endereço depois de abrir, trocado por cookie curto `HttpOnly`.
- `consumeRateLimit` por IP e por link, com janela de até 10 minutos, como o módulo exige.
- **`whatsapp_messages.body` nunca guarda o link:** grava o texto sem o código.
- Se a paciente trocar de telefone, os links ativos são cancelados.

## Fotos

- Armazenamento compatível com S3, **privado**, caminho aleatório sem nome. **Cloudflare R2** (aprovado; o Guilherme já tem a conta Cloudflare). Falta ele ativar o R2, criar o bucket privado e pôr as chaves na Vercel. Preço a conferir.
- O navegador nunca recebe endereço público: a rota confere sessão, clínica e ficha e devolve `private, no-store`.
- Primeiro grava o arquivo, depois a linha. Se a linha falhar, o arquivo vai para `storage_deletions`. O cron apaga e tenta de novo.
- Backup das fotos: precisa de proteção contra exclusão e de uma restauração testada antes de lançar.

## Envio

Reaproveita o cron de 15 minutos e o padrão dos lembretes: marca antes, envia, desmarca se falhar, no máximo 3 tentativas. `MessageKind` ganha `followup`.

## Guarda e LGPD

Hoje anonimizar **apaga as anamneses**. A Lei 13.787/2018 fala em 20 anos para prontuário.

- **Proposta até o advogado responder:** com evolução concluída, termo assinado ou anamnese concluída de um modelo novo, o botão **recusa** e explica que a clínica precisa avaliar o pedido. Nada é apagado.
- Sem eles, funciona como hoje e apaga também rascunhos, check-ins, fotos e links.
- O WhatsApp e a conta da paciente podem ser desligados mesmo com o prontuário guardado.
- O texto de `/privacidade`, o contrato com a clínica (Zemana como operadora) e a lista de fornecedores passam a citar tudo isso.

---

# Entregas

| #     | O quê                                   | Depende de                           |
| ----- | --------------------------------------- | ------------------------------------ |
| **A** | Módulo, anamnese por link e alertas     | Modelos revisados                    |
| **B** | Evolução e linha do tempo do painel     | Módulo da A                          |
| **C** | Termos, fotos e comparação              | Links da A, armazenamento e advogado |
| **D** | Cuidados, Diário e "Meu acompanhamento" | C (autorização) e modelo da Meta     |
| **E** | Retornos e valor recuperado             | Nada                                 |

Cada uma: branch e worktree próprios, plano, testes, commit, push, migração em produção **antes** do merge e merge só com OK. Só anunciar "prontuário" depois de A, B e C; "Diário", depois de D.

**Se 01/01 apertar:** A + B + E primeiro. C e D dependem de terceiros (armazenamento, advogado e Meta), então **não prometer a data**.

# Testes

- **Isolamento (integração):** outra clínica, outra paciente, vínculo pendente não veem nada, em toda tabela nova; root lê dentro da clínica aberta, não grava, e cada abertura é registrada.
- **Links:** vencido, usado, cancelado, código errado, nascimento errado 5 vezes, telefone trocado, dois envios juntos.
- **Trava:** concluída não edita nem apaga; adendo funciona; "É a mesma" move tudo.
- **Anonimizar:** recusa com prontuário; sem ele, apaga banco e arquivos.
- **Diário:** duas rodadas juntas enviam uma vez; um por paciente por dia; sem autorização não envia; teto; atrasado não sai; cada regra de alerta; mensagem sem dado clínico.
- **Retorno:** atendimento conta uma vez; pacote pago conta zero; cancelado não conta.
- **E2E:** paciente preenche a anamnese no celular; clínica conclui a evolução; paciente assina; responde o check-in e o alerta aparece.

# Decisões do Guilherme (03/12/2026)

1. **Anonimização:** aceitar a recusa até o advogado responder? **Sim.**
2. **Armazenamento:** Cloudflare R2, na conta que ele já tem.
3. **WhatsApp do Diário:** teto de **100** check-ins por mês por clínica.
4. **Root:** tem acesso, para monitorar. Só leitura, com registro de cada abertura (aprovado).

E três respostas de fora: **advogado** (guarda, termo e assinatura), **profissionais** (perguntas e alertas) e **Meta** (modelo).
