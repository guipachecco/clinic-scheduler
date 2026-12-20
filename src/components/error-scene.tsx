import { ZTitle } from "./z-title";
import "./error-scene.css";

export type ErrorSceneProps = {
  code: string;
  title: string;
  text: string;
  object: string;
  extras?: { src: string; className: string }[];
  chip?: { title: string; detail: string };
  tone?: "light" | "dark";
  children?: React.ReactNode;
};

export function ErrorScene({
  code,
  title,
  text,
  object,
  extras,
  chip,
  tone = "light",
  children,
}: ErrorSceneProps) {
  return (
    <section className="error-scene" data-tone={tone}>
      <div>
        <span
          className="error-scene-code font-heading font-extrabold [font-stretch:78%]"
        >
          {code}
        </span>
        <ZTitle as="h1" className="error-scene-title">
          {title}
        </ZTitle>
        <p className="error-scene-text">{text}</p>
        {children}
      </div>
      <div className="error-scene-scene">
        <div className="error-scene-glow" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="error-scene-big" src={object} alt="" />
        {extras?.map((e, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={`${i}-${e.src}`}
            className={`error-scene-sm ${e.className}`}
            src={e.src}
            alt=""
          />
        ))}
        {chip && (
          <div className="error-scene-chip">
            <i aria-hidden="true">!</i>
            <div>
              <b>{chip.title}</b>
              <span>{chip.detail}</span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
