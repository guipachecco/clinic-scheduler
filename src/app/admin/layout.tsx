import type { Metadata } from "next";

import { Toaster } from "@/components/ui/sonner";

export const metadata: Metadata = {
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
