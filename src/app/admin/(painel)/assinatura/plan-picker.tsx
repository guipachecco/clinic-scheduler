import { DateTime } from "luxon";

import { SectionCard } from "@/components/section-card";
import { formatBRL, pricingFor, type PlanId } from "@/app/landing/pricing";
import { cn } from "@/lib/utils";
import type { PanelSubscription } from "@/modules/billing/panel";
import {
  cameDown,
  planModules,
  planRank,
} from "@/modules/billing/plan-modules";
import { pendingChangePaid, planPriceCents } from "@/modules/billing/rules";
import { planName } from "@/modules/billing/subscriptions";

import { PlanButton } from "./subscription-buttons";

const dayLabel = (date: string) =>
  DateTime.fromISO(date).toFormat("dd/MM/yyyy");

// What she would lose sight of, said before she goes down.
function owedNote(to: PlanId, owed: { count: number; cents: number }) {
  if (owed.count === 0) return "";
  const open =
    owed.count === 1
      ? `Você tem 1 parcela a receber, de ${formatBRL(owed.cents)}.`
      : `Você tem ${owed.count} parcelas a receber, no total de ${formatBRL(owed.cents)}.`;
  return planModules(to).includes("finance")
    ? ` ${open} ${owed.count === 1 ? "Ela continua" : "Elas continuam"} no Financeiro.`
    : ` ${open} O Financeiro some do painel até você voltar para o Ponto.`;
}

// The three plans side by side. Up opens the features now; down, or up again
// after coming down, is scheduled for the next due date. Only with the payments up to date.
export function PlanPicker({
  row,
  nextDueDate,
  upToDate,
  owed,
}: {
  row: PanelSubscription;
  nextDueDate: string;
  upToDate: boolean;
  owed: { count: number; cents: number };
}) {
  const current = row.plan as PlanId;
  const pending = row.pendingPlan as PlanId | null;
  const changeOn = row.planChangeOn ?? nextDueDate;
  const paid = pendingChangePaid(row);
  const upWaits = cameDown(row);

  return (
    <SectionCard
      id="planos"
      title="Planos"
      icon="grid"
      description={
        upToDate
          ? "Mude quando quiser. Nada é apagado ao trocar de plano."
          : "Pague a mensalidade em aberto para poder trocar de plano."
      }
    >
      {pending && upToDate ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e5a100]/40 bg-highlight/20 px-4 py-3 text-sm"
        >
          <p>
            Seu plano muda para {planName(pending)} em {dayLabel(changeOn)}.
            {paid
              ? " Esse período já está pago; depois desse dia você pode trocar de novo."
              : null}
          </p>
          {paid ? null : (
            <PlanButton
              plan={current}
              label={`Continuar no ${planName(current)}`}
              done={`Você continua no ${planName(current)}.`}
            />
          )}
        </div>
      ) : null}
      <ul className="grid gap-3 md:grid-cols-3">
        {pricingFor(new Date()).plans.map((plan) => {
          const price = formatBRL(planPriceCents(plan.id, nextDueDate));
          const up = planRank(plan.id) > planRank(current);
          return (
            <li
              key={plan.id}
              className={cn(
                "flex min-w-0 flex-col gap-3 rounded-2xl border p-4",
                plan.id === current && "border-2 border-primary",
              )}
            >
              <div>
                <h3 className="font-heading font-bold">{plan.name}</h3>
                <p className="text-sm text-muted-foreground">
                  <span className="text-lg font-semibold text-foreground tabular-nums">
                    {price}
                  </span>{" "}
                  por mês
                </p>
              </div>
              <ul className="grid list-disc gap-1 pl-4 text-sm">
                {plan.includes.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <div className="mt-auto pt-1">
                {plan.id === current ? (
                  <p className="text-sm font-semibold">Seu plano</p>
                ) : plan.id === pending ? (
                  <p className="text-sm font-semibold">
                    A partir de {dayLabel(changeOn)}
                  </p>
                ) : upToDate && !paid ? (
                  <PlanButton
                    plan={plan.id}
                    label={`Mudar para o ${plan.name}`}
                    done={
                      up && !upWaits
                        ? `Pronto: você está no ${plan.name}.`
                        : `Mudança para o ${plan.name} marcada.`
                    }
                    confirm={{
                      title: `Mudar para o ${plan.name}?`,
                      description: !up
                        ? `Você usa o plano atual até ${dayLabel(changeOn)}. A próxima mensalidade já vem com o preço novo, ${price}. Nada é apagado. Depois da mudança, para voltar a um plano maior é preciso esperar o vencimento seguinte.${owedNote(plan.id, owed)}`
                        : upWaits
                          ? `Como sua última troca foi para um plano menor, esta vale a partir de ${dayLabel(changeOn)}, com a mensalidade de ${price}.`
                          : `Os recursos são liberados agora. A próxima mensalidade, em ${dayLabel(nextDueDate)}, será de ${price}.`,
                      confirmLabel: `Mudar para o ${plan.name}`,
                      cancelLabel: "Voltar",
                    }}
                  />
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}
