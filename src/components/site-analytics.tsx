"use client";

import { Analytics } from "@vercel/analytics/next";

// The patient's anamnesis page (/<slug>/ficha) is never counted.
export function SiteAnalytics() {
  return (
    <Analytics
      beforeSend={(event) => (/\/ficha(\W|$)/.test(event.url) ? null : event)}
    />
  );
}
