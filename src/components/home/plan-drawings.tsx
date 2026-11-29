import { cx } from "./cx";
import styles from "./plan.module.css";
import { TALL_STATIONS, TALL_VIEWBOX, WIDE_STATIONS, WIDE_VIEWBOX, type RoomId } from "./plan-geometry";

/**
 * The two drawings of the practice plan. Both are decorative (the rooms are the radio buttons laid over them and the
 * readout carries the information), and both show the same five rooms: Enquiry, Matter, Correspondence, Billing, Growth.
 * Solid linework is what exists today. Dashed linework is what Lawgistics OS is for, in development.
 */

interface DrawingProps {
  selected: RoomId;
  route: string;
}

const ROOMS: readonly RoomId[] = ["enquiry", "matter", "correspondence", "billing", "growth"];

function Stations({ stops, selected }: { stops: Record<RoomId, readonly [number, number]>; selected: RoomId }) {
  return (
    <g className={styles.stations}>
      {ROOMS.map((id) => (
        <circle key={id} cx={stops[id][0]} cy={stops[id][1]} r={4.5} data-on={selected === id} />
      ))}
    </g>
  );
}

function Walker() {
  return (
    <g className={styles.walker}>
      <circle className={styles.walkerRing} r={11} />
      <circle className={styles.walkerDot} r={5.5} />
    </g>
  );
}

/** Landscape plan, for wide screens. */
export function WidePlan({ selected, route }: DrawingProps) {
  const lit = (id: RoomId) => ({ "data-lit": selected === id }) as const;
  return (
    <svg
      className={cx(styles.draw, styles.drawWide)}
      viewBox={`0 0 ${WIDE_VIEWBOX.w} ${WIDE_VIEWBOX.h}`}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <pattern id="plan-hatch-wide" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line className={styles.hatchLine} x1="0.5" y1="0" x2="0.5" y2="7" />
        </pattern>
      </defs>
      <g className={styles.lit} fill="url(#plan-hatch-wide)">
        <rect {...lit("enquiry")} x="36" y="66" width="160" height="148" />
        <rect {...lit("matter")} x="196" y="14" width="240" height="252" />
        <rect {...lit("correspondence")} x="436" y="14" width="200" height="176" />
        <rect {...lit("billing")} x="636" y="66" width="150" height="200" />
        <rect {...lit("growth")} x="786" y="14" width="206" height="252" />
      </g>
      <g className={styles.fx}>
        {/* enquiry: a bench */}
        <rect x="56" y="184" width="96" height="14" />
        <path d="M88,184v14M120,184v14" />
        {/* matter: a table, chairs and shelving */}
        <rect x="262" y="178" width="132" height="40" />
        <path d="M276,170h18M319,170h18M362,170h18M276,226h18M319,226h18M362,226h18" />
        <rect x="212" y="244" width="208" height="12" />
        <path d="M238,244v12M264,244v12M290,244v12M316,244v12M342,244v12M368,244v12M394,244v12" />
        {/* correspondence: stacks of paper */}
        <path d="M478,130h10v46h-10zM500,130h10v46h-10zM522,130h10v46h-10zM544,130h10v46h-10zM566,130h10v46h-10zM588,130h10v46h-10zM610,130h10v46h-10z" />
        {/* billing: a desk and a ledger shelf */}
        <rect x="724" y="112" width="44" height="72" />
        <path d="M724,148h44" />
        <rect x="652" y="238" width="112" height="12" />
        <path d="M680,238v12M708,238v12M736,238v12" />
      </g>
      <g className={cx(styles.fx, styles.proposed)}>
        <rect x="872" y="34" width="100" height="52" />
        <rect x="884" y="186" width="84" height="48" />
      </g>
      <g className={styles.doors}>
        <path d="M36,122h36M72,122a36,36 0 0 1 -36,36" />
        <path d="M196,126h36M232,126a36,36 0 0 0 -36,-36" />
        <path d="M436,130h36M472,130a36,36 0 0 1 -36,36" />
        <path d="M636,86h-36M600,86a36,36 0 0 0 36,36" />
        <path className={styles.proposed} d="M786,190h36M822,190a36,36 0 0 1 -36,36" />
      </g>
      <path className={styles.wall} d="M36,122V66H196V14H636V66H786V190" />
      <path className={styles.wall} d="M36,158V214H196V266H436V190H636V266H786V226" />
      <path className={styles.wallInner} d="M196,66V90M196,126V214M436,14V130M436,166V190M636,66V86M636,122V190" />
      <path className={styles.wallOpen} d="M786,66V14H996M786,266H996" />
      <path className={styles.routeBase} d={route} />
      <path className={styles.routeLive} pathLength={1} d={route} />
      <Stations stops={WIDE_STATIONS} selected={selected} />
      <Walker />
    </svg>
  );
}

/** Portrait plan, redrawn for narrow screens: five bands stacked, the route snaking down through their doors. */
export function TallPlan({ selected, route }: DrawingProps) {
  const lit = (id: RoomId) => ({ "data-lit": selected === id }) as const;
  return (
    <svg
      className={cx(styles.draw, styles.drawTall)}
      viewBox={`0 0 ${TALL_VIEWBOX.w} ${TALL_VIEWBOX.h}`}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <pattern id="plan-hatch-tall" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line className={styles.hatchLine} x1="0.5" y1="0" x2="0.5" y2="7" />
        </pattern>
      </defs>
      <g className={styles.lit} fill="url(#plan-hatch-tall)">
        <rect {...lit("enquiry")} x="204" y="20" width="96" height="90" />
        <rect {...lit("matter")} x="204" y="110" width="138" height="90" />
        <rect {...lit("correspondence")} x="204" y="200" width="138" height="90" />
        <rect {...lit("billing")} x="204" y="290" width="116" height="90" />
        <rect {...lit("growth")} x="204" y="380" width="138" height="90" />
      </g>
      <g className={styles.fx}>
        <rect x="244" y="84" width="46" height="12" />
        <path d="M258,84v12M274,84v12" />
        <rect x="256" y="122" width="58" height="22" />
        <path d="M266,116h12M292,116h12M266,150h12M292,150h12" />
        <rect x="210" y="170" width="48" height="10" />
        <path d="M226,170v10M242,170v10" />
        <path d="M212,208h8v26h-8zM226,208h8v26h-8zM240,208h8v26h-8z" />
        <rect x="262" y="300" width="40" height="22" />
        <path d="M262,311h40" />
        <rect x="210" y="350" width="50" height="10" />
        <path d="M227,350v10M243,350v10" />
      </g>
      <g className={cx(styles.fx, styles.proposed)}>
        <rect x="212" y="390" width="38" height="20" />
        <rect x="270" y="440" width="56" height="18" />
      </g>
      <g className={styles.doors}>
        <path d="M266,20v32a32,32 0 0 0 32,-32" />
        <path d="M206,110v32a32,32 0 0 0 32,-32" />
        <path d="M266,200v32a32,32 0 0 0 32,-32" />
        <path d="M206,290v32a32,32 0 0 0 32,-32" />
        <path className={styles.proposed} d="M266,380v32a32,32 0 0 0 32,-32" />
      </g>
      <path className={styles.wall} d="M266,20H8V380" />
      <path className={styles.wall} d="M298,20H300V110H342V290H320V380H342" />
      <path className={styles.wallInner} d="M8,110H206M238,110H300M8,200H266M298,200H342M8,290H206M238,290H320M8,380H266M298,380H320" />
      <path className={styles.wallOpen} d="M8,380V470H342V380" />
      <path className={styles.routeBase} d={route} />
      <path className={styles.routeLive} pathLength={1} d={route} />
      <Stations stops={TALL_STATIONS} selected={selected} />
      <Walker />
    </svg>
  );
}
