import { SignInFrame } from "@/app/(zemana)/sign-in-frame";

// Sign-in is shown before any clinic is known, so it shows the Zemana brand.
// The pages bring a Card; on the frame's sheet it loses its own box.
export default function AccessLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SignInFrame notes="panel" lines={["Entre e o dia", "se arruma."]}>
      <div className="contents [&_[data-slot=card-content]]:px-0 [&_[data-slot=card-header]]:px-0 [&_[data-slot=card-title]]:font-heading [&_[data-slot=card-title]]:text-4xl [&_[data-slot=card-title]]:leading-[0.95] [&_[data-slot=card-title]]:font-extrabold [&_[data-slot=card-title]]:tracking-[-0.02em] [&_[data-slot=card-title]]:[font-stretch:80%] lg:[&_[data-slot=card-title]]:text-5xl [&_[data-slot=card]]:border-0 [&_[data-slot=card]]:bg-transparent [&_[data-slot=card]]:py-0 [&_[data-slot=card]]:shadow-none">
        {children}
      </div>
    </SignInFrame>
  );
}
