import {
  displayClass,
  Float3D,
  Highlight,
  Mesh,
  Sticker,
} from "@/app/landing/ui";

// The decorated side of the sign-in pages on wide screens, in the landing's
// 2027 look: light paper, colour blobs, the yellow highlighter, 3D icons and
// a booked-slot card. Phones never see it (their one-column layout stays as
// it is). It is decoration only: the page's real title and text are next to
// the form.
export function AuthArt({
  lines,
  sticker,
  note,
}: {
  // The big headline, one entry per line (the last one is highlighted).
  lines: string[];
  sticker: string;
  note: string;
}) {
  const last = lines.length - 1;
  return (
    <div
      aria-hidden="true"
      className="relative hidden min-h-[calc(100svh-4.5rem)] overflow-clip bg-[#f7f5f8] text-[#1d1530] lg:block lg:self-stretch"
    >
      <Mesh className="-top-40 -left-52 size-[46rem]" />
      <Float3D
        name="calender"
        size={144}
        className="absolute top-16 right-14 w-32 xl:w-36"
      />
      <Float3D
        name="tick"
        size={112}
        delay={-2}
        className="absolute right-24 bottom-20 w-24"
      />
      <Float3D
        name="star"
        size={80}
        delay={-4}
        className="absolute bottom-40 left-12 w-16"
      />

      {/* Sticky so a long form (sign-up) scrolls past it; overflow-clip above keeps sticky working. */}
      <div className="sticky top-[4.5rem] mx-auto flex min-h-[calc(100svh-4.5rem)] max-w-2xl flex-col justify-center gap-8 px-10 py-16 xl:px-14">
        <Sticker className="w-fit">{sticker}</Sticker>
        <p className={`${displayClass} text-[clamp(3.5rem,5.4vw,6.25rem)]`}>
          {lines.map((line, index) => (
            <span key={line} className="block">
              {index === last ? <Highlight>{line}</Highlight> : line}
            </span>
          ))}
        </p>
        <p className="max-w-sm text-lg leading-snug text-[#1d1530]/75">
          {note}
        </p>
        {/* A booked slot, like the phone of the landing. */}
        <div className="flex w-fit items-center gap-3 rounded-2xl bg-white p-3 pr-5 shadow-[0_20px_40px_-18px_rgba(29,21,48,0.35)]">
          <span className="grid size-11 place-items-center rounded-xl bg-[#2a0081] font-heading text-sm font-extrabold text-white">
            14h
          </span>
          <span className="text-sm leading-tight">
            <b className="block text-[15px]">Horário confirmado</b>
            Terça, 1 de dezembro · Sobrancelha
          </span>
          <span className="ml-2 grid size-7 place-items-center rounded-full bg-[#1e9e62] text-sm font-bold text-white">
            ✓
          </span>
        </div>
      </div>
    </div>
  );
}
