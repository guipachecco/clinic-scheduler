# Identidade visual da Zemana: desenho

Data: 19/12/2026. Rascunhos aprovados em `clinic-scheduler-visual/.superpowers/brainstorm/real/` (servidos na porta 3270 pelo `rascunho-visual` do `.claude/launch.json`):

- `index.html`: direção A, "Recorte". Aprovadas só as caixas e a tela de marcar.
- `v2.html`: aprovados o **Rodapé 2 (Retratos)** e o **Erro 1 (Objeto)**, com 401, 403 e 500.
- `v3.html`: Início, Suas clínicas e Meus horários (partes 2 e 3).
- `v4-paleta.html`: a **paleta nova**, aprovada.

Plano de construção da parte 1: `docs/superpowers/plans/2026-12-19-identidade-parte-1-base.md`.

## Por quê

O site funciona, mas não tem cara própria. A página inicial decepciona na primeira olhada. O rodapé é vazio e brega. No computador, marcar é a tela do celular esticada. A área da cliente não tem identidade.

O objetivo: quem vê qualquer tela pensa "isso é a Zemana", e isso vale nos mínimos detalhes, incluindo as páginas de erro.

## Metas, fora de escopo e o que seria fracasso

**Metas (o projeto todo)**

- Uma linguagem visual única e reconhecível: caixa com canto cortado, comprovante com picote, ponto amarelo, fotos reais e objetos 3D com luz.
- Meio a meio nas páginas da clínica: a estrutura e os detalhes são da Zemana, e a cor de destaque é a que a dona escolheu no painel.
- No computador, telas pensadas para o computador (duas colunas e grade), não a coluna do celular esticada.
- Os dois temas, claro e escuro, com a cara da Zemana.

**Fora de escopo nesta entrega (parte 1)**

- A página inicial nova (parte 2).
- A tela de marcar, Suas clínicas e Meus horários no computador (parte 3).
- Funções novas que aparecem nos rascunhos: "Pôr na agenda", "Como chegar" com mapa, "Marcar de novo", os números de "horários pela Zemana" e a lista de horários já feitos (parte 4).
- Mudar o painel da dona além do que a troca de cores já faz sozinha. A paleta nova vale no painel (decisão dele); antes de ir para o ar, ele confere prints do painel nos dois temas.

**Seria fracasso, mesmo funcionando**

- Parecer "site feito por IA" ou genérico, ou voltar a parecer qualquer app no escuro.
- O amarelo da Zemana se confundir com a cor da clínica.
- Texto ilegível em alguma combinação de tema e cor da clínica.
- Perder os dados que a verificação da Meta exige no rodapé (razão social e CNPJ) ou o crédito dos ícones 3D (licença CC BY).
- Aparecer número, depoimento ou dado inventado como se fosse verdadeiro.

## Abordagens consideradas

1. **Por partes, só visual primeiro (escolhida).** Parte 1 é a base (paleta, peças, rodapé e erros), parte 2 a página inicial, parte 3 a área da cliente no computador, parte 4 as funções novas. Cada parte vai para o ar separada e o Guilherme confere uma por vez. Ele escolheu esta, começando pela base.
2. **Tudo de uma vez, só visual.** Ele veria tudo pronto, mas conferiria uma mudança enorme de uma vez, e qualquer ajuste seguraria tudo.
3. **Visual com as funções novas juntas.** Ficaria idêntico aos rascunhos, mas com bem mais trabalho, e algumas peças mexem com dados.

## Parte 1, a base: o que ele decidiu

### Paleta (`v4-paleta.html`)

O roxo `#2A0081` e o amarelo `#F5C700` não mudam. Tinta `#1C1A22`, papel `#F7F5F8` e as cores de status continuam.

Tons novos:

| Nome       | Cor       | Uso                                                          |
| ---------- | --------- | ------------------------------------------------------------ |
| Roxo vivo  | `#5B2EE0` | luz, gradiente, link no claro                                |
| Lilás      | `#C9B6FF` | destaque no escuro, no lugar do azul-claro `#B7E7FC`         |
| Lavanda    | `#EFE9FF` | fundos suaves e etiquetas, no lugar do cinza-lilás `#EEEBF0` |
| Creme      | `#FFF4C2` | avisos, "novo"                                               |
| Noite roxa | `#120A2E` | fundo do escuro, no lugar do preto `#0B0B10`                 |
| Ameixa     | `#1D1440` | caixas do escuro, no lugar do grafite `#16151C`              |

O amarelo é sempre da Zemana: marca o que está escolhido e é o ponto final dos títulos.

### Peças da linguagem (vêm da direção A)

- **Caixa com canto cortado:** canto superior direito cortado na diagonal, com um fio da borda. Quando está selecionada, o canto é preenchido com a cor de destaque (a da clínica, nas páginas da clínica).
- **Comprovante:** bloco escuro com dois recortes redondos nas laterais, linha picotada e um título grande em Bricolage terminando no ponto amarelo.
- **Ponto amarelo como "escolhido":** um pontinho amarelo no item ativo do menu, no horário escolhido e no dia escolhido.
- **Títulos:** Bricolage 800, largura 78%, terminando no ponto amarelo, como já manda o manual.
- **Onde entram na parte 1 (decisão minha):** só no rodapé e nas páginas de erro. As telas que já existem ganham as peças nas partes 2 e 3. A regra da cor da clínica junto com as peças também fica para a parte 3.

### Rodapé 2, "Retratos" (`v2.html`)

- O título "**Feito para quem atende com hora marcada.**" com o botão "Começar por R$ 5". Ele escolheu fotos de banco (Unsplash), então o título não diz que aquelas pessoas usam a Zemana. Quando houver fotos de clientes reais com autorização, volta o "já usa a Zemana".
- Uma faixa de 5 fotos de banco de gente atendendo (unhas, barbearia, estética, aulas, personal), com alturas alternadas. Cada foto tem uma etiqueta do ramo e um aviso da Zemana embaixo ("14:00 · Manicure, confirmado" e parecidos), com cara clara de exemplo.
- Onde aparece (decisão minha): página inicial e páginas públicas da Zemana (busca de clínicas, privacidade, termos). Não vai nas páginas da clínica nem no painel.
- "Para quem" leva para a busca de clínicas. "Central de ajuda" sai, porque não existe; fica o WhatsApp (decisão minha).
- Cinco colunas:
  - Marca + slogan
  - Produto (Como funciona, Planos, Importar agenda, Entrar no painel)
  - Para quem
  - Para clientes (Buscar clínicas, Meus horários, Entrar com Google)
  - Fale com a gente (WhatsApp e Instagram [@zemanagenda](https://instagram.com/zemanagenda))
- Na última linha: © 2026, razão social, CNPJ, Privacidade, Termos e o crédito dos ícones 3D.

### Erro 1, "Objeto" (`v2.html`)

- **404:**
  - selo "Erro 404" e o título "Esse horário não está na agenda.";
  - texto curto, uma busca de clínica e as saídas "Voltar ao início" e "Falar no WhatsApp";
  - do lado, um calendário 3D com luz amarela, objetos menores e um aviso flutuante "Página não encontrada" com o endereço tentado.
- **401:** "Entre para ver seus horários." com o objeto do celular e o botão Entrar.
- **403:** "Essa porta é só da equipe." com o objeto do visto e o botão Voltar.
- **500:** fundo roxo escuro, "A gente tropeçou. Já estamos arrumando.", o aviso "Seus horários estão salvos." e "Tentar de novo".

**Quando cada uma aparece (decisão dele):**

- **403:** quem tem conta mas não tem o papel certo (por exemplo, uma cliente abrindo o painel) vê o 403 no lugar do `notFound()` de hoje.
- **401:** na área da cliente, quem não entrou vê o 401 com o botão Entrar no lugar do `redirect` direto para o login.
- **Painel:** quem não entrou continua indo direto para `/admin/entrar`.

## Restrições

- **Next 16.4.6.** Antes de usar qualquer API, ler `node_modules/next/dist/docs/` (está no AGENTS.md).
- **Tema:** a classe `.dark` no `<html>` vem do cookie de tema. As cores ficam em `src/app/globals.css` (`:root`, `.dark` e `@theme inline`).
- **Cor da clínica:** cada página da clínica aplica o visual da dona dentro do contêiner `.clinic-page` (`src/app/[slug]/page-theme.tsx`). A paleta nova não pode passar por cima da cor que a dona escolheu.
- **Rodapé:** razão social e CNPJ ficam (verificação da Meta), e o crédito do 3dicons.co fica (licença CC BY 4.0). _Atualização 22/12/2026: os objetos agora são próprios (`scripts/objetos-3d`), os arquivos do 3dicons saíram e o crédito também._
- **WhatsApp da Zemana:** é o que já está em `src/app/(zemana)/legal.tsx`.
- **Ícones 3D:** os que já estão em `public/landing/3d/` e `public/landing/3d-clay/`. O `calendario-cor.webp` tem fundo branco, então nas cenas usa-se o `calender.webp`.
- **Hoje, o 401 e o 403 não existem como páginas:**
  - quem não fez login é mandado para a tela de entrar (`redirect`);
  - quem não tem o papel certo recebe `notFound()` (`src/modules/auth/session.ts`, linhas 40 e 143).
- **Acessibilidade:** contraste AA nos dois temas, movimento desligado com `prefers-reduced-motion` e objetos 3D com `alt=""`.
- **Celular:** cada peça tem que funcionar em 360 px.
- **Regras do Guilherme:** sem commit, push, merge ou migração sem ele aprovar. Não apagar pastas de trabalho. Esta parte não tem migração.

## O que fica para quem constrói

- Os nomes dos tokens novos e como eles entram no `@theme`.
- Se as peças viram componentes compartilhados ou classes utilitárias.
- Como gerar o tom claro da cor da clínica a partir da cor da dona.
- A versão de celular do rodapé e dos erros, seguindo o jeito dos rascunhos.
- Testes, seguindo o padrão do projeto.
