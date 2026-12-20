import { ErrorScene } from "@/components/error-scene";

import { UnauthorizedSignIn } from "./unauthorized-sign-in";

export default function Unauthorized() {
  return (
    <main className="flex flex-1 flex-col justify-center">
      <ErrorScene
        code="401 · Sem login"
        title="Entre para ver seus horários"
        text="Leva 5 segundos com o Google."
        object="/landing/3d/mobile.webp"
      >
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold">
          <UnauthorizedSignIn />
        </div>
      </ErrorScene>
    </main>
  );
}
