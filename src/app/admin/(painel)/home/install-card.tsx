"use client";

import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { showInstallPrompt, useInstallPrompt } from "@/lib/install-prompt";

const noSubscribe = () => () => {};

// iPhone/iPad Safari outside the installed app. iPadOS reports itself as a
// Mac; touch tells them apart.
function isIosBrowser() {
  const ua = navigator.userAgent;
  const ios =
    /iPhone|iPad|iPod/.test(ua) ||
    (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  return ios && !window.matchMedia("(display-mode: standalone)").matches;
}

// Offers to install the panel as an app. Chrome and Edge (Windows, Android)
// get a button; iPhone/iPad Safari has no install API, so it gets the steps.
// Hidden when already running as the installed app.
export function InstallCard() {
  const prompt = useInstallPrompt();
  // false on the server; read once in the browser.
  const iosNotInstalled = useSyncExternalStore(
    noSubscribe,
    isIosBrowser,
    () => false,
  );

  if (!prompt && !iosNotInstalled) return null;

  return (
    <section
      aria-labelledby="instalar-titulo"
      data-testid="instalar-app"
      className="grid gap-2 rounded-2xl border bg-card p-4"
    >
      <h2 id="instalar-titulo" className="font-heading text-base font-bold">
        Instale a Zemana
      </h2>
      {prompt ? (
        <>
          <p className="text-sm text-muted-foreground">
            Abra o painel direto pelo ícone, como um aplicativo.
          </p>
          <Button
            className="min-h-11 justify-self-start"
            onClick={showInstallPrompt}
          >
            Instalar app
          </Button>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          No Safari, toque em <b>Compartilhar</b> e depois em{" "}
          <b>Adicionar à Tela de Início</b>.
        </p>
      )}
    </section>
  );
}
