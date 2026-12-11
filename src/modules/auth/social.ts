// Sign-in with Google is for clients only. A panel account (clinic owner or
// root) keeps the password, and root its two-factor code: a Google account is
// never linked to it, so Google never opens the panel.
export function mayLinkSocialAccount(
  providerId: string,
  role: string | undefined,
): boolean {
  return providerId === "credential" || role === "client";
}
