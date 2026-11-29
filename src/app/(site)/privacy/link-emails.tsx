import { Fragment } from "react";
import { site } from "@/content/site";

/** The two addresses this site publishes. Nothing else in the notice is ever turned into a link. */
const ADDRESSES: readonly string[] = [site.privacyEmail, site.contactEmail];

const escapeForPattern = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const ADDRESS_PATTERN = new RegExp(`(${ADDRESSES.map(escapeForPattern).join("|")})`, "g");

/**
 * Splits a line of the privacy notice on the site's own email addresses and makes each one a mailto link.
 * The rest of the line stays plain text, so the notice wording in src/content/privacy.ts needs no markup.
 */
export function linkEmails(text: string): React.ReactNode[] {
  return text
    .split(ADDRESS_PATTERN)
    .map((part, index) =>
      ADDRESSES.includes(part) ? (
        <a key={index} href={`mailto:${part}`}>
          {part}
        </a>
      ) : (
        <Fragment key={index}>{part}</Fragment>
      ),
    );
}
