import Link from "next/link";

import { ErrorScene } from "@/components/error-scene";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { LEGAL_CONTACT_URL } from "./(zemana)/contact";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col justify-center">
      <ErrorScene
        code="Erro 404"
        title="Esse horário não está na agenda"
        text="O endereço pode ter mudado ou ter sido digitado errado. Procure a clínica pelo nome:"
        object="/landing/zemana-3d/calender.webp"
        extras={[
          {
            src: "/landing/zemana-3d/clock.webp",
            className: "left-[6%] top-[8%] w-[84px] md:w-[120px]",
          },
          {
            src: "/landing/zemana-3d/link.webp",
            className: "right-[6%] top-[4%] w-[72px] md:w-[100px]",
          },
        ]}
        chip={{ title: "Página não encontrada", detail: "zemana.com.br" }}
      >
        <form action="/clinicas" className="mt-6 flex max-w-md gap-2">
          <Input
            name="q"
            type="search"
            aria-label="Nome da clínica ou cidade"
            placeholder="Clínica ou cidade"
            autoComplete="off"
            className="h-11 min-w-0 flex-1"
          />
          <Button type="submit">Buscar</Button>
        </form>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold">
          <Link href="/" className="underline underline-offset-4">
            ← Voltar ao início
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
    </main>
  );
}
