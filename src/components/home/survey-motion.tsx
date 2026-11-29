"use client";

import { useEffect } from "react";

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** How far through its scroll the route has reached each of the five steps (wide layout). */
const KNOT = [0.25, 0.4, 0.55, 0.7, 0.85];

interface Scrap {
  el: HTMLElement;
  station: number;
  index: number;
  fx: number;
  fy: number;
  r: number;
  mx: number;
  mr: number;
}

/**
 * Drives the problem section from the scroll position. It renders nothing: the section is complete markup, in its final
 * state. Here, once the page has hydrated and only if the visitor has not asked for reduced motion, the scraps are moved
 * out to a scattered start and drawn back onto the route as the section scrolls into view.
 *
 * Work is done only while the section is on screen (an IntersectionObserver switches the scroll listener on and off) and
 * at most once a frame. Nothing is pinned: the page scrolls at its normal pace.
 */
export function SurveyMotion({ rootId }: { rootId: string }) {
  useEffect(() => {
    const root = document.getElementById(rootId);
    const section = root?.closest("section");
    if (!root || !section) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const routeEl = root.querySelector<HTMLElement>("[data-route]");
    const stations = Array.from(root.querySelectorAll<HTMLElement>("[data-station]"));
    if (!routeEl || stations.length === 0) return;

    const scraps: Scrap[] = Array.from(root.querySelectorAll<HTMLElement>("[data-find]")).map((el, index) => {
      const owner = el.closest<HTMLElement>("[data-station]");
      return {
        el,
        index,
        station: Number(owner?.dataset.station ?? 0),
        fx: Number(el.dataset.fx),
        fy: Number(el.dataset.fy),
        r: Number(el.dataset.r),
        mx: Number(el.dataset.mx),
        mr: Number(el.dataset.mr),
      };
    });
    const indexInStation = new Map<Scrap, number>();
    const seen: Record<number, number> = {};
    for (const s of scraps) {
      indexInStation.set(s, seen[s.station] ?? 0);
      seen[s.station] = (seen[s.station] ?? 0) + 1;
    }

    const phone = window.matchMedia("(max-width: 719px)");
    const frac = [0.1, 0.3, 0.5, 0.7, 0.9];
    let vertical = phone.matches;
    let active = false;
    let last = -1;
    let ticking = false;

    /** Where each scrap rests, and from where it starts. Measured at rest, so it is right at any width. */
    const measure = () => {
      vertical = phone.matches;
      for (const s of scraps) {
        s.el.style.setProperty("--t", "1");
        s.el.style.setProperty("--dx", "0px");
        s.el.style.setProperty("--dy", "0px");
      }
      const survey = root.getBoundingClientRect();
      const route = routeEl.getBoundingClientRect();
      if (vertical) {
        for (const s of scraps) {
          s.el.style.setProperty("--dx", `${s.mx}px`);
          s.el.style.setProperty("--dy", "0px");
          s.el.style.setProperty("--rot", `${s.mr}deg`);
        }
      } else {
        // The field is everything between the top of the drawing and the route: empty of text by construction.
        const pad = 12;
        const field = { left: survey.left + pad, top: survey.top + pad, width: survey.width - 2 * pad, height: route.top - survey.top - 2 * pad - 8 };
        for (const s of scraps) {
          const rect = s.el.getBoundingClientRect();
          const sx = field.left + s.fx * Math.max(0, field.width - rect.width);
          const sy = field.top + s.fy * Math.max(0, field.height - rect.height);
          s.el.style.setProperty("--dx", `${(sx - rect.left).toFixed(1)}px`);
          s.el.style.setProperty("--dy", `${(sy - rect.top).toFixed(1)}px`);
          s.el.style.setProperty("--rot", `${s.r}deg`);
        }
        stations.forEach((st, i) => {
          const dot = st.querySelector<HTMLElement>("[data-dot]")?.getBoundingClientRect();
          if (dot && route.width > 0) frac[i] = clamp((dot.left + dot.width / 2 - route.left) / route.width);
        });
      }
      last = -1;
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

    /** Wide layout: one progress value for the whole drawing, from how far the drawing has come up the window. */
    const applyWide = (p: number) => {
      if (Math.abs(p - last) < 0.0005) return;
      last = p;
      root.style.setProperty("--route", routeAt(p).toFixed(4));
      stations.forEach((_, i) => setStation(i, p >= (KNOT[i] as number) - 0.001));
      for (const s of scraps) {
        const k = indexInStation.get(s) ?? 0;
        const begin = (KNOT[s.station] as number) - 0.23 + k * 0.045;
        s.el.style.setProperty("--t", ease(clamp((p - begin) / 0.25)).toFixed(4));
      }
      section.setAttribute("data-done", p >= 0.98 ? "true" : "false");
    };

    /** Phone layout: each step and its scraps arrive as that part of the list scrolls up the window. */
    const applyTall = () => {
      const vh = window.innerHeight;
      const line = vh * 0.72;
      const route = routeEl.getBoundingClientRect();
      root.style.setProperty("--route", clamp((line - route.top) / Math.max(1, route.height)).toFixed(4));
      let all = true;
      stations.forEach((st, i) => {
        const top = st.getBoundingClientRect().top;
        const on = top < line;
        setStation(i, on);
        if (!on) all = false;
        const t = ease(clamp((vh * 0.98 - top) / (vh * 0.3)));
        for (const s of scraps) if (s.station === i) s.el.style.setProperty("--t", t.toFixed(4));
      });
      const lastStation = stations[stations.length - 1]?.getBoundingClientRect();
      section.setAttribute("data-done", all && lastStation && lastStation.bottom < vh * 0.95 ? "true" : "false");
    };

    const update = () => {
      const vh = window.innerHeight;
      if (vertical) {
        applyTall();
        return;
      }
      const top = root.getBoundingClientRect().top;
      applyWide(clamp((vh * 0.95 - top) / (vh * 0.45)));
    };

    /** Off screen: below the window the drawing waits, scattered; above it, it stays drawn. */
    const rest = () => {
      const below = root.getBoundingClientRect().top > window.innerHeight / 2;
      if (vertical) {
        applyTall();
        return;
      }
      applyWide(below ? 0 : 1);
    };

    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        if (active) update();
      });
    };

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          active = entry.isIntersecting;
          if (active) update();
          else rest();
        }
      },
      { rootMargin: "0px", threshold: 0 },
    );

    const remeasure = () => {
      measure();
      if (active) update();
      else rest();
    };

    const fonts = document.fonts?.ready;
    measure();
    rest();
    io.observe(root);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", remeasure);
    phone.addEventListener("change", remeasure);
    fonts?.then(remeasure);

    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", remeasure);
      phone.removeEventListener("change", remeasure);
      // Leave the markup as it was served: organised.
      for (const s of scraps) for (const prop of ["--t", "--dx", "--dy", "--rot"]) s.el.style.removeProperty(prop);
      root.style.removeProperty("--route");
      for (const st of stations) st.removeAttribute("data-off");
      section.removeAttribute("data-done");
    };
  }, [rootId]);

  return null;
}
