"use client";

import { useEffect } from "react";

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** How far through its scroll the route has reached each of the five steps (wide layout). */
const KNOT = [0.25, 0.4, 0.55, 0.7, 0.85];
/** A scrap sets off this long before its step is reached, takes TRAVEL to arrive, and each further scrap in a step waits STAGGER longer. */
const LEAD = 0.23;
const TRAVEL = 0.25;
const STAGGER = 0.045;
/** On a pinned stage: the share of the run spent on the scattered start, and on the finished drawing. */
const HOLD_START = 0.05;
const HOLD_END = 0.1;
/** Clear paper the search aims to keep between any two scraps, at rest and on the way. */
const GAP = 8;
/** The least it will settle for: a start where any two scraps come closer than this is not used. */
const LEAST_GAP = 3;
/** How finely a scrap's journey is checked against the others. */
const SAMPLES = 80;
/** How long the placement search works before it lets the page do something else. */
const SLICE_MS = 8;
/**
 * How much work the placement search may do in all, counted as the time it has spent working (the waits between its
 * slices are not counted, so a throttled background tab cannot make it stop early by the clock). The tries and the steps
 * in a try are capped too. When all of it is spent and the best start found still has pieces touching, the scraps are not
 * scattered: they stay organised.
 */
const SEARCH_BUDGET_MS = 3000;
const ATTEMPTS = 14;
const STEPS = 3000;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Scrap {
  el: HTMLElement;
  station: number;
  index: number;
  begin: number;
  /** Preferred start (fractions of the field), tilt at the start, and how it arrives on a phone. */
  fx: number;
  fy: number;
  r: number;
  mx: number;
  mr: number;
  /** Measured at rest: size, and where it sits. */
  w: number;
  h: number;
  rx: number;
  ry: number;
  /** Where it starts (top left), chosen so that no journey touches another scrap. */
  sx: number;
  sy: number;
}

const arrival = (s: Scrap, p: number) => ease(clamp((p - s.begin) / TRAVEL));

/** The box a scrap fills at progress p, tilt included: what the browser reports for it. */
function boxAt(s: Scrap, sx: number, sy: number, p: number): Rect {
  const t = arrival(s, p);
  const a = (s.r * (1 - t) * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const n = Math.abs(Math.sin(a));
  const w = s.w * c + s.h * n;
  const h = s.w * n + s.h * c;
  const cx = sx + (s.rx - sx) * t + s.w / 2;
  const cy = sy + (s.ry - sy) * t + s.h / 2;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

const touches = (a: Rect, b: Rect) => a.x < b.x + b.w + GAP && b.x < a.x + a.w + GAP && a.y < b.y + b.h + GAP && b.y < a.y + a.h + GAP;

const hull = (a: Rect, b: Rect): Rect => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

/**
 * Where a scrap is from first to last: the space it sweeps in each small step of progress, so a fast mover cannot slip
 * through a thin scrap between two samples.
 */
function journey(s: Scrap, sx: number, sy: number): Rect[] {
  const swept: Rect[] = [];
  let before = boxAt(s, sx, sy, 0);
  for (let i = 1; i <= SAMPLES; i++) {
    const after = boxAt(s, sx, sy, i / SAMPLES);
    swept.push(hull(before, after));
    before = after;
  }
  return swept;
}

/** How far two journeys run into each other: the deepest overlap (clear paper included) at each step, added up. Zero is clear. */
function collision(a: Rect[], b: Rect[], gap = GAP): number {
  let sum = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const p = a[i] as Rect;
    const q = b[i] as Rect;
    const ox = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x) + gap;
    const oy = Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y) + gap;
    if (ox > 0 && oy > 0) sum += Math.min(ox, oy);
  }
  return sum;
}

/** A small seeded generator, so the scatter is the same on every visit at the same width. */
function seeded(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Chooses where every scrap starts, so that no scrap touches another at rest or at any moment on its way. Each begins at
 * its preferred spot; the scraps that would collide are then nudged, one at a time, by small random moves that are kept
 * when they do not make things worse, until none is left (and, if a try gets stuck, from a fresh start). Seeded, so it
 * is the same on every visit at the same width. The field is the empty space above the route, so a start can never be
 * on the headline or the body.
 *
 * Returns true when every scrap has a start that touches no other, and false when the attempts or the work budget ran out
 * without one (a narrow tablet, a very large text size, a very slow device): the caller then leaves the scraps organised
 * instead of scattering them over each other.
 */
function* scatter(scraps: Scrap[], field: Rect): Generator<void, boolean, void> {
  const n = scraps.length;
  const rests = scraps.map((s) => boxAt(s, s.rx, s.ry, 1));
  // pieces that already touch each other at rest (a tight column on a narrow screen) cannot be kept apart by a start
  const apart = scraps.map((_, i) => scraps.map((__, j) => i !== j && !touches(rests[i] as Rect, rests[j] as Rect)));
  const span = scraps.map((s) => {
    const a = (Math.abs(s.r) * Math.PI) / 180;
    return { w: s.w * Math.cos(a) + s.h * Math.sin(a), h: s.w * Math.sin(a) + s.h * Math.cos(a) };
  });
  const put = (i: number, fx: number, fy: number) => {
    const s = scraps[i] as Scrap;
    const sp = span[i] as { w: number; h: number };
    return {
      x: field.x + clamp(fx) * Math.max(0, field.w - sp.w) + (sp.w - s.w) / 2,
      y: field.y + clamp(fy) * Math.max(0, field.h - sp.h) + (sp.h - s.h) / 2,
    };
  };
  const next = seeded(0x51ed270b);

  let best: Array<{ x: number; y: number }> = [];
  let bestTotal = Infinity;
  // The search hands the thread back every few milliseconds (the caller resumes it on the next turn), so the page stays
  // responsive while it works. Its budget is the time it has spent working, never the clock on the wall.
  let slice = performance.now();
  let spent = 0;
  const used = () => spent + performance.now() - slice;
  for (let attempt = 0; attempt < ATTEMPTS && bestTotal > 0 && (attempt === 0 || used() < SEARCH_BUDGET_MS); attempt++) {
    const spots = scraps.map((s, i) => (attempt === 0 ? put(i, s.fx, s.fy) : put(i, next(), next())));
    const tracks = scraps.map((s, i) => journey(s, (spots[i] as { x: number }).x, (spots[i] as { y: number }).y));
    // The cost between every pair is kept, so a move recomputes one row instead of the whole table.
    const pair = scraps.map(() => new Array<number>(n).fill(0));
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (!apart[i]?.[j]) continue;
        const c = collision(tracks[i] as Rect[], tracks[j] as Rect[]);
        (pair[i] as number[])[j] = c;
        (pair[j] as number[])[i] = c;
      }
    }
    const rowSum = (i: number) => (pair[i] as number[]).reduce((a, b) => a + b, 0);
    const cost = scraps.map((_, i) => rowSum(i));
    const row = new Array<number>(n).fill(0);
    let total = cost.reduce((a, b) => a + b, 0);
    for (let step = 0; step < STEPS && total > 0 && used() < SEARCH_BUDGET_MS; step++) {
      if (performance.now() - slice > SLICE_MS) {
        spent += performance.now() - slice;
        yield;
        slice = performance.now();
      }
      let i = Math.floor(next() * n);
      if (cost[i] === 0) i = Math.max(0, cost.findIndex((c) => c > 0));
      const s = scraps[i] as Scrap;
      const sp = span[i] as { w: number; h: number };
      const reach = 260 * (1 - step / STEPS) + 24;
      const here = spots[i] as { x: number; y: number };
      const lo = { x: field.x + (sp.w - s.w) / 2, y: field.y + (sp.h - s.h) / 2 };
      const to =
        next() < 0.15
          ? put(i, next(), next())
          : {
              x: clamp(here.x + (next() - 0.5) * 2 * reach, lo.x, lo.x + Math.max(0, field.w - sp.w)),
              y: clamp(here.y + (next() - 0.5) * 2 * reach, lo.y, lo.y + Math.max(0, field.h - sp.h)),
            };
      const track = journey(s, to.x, to.y);
      let now = 0;
      for (let j = 0; j < n; j++) {
        const c = j !== i && apart[i]?.[j] ? collision(track, tracks[j] as Rect[]) : 0;
        row[j] = c;
        now += c;
      }
      if (now > (cost[i] as number)) continue;
      spots[i] = to;
      tracks[i] = track;
      for (let j = 0; j < n; j++) {
        (pair[i] as number[])[j] = row[j] as number;
        (pair[j] as number[])[i] = row[j] as number;
      }
      for (let j = 0; j < n; j++) cost[j] = rowSum(j);
      total = cost.reduce((a, b) => a + b, 0);
    }
    if (total < bestTotal) {
      bestTotal = total;
      best = spots;
    }
  }
  // The search aims for GAP of clear paper everywhere. A start that falls a little short of that is still used when no two
  // scraps come within LEAST_GAP of each other at any moment; one that does not is never used.
  const tracks = scraps.map((s, i) => journey(s, (best[i] as { x: number }).x, (best[i] as { y: number }).y));
  let clear = true;
  for (let i = 0; i < n && clear; i++) for (let j = i + 1; j < n && clear; j++) if (apart[i]?.[j] && collision(tracks[i] as Rect[], tracks[j] as Rect[], LEAST_GAP) > 0) clear = false;
  if (!clear) return false;
  scraps.forEach((s, i) => {
    s.sx = (best[i] as { x: number }).x;
    s.sy = (best[i] as { y: number }).y;
  });
  return true;
}

/**
 * Drives the problem section from the scroll position. It renders nothing: the section is complete markup, in its final
 * state. Here, once the page has hydrated and only if the visitor has not asked for reduced motion, the scraps are moved
 * out to a scattered start and drawn back onto the route as the visitor scrolls.
 *
 * On a screen at least 720px wide where the whole stage fits under the header, the stage is pinned (data-pin) for a
 * stretch of scrolling and the route is drawn from how far through that stretch the visitor is. The stage has a roomy
 * and a compact size, chosen by the stylesheet from the height of the window; on the windows where this will certainly
 * pin, the stylesheet has already reserved the stretch, so this only confirms it (data-pin="true") or lifts it
 * (data-pin="false") when the stage turns out not to fit. On a shorter screen nothing is pinned and the route is drawn as
 * the whole drawing comes into view. On a phone the route runs down the page, and each step goes from loose to squared up
 * as it scrolls up the window.
 *
 * data-scatter says what became of the scattered start: "placed" once the scraps carry a start that touches no other, and
 * "off" when they stay organised (a phone, reduced motion, or a search that found no start keeping every piece clear). It
 * is absent while the search is still working. A screen too short to pin still scatters, and says "placed".
 *
 * Work is done only while the section is on screen (an IntersectionObserver switches the scroll listener on and off) and
 * at most once a frame.
 */
export function SurveyMotion({ rootId }: { rootId: string }) {
  useEffect(() => {
    const root = document.getElementById(rootId);
    const section = root?.closest<HTMLElement>("section");
    const track = root?.closest<HTMLElement>("[data-track]");
    const stage = root?.closest<HTMLElement>("[data-stage]");
    if (!root || !section || !track || !stage) return;
    // Under reduced motion nothing moves: the scraps stay where the page served them.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      section.setAttribute("data-scatter", "off");
      return () => section.removeAttribute("data-scatter");
    }

    const routeEl = root.querySelector<HTMLElement>("[data-route]");
    const stations = Array.from(root.querySelectorAll<HTMLElement>("[data-station]"));
    if (!routeEl || stations.length === 0) return;

    const seen: Record<number, number> = {};
    const scraps: Scrap[] = Array.from(root.querySelectorAll<HTMLElement>("[data-find]")).map((el, index) => {
      const owner = el.closest<HTMLElement>("[data-station]");
      const station = Number(owner?.dataset.station ?? 0);
      const k = seen[station] ?? 0;
      seen[station] = k + 1;
      return {
        el,
        index,
        station,
        begin: (KNOT[station] as number) - LEAD + k * STAGGER,
        fx: Number(el.dataset.fx),
        fy: Number(el.dataset.fy),
        r: Number(el.dataset.r),
        mx: Number(el.dataset.mx),
        mr: Number(el.dataset.mr),
        w: 0,
        h: 0,
        rx: 0,
        ry: 0,
        sx: 0,
        sy: 0,
      };
    });

    const phone = window.matchMedia("(max-width: 719px)");
    const frac = [0.1, 0.3, 0.5, 0.7, 0.9];
    let vertical = phone.matches;
    let pinned = false;
    let stickTop = 0;
    let surveyH = 0;
    let header = 64;
    let active = false;
    let listening = false;
    let last = -1;
    let scrolling = false;
    let scrollFrame = 0;
    let measureFrame = 0;
    let cancelled = false;
    let scatterSignature = "";
    let scatterFound = false;
    let idleHandle = 0;
    let idleIsCallback = false;
    let started = false;
    let searchTimer = 0;
    let searchToken = 0;
    /** False while the starting places are being worked out: the scraps stay where the page served them. */
    let ready = false;
    let sizeW = window.innerWidth;
    let sizeH = window.innerHeight;

    const pin = (on: boolean) => {
      pinned = on;
      section.setAttribute("data-pin", on ? "true" : "false");
      if (!on) track.style.removeProperty("--stage-h");
    };

    /** "placed": the scraps carry a start that touches no other. "off": they stay organised. Absent while it is being worked out. */
    const markScatter = (state: "placed" | "off" | null) => {
      if (state) section.setAttribute("data-scatter", state);
      else section.removeAttribute("data-scatter");
    };

    /** Where each scrap rests, and from where it starts. Measured at rest, so it is right at any width. */
    const measure = (done: () => void) => {
      searchToken += 1;
      window.clearTimeout(searchTimer);
      markScatter(null);
      vertical = phone.matches;
      header = Number.parseFloat(getComputedStyle(section).getPropertyValue("--header-h")) || 64;
      // Pinned only on a screen where the whole stage fits under the header, with its own compact spacing.
      if (vertical) {
        pin(false);
      } else {
        pin(true);
        const stageH = stage.offsetHeight;
        if (stageH + header + 8 > window.innerHeight) pin(false);
        else track.style.setProperty("--stage-h", `${stageH}px`);
      }
      for (const s of scraps) {
        s.el.style.setProperty("--t", "1");
        s.el.style.setProperty("--dx", "0px");
        s.el.style.setProperty("--dy", "0px");
      }
      stickTop = pinned ? Number.parseFloat(getComputedStyle(stage).top) || header : 0;
      const survey = root.getBoundingClientRect();
      const route = routeEl.getBoundingClientRect();
      surveyH = survey.height;
      if (vertical) {
        // A phone does not scatter: each scrap starts a little loose and squares up as its own step reaches the middle of the window.
        for (const s of scraps) {
          s.el.style.setProperty("--dx", `${s.mx}px`);
          s.el.style.setProperty("--dy", "0px");
          s.el.style.setProperty("--rot", `${s.mr}deg`);
        }
        markScatter("off");
        last = -1;
        ready = true;
        done();
      } else {
        for (const s of scraps) {
          const rect = s.el.getBoundingClientRect();
          s.w = rect.width;
          s.h = rect.height;
          s.rx = rect.left;
          s.ry = rect.top;
        }
        // The field is everything between the top of the drawing and the route: empty of text by construction.
        const pad = 12;
        const field = { x: survey.left + pad, y: survey.top + pad, w: survey.width - 2 * pad, h: route.top - survey.top - 2 * pad - 8 };
        // The search is the costly part. When a later measure finds the same sizes (fonts arriving after the first one, a
        // resize that changed nothing), the starts it chose are still right.
        const signature = [field.x, field.y, field.w, field.h, ...scraps.flatMap((s) => [s.w, s.h, s.rx, s.ry])].map((v) => Math.round(v * 2)).join(",");
        const place = (found: boolean) => {
          for (const s of scraps) {
            // No start that keeps every piece clear: the scraps stay where the page served them.
            s.el.style.setProperty("--dx", found ? `${(s.sx - s.rx).toFixed(1)}px` : "0px");
            s.el.style.setProperty("--dy", found ? `${(s.sy - s.ry).toFixed(1)}px` : "0px");
            s.el.style.setProperty("--rot", found ? `${s.r}deg` : "0deg");
          }
          markScatter(found ? "placed" : "off");
          stations.forEach((st, i) => {
            const dot = st.querySelector<HTMLElement>("[data-dot]")?.getBoundingClientRect();
            if (dot && route.width > 0) frac[i] = clamp((dot.left + dot.width / 2 - route.left) / route.width);
          });
          last = -1;
          ready = true;
          done();
        };
        if (signature === scatterSignature) {
          place(scatterFound);
        } else {
          // Worked out in slices of a few milliseconds, so nothing is blocked while it runs. Until it ends the scraps stay
          // where the page served them, organised.
          ready = false;
          const token = searchToken;
          const job = scatter(scraps, field);
          const work = () => {
            if (cancelled || token !== searchToken) return;
            const step = job.next();
            if (step.done) {
              scatterSignature = signature;
              scatterFound = step.value;
              place(step.value);
            } else {
              searchTimer = window.setTimeout(work, 0);
            }
          };
          work();
        }
      }
    };

    const routeAt = (p: number) => {
      const xs = [0, ...KNOT, 0.96];
      const ys = [0, ...frac, 1];
      for (let i = 1; i < xs.length; i++) {
        const x1 = xs[i] as number;
        const x0 = xs[i - 1] as number;
        if (p <= x1) return (ys[i - 1] as number) + ((ys[i] as number) - (ys[i - 1] as number)) * clamp((p - x0) / (x1 - x0));
      }
      return 1;
    };

    const setStation = (i: number, on: boolean) => {
      const st = stations[i];
      if (!st) return;
      if (on) st.removeAttribute("data-off");
      else st.setAttribute("data-off", "");
    };

    /** Wide layout: one progress value for the whole drawing. */
    const applyWide = (p: number) => {
      if (Math.abs(p - last) < 0.0005) return;
      last = p;
      root.style.setProperty("--route", routeAt(p).toFixed(4));
      stations.forEach((_, i) => setStation(i, p >= (KNOT[i] as number) - 0.001));
      for (const s of scraps) s.el.style.setProperty("--t", arrival(s, p).toFixed(4));
      section.setAttribute("data-done", p >= 0.98 ? "true" : "false");
    };

    /** How far the drawing has got: along the pinned stretch, or as the whole drawing comes up the window. */
    const wideProgress = () => {
      const vh = window.innerHeight;
      if (pinned) {
        const box = track.getBoundingClientRect();
        const run = Math.max(1, box.height - stage.offsetHeight);
        const p = clamp((stickTop - box.top) / run);
        return clamp((p - HOLD_START) / (1 - HOLD_START - HOLD_END));
      }
      const top = root.getBoundingClientRect().top;
      // Start only once the whole drawing is on screen, and finish before it reaches the header.
      const from = vh - surveyH - 24;
      const to = Math.max(header + 8, from - vh * 0.4);
      if (from - to < 160) return clamp((vh * 0.5 - top) / (vh * 0.5));
      return clamp((from - top) / (from - to));
    };

    /**
     * Phone layout: each step goes from loose to squared up as it travels up the window, and its stop on the route fills in
     * as it passes the line. The scraps are at their loosest while their step is still low on the screen, and square once it
     * is in the middle: where a visitor is reading, so the movement is seen.
     */
    const applyTall = () => {
      const vh = window.innerHeight;
      const line = vh * 0.7;
      const route = routeEl.getBoundingClientRect();
      root.style.setProperty("--route", clamp((line - route.top) / Math.max(1, route.height)).toFixed(4));
      let all = true;
      stations.forEach((st, i) => {
        const top = st.getBoundingClientRect().top;
        const on = top < line;
        setStation(i, on);
        if (!on) all = false;
        const t = ease(clamp((vh * 0.85 - top) / (vh * 0.3)));
        for (const s of scraps) if (s.station === i) s.el.style.setProperty("--t", t.toFixed(4));
      });
      const lastStation = stations[stations.length - 1]?.getBoundingClientRect();
      section.setAttribute("data-done", all && lastStation && lastStation.bottom < vh * 0.95 ? "true" : "false");
    };

    const update = () => {
      if (!ready) return;
      if (vertical) applyTall();
      else applyWide(wideProgress());
    };

    /** Off screen: below the window the drawing waits, scattered; above it, it stays drawn. */
    const rest = () => {
      if (!ready) return;
      if (vertical) {
        applyTall();
        return;
      }
      const below = (pinned ? track : root).getBoundingClientRect().top > window.innerHeight / 2;
      applyWide(below ? 0 : 1);
    };

    const onScroll = () => {
      if (scrolling) return;
      scrolling = true;
      scrollFrame = requestAnimationFrame(() => {
        scrolling = false;
        if (active && !cancelled) update();
      });
    };

    /** The scroll listener exists only while the section is on screen. */
    const listen = (on: boolean) => {
      if (on === listening) return;
      listening = on;
      if (on) window.addEventListener("scroll", onScroll, { passive: true });
      else window.removeEventListener("scroll", onScroll);
    };

    const io = new IntersectionObserver(
      (entries) => {
        const latest = entries[entries.length - 1];
        if (!latest || cancelled) return;
        active = latest.isIntersecting;
        listen(active);
        if (active) update();
        else rest();
      },
      { rootMargin: "0px", threshold: 0 },
    );

    const settle = () => {
      if (active) update();
      else rest();
    };
    /** Measuring is asked for once a frame at most, however many resizes or font loads ask for it. */
    const remeasure = () => {
      cancelAnimationFrame(measureFrame);
      measureFrame = requestAnimationFrame(() => {
        if (cancelled) return;
        measure(settle);
      });
    };

    // A phone's address bar showing and hiding resizes the window a little: that is not a new layout.
    const onResize = () => {
      if (Math.abs(window.innerWidth - sizeW) < 1 && Math.abs(window.innerHeight - sizeH) < 120) return;
      sizeW = window.innerWidth;
      sizeH = window.innerHeight;
      remeasure();
    };

    // The first measure waits for the browser to be idle: the section is below the first screen, and the page should be
    // usable before this runs. Safari has no idle callback, so it falls back to a short timer.
    const start = () => {
      if (cancelled) return;
      started = true;
      measure(settle);
      io.observe(section);
    };
    const idle = window.requestIdleCallback as undefined | ((cb: () => void, options?: { timeout: number }) => number);
    idleIsCallback = Boolean(idle);
    idleHandle = idle ? idle.call(window, start, { timeout: 1500 }) : window.setTimeout(start, 200);
    window.addEventListener("resize", onResize);
    phone.addEventListener("change", remeasure);
    // Fonts arriving after the first measure change the sizes, so it is measured again then. Before the first measure has
    // run there is nothing to correct: that measure will see the fonts as they are.
    void document.fonts?.ready.then(() => {
      if (!cancelled && started) remeasure();
    });

    return () => {
      cancelled = true;
      searchToken += 1;
      window.clearTimeout(searchTimer);
      // The two kinds of handle are separate numbering: cancel with the call that made it.
      if (idleIsCallback) window.cancelIdleCallback(idleHandle);
      else window.clearTimeout(idleHandle);
      cancelAnimationFrame(scrollFrame);
      cancelAnimationFrame(measureFrame);
      io.disconnect();
      listen(false);
      window.removeEventListener("resize", onResize);
      phone.removeEventListener("change", remeasure);
      // Leave the markup as it was served: organised, and not pinned.
      for (const s of scraps) for (const prop of ["--t", "--dx", "--dy", "--rot"]) s.el.style.removeProperty(prop);
      root.style.removeProperty("--route");
      track.style.removeProperty("--stage-h");
      for (const st of stations) st.removeAttribute("data-off");
      section.removeAttribute("data-done");
      section.removeAttribute("data-pin");
      section.removeAttribute("data-scatter");
    };
  }, [rootId]);

  return null;
}
