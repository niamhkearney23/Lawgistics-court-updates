import styles from "./deliverables.module.css";

/*
 * Six small drawings, one for each deliverable. They show the kind of thing the practice ends up holding
 * (a page, a route, a set of tools, a stack of templates, a room of people, a stretch of weeks in use).
 * They carry no text and are decorative: every fact they illustrate is stated in words beside them.
 */

const INK = "currentColor";

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <svg className={styles.art} viewBox="0 0 132 96" width="132" height="96" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

const page = "M14 6h66l30 30v54H14z";
const fold = "M80 6v30h30";

export function SheetArt({ id }: { id: string }) {
  switch (id) {
    case "review":
      // A one-page map of the path as it runs today, with the point where it stalls drawn as an open ring.
      return (
        <Frame>
          <path d={page} fill="var(--white)" stroke={INK} strokeWidth="1.5" />
          <path d={fold} fill="none" stroke={INK} strokeWidth="1.5" />
          <path d="M26 20h36M26 30h22" fill="none" stroke={INK} strokeWidth="1.5" />
          <path d="M26 78H44V60H62" fill="none" stroke={INK} strokeWidth="2" />
          <path d="M62 60H78V78H98" fill="none" stroke={INK} strokeWidth="1.5" strokeDasharray="3 3" />
          <circle cx="26" cy="78" r="4" fill={INK} />
          <circle cx="44" cy="60" r="4" fill={INK} />
          <circle cx="62" cy="60" r="4.5" fill="var(--white)" stroke={INK} strokeWidth="1.5" strokeDasharray="2 2" />
          <circle cx="98" cy="78" r="4" fill="var(--white)" stroke={INK} strokeWidth="1.5" />
        </Frame>
      );
    case "workflow":
      // One path from first enquiry to open matter, on a single page. The route is the live one, so it is the accent.
      return (
        <Frame>
          <path d={page} fill="var(--white)" stroke={INK} strokeWidth="1.5" />
          <path d={fold} fill="none" stroke={INK} strokeWidth="1.5" />
          <path d="M26 20h36M26 30h22" fill="none" stroke={INK} strokeWidth="1.5" />
          <path d="M22 66H102" fill="none" stroke="var(--accent)" strokeWidth="3" />
          {[24, 43, 62, 81, 100].map((x) => (
            <circle key={x} cx={x} cy="66" r="4.5" fill="var(--white)" stroke="var(--accent)" strokeWidth="2.5" />
          ))}
        </Frame>
      );
    case "tools":
      // A form, a register and a folder structure, all inside one account that belongs to the practice.
      return (
        <Frame>
          <rect x="3" y="9" width="126" height="78" fill="none" stroke={INK} strokeWidth="2.5" />
          <rect x="12" y="20" width="32" height="56" fill="var(--white)" stroke={INK} strokeWidth="1.5" />
          <path d="M18 32h20M18 44h20M18 56h20" fill="none" stroke={INK} strokeWidth="1.5" />
          <rect x="18" y="64" width="12" height="6" fill={INK} />
          <rect x="52" y="20" width="40" height="56" fill="var(--white)" stroke={INK} strokeWidth="1.5" />
          <path d="M52 34h40M52 48h40M52 62h40M65 20v56M79 20v56" fill="none" stroke={INK} strokeWidth="1" />
          <path d="M100 26h12l4 5h6v8h-22z" fill="var(--white)" stroke={INK} strokeWidth="1.5" />
          <path d="M104 39v28H116M104 53H116" fill="none" stroke={INK} strokeWidth="1.5" />
        </Frame>
      );
    case "templates":
      // A stack of templates, the front one a checklist.
      return (
        <Frame>
          <rect x="52" y="6" width="64" height="66" fill="var(--white)" stroke={INK} strokeWidth="1.5" />
          <rect x="34" y="16" width="64" height="66" fill="var(--white)" stroke={INK} strokeWidth="1.5" />
          <rect x="16" y="26" width="64" height="66" fill="var(--white)" stroke={INK} strokeWidth="1.5" />
          <path d="M26 38h30" fill="none" stroke={INK} strokeWidth="2" />
          <path d="M40 54h32M40 68h32M40 82h24" fill="none" stroke={INK} strokeWidth="1.5" />
          <rect x="26" y="50" width="8" height="8" fill="none" stroke={INK} strokeWidth="1.5" />
          <rect x="26" y="64" width="8" height="8" fill="none" stroke={INK} strokeWidth="1.5" />
          <rect x="26" y="78" width="8" height="8" fill="none" stroke={INK} strokeWidth="1.5" />
        </Frame>
      );
    case "training":
      // Everyone who handles an enquiry, in the room, facing the person leading the session.
      return (
        <Frame>
          <rect x="46" y="8" width="40" height="9" fill={INK} />
          {[0, 1, 2, 3, 4].map((i) => (
            <rect key={`a${i}`} x={22 + i * 22} y="36" width="12" height="11" fill={INK} />
          ))}
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <rect key={`b${i}`} x={11 + i * 22} y="58" width="12" height="11" fill={INK} />
          ))}
          {[0, 1, 2, 3, 4].map((i) => (
            <rect key={`c${i}`} x={22 + i * 22} y="80" width="12" height="11" fill={INK} />
          ))}
        </Frame>
      );
    case "run":
      // Four weeks in use, a check-in in each, and the review at the end.
      return (
        <Frame>
          <path d="M8 52H100" fill="none" stroke="var(--accent)" strokeWidth="3" />
          {[26, 49, 72, 95].map((x) => (
            <circle key={x} cx={x} cy="52" r="5" fill="var(--white)" stroke="var(--accent)" strokeWidth="2.5" />
          ))}
          <path d="M120 40l11 12l-11 12l-11-12z" fill={INK} />
          <path d="M8 72H100M8 66v12M100 66v12" fill="none" stroke={INK} strokeWidth="1" />
          <path d="M8 24h46M8 34h30" fill="none" stroke={INK} strokeWidth="1.5" />
        </Frame>
      );
    default:
      return null;
  }
}
