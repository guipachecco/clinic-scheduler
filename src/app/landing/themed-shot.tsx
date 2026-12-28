import Image from "next/image";

import { cn } from "@/lib/utils";

// A real screenshot in both themes; CSS shows the one of the page's theme and
// the hidden one is never downloaded (lazy). Taken with
// ferramentas/prints-landing, over an invented business.
export function ThemedShot({
  name,
  alt,
  width,
  height,
  sizes,
  className,
}: {
  name: string;
  alt: string;
  width: number;
  height: number;
  sizes: string;
  className?: string;
}) {
  return (["claro", "escuro"] as const).map((theme) => (
    <Image
      key={theme}
      src={`/landing/por-dentro/${name}-${theme}.webp`}
      alt={alt}
      width={width}
      height={height}
      sizes={sizes}
      className={cn(
        "h-auto w-full",
        theme === "claro" ? "block dark:hidden" : "hidden dark:block",
        className,
      )}
    />
  ));
}
