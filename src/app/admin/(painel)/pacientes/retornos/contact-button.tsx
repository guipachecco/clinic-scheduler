"use client";

import { markReturnContactedAction } from "./actions";

// Opens the patient's WhatsApp with the return message typed and records the
// call. The link opens even if recording fails, so nothing blocks her.
export function ContactButton({
  href,
  patientId,
  label,
  className,
}: {
  href: string;
  patientId: string;
  label: string;
  className: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      className={className}
      onClick={() => {
        void markReturnContactedAction(patientId).catch(() => {});
      }}
    >
      WhatsApp
    </a>
  );
}
