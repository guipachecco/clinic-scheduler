// Re-mounts on every panel navigation, so each screen fades in (Corte Z).
// Opacity only: a transform here would make it the containing block of the
// fixed "Agendar" button and the bottom bar.
export default function PanelTemplate({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="corte-fade">{children}</div>;
}
