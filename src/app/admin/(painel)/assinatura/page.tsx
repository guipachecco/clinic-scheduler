import { DateTime } from "luxon";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import { buttonVariants } from "@/components/ui/button";
import { formatBRL, type PlanId } from "@/app/landing/pricing";
import { requireAdmin } from "@/modules/auth/session";
import {
  getBilling,
  oldestInvoiceUrl,
  todaySaoPaulo,
} from "@/modules/billing/panel";
import { billingStage, planPriceCents } from "@/modules/billing/rules";
import { planName } from "@/modules/billing/subscriptions";
import { listReceivables } from "@/modules/finance/reports";

import { PlanPicker } from "./plan-picker";
import { CancelButton, ReactivateButton } from "./subscription-buttons";

export const metadata: Metadata = { title: "Assinatura" };

const dayLabel = (date: string) =>
  DateTime.fromISO(date).toFormat("dd/MM/yyyy");

const STAGE_TEXT = {
  ok: "Em dia.",
  due: "Mensalidade em aberto. Pague para continuar usando sem aviso.",
  late: "Mensalidade atrasada. Com 7 dias de atraso o painel fica só para leitura.",
  read_only: "Seu painel está só para leitura até a mensalidade ser paga.",
} as const;

// The clinic's own Zemana subscription. Only clinics that signed up alone
// have one; the others (and their menu) never see this page.
export default async function SubscriptionPage() {
  const session = await requireAdmin();
  const { stage, row } = await getBilling(session);
  if (!row) notFound();
  const plan = row.plan as PlanId;
  const cancelled = row.status === "cancelled";
  const today = todaySaoPaulo();
  const [invoiceUrl, receivables] = cancelled
    ? [null, []]
    : await Promise.all([
        oldestInvoiceUrl(row),
        listReceivables(session.clinicId, today),
      ]);

  return (
    <div className="grid max-w-4xl gap-6">
      <PageHeader title="Assinatura" eyebrow="Seu plano da Zemana" />
      <SectionCard id="plano" title={`Plano ${planName(plan)}`} icon="wallet">
        <dl className="grid gap-2 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-6">
          <dt className="text-muted-foreground">Mensalidade</dt>
          <dd className="font-semibold">
            {formatBRL(
              // The next charge: a smaller plan already asked for counts.
              planPriceCents(
                (row.pendingPlan as PlanId | null) ?? plan,
                row.nextDueDate ?? today,
              ),
            )}
          </dd>
          {!cancelled && row.nextDueDate ? (
            <>
              <dt className="text-muted-foreground">Próximo vencimento</dt>
              <dd className="font-semibold">{dayLabel(row.nextDueDate)}</dd>
            </>
          ) : null}
          <dt className="text-muted-foreground">Situação</dt>
          <dd className="font-semibold">
            {cancelled
              ? row.paidThrough && stage === "ok"
                ? `Cancelada. Você usa o painel até ${dayLabel(row.paidThrough)}; depois ele fica só para leitura.`
                : "Cancelada. O painel está só para leitura."
              : STAGE_TEXT[stage]}
          </dd>
        </dl>
      </SectionCard>

      {cancelled ? (
        <SectionCard
          id="reativar"
          title="Voltar a usar"
          icon="calendar"
          description={
            row.paidThrough && row.paidThrough > today
              ? `Reativar cria uma assinatura nova, com a primeira mensalidade vencendo em ${dayLabel(row.paidThrough)}, quando acabam os dias já pagos.`
              : "Reativar cria uma assinatura nova, com a primeira mensalidade vencendo hoje."
          }
        >
          <ReactivateButton />
        </SectionCard>
      ) : (
        <>
          <SectionCard id="pagar" title="Pagar" icon="key">
            {invoiceUrl ? (
              <div className="flex flex-wrap gap-3">
                <a
                  href={invoiceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants()}
                >
                  Pagar agora
                  <span className="sr-only"> (abre em outra aba)</span>
                </a>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Nenhuma mensalidade em aberto agora. Se você acabou de pagar,
                ela some daqui em instantes.
              </p>
            )}
          </SectionCard>
          {row.nextDueDate ? (
            <PlanPicker
              row={row}
              nextDueDate={row.nextDueDate}
              // Root's stage is always "ok": the plan change checks the row.
              upToDate={billingStage(row, today) === "ok"}
              owed={{
                count: receivables.length,
                cents: receivables.reduce(
                  (sum, item) => sum + item.outstandingCents,
                  0,
                ),
              }}
            />
          ) : null}
          <SectionCard
            id="cancelar"
            title="Cancelar assinatura"
            icon="alert"
            description="Você continua usando o painel até o fim do período pago. Depois ele fica só para leitura."
          >
            <CancelButton />
          </SectionCard>
        </>
      )}
    </div>
  );
}
