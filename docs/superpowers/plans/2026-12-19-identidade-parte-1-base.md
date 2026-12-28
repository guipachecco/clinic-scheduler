# Identidade visual, parte 1 (base): plano de construção

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar a paleta do site pela nova, criar as páginas de erro 404/401/403/500 no estilo "Objeto" e o rodapé "Retratos", sem mudar as páginas das clínicas.

**Architecture:** As cores vivem em `src/app/globals.css` (`:root`, `.dark`, `@theme`). Um componente `ErrorScene` atende as quatro páginas de erro, usando os arquivos especiais do Next (`not-found`, `error`, `forbidden`, `unauthorized`). O 401 e o 403 passam a usar `unauthorized()`/`forbidden()` (flag `experimental.authInterrupts`). O rodapé novo substitui o `SiteFooter` e entra na página inicial, na busca de clínicas e nas páginas legais.

**Tech Stack:** Next 16.4.6 (App Router), React, Tailwind v4, Vitest (unit), Playwright (e2e).

**Spec:** `docs/superpowers/specs/2026-12-19-identidade-visual-design.md`. Rascunhos em `clinic-scheduler-visual/.superpowers/brainstorm/real/v2.html` (rodapé 2 e erro 1) e `v4-paleta.html`.

## Global Constraints

- Antes de qualquer API do Next, ler o guia em `node_modules/next/dist/docs/` (AGENTS.md). Já conferido: `forbidden()`/`unauthorized()` exigem `experimental: { authInterrupts: true }` no `next.config.ts`, não funcionam no root layout e não podem ficar dentro de `try/catch`. `unauthorized.tsx` e `forbidden.tsx` não recebem props.
- Pasta de trabalho: `clinic-scheduler-identidade` (branch `feat/identidade-base`). Sem `node_modules` ainda: `npx pnpm@10.28.0 install` antes de tudo.
- Roxo `#2A0081` e amarelo `#F5C700` não mudam. O amarelo é sempre da Zemana.
- Títulos: Bricolage 800, `font-stretch: 78%`, terminando no ponto amarelo.
- Rodapé mantém razão social e CNPJ exatos de hoje ("70.329.136 GUILHERME MARTINS PACHECO · CNPJ 70.329.136/0001-25") e o crédito "Ícones 3D: 3dicons.co".
- WhatsApp vem de `LEGAL_CONTACT_URL` em `src/app/(zemana)/legal.tsx`. Instagram: `https://instagram.com/zemanagenda`, rótulo "@zemanagenda".
- Contraste AA (4,5:1) nos dois temas. Animações desligadas com `prefers-reduced-motion`. Objetos 3D com `alt=""`. Tudo funciona em 360 px sem rolagem lateral.
- Textos em português, como estão aqui.
- **Sem commit, push ou merge sem o Guilherme aprovar.** Os passos "Commit" abaixo só rodam depois de ele dizer sim. Sem migração nesta parte.
- **Baixar as 5 fotos do Unsplash precisa do ok do Guilherme** antes (Task 5, passo 1).

## Review Focus

1. **Clínica com cor própria no tema escuro:** o fundo continua `#0b0b10` dentro de `.clinic-page`, para o contraste calculado em `derive.ts` continuar valendo. Testado na Task 1.
2. **Cliente sem login clica "Agendar" (`/marcar?servico=...`):** continua indo direto para o login com `next`. Só Meus horários, Perfil e Minhas clínicas mostram o 401. Testado na Task 4 (o teste atual da linha 244 de `e2e/client-area.spec.ts` continua passando).
3. **O botão Entrar do 401 volta para a página certa:** em `/<slug>/meus-horarios` leva a `/<slug>/entrar?next=%2F<slug>%2Fmeus-horarios`; em `/minhas-clinicas` leva a `/entrar`. Testado na Task 4 (unit e e2e).
4. **Dona da clínica abrindo página da cliente:** continua 404 (a frase do 403, "só da equipe", não serve para ela). Testado na Task 4.
5. **Rodapé em 360 px e no tema escuro:** as fotos viram uma faixa com rolagem lateral própria, a página não rola de lado, e o texto segue legível. Testado na Task 5.

---

### Task 1: Paleta nova

**Files:**

- Modify: `src/app/globals.css` (blocos `@theme`, `:root`, `.dark`)
- Modify: `src/app/[slug]/page-theme.tsx` (`pageThemeCss`)
- Create: `src/app/globals.test.ts`
- Create or extend: `src/app/[slug]/page-theme.test.ts`
- Modify: `e2e/site.spec.ts:81`

**Interfaces:**

- Produces: utilitários Tailwind `bg-z-roxo`, `bg-z-roxo-vivo`, `bg-z-lilas`, `bg-z-lavanda`, `bg-z-creme`, `bg-z-noite`, `bg-z-ameixa`, `bg-z-amarelo` (e `text-`/`border-` iguais), fixos e iguais nos dois temas.

- [ ] **Step 1: Instalar dependências.** Run: `npx pnpm@10.28.0 install`. Expected: termina sem erro.

- [ ] **Step 2: Escrever o teste de contraste** em `src/app/globals.test.ts`. Ele lê `globals.css`, extrai as variáveis dos blocos `:root` e `.dark` e usa `contrastRatio` de `@/modules/branding/contrast`:

```ts
const PAIRS = [
  ["foreground", "background"],
  ["foreground", "card"],
  ["foreground", "muted"],
  ["muted-foreground", "background"],
  ["muted-foreground", "card"],
  ["muted-foreground", "muted"],
  ["primary-text", "background"],
  ["primary-text", "card"],
  ["primary-foreground", "primary"],
  ["secondary-foreground", "secondary"],
] as const;
test.each(["light", "dark"] as const)(
  "tokens do tema %s passam AA",
  (theme) => {
    const t = tokens(theme);
    for (const [fg, bg] of PAIRS)
      expect(contrastRatio(t[fg], t[bg])).toBeGreaterThanOrEqual(4.5);
  },
);
test("escuro usa a noite roxa e o lilás", () => {
  const t = tokens("dark");
  expect(t.background).toBe("#120a2e");
  expect(t.card).toBe("#1d1440");
  expect(t.primary).toBe("#c9b6ff");
});
test("claro usa a lavanda", () =>
  expect(tokens("light").muted).toBe("#efe9ff"));
```

- [ ] **Step 3: Rodar e ver falhar.** Run: `npx pnpm@10.28.0 vitest run --project unit src/app/globals.test.ts`. Expected: FAIL no teste "escuro usa a noite roxa" (o fundo ainda é `#0b0b10`).

- [ ] **Step 4: Trocar os valores em `globals.css`.**
  - `:root`: `--secondary`, `--muted` e `--accent` passam de `#eeebf0` para `#efe9ff`. `--status-cancelled` continua `#eeebf0`, porque as cores de status não mudam.
  - `.dark`:

    | Token                                                                                   | Valor     |
    | --------------------------------------------------------------------------------------- | --------- |
    | `--background`                                                                          | `#120a2e` |
    | `--card`, `--popover`                                                                   | `#1d1440` |
    | `--primary`, `--primary-text`, `--secondary-foreground`, `--ring`, `--status-confirmed` | `#c9b6ff` |
    | `--primary-pressed`                                                                     | `#b39cff` |
    | `--primary-foreground`, `--status-confirmed-foreground`, `--destructive-foreground`     | `#120a2e` |
    | `--secondary`, `--muted`, `--accent`, `--status-cancelled`                              | `#2a1f55` |
    | `--muted-foreground`, `--status-cancelled-foreground`                                   | `#b3abc9` |
    | `--border`                                                                              | `#31265e` |
    | `--input`                                                                               | `#54487f` |

    Os demais tokens do `.dark` ficam como estão.

  - No bloco `@theme` (o que não é `inline`), acrescentar: `--color-z-roxo: #2a0081; --color-z-roxo-vivo: #5b2ee0; --color-z-lilas: #c9b6ff; --color-z-lavanda: #efe9ff; --color-z-creme: #fff4c2; --color-z-noite: #120a2e; --color-z-ameixa: #1d1440; --color-z-amarelo: #f5c700;`.

- [ ] **Step 5: Rodar e ver passar.** Mesmo comando do Step 3. Expected: PASS.

- [ ] **Step 6: Teste da página da clínica** em `src/app/[slug]/page-theme.test.ts`:

```ts
test("clínica com cor própria mantém os neutros antigos", () => {
  const css = pageThemeCss(
    { primaryColor: "#c2185b" } as ClinicTheme,
    ".clinic-page",
  );
  expect(css).toContain(".dark .clinic-page{");
  expect(css).toMatch(/\.dark \.clinic-page\{[^}]*--background:#0b0b10;/);
  expect(css).toMatch(/\.dark \.clinic-page\{[^}]*--card:#16151c;/);
  expect(css).toMatch(/^\.clinic-page\{[^}]*--muted:#eeebf0;/);
});
test("sem cor própria, nada muda", () =>
  expect(pageThemeCss({} as ClinicTheme, ".clinic-page")).toBe(""));
```

Run: `npx pnpm@10.28.0 vitest run --project unit "src/app/[slug]/page-theme.test.ts"`. Expected: FAIL no primeiro teste.

- [ ] **Step 7: Em `page-theme.tsx`, criar `const CLINIC_NEUTRALS`** com os valores antigos. Claro: `--secondary`, `--muted` e `--accent` em `#eeebf0`. Escuro:
  - `--background`: `#0b0b10`
  - `--card`, `--popover`: `#16151c`
  - `--secondary`, `--muted`, `--accent`: `#23212b`
  - `--muted-foreground`: `#aaa4b5`
  - `--border`: `#2a2833`
  - `--input`: `#4a4655`

  `pageThemeCss` acrescenta esses neutros às declarações de cada tema. Comentário de uma linha: `derive.ts` calcula o contraste contra `#0b0b10`, e a parte 3 revê isso. Rode o Step 6 de novo. Expected: PASS.

- [ ] **Step 8: Atualizar `e2e/site.spec.ts:81`** de `"rgb(11, 11, 16)"` para `"rgb(18, 10, 46)"`. Os testes de `src/modules/branding/*.test.ts` não mudam (as paletas das clínicas ficam para a parte 3).

- [ ] **Step 9: Conferir.** Run: `npx pnpm@10.28.0 vitest run --project unit` e `npx pnpm@10.28.0 typecheck`. Expected: tudo passa.

- [ ] **Step 10: Commit (só com o ok do Guilherme).** `git add src/app/globals.css src/app/globals.test.ts "src/app/[slug]/page-theme.tsx" "src/app/[slug]/page-theme.test.ts" e2e/site.spec.ts` e `git commit -m "feat(visual): paleta nova da Zemana"`.

---

### Task 2: Título com ponto e cena de erro

**Files:**

- Create: `src/components/z-title.tsx`
- Create: `src/components/error-scene.tsx`
- Create: `src/components/error-scene.module.css`
- Test: `src/components/error-scene.test.tsx`

**Interfaces:**

- Produces:
  - `ZTitle({ as?: "h1" | "h2" | "h3"; className?: string; children: React.ReactNode })`: o título em Bricolage 800, `font-stretch: 78%`, com `<span aria-hidden="true" className="text-z-amarelo">.</span>` no fim. O ponto não entra no nome acessível.
  - `ErrorScene(props: ErrorSceneProps)`, com:

```ts
type ErrorSceneProps = {
  code: string; // "Erro 404", "401 · Sem login", ...
  title: string; // sem o ponto final
  text: string;
  object: string; // "/landing/3d/calender.webp"
  extras?: { src: string; className: string }[]; // objetos menores
  chip?: { title: string; detail: string }; // aviso flutuante
  tone?: "light" | "dark"; // dark = fundo gradiente roxo do 500
  children?: React.ReactNode; // ações (busca, botões)
};
```

- [ ] **Step 1: Escrever os testes** em `error-scene.test.tsx`, com Testing Library no padrão dos testes de componente do projeto:

```tsx
test("título é h1 sem o ponto no nome acessível", () => {
  render(
    <ErrorScene
      code="Erro 404"
      title="Esse horário não está na agenda"
      text="x"
      object="/landing/3d/calender.webp"
    />,
  );
  expect(
    screen.getByRole("heading", {
      level: 1,
      name: "Esse horário não está na agenda",
    }),
  ).toBeVisible();
  expect(screen.getByText("Erro 404")).toBeVisible();
});
test("objetos 3D são decorativos", () => {
  const { container } = render(
    <ErrorScene
      code="c"
      title="t"
      text="x"
      object="/a.webp"
      extras={[{ src: "/b.webp", className: "" }]}
    />,
  );
  container
    .querySelectorAll("img")
    .forEach((img) => expect(img.getAttribute("alt")).toBe(""));
});
test("tom escuro marca o contêiner", () => {
  const { container } = render(
    <ErrorScene code="c" title="t" text="x" object="/a.webp" tone="dark" />,
  );
  expect(container.firstElementChild).toHaveAttribute("data-tone", "dark");
});
```

- [ ] **Step 2: Rodar e ver falhar.** Run: `npx pnpm@10.28.0 vitest run --project unit src/components/error-scene.test.tsx`. Expected: FAIL (o módulo não existe).

- [ ] **Step 3: Implementar `ZTitle` e `ErrorScene`.**
  - Layout copiado de `.e1` em `v2.html`: duas colunas no computador e uma no celular, com o texto em cima e a cena embaixo.
  - O selo do código usa `bg-z-lavanda text-primary` no claro.
  - A cena tem o brilho amarelo radial atrás do objeto grande (girado -8°, flutuando com `@keyframes` de 6 s), os `extras` posicionados e o `chip` com o "!" vermelho.
  - Tom `dark`: `linear-gradient(135deg,#1d005c,#2a0081)` com texto branco.
  - CSS em `error-scene.module.css`. A animação fica dentro de `@media (prefers-reduced-motion: no-preference)`.
  - Usar `<img>` simples, como as outras imagens 3D do projeto, não `next/image`.
  - Em 360 px, o objeto grande tem no máximo 200 px.

- [ ] **Step 4: Rodar e ver passar.** Mesmo comando do Step 2. Expected: PASS.

- [ ] **Step 5: Commit (só com o ok do Guilherme).** `git commit -m "feat(visual): título com ponto e cena de erro"`.

---

### Task 3: Páginas 404 e 500, e a busca do 404

**Files:**

- Modify: `src/app/not-found.tsx`
- Modify: `src/app/error.tsx`
- Modify: `src/app/admin/(painel)/not-found.tsx`
- Modify: `src/app/admin/(painel)/error.tsx`
- Modify: `src/app/(zemana)/clinicas/page.tsx` e `public-clinic-list.tsx` (aceitar `?q=`)
- Test: `e2e/site.spec.ts` (novo teste)

**Interfaces:**

- Consumes: `ErrorScene`, `ZTitle` (Task 2); `LEGAL_CONTACT_URL` de `src/app/(zemana)/legal.tsx`.
- Produces: `/clinicas?q=<texto>` abre a busca já preenchida com `<texto>`.

- [ ] **Step 1: Escrever o e2e** em `e2e/site.spec.ts`:

```ts
test("404 da Zemana busca a clínica pelo nome", async ({ page }) => {
  const response = await page.goto("/clinica-que-nao-existe");
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Esse horário não está na agenda",
    }),
  ).toBeVisible();
  await expect(page.getByText("Página não encontrada")).toBeVisible();
  await page.getByLabel("Nome da clínica ou cidade").fill("Karol");
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(page).toHaveURL(/\/clinicas\?q=Karol$/);
  await expect(page.getByLabel(/buscar/i).first()).toHaveValue("Karol");
});
```

O aviso flutuante mantém o texto "Página não encontrada", então os testes atuais que procuram essa frase (`e2e/client-area.spec.ts`, linhas 696 a 708) continuam passando.

- [ ] **Step 2: Rodar e ver falhar.** Run: `npx pnpm@10.28.0 playwright test e2e/site.spec.ts -g "404 da Zemana"`. Expected: FAIL (o título não existe).

- [ ] **Step 3: Implementar.**
  - **`not-found.tsx` (raiz):** `ErrorScene` com:
    - `code="Erro 404"`, `title="Esse horário não está na agenda"`
    - `text="O endereço pode ter mudado ou ter sido digitado errado. Procure a clínica pelo nome:"`
    - `object="/landing/3d/calender.webp"`, com os extras `clock.webp` e `link.webp`
    - `chip={{ title: "Página não encontrada", detail: "zemana.com.br" }}`
    - nas ações: um `<form action="/clinicas">` com um `<input name="q">` de rótulo "Nome da clínica ou cidade" e o botão "Buscar", mais os links "← Voltar ao início" (`/`) e "Falar no WhatsApp" (`LEGAL_CONTACT_URL`, `target="_blank" rel="noopener noreferrer"`).
  - **`error.tsx` (raiz):** mantém a prop `retry` e `"use client"`. `ErrorScene` com:
    - `tone="dark"`, `code="500 · Erro nosso"`
    - `title="A gente tropeçou. Já estamos arrumando"`, `text="Seus horários estão salvos."`
    - `object="/landing/3d/clock.webp"`
    - o botão "Tentar de novo" (amarelo, `onClick={() => retry()}`).
  - **Painel (`admin/(painel)/not-found.tsx` e `error.tsx`):** as mesmas cenas. O 404 do painel não tem a busca; as ações são "Voltar ao painel" (`/admin`) e "Falar no WhatsApp".
  - **`/clinicas`:** a página lê `searchParams.q` (no Next 16, `searchParams` é uma Promise) e passa como `initialQuery` para `PublicClinicList`, que usa esse valor como estado inicial do campo `name="search"`.

- [ ] **Step 4: Rodar e ver passar.** Mesmo comando do Step 2, mais `npx pnpm@10.28.0 playwright test e2e/client-area.spec.ts -g "not found"`. Expected: PASS.

- [ ] **Step 5: Commit (só com o ok do Guilherme).** `git commit -m "feat(visual): páginas 404 e 500 no estilo Objeto"`.

---

### Task 4: Páginas 401 e 403

**Files:**

- Modify: `next.config.ts` (`experimental.authInterrupts: true`, ao lado de `serverActions`)
- Create: `src/app/forbidden.tsx`
- Create: `src/app/unauthorized.tsx`
- Create: `src/app/sign-in-href.ts`
- Create: `src/app/unauthorized-sign-in.tsx`
- Test: `src/app/sign-in-href.test.ts`
- Modify: `src/modules/auth/session.ts:40,143,152`
- Modify: `src/modules/clients/session.ts` (`requireClient`)
- Modify: `src/app/[slug]/meus-horarios/page.tsx:46`, `src/app/[slug]/perfil/page.tsx:23`
- Modify: `src/app/(zemana)/minhas-clinicas/page.tsx:151`
- Modify: `e2e/client-area.spec.ts:368-372`, `e2e/zemana-entrar.spec.ts:423-428`

**Interfaces:**

- Consumes: `ErrorScene` (Task 2).
- Produces:
  - `signInHref(pathname: string): string`
  - `requireClient(slug: string, next?: string, signedOut?: "redirect" | "page"): Promise<ClientPage>`. O padrão é `"redirect"`; as Server Actions e o `/marcar` não mudam.

- [ ] **Step 1: Escrever o teste unitário** `src/app/sign-in-href.test.ts`:

```ts
test("área da cliente numa clínica volta para a mesma página", () => {
  expect(signInHref("/karol/meus-horarios")).toBe(
    "/karol/entrar?next=%2Fkarol%2Fmeus-horarios",
  );
  expect(signInHref("/karol/perfil")).toBe(
    "/karol/entrar?next=%2Fkarol%2Fperfil",
  );
});
test("minhas clínicas e qualquer outra vão para /entrar", () => {
  expect(signInHref("/minhas-clinicas")).toBe("/entrar");
  expect(signInHref("/")).toBe("/entrar");
});
```

- [ ] **Step 2: Escrever os e2e.**
  - Em `e2e/zemana-entrar.spec.ts`, substituir o corpo de "reserved paths are not clinics":

```ts
const response = await page.goto("/minhas-clinicas");
expect(response?.status()).toBe(401);
await expect(
  page.getByRole("heading", { level: 1, name: "Entre para ver seus horários" }),
).toBeVisible();
await expect(page.getByRole("link", { name: "Entrar" })).toHaveAttribute(
  "href",
  "/entrar",
);
```

- Em `e2e/client-area.spec.ts`, o teste "client session cannot open /admin..." troca os dois `getByText("Página não encontrada")` por `getByRole("heading", { level: 1, name: "Essa porta é só da equipe" })`. Ele também confere `expect((await client.goto("/admin"))?.status()).toBe(403)`. O `/admin/foto/<id>` continua 404.
- Em `e2e/client-area.spec.ts`, acrescentar:

```ts
test("sem login, Meus horários mostra o 401 e volta para a página", async ({
  browser,
}) => {
  const page = await (await browser.newContext()).newPage();
  const response = await page.goto(`/${A.slug}/meus-horarios`);
  expect(response?.status()).toBe(401);
  await expect(page.getByRole("link", { name: "Entrar" })).toHaveAttribute(
    "href",
    `/${A.slug}/entrar?next=${encodeURIComponent(`/${A.slug}/meus-horarios`)}`,
  );
});
test("dona da clínica numa página de cliente continua vendo 404", async ({
  page,
}) => {
  // entrar como TEST_ADMIN pelo helper do projeto e abrir /<A.slug>/meus-horarios
  // esperar status 404 e o texto "Página não encontrada"
});
```

- [ ] **Step 3: Rodar e ver falhar.** Run: `npx pnpm@10.28.0 vitest run --project unit src/app/sign-in-href.test.ts` e `npx pnpm@10.28.0 playwright test e2e/zemana-entrar.spec.ts e2e/client-area.spec.ts`. Expected: o teste unitário falha (o módulo não existe), e os e2e novos ou alterados falham.

- [ ] **Step 4: Implementar.**
  - `signInHref`: o primeiro segmento do caminho é o slug, a menos que seja `minhas-clinicas` ou que o caminho esteja vazio. Nesses dois casos o retorno é `/entrar`.
  - **`unauthorized-sign-in.tsx`** (`"use client"`): um `Link` "Entrar" com `href={signInHref(usePathname())}`. É o único pedaço cliente, e é pequeno porque o Next envia esse arquivo com todas as rotas.
  - **`unauthorized.tsx`:** `ErrorScene` com:
    - `code="401 · Sem login"`, `title="Entre para ver seus horários"`
    - `text="Leva 5 segundos com o Google."`
    - `object="/landing/3d/mobile.webp"`, com `<UnauthorizedSignIn />` nas ações.
  - **`forbidden.tsx`:** `ErrorScene` com:
    - `code="403 · Sem acesso"`, `title="Essa porta é só da equipe"`
    - `text="Sua conta não tem acesso a esta página."`
    - `object="/landing/3d/tick.webp"`, com o link "Voltar" (`/`).
  - **`auth/session.ts`:** nas linhas 40, 143 e 152, trocar `notFound()` por `forbidden()` (import de `next/navigation`). As outras chamadas de `notFound()` ficam: clínica fechada e módulo desligado.
  - **`clients/session.ts`:** `requireClient` ganha `signedOut`. Com `"page"`, sem sessão, chama `unauthorized()` em vez do `redirect`. O `notFound()` para conta do painel fica como está.
  - **Páginas:** `meus-horarios` e `perfil` passam `"page"`. Em `minhas-clinicas`, sem sessão, `unauthorized()` no lugar do `redirect("/entrar")`. Conta do painel continua indo para `/admin`.

- [ ] **Step 5: Rodar e ver passar.** Mesmos comandos do Step 3, mais o teste atual da linha 244 de `e2e/client-area.spec.ts` (`/marcar` sem login continua indo para `/entrar?next=`). Expected: PASS.

- [ ] **Step 6: Commit (só com o ok do Guilherme).** `git commit -m "feat(visual): páginas 401 e 403"`.

---

### Task 5: Rodapé "Retratos"

**Files:**

- Create: `public/landing/rodape/{unhas,barbearia,estetica,aulas,personal}.jpg`
- Modify: `src/app/landing/site-footer.tsx` (reescrever `SiteFooter`)
- Modify: `src/app/(zemana)/legal.tsx` (`LegalPage` mostra `<SiteFooter />` no fim)
- Modify: `src/app/(zemana)/clinicas/page.tsx` (`<SiteFooter />` depois do `AuthShell`)
- Modify: `e2e/landing.spec.ts:115-122`, `e2e/cookie-notice.spec.ts:70-80`
- Test: `e2e/landing.spec.ts` (novos testes)

**Interfaces:**

- Consumes: `ZTitle` (Task 2), tokens `z-*` (Task 1), `LEGAL_CONTACT_URL`.
- Produces: `SiteFooter()`, sem props, com a mesma importação de hoje em `src/app/page.tsx`.

- [ ] **Step 1: Pedir o ok do Guilherme para baixar as 5 fotos** do Unsplash (uso livre, cerca de 60 KB cada). Os endereços, com `?w=500&h=600&fit=crop`, ficam em `public/landing/rodape/`, porque a CSP só aceita imagens do próprio site:
  - `unhas`: `https://images.unsplash.com/photo-1604654894610-df63bc536371`
  - `barbearia`: `https://images.unsplash.com/photo-1503951914875-452162b0f3f1`
  - `estetica`: `https://images.unsplash.com/photo-1544161515-4ab6ce6db874`
  - `aulas`: `https://images.unsplash.com/photo-1576091160550-2173dba999ef`
  - `personal`: `https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b`

- [ ] **Step 2: Escrever os e2e** em `e2e/landing.spec.ts`. O teste "footer links clients to /entrar" passa a procurar o link "Entrar com Google", com `href` igual a `/entrar`. Novos testes:

```ts
test("rodapé tem marca, links e dados legais", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  await expect(
    footer.getByRole("heading", {
      name: "Feito para quem atende com hora marcada",
    }),
  ).toBeVisible();
  await expect(
    footer.getByRole("link", { name: "Começar por R$ 5" }),
  ).toHaveAttribute("href", "/comecar");
  await expect(
    footer.getByRole("link", { name: "Buscar clínicas" }),
  ).toHaveAttribute("href", "/clinicas");
  await expect(
    footer.getByRole("link", { name: "Meus horários" }),
  ).toHaveAttribute("href", "/minhas-clinicas");
  await expect(
    footer.getByRole("link", { name: "@zemanagenda" }),
  ).toHaveAttribute("href", "https://instagram.com/zemanagenda");
  await expect(footer.getByText("CNPJ 70.329.136/0001-25")).toBeVisible();
  await expect(footer.getByRole("link", { name: "3dicons.co" })).toBeVisible();
  await expect(footer.getByText("Central de ajuda")).toHaveCount(0);
});
for (const path of ["/clinicas", "/privacidade", "/termos"]) {
  test(`rodapé novo em ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(
      page
        .getByRole("contentinfo")
        .getByRole("link", { name: "Buscar clínicas" }),
    ).toBeVisible();
  });
}
test("rodapé sem rolagem lateral em 360 px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("/privacidade");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});
```

Em `e2e/cookie-notice.spec.ts:70-80`, o link procurado em `/` passa a ser "Entrar no painel". Em `/entrar`, continua "É profissional? Entre no painel". Usar um mapa do caminho para o nome do link.

- [ ] **Step 3: Rodar e ver falhar.** Run: `npx pnpm@10.28.0 playwright test e2e/landing.spec.ts e2e/cookie-notice.spec.ts e2e/seo.spec.ts`. Expected: os testes novos falham.

- [ ] **Step 4: Reescrever `SiteFooter`** seguindo `.f2` de `v2.html`. Fundo `bg-card`, texto `text-foreground`, de modo que o tema escuro use a ameixa.
  - **Topo:** `ZTitle as="h2"` com "Feito para quem atende com hora marcada" e o botão amarelo "Começar por R$ 5", que leva a `/comecar`.
  - **Faixa de 5 fotos:**
    - grade de 5 colunas no computador, com as fotos pares 30 px mais baixas;
    - no celular, uma faixa com `overflow-x: auto` e `scroll-snap`, sem alargar a página;
    - cada foto tem um `alt` curto do ramo, a etiqueta e o aviso.
  - **Avisos nas fotos:** iguais aos do rascunho ("14:00 · Manicure / confirmado", "09:30 · Corte / novo pelo link", "Lembrete enviado / no WhatsApp", "Pacote 4 de 10 / em dia", "R$ 120 recebido / no caixa"), com `aria-hidden="true"` porque são exemplo.
  - **Colunas:**
    - **Marca:** `BrandImage kind="horizontal"` e "Ponto final na sua bagunça."
    - **Produto:** "Como funciona" (`/#como-funciona`), "Planos" (`/#landing-pricing`), "Entrar no painel" (`/admin/entrar`).
    - **Para quem:** "Estética e unhas", "Barbearia", "Fisioterapia" e "Aulas e personal", todos para `/clinicas`.
    - **Para clientes:** "Buscar clínicas" (`/clinicas`), "Meus horários" (`/minhas-clinicas`), "Entrar com Google" (`/entrar`).
    - **Fale com a gente:** "WhatsApp" (`LEGAL_CONTACT_URL`) e "@zemanagenda" (`https://instagram.com/zemanagenda`), os dois com `target="_blank" rel="noopener noreferrer"`.
  - **Linha de baixo:**
    - "© 2026 Zemana · 70.329.136 GUILHERME MARTINS PACHECO · CNPJ 70.329.136/0001-25";
    - os links "Privacidade" e "Termos de uso";
    - "Ícones 3D: 3dicons.co", mantendo os comentários da Meta e da CC BY.
  - **Alvos de toque:** os links têm `min-h-11`, como hoje.

  Depois, colocar `<SiteFooter />` no fim de `LegalPage` e de `/clinicas`.

- [ ] **Step 5: Rodar e ver passar.** Mesmo comando do Step 3. Expected: PASS.

- [ ] **Step 6: Commit (só com o ok do Guilherme).** `git add public/landing/rodape src/app/landing/site-footer.tsx "src/app/(zemana)/legal.tsx" "src/app/(zemana)/clinicas/page.tsx" e2e/landing.spec.ts e2e/cookie-notice.spec.ts` e `git commit -m "feat(visual): rodapé Retratos"`.

---

### Task 6: Conferência final e prints para o Guilherme

- [ ] **Step 1:** Run: `npx pnpm@10.28.0 lint`, `npx pnpm@10.28.0 typecheck`, `npx pnpm@10.28.0 test:unit` e `npx pnpm@10.28.0 test:e2e`. Expected: tudo passa. Os testes de integração dependem do banco de teste local; se ele não estiver no ar, dizer isso em vez de pular calado.
- [ ] **Step 2:** Subir o app local e tirar prints em 1400×900 e em 360 px, nos dois temas:
  - página inicial (rodapé);
  - `/clinica-que-nao-existe` (404);
  - `/minhas-clinicas` sem login (401);
  - `/admin` como cliente (403);
  - **painel da dona** (início, agenda e um formulário), porque a paleta vale no painel e o Guilherme confere antes de ir para o ar;
  - uma página de clínica com cor própria no escuro, para ver que nada mudou.
- [ ] **Step 3:** Mostrar os prints ao Guilherme e só então perguntar sobre push, PR e merge.

## Decisões minhas neste plano (para o Guilherme conferir)

1. **Páginas da clínica com cor própria** mantêm os fundos e cinzas antigos nesta parte. A conta de contraste da cor da dona é feita contra o fundo antigo, e a parte 3 revê isso.
2. **401 só onde a pessoa vai ver os horários dela:** Meus horários, Perfil e Minhas clínicas. Quem clica "Agendar" sem login continua indo direto para o login, porque ali a pessoa já está no meio de uma ação.
3. **403 só quando alguém sem acesso tenta abrir o painel.** A dona que abre uma página de cliente continua vendo 404, porque "Essa porta é só da equipe" não faz sentido para ela.
4. **"Importar agenda" sai do rodapé**, porque não há página pública que explique isso. O canto cortado e o comprovante ficam para a parte 3, que é onde aparecem pela primeira vez. Nesta parte, a única peça usada é o título com ponto.
5. **A busca do 404 abre `/clinicas?q=...`.** A busca de clínicas passa a aceitar o texto pelo endereço.
