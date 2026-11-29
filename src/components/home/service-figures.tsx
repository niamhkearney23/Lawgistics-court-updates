import { serviceDrawings as copy } from "@/content/home";
import { Figure } from "./figure";
import styles from "./figure.module.css";

/**
 * The five service drawings. Each is its own composition, and each carries meaning in its linework:
 * solid is available now, dashed is in development, dotted is by conversation, and the accent is the live route.
 */

const rad = (deg: number) => (deg * Math.PI) / 180;

/** Seats on an arc around (cx, cy), facing the centre, from -span to +span degrees. */
function seatsOn(cx: number, cy: number, r: number, count: number, span: number, w: number, h: number) {
  return Array.from({ length: count }, (_, i) => {
    const a = count === 1 ? 0 : -span + (2 * span * i) / (count - 1);
    const x = cx + r * Math.sin(rad(a));
    const y = cy - r * Math.cos(rad(a));
    return { key: `${r}-${i}`, x, y, a, w, h };
  });
}

/**
 * The drawing sheet's own marks, the same on both Tier A panels so they read as a pair: a dotted site boundary that fills
 * the sheet, and a registration cross set the same distance in from each corner.
 */
function SheetMarks({ x, y, w, h, inset = 30 }: { x: number; y: number; w: number; h: number; inset?: number }) {
  const arm = 6;
  const crosses = [
    [x + inset, y + inset],
    [x + w - inset, y + inset],
    [x + inset, y + h - inset],
    [x + w - inset, y + h - inset],
  ] as const;
  return (
    <>
      <rect className={styles.site} x={x} y={y} width={w} height={h} />
      <path className={styles.thin} d={crosses.map(([cx, cy]) => `M${cx - arm},${cy}h${2 * arm}M${cx},${cy - arm}v${2 * arm}`).join("")} />
    </>
  );
}

/** 1. Starting: one empty room, the route set out through its door before the first client has arrived. */
export function StartingFigure() {
  const d = copy.starting;
  return (
    <Figure
      w={420}
      h={330}
      crop={6}
      alt={d.alt}
      labels={[
        { x: 56, y: 108, text: d.client, anchor: "middle", w: 70 },
        { x: 198, y: 122, text: d.enquiry, anchor: "middle" },
        { x: 314, y: 122, text: d.matter, anchor: "middle" },
        { x: 240, y: 290, text: d.dimension, anchor: "middle", w: 250, muted: true },
      ]}
    >
      <SheetMarks x={6} y={0} w={414} h={330} />
      <path className={styles.thin} d="M110,128h36M146,128a36,36 0 0 1 -36,36" />
      <path className={styles.wall} d="M110,128V56H370V236H110V168" />
      <path className={styles.dim} d="M110,262H370M110,254v16M370,254v16" />
      <path className={styles.live} d="M65,148H190H310" />
      <circle className={styles.yet} cx="56" cy="148" r="9" />
      <circle className={styles.stop} cx="190" cy="148" r="7" />
      <circle className={styles.arrive} cx="310" cy="148" r="7" />
    </Figure>
  );
}

/** 2. Improving: a working office of fifteen desks, one straight route threading it, the tangle it replaces behind. */
export function ImprovingFigure() {
  const d = copy.improving;
  const xs = [100, 170, 240, 310, 380];
  const rows = [44, 164, 226];
  const stops = [152, 232, 312, 392];
  return (
    <Figure
      w={460}
      h={300}
      padX={26}
      padY={54}
      alt={d.alt}
      labels={d.stops.map((text, i) => ({ x: stops[i] as number, y: i % 2 === 0 ? 90 : 134, text, anchor: "middle" as const }))}
    >
      {rows.flatMap((y) =>
        xs.map((x) => (
          <g key={`${x}-${y}`}>
            <rect className={styles.thinFill} x={x} y={y} width="34" height="16" />
            <path className={styles.thin} d={`M${x + 11},${y + 22}h12`} />
          </g>
        )),
      )}
      <g transform="translate(36 0) scale(0.788 1) translate(-40 0)">
        <path
          className={styles.tangle}
          d="M40,172C120,180 96,268 190,262S250,196 196,204S150,150 262,206S330,268 400,258S352,196 430,206S520,268 532,212S470,140 524,96S300,30 258,96S180,30 108,92"
        />
      </g>
      <path className={styles.thin} d="M36,150h36M72,150a36,36 0 0 1 -36,36" />
      <path className={styles.wall} d="M36,150V30H446V274H36V190" />
      <path className={styles.live} d="M-26,170H92V112H440" />
      {stops.map((x) => (
        <circle key={x} className={styles.stop} cx={x} cy="112" r="6" />
      ))}
      <SheetMarks x={-26} y={-54} w={512} h={408} />
    </Figure>
  );
}

/** 3a. Technology: Lawgistics OS as five layers stacked into one, drawn dashed because it is in testing. */
export function OsStackFigure() {
  const d = copy.technology;
  const cx = 120;
  const a = 100;
  const b = 30;
  const ys = [66, 110, 154, 198, 242];
  return (
    <Figure
      w={420}
      h={336}
      crop={20}
      alt={d.alt}
      labels={[
        ...d.layers.map((text, i) => ({ x: 272, y: ys[i] as number, text })),
        { x: 20, y: 286, text: d.os, muted: true, w: 300, v: "top" },
      ]}
    >
      <path className={styles.post} d={`M${cx - a},${ys[0]}V${ys[4]}M${cx + a},${ys[0]}V${ys[4]}`} />
      {[...ys].reverse().map((y) => (
        <path key={y} className={styles.plate} d={`M${cx - a},${y}L${cx},${y - b}L${cx + a},${y}L${cx},${y + b}Z`} />
      ))}
      <path className={styles.lead} d={ys.map((y) => `M${cx + a},${y}H262`).join("")} />
    </Figure>
  );
}

/** 3b. Technology: Cloak, a document with the identifying lines taken out. Drawn solid because it is available (in beta). */
export function CloakFigure() {
  const d = copy.technology;
  return (
    <Figure w={220} h={336} alt="" labels={[{ x: 100, y: 288, text: d.cloak, anchor: "middle", w: 190, v: "top" }]}>
      <path className={styles.sheet} d="M30,40h104l36,36v196H30z" />
      <path className={styles.thin} d="M134,40v36h36M48,110h84M48,146h40M48,164h84M48,200h84M48,218h30M48,236h84" />
      <path className={styles.redact} d="M48,120h56v10h-56zM96,139h36v10h-36zM48,175h70v10h-70zM88,211h46v10h-46z" />
    </Figure>
  );
}

/** 4. Training: a lecture room. Solid seats for Court Updates, dashed for the Academy in preview, a few at the front for your own team. */
export function TrainingFigure() {
  const d = copy.training;
  const cx = 150;
  const cy = 222;
  const back = seatsOn(cx, cy, 158, 11, 60, 13, 12);
  const middle = seatsOn(cx, cy, 116, 9, 58, 13, 12);
  const front = seatsOn(cx, cy, 74, 5, 40, 15, 13);
  const seat = (s: (typeof back)[number], className: string | undefined) => (
    <rect key={s.key} className={className} x={-s.w / 2} y={-s.h / 2} width={s.w} height={s.h} transform={`translate(${s.x.toFixed(1)} ${s.y.toFixed(1)}) rotate(${s.a.toFixed(1)})`} />
  );
  return (
    <Figure
      w={420}
      h={262}
      crop={4}
      alt={d.alt}
      labels={[
        { x: 316, y: 74, text: d.courtUpdates, w: 104 },
        { x: 316, y: 160, text: d.academy, w: 104 },
        { x: 316, y: 222, text: d.team, w: 104 },
      ]}
    >
      {back.map((s) => seat(s, styles.seat))}
      {middle.map((s) => seat(s, styles.seatPreview))}
      {front.map((s) => seat(s, styles.seat))}
      <rect className={styles.lectern} x={cx - 24} y="240" width="48" height="10" />
      <path className={styles.lead} d="M270,113L308,74M254,160H308M200,168L308,222" />
    </Figure>
  );
}

/** 5. Growth: the end of the pilot, then routes that are only dotted: they are agreed by conversation. */
export function GrowthFigure() {
  const d = copy.growth;
  const ys = [50, 117, 183, 250];
  return (
    <Figure
      w={420}
      h={300}
      crop={15}
      alt={d.alt}
      labels={[
        { x: 16, y: 190, text: d.start, w: 100, muted: true },
        ...d.branches.map((text, i) => ({ x: 308, y: ys[i] as number, text, w: 104 })),
      ]}
    >
      <path className={styles.stub} d="M16,150H104" />
      <circle className={styles.node} cx="110" cy="150" r="6" />
      <path className={styles.branch} d={`M110,150H190M190,${ys[0]}V${ys[3]}${ys.map((y) => `M190,${y}H280`).join("")}`} />
      {ys.map((y) => (
        <circle key={y} className={styles.open} cx="290" cy={y} r="8" />
      ))}
    </Figure>
  );
}
