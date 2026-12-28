import { describe, expect, it } from "vitest";

import { googleErrorMessage, mayLinkSocialAccount } from "./social";

describe("mayLinkSocialAccount", () => {
  it("links Google to a client", () => {
    expect(mayLinkSocialAccount("google", "client")).toBe(true);
  });

  it("never links Google to a panel account", () => {
    for (const role of ["admin", "root", undefined]) {
      expect(mayLinkSocialAccount("google", role)).toBe(false);
    }
  });

  it("leaves password accounts alone", () => {
    expect(mayLinkSocialAccount("credential", "admin")).toBe(true);
  });
});

describe("googleErrorMessage", () => {
  const message = (error?: string) =>
    googleErrorMessage({ erro: "google", error });

  it("says what to do in each case", () => {
    expect(message("account_not_linked")).toContain("confirme o e-mail");
    expect(message("unable_to_link_account")).toContain("conta do painel");
    expect(message("internal_server_error")).toContain("Tente de novo");
    expect(message()).toContain("Tente de novo");
  });

  it("is silent when she gave up or never came from Google", () => {
    expect(message("access_denied")).toBeNull();
    expect(googleErrorMessage({ error: "account_not_linked" })).toBeNull();
  });
});
