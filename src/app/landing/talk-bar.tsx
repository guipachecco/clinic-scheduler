import { TalkButton } from "./ui";

// On phones the call to action stays at hand after the hero. Sticky, so it
// needs no JavaScript and leaves before the footer.
export function TalkBar() {
  return (
    <div className="sticky bottom-0 z-30 bg-[#2a0081] px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:hidden dark:bg-[#120a2e]">
      <TalkButton className="min-h-12 w-full" />
    </div>
  );
}
