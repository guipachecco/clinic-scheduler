"use client";

import type { ReactNode, Ref } from "react";

import { cn } from "@/lib/utils";

import { Icon } from "./icons";
import { CARD } from "./steps";

export type Device = "iphone" | "android";

// The iPhone setting row, drawn as it looks on the phone.
function IosRow({ children }: { children: ReactNode }) {
  return (
    <div className="mt-2 flex max-w-[300px] items-center justify-between gap-3 rounded-xl bg-[#f2f2f7] px-3 py-2.5 [font-family:-apple-system,system-ui,sans-serif] text-sm font-medium text-black">
      {children}
    </div>
  );
}

function IosSwitch() {
  return (
    <span className="relative h-[26px] w-11 shrink-0 rounded-full bg-[#34c759] after:absolute after:top-0.5 after:right-0.5 after:size-[22px] after:rounded-full after:bg-white after:shadow-[0_2px_4px_rgba(0,0,0,0.2)]" />
  );
}

const STEPS: Record<Device, ReactNode[]> = {
  iphone: [
    <p key="1">
      Abra o app <b>Calendário</b> e toque em <b>Calendários</b>, no meio da
      barra de baixo.
    </p>,
    <div key="2">
      <p>
        Toque no <b>ⓘ</b> ao lado da agenda do iCloud onde você marca as
        clientes e ligue:
      </p>
      <IosRow>
        <span>Calendário Público</span>
        <IosSwitch />
      </IosRow>
    </div>,
    <div key="3">
      <p>
        Logo abaixo, toque em <b>Compartilhar Link…</b> e depois em{" "}
        <b>Copiar</b>.
      </p>
      <IosRow>
        <span className="text-[#007aff]">Compartilhar Link…</span>
      </IosRow>
    </div>,
    <p key="4">Volte aqui e cole no campo acima.</p>,
  ],
  android: [
    <p key="1">
      Esse link só existe no Google Agenda pelo navegador, não no app. Abra{" "}
      <b>calendar.google.com</b> e peça a versão para computador (no Chrome:
      menu <b>⋮</b> → <b>Site para computador</b>), ou use um computador.
    </p>,
    <p key="2">
      No canto superior direito, abra a engrenagem e toque em{" "}
      <b>Configurações</b>. Depois, em <b>Configurações das minhas agendas</b>,
      escolha a agenda onde você marca as clientes.
    </p>,
    <p key="3">
      Toque em <b>Integrar agenda</b>, ache{" "}
      <b>Endereço secreto no formato iCal</b> e copie o link. Ele termina em{" "}
      <b>.ics</b>.
    </p>,
    <p key="4">Volte aqui e cole no campo acima.</p>,
  ],
};

const DEVICES: {
  id: Device;
  name: string;
  hint: string;
  icon: "apple" | "android";
}[] = [
  { id: "iphone", name: "iPhone", hint: "App Calendário", icon: "apple" },
  {
    id: "android",
    name: "Android",
    hint: "Samsung, Motorola, Xiaomi",
    icon: "android",
  },
];

// "Como pegar o link": a numbered timeline for iPhone or Android (Google).
export function PhoneGuide({
  ref,
  device,
  onDevice,
}: {
  ref?: Ref<HTMLElement>;
  device: Device;
  onDevice: (device: Device) => void;
}) {
  return (
    <section
      ref={ref}
      aria-labelledby="como-pegar-o-link"
      className={cn(CARD, "grid scroll-mt-6 gap-5 p-5 md:p-6")}
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2
          id="como-pegar-o-link"
          className="font-heading text-lg leading-tight font-bold"
        >
          Como pegar o link
        </h2>
        <span className="text-sm text-muted-foreground">Leva 1 minuto</span>
      </div>
      <div role="tablist" className="grid grid-cols-2 gap-2">
        {DEVICES.map((item) => {
          const on = item.id === device;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls="passo-a-passo"
              onClick={() => onDevice(item.id)}
              className={cn(
                "flex cursor-pointer items-center gap-2.5 rounded-[14px] border-[1.5px] border-border bg-card px-3 py-2.5 text-left text-sm font-bold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                on && "border-primary bg-primary/4 text-primary",
              )}
            >
              <Icon name={item.icon} size={22} stroke={1.6} />
              <span>
                {item.name}
                <small className="block text-xs font-medium text-muted-foreground">
                  {item.hint}
                </small>
              </span>
            </button>
          );
        })}
      </div>
      <ol id="passo-a-passo" role="tabpanel" className="grid">
        {STEPS[device].map((step, i, all) => (
          <li
            key={i}
            className={cn(
              "relative grid grid-cols-[28px_1fr] gap-3 pb-[18px] [&_p]:mt-[3px] [&_p]:text-sm [&_p]:leading-[1.45]",
              i < all.length - 1 &&
                "before:absolute before:top-[30px] before:bottom-0.5 before:left-[13px] before:border-l-2 before:border-border",
            )}
          >
            <i className="inline-flex size-7 items-center justify-center rounded-full bg-primary text-[13px] font-extrabold text-white not-italic">
              {i + 1}
            </i>
            {step}
          </li>
        ))}
      </ol>
      <div className="flex gap-3 rounded-2xl border border-[#e5a100]/40 bg-highlight/20 px-4 py-3 text-sm">
        <span className="mt-0.5 shrink-0 text-[#8a6400]">
          <Icon name="alert" size={18} stroke={2} />
        </span>
        {device === "iphone" ? (
          <p>
            <b>Depois de importar, desligue o Calendário Público.</b> Enquanto
            ele estiver ligado, quem tiver o link vê os nomes das suas clientes.
            A Zemana te lembra disso no final.
          </p>
        ) : (
          <p>
            <b>Não mande esse endereço para ninguém.</b> Quem tiver o link vê os
            nomes das suas clientes. Se precisar, dá para trocar o endereço ali
            mesmo, em <b>Redefinir</b>.
          </p>
        )}
      </div>
    </section>
  );
}
