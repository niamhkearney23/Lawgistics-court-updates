import Image from "next/image";
import { blockStyles } from "@/components/blocks";
import type { Activity, Person, Testimonial } from "@/content/proof";
import styles from "./about.module.css";

/**
 * The lists on the About page that depend on facts someone has to supply: people, client stories and events.
 * Each renders exactly what src/content/proof.ts holds. The page decides what to show when a list is empty.
 */

export function PeopleList({ people }: { people: readonly Person[] }) {
  // If anyone has a photograph, every row keeps the photograph column so the names line up.
  const anyPhoto = people.some((person) => person.photo);
  return (
    <ul className="ruled">
      {people.map((person) => (
        <li key={person.name} className={`${styles.person} ${anyPhoto ? styles.personSplit : ""}`}>
          {person.photo ? (
            <Image
              className={styles.portrait}
              src={person.photo.src}
              width={person.photo.width}
              height={person.photo.height}
              alt={`Photograph of ${person.name}`}
              sizes="120px"
            />
          ) : anyPhoto ? (
            <span className={styles.noPortrait} aria-hidden="true" />
          ) : null}
          <div className={styles.personText}>
            <h3 className={blockStyles.rowLead}>{person.name}</h3>
            <p className={styles.role}>{person.role}</p>
            <p className={blockStyles.rowBody}>{person.bio}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Testimonials({ items }: { items: readonly Testimonial[] }) {
  return (
    <ul className="ruled">
      {items.map((item) => (
        <li key={`${item.name}, ${item.firm}`}>
          <figure className={styles.quote}>
            <blockquote>
              <p>{item.quote}</p>
            </blockquote>
            <figcaption>
              <span className={styles.quoteName}>{item.name}</span>
              {item.role}, {item.firm}
            </figcaption>
          </figure>
        </li>
      ))}
    </ul>
  );
}

export function Activities({ items }: { items: readonly Activity[] }) {
  return (
    <ul className={blockStyles.schedule}>
      {items.map((item) => (
        <li key={`${item.title}, ${item.when}`} className={blockStyles.scheduleRow}>
          <span className={blockStyles.scheduleWhen}>{item.when}</span>
          <h3 className={blockStyles.scheduleTitle}>{item.title}</h3>
          <p className={blockStyles.scheduleDetail}>{item.detail}</p>
        </li>
      ))}
    </ul>
  );
}
