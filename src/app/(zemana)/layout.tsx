import type { Metadata } from "next";

import { CookieNotice } from "../landing/cookie-notice/cookie-notice";

// Titles of the Zemana pages read "<page> | Zemana", not the clinic suffix
// set by the root layout.
export const metadata: Metadata = {
  // Installable app: not on the clinic pages, whose visitors are patients.
  manifest: "/manifest.webmanifest",
  title: { template: "%s | Zemana", default: "Zemana" },
};

export default function ZemanaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      {children}
      <CookieNotice />
    </>
  );
}
