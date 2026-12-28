import "@fontsource-variable/bricolage-grotesque/wdth.css";

type Props = {
  as?: "h1" | "h2" | "h3";
  className?: string;
  children: React.ReactNode;
};

export function ZTitle({ as: Tag = "h2", className = "", children }: Props) {
  return (
    <Tag
      className={`font-heading font-extrabold [font-stretch:78%] ${className}`}
    >
      {children}
      <span aria-hidden="true" className="text-z-amarelo">
        .
      </span>
    </Tag>
  );
}
