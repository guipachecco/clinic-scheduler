import { describe, expect, it } from "vitest";

import { mayLinkSocialAccount } from "./social";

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
