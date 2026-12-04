import { Button } from "@/components/ui/button";

// The link is shown only here, right after it is created.
export function WhatsappReady({ href }: { href: string }) {
  return (
    <div
      role="status"
      className="grid gap-3 rounded-2xl border bg-card p-4 text-sm"
    >
      <p>Link pronto. Ele aparece só agora e vale por 7 dias.</p>
      <Button asChild className="w-fit">
        <a href={href} target="_blank" rel="noopener noreferrer">
          Abrir WhatsApp
        </a>
      </Button>
    </div>
  );
}
