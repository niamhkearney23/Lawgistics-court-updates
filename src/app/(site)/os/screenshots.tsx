import Image from "next/image";
import type { Screenshot } from "@/content/os";
import styles from "./os.module.css";

/**
 * Real screenshots of the software, each with its own caption. Only images listed in src/content/os.ts are
 * ever shown here: nothing on this page is drawn, mocked or simulated as a screenshot. The page decides what
 * to show when the list is empty; this component only renders a list that has something in it.
 */
export function Screenshots({ shots }: { shots: readonly Screenshot[] }) {
  return (
    <div className={styles.shots} data-section="screenshots">
      <h3 className={`lg-label ${styles.shotsTitle}`}>Screenshots</h3>
      <p className={styles.shotsNote}>These show the software running on sample data.</p>
      <div className={styles.shotList}>
        {shots.map((shot) => (
          <figure key={shot.src} className={styles.shot}>
            <Image src={shot.src} width={shot.width} height={shot.height} alt={shot.alt} sizes="(min-width: 74rem) 68rem, 100vw" />
            <figcaption>{shot.caption}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
