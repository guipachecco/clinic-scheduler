import type { Metadata } from "next";

import { Icon } from "@/components/icon";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { requireModule } from "@/modules/auth/session";
import {
  listExpenseCategories,
  listExpenses,
} from "@/modules/finance/expenses";
import { listPaymentMethods } from "@/modules/finance/sales";
import { todayLocal } from "@/modules/schedule/time";

import { DateBlock } from "../../date-block";
import {
  dayDate,
  EntryRow,
  FinanceTabs,
  money,
  MonthNav,
  monthRange,
  PageTitle,
} from "../ui";

import { CancelExpenseButton, ExpenseForm } from "./expense-forms";

export const metadata: Metadata = { title: "Despesas" };

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  const { clinicId } = await requireModule("finance");
  const { mes } = await searchParams;
  const today = todayLocal();
  const month = monthRange(mes, today);
  const [expenses, categories, methods] = await Promise.all([
    listExpenses(clinicId, month),
    listExpenseCategories(clinicId),
    listPaymentMethods(clinicId),
  ]);
  const total = expenses
    .filter((e) => e.cancelledAt === null)
    .reduce((sum, e) => sum + e.amountCents, 0);

  return (
    <div className="grid max-w-5xl gap-6">
      <PageTitle title="Despesas" />
      <FinanceTabs current="/admin/financeiro/despesas" />

      <details className="group rounded-2xl open:border open:bg-card open:p-5 md:open:p-6">
        <summary
          className={cn(
            buttonVariants(),
            "cursor-pointer list-none [&::-webkit-details-marker]:hidden",
          )}
        >
          <Icon name="plus" />
          Nova despesa
        </summary>
        <div className="pt-5">
          <ExpenseForm
            categories={categories}
            methods={methods}
            today={today}
          />
        </div>
      </details>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthNav path="/admin/financeiro/despesas" month={month} />
        <p className="text-muted-foreground">
          Saiu no mês{" "}
          <span className="font-heading text-xl font-extrabold text-foreground tabular-nums">
            {money(total)}
          </span>
        </p>
      </div>

      {expenses.length === 0 ? (
        <p className="text-muted-foreground">Nenhuma despesa neste mês.</p>
      ) : (
        <ul className="divide-y rounded-2xl border bg-card px-3 sm:px-4">
          {expenses.map((e) => (
            <li key={e.id} className="flex items-start gap-3 py-2">
              <DateBlock date={dayDate(e.spentOn)} className="mt-1" />
              <div className="min-w-0 flex-1">
                <EntryRow
                  title={e.description || e.categoryName}
                  subtitle={[
                    e.description ? e.categoryName : null,
                    e.methodName,
                    e.cancelledAt ? `Cancelada: ${e.cancellationReason}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  amount={money(e.amountCents)}
                  tone={e.cancelledAt ? "cancelled" : "default"}
                  action={
                    e.cancelledAt ? undefined : (
                      <CancelExpenseButton id={e.id} />
                    )
                  }
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
