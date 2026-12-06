import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  TRANSLATIONS,
  type Locale,
  type StylePreset,
  type ThemeMode,
  type Translations,
} from '../i18n/translations';
import type { WidthMode } from '../types/document';
import { readStorageWithMigration, STORAGE_KEYS } from '../utils/storageMigration';

const THEME_STORAGE_KEY = STORAGE_KEYS.theme.key;
const LOCALE_STORAGE_KEY = STORAGE_KEYS.locale.key;
const STYLE_STORAGE_KEY = STORAGE_KEYS.style.key;
const WIDTH_STORAGE_KEY = 'vela_width_mode';
const LEGACY_THEME_STORAGE_KEY = STORAGE_KEYS.theme.legacyKey;
const LEGACY_LOCALE_STORAGE_KEY = STORAGE_KEYS.locale.legacyKey;
const LEGACY_STYLE_STORAGE_KEY = STORAGE_KEYS.style.legacyKey;

export const DEFAULT_STYLE_PRESET: StylePreset = 'studio';

export type ThemeTransitionEvent =
  | {
      readonly clientX?: number;
      readonly clientY?: number;
      readonly currentTarget?: EventTarget | null;
    }
  | undefined;

interface ViewTransitionLike {
  readonly ready: Promise<void>;
  readonly finished: Promise<void>;
}

type DocumentWithViewTransition = Document & {
  startViewTransition?: (updateCallback: () => void | Promise<void>) => ViewTransitionLike;
};

export function normalizeStylePreset(raw: string | null | undefined): StylePreset {
  if (raw === 'precision') return 'studio';
  if (raw === 'nordic') return 'paper';
  // One-time migration: swiss style was removed in v6, existing preferences
  // move to studio (same accent family, closest visual match).
  if (raw === 'swiss') return 'studio';
  if (raw === 'studio' || raw === 'paper' || raw === 'mono' || raw === 'terminal' || raw === 'christmas') {
    return raw;
  }
  return DEFAULT_STYLE_PRESET;
}

export function getDefaultFontSizeForStyle(style: StylePreset): number {
  if (style === 'studio') return 15.5;
  if (style === 'paper') return 16;
  return 15;
}

function suppressTransitionsForOneFrame(): void {
  const root = document.documentElement;
  root.classList.add('theme-switching');
  // Force style flush so transition suppression applies immediately
  void window.getComputedStyle(root).backgroundColor;
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      root.classList.remove('theme-switching');
    });
  });
}

/* Snow-fall theme switch (Christmas style only). 16 flakes fall over the
   viewport; the theme cross-fades underneath via a default View Transition at
   t=1200ms while the snow still covers the screen, the overlay starts fading
   at t=2400ms and is removed at t=3000ms (total ~3.0s).

   Refinements (2026-12-04): 1) near-uniform front speed — multi-stop
   keyframes give ±7% micro-variation instead of the stall-then-sprint gust
   profile; 2) wavy front — an inline SVG
   <mask> with a 2-3 crest wavy edge (feGaussianBlur 96) replaces the 240px
   linear feather on ::view-transition-new(root); 3) a white mist trail rides
   the front (dark->light only) — pure overlay DOM, the VT mask is untouched
   by it. The top-edge snow drift (R1) was removed in R2.1: live A/B showed
   its 14px white silhouette read as a plain white strip at the very top on
   both directions, which the master rejected. */
let snowOverlayActive = false;

interface SnowOverlayParts {
  // Trail is created only for dark->light switches (prev === 'dark'): the
  // white mist band over the freshly revealed dark surface on light->dark
  // reads as a gray veil, so there the flakes + wavy front carry the feel.
  readonly trail: HTMLDivElement | null;
  readonly wavePath: SVGPathElement | null;
}

/** Builds the wavy-front SVG <mask> (refine direction 2). The white area ends
    in a 2-3 crest wave (random phase, 40-60px height) starting just above the
    top edge; feGaussianBlur(96) feathers it in place of the old 240px linear
    band. The path is translated with the same gust keyframes as the trail
    (attached in the christmas branch) so the front stays in lockstep. */
function spawnWaveMaskSvg(): SVGPathElement | null {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const crestCount = 2 + (Math.random() < 0.5 ? 1 : 0); // 2-3 crests
  const segCount = crestCount * 2; // crest/trough alternation across the width
  const crestStart = Math.random() < 0.5; // random phase: crest or trough first

  // Anchors alternate crest / trough; each crest is jittered independently so
  // the front looks organic. The whole edge sits ~290-360px above the top
  // edge so the blurred (σ=96) front's 2σ tail stays off-screen at t=0.
  const anchors: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= segCount; i++) {
    const isCrest = (i % 2 === 0) === crestStart;
    const x = (i / segCount) * w;
    const crestY = -300 + Math.random() * 10; // -300..-290, blur tail (2σ≈192px) stays off-screen at t=0
    const y = isCrest ? crestY : crestY - 40 - Math.random() * 20; // 40-60px 波高
    anchors.push({ x, y });
  }

  // Cubic chain with horizontal tangents at every anchor = smooth wave.
  // The white area's top edge sits at -2600 (designer-approved v3 fix): deep
  // enough that even at the gust end (endY = viewH+560) it stays far above the
  // mask region top (-400), so the reveal is cumulative — the new color stays
  // put above the front instead of the whole screen behaving like a sliding
  // 300px window (which reverted the top to the old theme from ~1630ms on).
  // The taller bbox also makes the -40%/180% filter region give >=3σ vertical
  // padding for σ=96, removing the blur-tail hard clip at bbox+124px.
  const dx = (w / segCount) * 0.45;
  let d = `M 0 -2600 L 0 ${anchors[0].y.toFixed(1)}`;
  for (let i = 1; i < anchors.length; i++) {
    const a = anchors[i - 1];
    const b = anchors[i];
    d += ` C ${(a.x + dx).toFixed(1)} ${a.y.toFixed(1)}, ${(b.x - dx).toFixed(
      1
    )} ${b.y.toFixed(1)}, ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
  }
  d += ` L ${w} -2600 Z`;

  const svg = window.document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'vela-snow-wave-svg');
  svg.setAttribute('aria-hidden', 'true');

  const defs = window.document.createElementNS('http://www.w3.org/2000/svg', 'defs');
  const filter = window.document.createElementNS('http://www.w3.org/2000/svg', 'filter');
  filter.setAttribute('id', 'vela-snow-wave-blur');
  filter.setAttribute('x', '-40%');
  filter.setAttribute('y', '-40%');
  filter.setAttribute('width', '180%');
  filter.setAttribute('height', '180%');
  const blur = window.document.createElementNS('http://www.w3.org/2000/svg', 'feGaussianBlur');
  // R2: σ reduced 130 -> 96. CDP trace during a live switch showed Paint/
  // RasterTask events at a steady ~2 per frame across the whole 2200ms sweep —
  // the blurred mask IS re-rasterized every frame under pure translation, so
  // the σ130 full-screen blur is a standing per-frame cost. 96 narrows the
  // gradient band to ≈290-300px (still far wider than the original 160px) in
  // exchange for cheaper per-frame rasterization.
  blur.setAttribute('stdDeviation', '96');
  filter.appendChild(blur);

  const mask = window.document.createElementNS('http://www.w3.org/2000/svg', 'mask');
  mask.setAttribute('id', 'vela-snow-wave');
  mask.setAttribute('maskUnits', 'userSpaceOnUse');
  mask.setAttribute('x', '-200');
  mask.setAttribute('y', '-400');
  mask.setAttribute('width', `${w + 400}`);
  mask.setAttribute('height', `${h + 800}`);

  const path = window.document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('class', 'vela-snow-wave-path');
  path.setAttribute('fill', '#fff');
  path.setAttribute('filter', 'url(#vela-snow-wave-blur)');
  path.setAttribute('d', d);

  mask.appendChild(path);
  defs.appendChild(filter);
  defs.appendChild(mask);
  svg.appendChild(defs);
  window.document.body.appendChild(svg);
  return path;
}

function spawnSnowOverlay(prev: ThemeMode): SnowOverlayParts {
  const overlay = window.document.createElement('div');
  overlay.className = 'vela-snow-overlay';

  // Particle style is directional (2026-12-04 master correction: "兩個相反了" —
  // the 0acda0b direction was inverted, swapped back):
  // - dark->light (prev === 'dark'): candy-cane SVG particles — 16 falling
  //   particles with identical --dur/--sway/--delay/--opacity and the same CSS
  //   keyframes; each cane is a J-hook SVG stroked in three layers along one
  //   path: 1) a warm-gray outline underlay so the white body stays readable
  //   on the cream light theme it lands on, 2) a white base stroke, 3) red
  //   stripes via stroke-dasharray (butt caps = clean candy bands). A per-cane
  //   random tilt and random stripe phase keep the swarm from looking stamped.
  //   Stripe red stays #C93A40: the front reveals the light theme from the
  //   top, so the canes spend most of the fall over the cream surface, where
  //   the brighter red reads best; the darker #B3282D would go muddy over the
  //   still-dark lower half early in the sweep.
  // - light->dark (prev === 'light'): the original ❄ text glyph restored
  //   (pure white, 14-30px, no text-stroke — white reads directly on the
  //   freshly revealed dark surface).
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const isDarkToLight = prev === 'dark';
  const CANE_D =
    'M 5.5 31 L 5.5 12 C 5.5 5.8 9.2 3.4 12.2 3.4 C 15.2 3.4 17 5.4 17 8.2 L 17 10.5';
  const addCaneLayer = (
    svg: SVGSVGElement,
    stroke: string,
    width: number,
    dash?: [number, number],
    dashOffset?: number
  ): void => {
    const p = window.document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', CANE_D);
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', stroke);
    p.setAttribute('stroke-width', String(width));
    if (dash) {
      // Butt caps (the SVG default) keep the stripe bands crisp; the round
      // caps of the outline/white layers below still round the cane's ends.
      p.setAttribute('stroke-dasharray', `${dash[0]} ${dash[1]}`);
      p.setAttribute('stroke-dashoffset', String(dashOffset ?? 0));
    } else {
      p.setAttribute('stroke-linecap', 'round');
    }
    svg.appendChild(p);
  };
  for (let i = 0; i < 16; i++) {
    const flake = window.document.createElement('span');
    flake.className = 'vela-snowflake';
    flake.style.left = `${(i / 16) * 100 + Math.random() * 4}vw`;
    flake.style.setProperty('--opacity', (0.65 + Math.random() * 0.35).toFixed(2));
    flake.style.setProperty('--dur', `${Math.round(1400 + Math.random() * 600)}ms`);
    flake.style.setProperty('--sway', `${Math.round(1800 + Math.random() * 800)}ms`);
    flake.style.setProperty('--delay', `${Math.round(Math.random() * 400)}ms`);

    const glyph = window.document.createElement('span');
    if (isDarkToLight) {
      // Candy-cane SVG particle. 16-30px tall so the J-hook stays
      // recognizable at the smallest size too.
      const caneH = 16 + Math.random() * 14;
      const cane = window.document.createElementNS(SVG_NS, 'svg');
      cane.setAttribute('viewBox', '0 0 20 34');
      cane.setAttribute('width', Math.max(9, Math.round(caneH * (20 / 34))).toString());
      cane.setAttribute('height', Math.round(caneH).toString());
      cane.setAttribute('aria-hidden', 'true');
      cane.classList.add('vela-candycane');
      cane.style.transform = `rotate(${Math.round(Math.random() * 44 - 22)}deg)`;
      // 1) outline underlay (light-bg contrast fix) — warm gray, same tone as
      //    the old ❄ text-stroke rule.
      addCaneLayer(cane, 'rgba(74, 68, 56, 0.9)', 9.4);
      // 2) white candy body
      addCaneLayer(cane, '#FFFFFF', 7.2);
      // 3) red spiral stripes: dash segments along the hook path read as the
      //    wound stripe bands; random phase per cane.
      addCaneLayer(cane, '#C93A40', 7.2, [4.4, 4.4], Math.random() * 8.8);
      glyph.appendChild(cane);
    } else {
      // Original snowflake glyph: pure white ❄, random 14-30px, no
      // text-stroke — white reads directly on the newly darkened surface.
      glyph.textContent = '❄';
      glyph.style.color = '#FFFFFF';
      glyph.style.fontSize = `${Math.round(14 + Math.random() * 16)}px`;
    }
    flake.appendChild(glyph);
    overlay.appendChild(flake);
  }

  // Snow trail (refine direction 3a): a full-width white mist band with a
  // solid top edge and a feathered bottom that rides the moving front —
  // animated with the same WAAPI parameters as the front (attached in the
  // christmas branch below so all parts share the keyframes). Created only
  // when prev === 'dark' (dark->light switch): on light->dark the white
  // mist would sit on the freshly revealed dark surface as a gray veil.
  const trail =
    prev === 'dark' ? window.document.createElement('div') : null;
  if (trail) {
    trail.className = 'vela-snow-trail';
    overlay.appendChild(trail);
  }

  // Top snow drift (refine direction 3b) REMOVED in R2.1: its 14px white
  // silhouette pinned to the window top read as a plain white strip at the
  // very top on both switch directions (master feedback; live A/B attribution
  // in after-r2/notrail-diagnose*.png — hiding the drift removes the strip).
  // The snow feel at the top edge is carried by the flakes alone.

  // Wavy front mask (refine direction 2): lives directly on <body> (not in
  // the overlay) so the overlay's fade-out opacity can never dim the mask
  // while the View Transition is still presenting.
  const wavePath = spawnWaveMaskSvg();

  window.document.body.appendChild(overlay);

  window.setTimeout(() => {
    overlay.classList.add('vela-snow-fade');
  }, 2400);

  window.setTimeout(() => {
    overlay.remove();
    wavePath?.ownerSVGElement?.remove();
    snowOverlayActive = false;
  }, 3000);

  return { trail, wavePath };
}

function resolveRippleOrigin(event?: ThemeTransitionEvent): { x: number; y: number } {
  const fallbackX = Math.max(24, window.innerWidth - 64);
  const fallbackY = 22;

  if (!event) {
    return { x: fallbackX, y: fallbackY };
  }

  const hasPointerCoords =
    typeof event.clientX === 'number' &&
    typeof event.clientY === 'number' &&
    (event.clientX > 0 || event.clientY > 0);

  if (hasPointerCoords) {
    return { x: event.clientX as number, y: event.clientY as number };
  }

  if (event.currentTarget instanceof HTMLElement) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width > 0 || rect.height > 0) {
      return {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      };
    }
  }

  return { x: fallbackX, y: fallbackY };
}

function readInitialTheme(): ThemeMode {
  try {
    const saved = readStorageWithMigration(THEME_STORAGE_KEY, LEGACY_THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'dark';
}

function readInitialLocale(): Locale {
  try {
    const saved = readStorageWithMigration(LOCALE_STORAGE_KEY, LEGACY_LOCALE_STORAGE_KEY);
    if (saved === 'zh-TW' || saved === 'en') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'zh-TW';
}

function readInitialStyle(): StylePreset {
  try {
    const saved = readStorageWithMigration(STYLE_STORAGE_KEY, LEGACY_STYLE_STORAGE_KEY);
    return normalizeStylePreset(saved);
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_STYLE_PRESET;
}

function readInitialWidthMode(): WidthMode {
  try {
    const saved = window.localStorage.getItem(WIDTH_STORAGE_KEY);
    if (saved === 'standard' || saved === 'wide') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'standard';
}

export function usePreferences(): {
  theme: ThemeMode;
  setTheme: (next: ThemeMode, event?: ThemeTransitionEvent) => void;
  toggleTheme: (event?: ThemeTransitionEvent) => void;
  stylePreset: StylePreset;
  setStylePreset: (next: StylePreset) => void;
  widthMode: WidthMode;
  setWidthMode: (next: WidthMode) => void;
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: Translations;
} {
  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme);
  const [stylePreset, setStylePresetState] = useState<StylePreset>(readInitialStyle);
  const [widthMode, setWidthModeState] = useState<WidthMode>(readInitialWidthMode);
  const [locale, setLocaleState] = useState<Locale>(readInitialLocale);

  const themeRef = useRef<ThemeMode>(theme);
  themeRef.current = theme;

  const stylePresetRef = useRef<StylePreset>(stylePreset);
  stylePresetRef.current = stylePreset;

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-style', stylePreset);
    try {
      window.localStorage.setItem(STYLE_STORAGE_KEY, stylePreset);
    } catch {
      // Ignore storage errors
    }
  }, [stylePreset]);

  useEffect(() => {
    try {
      window.localStorage.setItem(WIDTH_STORAGE_KEY, widthMode);
    } catch {
      // Ignore storage errors
    }
  }, [widthMode]);

  useEffect(() => {
    document.documentElement.lang = locale === 'zh-TW' ? 'zh-Hant' : 'en';
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Ignore storage errors
    }
  }, [locale]);

  const applyThemeWithRipple = useCallback(
    (next: ThemeMode, event?: ThemeTransitionEvent) => {
      if (next === themeRef.current) return;

      const root = document.documentElement;
      const doc = document as DocumentWithViewTransition;
      const prefersReducedMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (prefersReducedMotion || typeof doc.startViewTransition !== 'function') {
        suppressTransitionsForOneFrame();
        setThemeState(next);
        return;
      }

      // Christmas style: snow-fall overlay with a progressive snow-front
      // reveal — same technique as the ripple, but a top-to-bottom feathered
      // wavy front (SVG mask, blurred edge) sweeps down in gust waves in sync
      // with the falling snow, trailed by a white mist band.
      // Requests while an overlay is live are ignored (mutex).
      if (stylePresetRef.current === 'christmas') {
        if (snowOverlayActive) return;
        snowOverlayActive = true;
        const parts = spawnSnowOverlay(themeRef.current); // t=0: snow and VT start together
        root.classList.add('vela-snow-swap');
        try {
          // t=0: the snow front pushes down from the top edge over 2200ms,
          // linear — the front tracks the flakes' linear fall so each screen
          // region changes color exactly as the snow passes it.
          const transition = doc.startViewTransition(() => {
            flushSync(() => setThemeState(next));
            if (next === 'dark') {
              root.classList.add('dark');
            } else {
              root.classList.remove('dark');
            }
          });
          let snowAnimation: Animation | null = null;

          transition.ready
            .then(() => {
              // VT keepalive: the captured pseudo-tree is torn down as soon as
              // no animation targets its pseudo-elements — with only the UA
              // default group animation left, transition.finished would fire
              // around 250-600ms and the progressive mask reveal would be cut
              // off mid-sweep (verified in R2: the screen jumped light->dark
              // at ~600ms without this). A visually inert opacity 1->1
              // animation on ::view-transition-new(root) holds the tree open
              // for the full 2200ms sweep. It replaces the retired
              // --vela-snow-y animation, whose real job was this keepalive —
              // motion is carried entirely by the path/trail transform
              // animations on real elements.
              // fill: 'forwards' holds the final state after 2200ms — without
              // it the animation would end and the mask could go fully
              // transparent for the frames between animation end and
              // pseudo-tree teardown (the same one-frame old-theme flash
              // fixed on the ripple).
              snowAnimation = root.animate(
                { opacity: [1, 1] },
                {
                  duration: 2200,
                  easing: 'linear',
                  fill: 'forwards',
                  pseudoElement: '::view-transition-new(root)',
                }
              );
              // Near-uniform front speed with slight micro-variation (R2):
              // the 6 keyframes cover endY fractions 0.185 / 0.20 / 0.195 /
              // 0.205 / 0.215 — adjacent segment speeds differ by ±7%, which
              // the eye cannot read as a stall, while the front avoids a
              // mechanical constant velocity. The old 3-wave gust profile
              // ([0, 0.3, 0.36, 0.68, 0.74] × viewH) alternated 614 px/s
              // surges with 123 px/s near-stops and a ~3× cruise final
              // segment (visible stall-then-sprint). The end value
              // innerHeight + 560px keeps the σ=96 feather tail
              // (2σ ≈ 192px below the front base) fully out of the viewport.
              // fill: 'forwards' holds the front off-screen after 2200ms —
              // without it the transform would snap back to 0px between
              // animation end and pseudo-tree teardown, making the mask
              // fully transparent (the same one-frame old-theme flash fixed
              // on the ripple).
              const viewH = window.innerHeight;
              const endY = viewH + 560;
              const gustY = [0, 0.185, 0.385, 0.58, 0.785].map((f) => Math.round(endY * f));
              // CSS transform: values must be transform functions — bare
              // lengths would be silently dropped from the keyframes.
              const frontKeys = [...gustY, endY].map((v) => `translateY(${v}px)`);
              // The 320px trail rides the front: translateY = front - 320px
              // puts the band's solid top edge inside the revealed area and
              // its feathered bottom exactly on the mask's transparent line.
              const trailKeys = [...gustY, endY].map((v) => `translateY(${v - 320}px)`);
              const common = { duration: 2200, easing: 'linear', fill: 'forwards' } as const;

              // Wavy front (refine direction 2): the SVG mask path gets the
              // same keyframes as the trail so the wavy edge moves in
              // lockstep with it.
              if (parts.wavePath) {
                parts.wavePath.animate({ transform: frontKeys }, common);
              }
              if (parts.trail) {
                parts.trail.animate({ transform: trailKeys }, common);
              }
            })
            .catch(() => {
              // Fallback silently if transition is skipped
            });
          transition.finished
            .catch(() => {
              // Ensure cleanup even when transition aborts
            })
            .finally(() => {
              root.classList.remove('vela-snow-swap');
              // Only the keepalive animation on the pseudo-element is
              // cancelled: its fill state would otherwise linger across
              // repeated toggles (the captured pseudo-tree is gone at this
              // point). The wave path and trail animations must NOT be
              // cancelled — their fill: 'forwards' end state keeps the front
              // off-screen and the trail below the viewport until the
              // overlay (and its SVG) are removed at t=3000ms; cancelling
              // earlier would snap the trail back to the top edge
              // while the overlay is still fading out.
              snowAnimation?.cancel();
              snowAnimation = null;
            });
        } catch {
          root.classList.remove('vela-snow-swap');
          suppressTransitionsForOneFrame();
          setThemeState(next);
        }
        return;
      }

      // Terminal style: CRT power-off/on collapse instead of the circular ripple
      const isCrt = stylePresetRef.current === 'terminal';
      if (isCrt) {
        root.classList.add('theme-switching', 'vela-crt');
        void window.getComputedStyle(root).backgroundColor;
        try {
          const transition = doc.startViewTransition(() => {
            flushSync(() => setThemeState(next));
            if (next === 'dark') {
              root.classList.add('dark');
            } else {
              root.classList.remove('dark');
            }
          });
          transition.finished
            .catch(() => {
              // Ensure cleanup even when transition aborts
            })
            .finally(() => {
              root.classList.remove('vela-crt', 'theme-switching');
            });
        } catch {
          root.classList.remove('vela-crt', 'theme-switching');
          suppressTransitionsForOneFrame();
          setThemeState(next);
        }
        return;
      }

      const { x, y } = resolveRippleOrigin(event);
      const maxRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      // Write the circle origin before startViewTransition so the mask's
      // var(--vela-wipe-x/y) is already in place when transition.ready fires.
      root.style.setProperty('--vela-wipe-x', `${x}px`);
      root.style.setProperty('--vela-wipe-y', `${y}px`);

      root.classList.add('theme-switching');
      void window.getComputedStyle(root).backgroundColor;

      try {
        const transition = doc.startViewTransition(() => {
          flushSync(() => {
            setThemeState(next);
          });
          if (next === 'dark') {
            root.classList.add('dark');
          } else {
            root.classList.remove('dark');
          }
        });

        let wipeAnimation: Animation | null = null;

        transition.ready
          .then(() => {
            // Hard-edged circular mask reveal: radius ends at maxRadius + 2px
            // so the 1.5px anti-aliased rim fully exits the screen. Ease-out
            // makes the covered area grow steadily from the click moment.
            // fill: 'forwards' holds the final radius after the animation ends;
            // without it --vela-wipe-r would snap back to the 0px initial value,
            // making the mask fully transparent for the frames between animation
            // end and pseudo-tree teardown — a one-frame flash of the old theme.
            wipeAnimation = root.animate(
              { '--vela-wipe-r': ['0px', `${maxRadius + 2}px`] },
              {
                duration: 950,
                easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)',
                pseudoElement: '::view-transition-new(root)',
                fill: 'forwards',
              }
            );
          })
          .catch(() => {
            // Fallback silently if transition is skipped
          });

        transition.finished
          .catch(() => {
            // Ensure cleanup even when transition aborts
          })
          .finally(() => {
            root.classList.remove('theme-switching');
            // The captured pseudo-tree is gone at this point; drop the retained
            // fill state so nothing lingers across repeated toggles.
            wipeAnimation?.cancel();
            wipeAnimation = null;
          });
      } catch {
        root.classList.remove('theme-switching');
        suppressTransitionsForOneFrame();
        setThemeState(next);
      }
    },
    []
  );

  const setTheme = useCallback(
    (next: ThemeMode, event?: ThemeTransitionEvent) => {
      applyThemeWithRipple(next, event);
    },
    [applyThemeWithRipple]
  );

  const toggleTheme = useCallback(
    (event?: ThemeTransitionEvent) => {
      const next: ThemeMode = themeRef.current === 'dark' ? 'light' : 'dark';
      applyThemeWithRipple(next, event);
    },
    [applyThemeWithRipple]
  );

  const setStylePreset = useCallback((next: StylePreset) => {
    suppressTransitionsForOneFrame();
    setStylePresetState(next);
  }, []);

  const setWidthMode = useCallback((next: WidthMode) => {
    setWidthModeState(next);
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
  }, []);

  return {
    theme,
    setTheme,
    toggleTheme,
    stylePreset,
    setStylePreset,
    widthMode,
    setWidthMode,
    locale,
    setLocale,
    t: TRANSLATIONS[locale],
  };
}
