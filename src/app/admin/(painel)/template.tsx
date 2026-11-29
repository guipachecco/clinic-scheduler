// Re-mounts on every panel navigation, so each screen rises in (Corte Z).
export default function PanelTemplate({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="corte-rise">{children}</div>;
}
