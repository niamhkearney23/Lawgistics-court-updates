import { StatusTag, statusLabel } from "@/components/status-tag";
import type { Capability } from "@/content/os";
import { os, securityCaveat, sequence } from "@/content/os";
import { pilot } from "@/content/pilot";
import styles from "./os.module.css";

/**
 * The drawn parts of the OS page that are built from content: the map of what exists, the wing that is only
 * planned, and the two separate routes that stand for the pilot and the software.
 */

/**
 * A capability's status, said once. The section's key already says what a dashed outline and a dotted outline mean,
 * so a chip on every item would only repeat it eight times. A chip is drawn only where the item carries its own
 * `label`, because that is where its status differs from the section's. Everywhere else the status is still spoken:
 * screen readers get it as hidden text, since the visible chip is not there to carry it.
 */
function SaidStatus({ item }: { item: Capability }) {
  return item.label ? null : <span className="lg-vh">{statusLabel(item.status)}. </span>;
}

function OwnStatus({ item }: { item: Capability }) {
  if (!item.label) return null;
  return (
    <div className={styles.blockStatus}>
      <StatusTag status={item.status} label={item.label} />
    </div>
  );
}

function Block({ item, className = "" }: { item: Capability; className?: string }) {
  return (
    <article className={`${styles.block} ${className}`}>
      <SaidStatus item={item} />
      <h3 className={styles.blockTitle}>{item.title}</h3>
      <p className={styles.blockDetail}>{item.detail}</p>
      <OwnStatus item={item} />
    </article>
  );
}

/**
 * What is built, drawn as a section through the software: the route an enquiry takes before a matter opens,
 * the matter and what lives inside it, and the access and audit layer under everything. Every outline is
 * dashed, because all of it is built and in testing and none of it is available to firms.
 *
 * The drawing groups the eight capabilities by their order in src/content/os.ts. If that list ever stops having
 * eight entries, the drawing is not used and the capabilities are shown as a plain run of the same blocks.
 */
export function CapabilityMap({ items }: { items: readonly Capability[] }) {
  const [capture, conflict, opening, matter, documents, drafting, billing, access] = items;

  if (items.length !== 8 || !capture || !conflict || !opening || !matter || !documents || !drafting || !billing || !access) {
    return (
      <div className={styles.mapPlain}>
        {items.map((item) => (
          <Block key={item.title} item={item} />
        ))}
      </div>
    );
  }

  return (
    <div className={styles.map}>
      <Block item={capture} className={styles.capCapture} />
      <Block item={conflict} className={styles.capConflict} />
      <Block item={opening} className={styles.capOpening} />
      <span className={styles.mapRoute} aria-hidden="true" />
      <span className={styles.mapDrop} aria-hidden="true" />
      <p className={styles.mapNote}>Before a matter opens</p>

      <article className={styles.room}>
        <SaidStatus item={matter} />
        <div className={styles.roomHead}>
          <h3 className={styles.roomTitle}>{matter.title}</h3>
          <p className={styles.blockDetail}>{matter.detail}</p>
          <OwnStatus item={matter} />
        </div>
        <div className={styles.roomInside}>
          <Block item={documents} />
          <Block item={drafting} />
          <Block item={billing} />
        </div>
      </article>

      <article className={styles.slab}>
        <SaidStatus item={access} />
        <p className={styles.slabNote}>Under everything</p>
        <h3 className={styles.slabTitle}>{access.title}</h3>
        <div className={styles.slabText}>
          <p className={styles.blockDetail}>{access.detail}</p>
          <p className={styles.slabCaveat}>{securityCaveat}</p>
        </div>
        <OwnStatus item={access} />
      </article>
    </div>
  );
}

/** Spans across a twelve-column plan, repeated, so the planned items tile like rooms in a floor plan. */
const SPANS = ["span5", "span4", "span3", "span3", "span4", "span5", "span12"] as const;

/**
 * What is only planned: dotted outlines, drawn as a wing of rooms that have not been built. Quieter than the
 * built work on purpose, in line weight, in size and in tone.
 */
export function PlannedWing({ items }: { items: readonly Capability[] }) {
  return (
    <ul className={styles.wing}>
      {items.map((item, i) => (
        <li key={item.title} className={`${styles.room2} ${styles[SPANS[i % SPANS.length] ?? "span4"]}`}>
          <SaidStatus item={item} />
          <h3 className={styles.plannedTitle}>{item.title}</h3>
          <p className={styles.plannedDetail}>{item.detail}</p>
          <OwnStatus item={item} />
        </li>
      ))}
    </ul>
  );
}

/**
 * Two separate routes through the same sequence. The pilot is drawn solid, because it is available now; the
 * software is drawn dashed, because it is not. Nothing joins them: the pilot does not lead to the software.
 */
export function Tracks() {
  return (
    <figure className={styles.tracks}>
      <div className={styles.tracksGrid}>
        <div className={styles.track}>
          <div className={styles.trackHead}>
            <h3 className={styles.trackName}>{pilot.name}</h3>
            <StatusTag status="now" />
          </div>
          <ol role="list" className={styles.stations}>
            {sequence.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ol>
        </div>
        <div className={`${styles.track} ${styles.trackSoftware}`}>
          <div className={styles.trackHead}>
            <h3 className={styles.trackName}>{os.name}</h3>
            <StatusTag status="testing" />
          </div>
          <ol role="list" className={styles.stations}>
            {sequence.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ol>
        </div>
      </div>
      <figcaption className={styles.tracksCaption}>Two separate things that follow the same sequence. Neither route joins the other.</figcaption>
    </figure>
  );
}
