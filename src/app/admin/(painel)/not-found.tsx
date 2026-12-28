import Link from "next/link";

import { ErrorScene } from "@/components/error-scene";

import { LEGAL_CONTACT_URL } from "../../(zemana)/contact";

export default function NotFound() {
  return (
    <ErrorScene
      code="Erro 404"
      title="Esse horário não está na agenda"
      text="O endereço pode ter mudado ou ter sido digitado errado."
      object="/landing/zemana-3d/calender.webp"
      chip={{ title: "Página não encontrada", detail: "zemana.com.br" }}
    >
      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold">
        <Link href="/admin" className="underline underline-offset-4">
          ← Voltar ao painel
        </Link>
        <a
          href={LEGAL_CONTACT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-4"
        >
          Falar no WhatsApp
        </a>
      </div>
    </ErrorScene>
  );
}
