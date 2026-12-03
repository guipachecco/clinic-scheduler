import type { Metadata } from "next";

import { Toaster } from "@/components/ui/sonner";

export const metadata: Metadata = {
  // Installable app: not on the clinic pages, whose visitors are patients.
  manifest: "/manifest.webmanifest",
  title: {
    default: "Painel",
    template: "%s | Painel",
  },
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <>
      {children}
      {/* "Done" notices after an action (toast() from sonner). */}
      <Toaster position="top-center" />
    </>
  );
}
