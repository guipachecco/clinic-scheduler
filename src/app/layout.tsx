import type { Metadata, Viewport } from "next";
import { connection } from "next/server";

import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/figtree";
import "./globals.css";

import { SiteAnalytics } from "@/components/site-analytics";
import { InstallPromptListener } from "@/lib/install-prompt";
import { getTheme } from "@/lib/theme-server";
import { cn } from "@/lib/utils";

import { SITE_URL } from "./site-url";

export const metadata: Metadata = {
  // Makes the shared image (src/app/opengraph-image.tsx) an absolute URL.
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Zemana",
    template: "%s | Zemana",
  },
  description: "Agendamento online de serviços da clínica.",
  // Meta Business domain verification for zemana.com.br.
  verification: {
    other: { "facebook-domain-verification": "7hl3hjakv4oniiwrt0qi3dzwr6p0u4" },
  },
};

// Lets fixed bars use env(safe-area-inset-*) on notched phones.
export const viewport: Viewport = {
  viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Pages render per request so that each one carries the CSP nonce created
  // in src/proxy.ts.
  await connection();
  const theme = await getTheme();

  return (
    <html
      lang="pt-BR"
      className={cn("h-full antialiased", theme === "dark" && "dark")}
    >
      <body className="flex min-h-full flex-col">
        {children}
        <InstallPromptListener />
        {/* Page views without cookies (Vercel Web Analytics). Only on Vercel
            (VERCEL=1): its script lives at /_vercel/insights, which a local
            build does not serve. It is added by a nonced script, so
            'strict-dynamic' lets it run. */}
        {process.env.VERCEL === "1" && <SiteAnalytics />}
      </body>
    </html>
  );
}
