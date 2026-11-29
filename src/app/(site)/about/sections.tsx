import Image from "next/image";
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
    <ul className={styles.people}>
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
            <h3 className={styles.personName}>{person.name}</h3>
            <p className="lg-label">{person.role}</p>
            <p className={styles.personBio}>{person.bio}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Testimonials({ items }: { items: readonly Testimonial[] }) {
  return (
    <ul className={styles.quotes}>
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
    <ul className={styles.events}>
      {items.map((item) => (
        <li key={`${item.title}, ${item.when}`} className={styles.event}>
          <p className="lg-label">{item.when}</p>
          <h3 className={styles.eventTitle}>{item.title}</h3>
          <p className={styles.eventDetail}>{item.detail}</p>
        </li>
      ))}
    </ul>
  );
}
