// Where the 401 page's "Entrar" goes: a clinic's own sign-in (coming back to
// the same page) or the Zemana one.
export function signInHref(pathname: string): string {
  const slug = pathname.split("/")[1];
  if (!slug || slug === "minhas-clinicas") return "/entrar";
  return `/${slug}/entrar?next=${encodeURIComponent(pathname)}`;
}
