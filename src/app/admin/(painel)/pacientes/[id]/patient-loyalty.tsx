import { RedeemButton } from "./redeem-button";

// The reward she already earned; the progress itself is in the summary.
export function LoyaltyPrize({
  patientId,
  reward,
}: {
  patientId: string;
  reward: string | null;
}) {
  return (
    <section
      aria-labelledby="fidelidade"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-5"
    >
      <div className="grid gap-0.5">
        <h2 id="fidelidade" className="font-semibold">
          Prêmio disponível
        </h2>
        {reward ? <p className="text-sm">{reward}</p> : null}
      </div>
      <RedeemButton patientId={patientId} />
    </section>
  );
}
