import { BrandImage } from "@/components/brand-image";
import { ThemeToggle } from "@/components/theme-toggle";
import { getTheme } from "@/lib/theme-server";
import { requireRoot } from "@/modules/auth/session";
import { listClinicSetup } from "@/modules/clinics/clinics";

import { SignOutButton } from "../(painel)/sign-out-button";
import { RootNav } from "./root-nav";
import { RootSearch } from "./root-search";

const railButton =
  "border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white focus-visible:border-white/25 focus-visible:ring-highlight focus-visible:ring-offset-0";

// Pages outside any clinic, only for root: the overview, Zemana's own money
// (financeiro), the clinic list, what each clinic has (resources), how the
// system is doing (monitoring) and every WhatsApp message sent per clinic.
// The roxo-noite rail of the clinic panel (Corte Z) on wide screens; on phones
// the same rail is a top bar with the sections in a row.
export default async function RootAreaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireRoot();
  const [theme, clinics] = await Promise.all([getTheme(), listClinicSetup()]);
  const searchable = clinics.map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    phone: c.whatsappPhone,
    email: c.contactEmail,
  }));

  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <aside className="relative isolate flex flex-col gap-3 bg-[#14033a] px-4 py-3 text-white md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:gap-y-5 md:py-6 print:hidden">
        <div
          aria-hidden="true"
          className="corte-rail inset-0 -z-10 hidden md:block"
          // Inline: .corte-rail sets position: relative.
          style={{ position: "absolute" }}
        />
        <div className="flex items-center justify-between gap-3 md:block md:px-2">
          <BrandImage kind="horizontal" size={130} onBrand />
          <div className="flex items-center gap-2 md:hidden">
            <ThemeToggle initialTheme={theme} className={railButton} />
            <SignOutButton className={railButton} />
          </div>
        </div>
        <p className="hidden items-center gap-2 px-2 text-xs font-bold tracking-[0.14em] text-highlight md:flex">
          <span
            aria-hidden="true"
            className="size-2 rounded-full bg-highlight"
          />
          ROOT · ADMINISTRAÇÃO GERAL
        </p>
        <div className="md:px-1">
          <RootSearch clinics={searchable} />
        </div>
        <div className="min-w-0 [scrollbar-width:thin] [scrollbar-color:rgb(255_255_255/0.25)_transparent] md:min-h-0 md:overflow-y-auto">
          <RootNav />
        </div>
        <div className="mt-auto hidden items-center gap-2 border-t border-white/15 pt-4 md:flex">
          <ThemeToggle initialTheme={theme} className={railButton} />
          <SignOutButton className={railButton} />
        </div>
      </aside>
      <main className="mx-auto grid w-full max-w-6xl min-w-0 flex-1 grid-cols-1 content-start gap-6 bg-background px-4 py-6 md:px-8 md:py-8">
        {children}
      </main>
    </div>
  );
}
