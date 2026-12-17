const SHOWN = 8;

// The open installments on the Financeiro home. A plan without sales has no
// "A receber" list, so there every one shows: money owed is never hidden.
export function openInstallmentsShown<T extends { dueDate: string | null }>(
  items: T[],
  salesOn: boolean,
): T[] {
  return salesOn
    ? items.filter((item) => item.dueDate !== null).slice(0, SHOWN)
    : items;
}
