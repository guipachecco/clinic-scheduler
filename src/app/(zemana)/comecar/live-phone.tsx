"use client";

import { useWatch } from "react-hook-form";

import type { SignupInput } from "@/modules/billing/fields";
import {
  BUSINESS_TYPE_LABELS,
  STARTER_STYLE,
  type BusinessType,
} from "@/modules/business-type/vocabulary";

import "./live-phone.css";

// Made-up services, only to show what a page looks like.
const EXAMPLE_SERVICES: Record<BusinessType, [string, string, string][]> = {
  clinic: [
    ["Avaliação", "30 min", "R$ 120,00"],
    ["Limpeza de pele", "75 min", "R$ 140,00"],
    ["Drenagem linfática", "60 min", "R$ 150,00"],
    ["Retorno", "20 min", "R$ 80,00"],
  ],
  barbershop: [
    ["Corte", "40 min", "R$ 50,00"],
    ["Barba", "30 min", "R$ 40,00"],
    ["Corte e barba", "60 min", "R$ 80,00"],
    ["Pezinho", "15 min", "R$ 20,00"],
  ],
  nail_salon: [
    ["Manicure", "45 min", "R$ 40,00"],
    ["Pé e mão", "90 min", "R$ 75,00"],
    ["Unha em gel", "120 min", "R$ 150,00"],
    ["Sobrancelha", "30 min", "R$ 45,00"],
  ],
  other: [
    ["Primeira visita", "30 min", "R$ 60,00"],
    ["Sessão", "60 min", "R$ 120,00"],
    ["Sessão longa", "90 min", "R$ 170,00"],
    ["Retorno", "30 min", "R$ 50,00"],
  ],
};

const BUTTON_RADIUS = { rounded: "0.8em", square: "0", pill: "9em" };

// Her page on a 3D phone, following the form as she types. The colours are the
// ones the page wizard suggests for her kind of business. Decorative: all of
// it is also in the form.
export function LivePhone() {
  const [businessName, slug, businessType] = useWatch<
    SignupInput,
    ["businessName", "slug", "businessType"]
  >({ name: ["businessName", "slug", "businessType"] });
  const type = businessType as BusinessType;
  const name = businessName.trim() || "Seu negócio";
  const style = STARTER_STYLE[type];
  return (
    <div
      aria-hidden="true"
      className="live-phone"
      style={{ "--page-color": style.primaryColor } as React.CSSProperties}
    >
      <div className="live-phone-body">
        {Array.from({ length: 16 }, (_, i) => (
          <span
            key={i}
            className="live-phone-slice"
            style={{ "--i": 16 - i } as React.CSSProperties}
          />
        ))}
        <div className="live-phone-front">
          <div className="live-phone-screen text-white">
            <span className="mx-auto mt-[0.7em] h-[1.3em] w-[5em] shrink-0 rounded-full bg-black" />
            <div className="px-[1.2em] pt-[0.9em] pb-[1.3em]">
              <p className="truncate rounded-full bg-black/25 px-[1em] py-[0.35em] text-[0.82em]">
                zemana.com.br/<b>{slug || "seu-negocio"}</b>
              </p>
              <div className="mt-[1.1em] flex items-center gap-[0.8em]">
                <span className="grid size-[3.2em] shrink-0 place-items-center rounded-full bg-white text-[var(--page-color)]">
                  <b className="font-heading text-[1.5em] leading-none">
                    {Array.from(name)[0].toUpperCase()}
                  </b>
                </span>
                <span className="min-w-0">
                  <b className="line-clamp-2 font-heading text-[1.35em] leading-[1.1] break-words">
                    {name}
                  </b>
                  <span className="block text-[0.85em]">
                    {type === "other"
                      ? "Agende seu horário"
                      : BUSINESS_TYPE_LABELS[type]}
                  </span>
                </span>
              </div>
            </div>
            <div className="flex flex-1 flex-col rounded-t-[1.6em] bg-[#f7f5f8] px-[1.2em] pt-[1.2em] pb-[1.4em] text-[#1c1a22]">
              <b className="font-heading text-[1.1em]">Serviços</b>
              <ul>
                {EXAMPLE_SERVICES[type].map(([service, time, price]) => (
                  <li
                    key={service}
                    className="flex items-center justify-between gap-[0.5em] border-b border-black/10 py-[0.72em]"
                  >
                    <span className="leading-tight">
                      <b className="block text-[0.95em]">{service}</b>
                      <span className="text-[0.8em] text-[#5f5a69]">
                        {time}
                      </span>
                    </span>
                    <b className="text-[0.9em] whitespace-nowrap">{price}</b>
                  </li>
                ))}
              </ul>
              <p
                className="mt-auto bg-[var(--page-color)] py-[0.8em] text-center font-bold text-white transition-colors duration-300"
                style={{ borderRadius: BUTTON_RADIUS[style.buttonShape] }}
              >
                Marcar horário
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
