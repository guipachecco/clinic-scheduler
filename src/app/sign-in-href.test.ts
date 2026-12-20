import { expect, test } from "vitest";

import { signInHref } from "./sign-in-href";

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
