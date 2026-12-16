import Link from "next/link";

import { BrandImage } from "@/components/brand-image";
import { ThemeToggle } from "@/components/theme-toggle";
import { getTheme } from "@/lib/theme-server";
import { cn } from "@/lib/utils";

// The frame of the Zemana pages that are not a clinic: a small header with
// the brand and the theme switch, and one column made for a 360 px phone.
// With `art` (the sign-in pages), wide screens split in two: the decorated
// panel on the left and the same column, centred, on the right.
export async function AuthShell({
  children,
  art,
}: {
  children: React.ReactNode;
  art?: React.ReactNode;
}) {
  const theme = await getTheme();
  return (
    <div className="flex flex-1 flex-col bg-background">
      {/* Exactly 4.5rem: the art panels fill the rest of the screen. */}
      <header className="sticky top-0 z-30 flex h-[4.5rem] items-center border-b border-foreground/5 bg-background/85 backdrop-blur-md">
        <div
          className={cn(
            "mx-auto flex w-full max-w-md items-center justify-between gap-3 px-4",
            art && "lg:max-w-none lg:px-10",
          )}
        >
          <Link href="/" aria-label="Zemana, página inicial">
            <BrandImage kind="horizontal" size={120} />
          </Link>
          <ThemeToggle
            initialTheme={theme}
            className="border-border text-foreground hover:bg-accent focus-visible:ring-ring focus-visible:ring-offset-background"
          />
        </div>
      </header>
      <div
        className={cn(
          "flex flex-1 flex-col",
          art &&
            "lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center lg:bg-[#eee9f5] dark:lg:bg-background",
        )}
      >
        {art}
        <main
          className={cn(
            "mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-8",
            art &&
              "lg:my-auto lg:max-w-[30rem] lg:flex-none lg:rounded-[1.75rem] lg:bg-card lg:px-10 lg:py-12 lg:shadow-[0_30px_70px_-40px_rgba(29,21,48,0.45)]",
          )}
        >
          {children}
        </main>
      </div>
    </div>
  );
}

export const authLinkClass =
  "font-semibold text-primary underline underline-offset-4";

// A link on its own line: a 44 px tap target, like the rest of the app.
export const authStandaloneLinkClass = `${authLinkClass} inline-flex min-h-11 items-center justify-center`;
