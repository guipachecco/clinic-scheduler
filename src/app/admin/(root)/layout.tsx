import { BrandImage } from "@/components/brand-image";
import { ThemeToggle } from "@/components/theme-toggle";
import { getTheme } from "@/lib/theme-server";
import { requireRoot } from "@/modules/auth/session";

import { SignOutButton } from "../(painel)/sign-out-button";
import { RootNav } from "./root-nav";

// Pages outside any clinic, only for root: the clinic list, what each clinic
// has (resources), how the system is doing (monitoring), every WhatsApp
// message sent per clinic (messages) and Zemana's own money (financeiro).
export default async function RootAreaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireRoot();
  const theme = await getTheme();

  return (
    <div className="flex flex-1 flex-col">
      <header className="corte-bar relative flex items-center justify-between gap-3 px-4 py-3 text-white md:px-8 print:hidden">
        <div className="flex min-w-0 items-center gap-4">
          <BrandImage kind="horizontal" size={140} onBrand />
          <p className="hidden font-heading text-lg font-bold tracking-wide sm:block">
            Administração geral
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle
            initialTheme={theme}
            className="border-white/25 bg-transparent text-white hover:bg-white/10 focus-visible:ring-highlight focus-visible:ring-offset-0"
          />
          <SignOutButton className="border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white focus-visible:border-white/25 focus-visible:ring-highlight focus-visible:ring-offset-0" />
        </div>
      </header>
      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 content-start gap-6 bg-background px-4 py-6 md:px-8 md:py-8">
        <RootNav />
        {children}
      </main>
    </div>
  );
}
