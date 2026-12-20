import Link from "next/link";

import { ErrorScene } from "@/components/error-scene";

export default function Forbidden() {
  return (
    <main className="flex flex-1 flex-col justify-center">
      <ErrorScene
        code="403 · Sem acesso"
        title="Essa porta é só da equipe"
        text="Sua conta não tem acesso a esta página."
        object="/landing/3d/tick.webp"
      >
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold">
          <Link href="/" className="underline underline-offset-4">
            Voltar
          </Link>
        </div>
      </ErrorScene>
    </main>
  );
}
