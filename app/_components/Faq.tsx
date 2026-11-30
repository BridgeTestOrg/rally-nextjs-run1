import { content } from "@/lib/content";
import { SectionHeading } from "./SectionHeading";
import styles from "./Faq.module.css";

/** Native details/summary accordion, so it works without JavaScript (comp 18). */
export function Faq() {
  const { faq } = content;
  return (
    <section id="faq" aria-labelledby="faq-heading" className="rally-section bg-paper">
      <div className="rally-container">
        <SectionHeading id="faq-heading" eyebrow={faq.eyebrow} heading={faq.heading} />
        <div className={styles.list}>
          {faq.items.map((item) => (
            <details key={item.q} className={styles.item}>
              <summary className={styles.summary}>{item.q}</summary>
              <p className={styles.answer}>{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
