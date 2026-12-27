/**
 * Similarity primitives used by the scoring engine. All return values in 0..1
 * unless stated otherwise. Pure functions, no DOM.
 */
import { STYLES } from './style-map.js';

export const clamp01 = (x) => Math.max(0, Math.min(1, x));

/** Euclidean norm. */
export function norm(v) {
  let s = 0;
  for (const x of v) s += x * x;
  return Math.sqrt(s);
}

/**
 * Cosine similarity in -1..1. Returns 0 when either vector is all zeros.
 */
export function cosine(a, b) {
  const na = norm(a);
  const nb = norm(b);
  if (!na || !nb) return 0;
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * (b[i] ?? 0);
  return dot / (na * nb);
}

/**
 * Asymmetric penalty score in 0..1: steep when gameVal exceeds playerPref,
 * gentle when gameVal is below playerPref.
 */
export function asymmetricScore(gameVal, playerPref, maxScale, overPenalty = 2.5, underPenalty = 0.7) {
  const diff = gameVal - playerPref;
  if (diff === 0) return 1.0;
  const scale = Math.max(maxScale || 1, 1e-9);
  const dist = diff > 0
    ? (diff / scale) * overPenalty
    : (Math.abs(diff) / scale) * underPenalty;
  return Math.max(0, 1 - Math.pow(dist, 1.5));
}

/**
 * Soft positive play-style match in 0..1.
 * Accepts:
 *  - string[] of selected style IDs (e.g. ['coop', 'euro'])
 *  - number[] of selected style indices (e.g. [0, 1])
 *  - number[7] preference vector (-1..1 per style; > 0 treated as selected)
 * Returns 0.5 when 0 positive styles are selected.
 * Rewards hitting 1+ selected styles (0.75 * best + 0.25 * avg) without penalizing extra tags.
 */
export function softStyleMatch(prefOrSelected, gameStyles = []) {
  if (!Array.isArray(prefOrSelected) || prefOrSelected.length === 0) return 0.5;

  let selectedIndices = [];
  let dislikedIndices = [];

  const isPrefVector =
    prefOrSelected.length === STYLES.length &&
    prefOrSelected.every((v) => typeof v === 'number' && v >= -1 && v <= 1);

  if (isPrefVector) {
    for (let i = 0; i < prefOrSelected.length; i++) {
      if (prefOrSelected[i] > 0) selectedIndices.push(i);
      else if (prefOrSelected[i] < 0) dislikedIndices.push(i);
    }
  } else {
    const seen = new Set();
    for (const item of prefOrSelected) {
      let idx = -1;
      if (typeof item === 'string') {
        idx = STYLES.findIndex((s) => s.id === item);
      } else if (typeof item === 'number' && Number.isInteger(item)) {
        idx = item;
      }
      if (idx >= 0 && idx < STYLES.length && !seen.has(idx)) {
        seen.add(idx);
        selectedIndices.push(idx);
      }
    }
  }

  if (selectedIndices.length === 0) {
    if (dislikedIndices.length === 0) return 0.5;
    const maxNeg = Math.max(...dislikedIndices.map((i) => clamp01(gameStyles[i] || 0)));
    return clamp01(0.5 - 0.35 * maxNeg);
  }

  const hits = selectedIndices.map((i) => clamp01(gameStyles[i] || 0));
  const best = Math.max(...hits);
  const avg = hits.reduce((a, b) => a + b, 0) / hits.length;
  let score = clamp01(0.75 * best + 0.25 * avg);

  if (dislikedIndices.length > 0) {
    const maxNeg = Math.max(...dislikedIndices.map((i) => clamp01(gameStyles[i] || 0)));
    score = clamp01(score - 0.2 * maxNeg);
  }

  return score;
}

/**
 * Legacy style likeness (0..1) between a player's preference vector (-1..1 per style)
 * and a game's style profile (0..1 per style).
 */
export function styleLikeness(pref, gameStyles) {
  const np = norm(pref);
  const ng = norm(gameStyles);
  if (!np || !ng) return 0.5;
  const confidence = clamp01(ng / 0.6);
  const c = cosine(pref, gameStyles);
  return 0.5 + 0.5 * c * confidence;
}

/** Jaccard similarity of two collections (shared ÷ union). Empty vs empty → 0. */
export function jaccard(a, b) {
  const A = a instanceof Set ? a : new Set(a);
  const B = b instanceof Set ? b : new Set(b);
  if (!A.size && !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

/** 1 − |a − b| / range, clamped. */
export function closeness(a, b, range = 1) {
  return clamp01(1 - Math.abs(a - b) / range);
}

/**
 * Legacy play-time likeness.
 */
export function timeLikeness(minutes, winMin, winMax) {
  if (!minutes || minutes <= 0) return 0.6;
  if (minutes > winMax) {
    const ratio = minutes / winMax;
    return clamp01(1 - Math.log2(ratio) * 1.2);
  }
  if (minutes < winMin) {
    return 0.7 + 0.3 * (minutes / winMin);
  }
  return 1;
}

/** Typical play length of a game record ({t:[min,max]}). */
export function typicalMinutes(game) {
  const [a, b] = game.t || [0, 0];
  if (a && b) return (a + b) / 2;
  return a || b || 0;
}
