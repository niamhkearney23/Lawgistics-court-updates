import Image from "next/image";
import { blockStyles } from "@/components/blocks";
import type { Screenshot } from "@/content/os";
import styles from "./os.module.css";

/**
 * Real screenshots of the software, each with its own caption. Only images listed in src/content/os.ts are
 * ever shown here: nothing on this page is drawn, mocked or simulated.
 */
export function Screenshots({ shots }: { shots: readonly Screenshot[] }) {
  return (
    <div className={`wrap ${styles.shots}`}>
      <h3 className={blockStyles.asideTitle}>Screenshots</h3>
      <p className="measure">These show the software running on sample data.</p>
      <div className={styles.shotList}>
        {shots.map((shot) => (
          <figure key={shot.src} className={blockStyles.shot}>
            <Image src={shot.src} width={shot.width} height={shot.height} alt={shot.alt} sizes="(min-width: 74rem) 68rem, 100vw" />
            <figcaption>{shot.caption}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
