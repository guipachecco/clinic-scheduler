import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ErrorScene } from "./error-scene";

const base = {
  code: "Erro 404",
  title: "Esse horário não está na agenda",
  text: "x",
  object: "/landing/zemana-3d/calender.webp",
};

describe("ErrorScene", () => {
  it("título é h1 e o ponto fica fora do nome acessível", () => {
    const html = renderToStaticMarkup(<ErrorScene {...base} />);
    expect(html).toMatch(
      /<h1[^>]*>Esse horário não está na agenda<span[^>]*aria-hidden="true"[^>]*>\.<\/span><\/h1>/,
    );
    expect(html).toContain("Erro 404");
  });
  it("objetos 3D são decorativos", () => {
    const html = renderToStaticMarkup(
      <ErrorScene {...base} extras={[{ src: "/b.webp", className: "" }]} />,
    );
    const imgs = html.match(/<img[^>]*>/g) ?? [];
    expect(imgs).toHaveLength(2);
    imgs.forEach((i) => expect(i).toContain('alt=""'));
  });
  it("tom escuro marca o contêiner", () => {
    const html = renderToStaticMarkup(<ErrorScene {...base} tone="dark" />);
    expect(html).toMatch(/<section[^>]*data-tone="dark"/);
  });
});

describe("ErrorScene chip", () => {
  it("mostra o aviso flutuante", () => {
    const html = renderToStaticMarkup(
      <ErrorScene
        {...base}
        chip={{ title: "Página não encontrada", detail: "zemana.com.br/x" }}
      />,
    );
    expect(html).toContain("Página não encontrada");
    expect(html).toContain("zemana.com.br/x");
  });
});
