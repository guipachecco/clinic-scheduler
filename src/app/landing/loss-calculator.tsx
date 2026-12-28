"use client";

import { useState } from "react";

import { lossFor } from "./loss";
import { formatBRL } from "./pricing";
import { whatsappUrl } from "./quote-link";
import { displayClass, TalkButton } from "./ui";

const reais = (value: number) => `R$ ${value.toLocaleString("pt-BR")}`;

function Slider({
  label,
  shown,
  ...input
}: {
  label: string;
  shown: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between gap-4">
        {label}
        <b className="font-heading text-2xl whitespace-nowrap text-[#2a0081] dark:text-white">
          {shown}
        </b>
      </span>
      <input
        type="range"
        aria-valuetext={shown}
        className="mt-1 h-11 w-full cursor-pointer accent-[#5b2ee0] dark:accent-[#f5c700]"
        {...input}
      />
    </label>
  );
}

export function LossCalculator({ planCents }: { planCents: number }) {
  const [price, setPrice] = useState(80);
  const [perWeek, setPerWeek] = useState(3);
  const { lost, toPayPlan } = lossFor(price, perWeek, planCents);

  return (
    <div className="rounded-[2rem] bg-white p-6 text-lg text-[#1d1530] sm:p-9 dark:bg-[#120a2e] dark:text-white">
      <div className="grid gap-5">
        <Slider
          label="Valor do seu atendimento"
          shown={reais(price)}
          min={20}
          max={500}
          step={10}
          value={price}
          onChange={(event) => setPrice(Number(event.target.value))}
        />
        <Slider
          label="Horários perdidos por semana"
          shown={String(perWeek)}
          min={1}
          max={15}
          step={1}
          value={perWeek}
          onChange={(event) => setPerWeek(Number(event.target.value))}
        />
      </div>
      <p
        className="mt-6 border-t border-[#1d1530]/12 pt-6 dark:border-white/15"
        aria-live="polite"
      >
        Em quatro semanas, deixam de entrar
        <b
          data-testid="loss-total"
          className={`${displayClass} my-2 block text-[clamp(4rem,9vw,6.5rem)] text-[#5b2ee0] tabular-nums dark:text-[#c9b6ff]`}
        >
          {reais(lost)}
        </b>
        A Zemana começa em {formatBRL(planCents)} por mês.{" "}
        <b>
          {toPayPlan === 1
            ? "Um horário salvo já paga."
            : `${toPayPlan} horários salvos já pagam.`}
        </b>
      </p>
      <TalkButton
        tone="purple"
        className="mt-6 w-full"
        href={whatsappUrl(
          `Oi! Fiz a conta no site da Zemana: perco uns ${reais(lost)} por mês com horário vazio. Quero resolver isso.`,
        )}
      >
        Quero resolver isso
      </TalkButton>
    </div>
  );
}
