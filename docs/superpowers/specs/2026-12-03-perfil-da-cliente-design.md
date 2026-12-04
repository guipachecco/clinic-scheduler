# Perfil da cliente: foto, nome e senha

Data: 03/12/2026. Situação: **aprovado em 03/12/2026**. Base: `origin/main` em e4f646b.

## Por quê

`/[slug]/perfil` só mostra nome e e-mail, sem foto e sem nada editável. A página precisa ficar útil sem pesar no Neon.

## O que muda para a cliente

- **Foto:** enviar, trocar e remover. Sem foto, aparecem as iniciais. Aviso na tela: "As clínicas onde você é cliente podem ver sua foto."
- **Nome da conta:** editável, com as regras do cadastro (1 a 100 caracteres). Não altera a ficha de nenhuma clínica.
- **Telefone:** só leitura, o da ficha daquela clínica.
- **E-mail:** só leitura.
- **Senha:** pede a atual e a nova e encerra as outras sessões.
- **Sair:** como hoje.

## O que muda para a clínica

A foto aparece na ficha, na lista de pacientes e no horário aberto da agenda.

Só vê a foto a clínica que tem uma ficha ligada à conta e que não esteja aguardando confirmação. Quando a ficha é anonimizada, o vínculo com a conta já é apagado e a foto deixa de aparecer ali.

## Como

- **Tabela `user_photos`:** `user_id` (chave primária, apaga junto com a conta), `id` (muda a cada troca, para renovar o cache), `data`, `byte_size`, `updated_at`. Uma linha por conta, então trocar substitui.
- **Imagem:** `reencodeImage`, já existente, com lado máximo de 256 px, qualidade 80. Aceita JPEG, PNG e WebP até 10 MB e remove a localização. Limite de 100 KB por foto guardada, no banco.
- **Permissões (RLS):** `app_client` lê, grava e apaga só a linha de `app.user_id`. `app_panel` só lê, pela regra de ficha acima.
- **Rotas com login:** uma da cliente e uma do painel, com `private, max-age=3600`. O endereço leva o `id` da foto. As listas carregam só esse `id`, nunca a imagem.
- **Nome:** Server Action em `modules/clients`, com `app_platform`, como no cadastro. A conta vem da sessão, e só muda conta com papel `client`. `/update-user` continua desativado.
- **Senha:** `/change-password` do Better Auth, que não está na lista de caminhos desativados, chamado pelo navegador para manter o limite de tentativas.
- **Limite de envio:** 10 trocas de foto a cada 10 minutos por conta, com `consumeRateLimit` (a janela máxima do contador é 10 minutos).
- **Privacidade:** o texto de `/privacidade` passa a citar a foto, quem a vê e como remover.

## Caminhos

- **A, conta da cliente (escolhido pelo Guilherme):** risco baixo, não mexe na ficha.
- **B, conta e ficha:** telefone e aniversário editáveis. Trocar o telefone apaga a autorização do WhatsApp, pode conflitar com outra ficha e exige abrir permissões.
- **Descartados:** serviço externo de imagens (custo extra para poucos MB) e a tabela `media` (exige clínica dona).

## Fora

Editar telefone, aniversário ou e-mail; perfil da dona; recorte manual da foto (a tela recorta em círculo); exclusão da conta pela cliente.

## Não pode acontecer

- Uma clínica ver foto de quem não é cliente dela.
- Foto abrir sem login.
- O nome da ficha ou o lembrete de WhatsApp mudarem por causa do perfil.

## Testes

- Integração: clínica com ficha vê; outra clínica não; ficha pendente não; ficha anonimizada não; cliente não lê nem grava a foto de outra; trocar mantém uma linha só; apagar a conta apaga a foto.
- E2E: enviar, trocar e remover a foto; mudar o nome; senha atual errada; senha certa.

## Entrega

Branch nova a partir da `main`, em worktree novo. Migração 0049 (a 0048 ficou com a anamnese, PR #84). Commit, push, migração em produção (antes do merge) e merge só com o OK do Guilherme, um de cada vez.
