import { ZTitle } from "./z-title";
import styles from "./error-scene.module.css";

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
    <section className={styles.root} data-tone={tone}>
      <div className={styles.copy}>
        <span
          className={`${styles.code} font-heading font-extrabold [font-stretch:78%]`}
        >
          {code}
        </span>
        <ZTitle as="h1" className={styles.title}>
          {title}
        </ZTitle>
        <p className={styles.text}>{text}</p>
        {children}
      </div>
      <div className={styles.scene}>
        <div className={styles.glow} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.big} src={object} alt="" />
        {extras?.map((e) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={e.src}
            className={`${styles.sm} ${e.className}`}
            src={e.src}
            alt=""
          />
        ))}
        {chip && (
          <div className={styles.chip}>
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
