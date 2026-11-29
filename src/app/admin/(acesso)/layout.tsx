import { BrandImage } from "@/components/brand-image";
import { ThemeToggle } from "@/components/theme-toggle";
import { getTheme } from "@/lib/theme-server";

// Sign-in is shown before any clinic is known, so it shows the Zemana brand,
// in the panel's Corte Z look: roxo-noite crossed by the yellow and purple
// bands (globals.css, .corte-rail) and the card with the form on top.
export default async function AccessLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const theme = await getTheme();

  return (
    <main className="corte-rail corte-access relative flex flex-1 flex-col items-center justify-center px-4 py-10">
      <ThemeToggle
        initialTheme={theme}
        className="absolute top-4 right-4 border-white/25 bg-transparent text-white hover:bg-white/10 focus-visible:ring-highlight focus-visible:ring-offset-0"
      />
      <div className="corte-fade flex w-full max-w-md flex-col items-center gap-7">
        <BrandImage kind="vertical" size={150} onBrand />
        <div className="w-full [&>[data-slot=card]]:rounded-[1.75rem] [&>[data-slot=card]]:border-0 [&>[data-slot=card]]:shadow-[0_40px_80px_-30px_rgba(0,0,0,0.6)]">
          {children}
        </div>
      </div>
    </main>
  );
}
