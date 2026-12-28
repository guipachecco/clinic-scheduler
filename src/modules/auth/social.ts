// Sign-in with Google is for clients only. A panel account (clinic owner or
// root) keeps the password, and root its two-factor code: a Google account is
// never linked to it, so Google never opens the panel.
export function mayLinkSocialAccount(
  providerId: string,
  role: string | undefined,
): boolean {
  return providerId === "credential" || role === "client";
}

// Back from Google with an error: `?erro=google` is ours, `error` is Better
// Auth's code. Null when there is nothing to say.
export function googleErrorMessage(query: {
  erro?: string | string[];
  error?: string | string[];
}): string | null {
  if (query.erro !== "google") return null;
  switch (query.error) {
    // She gave up on Google's page.
    case "access_denied":
      return null;
    // A client account whose e-mail was never confirmed. Not linked on
    // purpose: whoever created it with that e-mail would keep the password.
    case "account_not_linked":
      return "Esse e-mail já tem conta na Zemana. Entre com a senha e confirme o e-mail para usar o Google.";
    // Refused by mayLinkSocialAccount.
    case "unable_to_link_account":
      return "Esse e-mail é de uma conta do painel, que entra só com a senha.";
    default:
      return "Não foi possível entrar com o Google. Tente de novo ou entre com a senha.";
  }
}
