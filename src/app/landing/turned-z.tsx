import { cn } from "@/lib/utils";

// The Z of the brand mirrored and laid on the diagonal, as a big shape behind
// a section (which must be `relative isolate overflow-hidden`). The colour
// comes from the text colour. The dot shows only where `dot` colours it, on
// wide screens: elsewhere it would sit under the words.
export function TurnedZ({
  className,
  dot,
}: {
  className?: string;
  dot?: string;
}) {
  return (
    <svg
      viewBox="24 24 835 835"
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute -z-10 aspect-square -scale-x-100 rotate-[24deg]",
        className,
      )}
    >
      <path
        fill="currentColor"
        d="M24 283v-23A236 236 0 0 1 260 24h364a235 235 0 0 1 235 236v23H717L375 600h484v24a235 235 0 0 1-235 235H260A236 236 0 0 1 24 624v-24h142l342-317Z"
      />
      {dot ? (
        <circle cx="750" cy="483" r="67" fill={dot} className="max-lg:hidden" />
      ) : null}
    </svg>
  );
}
