"use client";

import { ErrorScene } from "@/components/error-scene";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main className="flex flex-1 flex-col justify-center">
      <ErrorScene
        tone="dark"
        code="500 · Erro nosso"
        title="A gente tropeçou. Já estamos arrumando"
        text="Seus horários estão salvos."
        object="/landing/zemana-3d/clock.webp"
      >
        <Button className="mt-6" onClick={() => retry()}>
          Tentar de novo
        </Button>
      </ErrorScene>
    </main>
  );
}
