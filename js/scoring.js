/**
 * Scoring engine: similarity-based, deterministic (except the optional re-roll),
 * no AI and no user ratings.
 *
 * A "game" here is a resolved record:
 * { id, name, w, r, ra, p:[min,max], bp:number[], gp:number[], t:[min,max],
 *   m:number[], st:number[7], lu, in, mo, th:string[], plays?:number }
 */
import { STYLES } from './style-map.js';
import {
  TIME_OPTIONS, WEIGHT_OPTIONS, STYLE_RATINGS, LUCK_OPTIONS, INTERACTION_OPTIONS, byId,
} from './questions.js';
import {
  clamp01, closeness, jaccard, cosine, asymmetricScore, softStyleMatch, typicalMinutes,
} from './similarity.js';

/** Per-player likeness component weights (sum = 1.00). */
export const WEIGHTS = {
  weight: 0.25,
  time: 0.25,
  style: 0.18,
  interaction: 0.12,
  luck: 0.10,
  theme: 0.05,
  rating: 0.05,
};

/** How "most wanted game" likeness is built (used for flavour explanations). */
export const WANT_PARTS = {
  mode: 0.35,
  style: 0.25,
  weight: 0.15,
  interaction: 0.15,
  mechanics: 0.10,
};

/** Group-level combination settings. */
export const GROUP = {
  avg: 0.7,               // weight of the average likeness
  min: 0.3,               // weight of the least-happy player ("least misery")
  miseryThreshold: 0.40,  // players below this likeness contribute misery penalty
  miseryWeight: 0.15,     // penalty multiplier for sum(max(0, 0.40 - u))
  bestMult: 1.00,         // player count is a BGG "best" count
  goodMult: 0.94,         // player count is a BGG "recommended" count
  boxMult: 0.70,          // box-supported / not recommended for this player count
  tieWindow: 0.03,        // re-roll picks among games this close to the top
  topN: 10,
  happy: 0.6,             // likeness threshold counted as "happy"
  wantBoost: 0.30,        // per-player U(p, g) boost for their chosen game
  wantGroupBase: 0.12,    // group-level boost when 1+ players chose this game
  wantGroupShare: 0.15,   // additional group-level boost scaled by wantCount / n
};

// ---------------------------------------------------------------------------

/** Convert one player's raw answers into an "ideal game" description. */
export function buildIdeal(answers = {}) {
  const time = byId(TIME_OPTIONS, answers.time) || TIME_OPTIONS[1];
  const weight = byId(WEIGHT_OPTIONS, answers.weight) || WEIGHT_OPTIONS[2];
  const luck = answers.luck == null ? null : (byId(LUCK_OPTIONS, answers.luck)?.value ?? null);
  const inter = answers.interaction == null ? null : (byId(INTERACTION_OPTIONS, answers.interaction)?.value ?? null);

  let pref;
  if (Array.isArray(answers.styles)) {
    const picked = new Set(answers.styles);
    pref = STYLES.map((s) => (picked.has(s.id) ? 1 : 0));
  } else {
    pref = STYLES.map((s) => byId(STYLE_RATINGS, answers.styles?.[s.id])?.value ?? 0);
  }

  return {
    pref,
    weight: weight.value,
    win: time.win,
    luck,
    inter,
    themes: answers.themes || [],
    newGame: answers.newGame || 'yes',
    want: answers.want ?? null,
    veto: answers.veto ?? null,
  };
}

/** Normalized overall BGG rating (0..1), from the value stored at build time. */
export function ratingScore(game) {
  if (game.r > 0) return clamp01((game.r - 5.5) / 3);
  if (game.ra > 0) return clamp01((game.ra - 5.5) / 3) * 0.8 + 0.1; // raw avg is less trustworthy
  return 0.5;
}

/**
 * How much `game` resembles `anchor` (used for explanation flavour text).
 */
export function wantLikeness(game, anchor) {
  if (!anchor) return 0.5;
  if (String(game.id) === String(anchor.id)) return 1;
  const styleSim = (cosine(game.st || [], anchor.st || []) + 1) / 2;
  return (
    WANT_PARTS.mode * closeness(game.mo ?? 0, anchor.mo ?? 0, 1) +
    WANT_PARTS.style * styleSim +
    WANT_PARTS.weight * closeness(game.w || 2.5, anchor.w || 2.5, 3) +
    WANT_PARTS.interaction * closeness(game.in ?? 0.4, anchor.in ?? 0.4, 1) +
    WANT_PARTS.mechanics * jaccard(game.m || [], anchor.m || [])
  );
}

/**
 * One player's likeness U(p, g) in [0, 1] for one game.
 * @returns {{score:number, parts:Record<string,number>}}
 */
export function playerLikeness(game, ideal, anchor) {
  const gameWeight = game.w > 0 ? game.w : 2.5;
  const gameTime = typicalMinutes(game);
  const playerMaxTime = ideal.win[1];

  let timeSubscore;
  if (!gameTime || gameTime <= 0) {
    timeSubscore = 0.5;
  } else if (gameTime > playerMaxTime * 1.25) {
    timeSubscore = 0;
  } else {
    timeSubscore = asymmetricScore(gameTime, playerMaxTime, playerMaxTime, 2.5, 0.7);
  }

  const parts = {
    weight: asymmetricScore(gameWeight, ideal.weight, 4, 2.5, 0.7),
    time: timeSubscore,
    style: softStyleMatch(ideal.pref, game.st || []),
    interaction: ideal.inter == null ? 0.5 : closeness(game.in ?? 0.4, ideal.inter, 1),
    luck: ideal.luck == null ? 0.5 : closeness(game.lu ?? 0.4, ideal.luck, 1),
    theme: ideal.themes.length
      ? clamp01((game.th || []).filter((t) => ideal.themes.includes(t)).length / Math.min(ideal.themes.length, 2))
      : 0.5,
    rating: ratingScore(game),
  };

  let score = 0;
  for (const k of Object.keys(WEIGHTS)) score += WEIGHTS[k] * parts[k];

  // Willingness to Learn ("No new rules"):
  // If unplayed (plays === 0) OR weight > 2.2 -> multiply by 0.45.
  // When play count is unknown (undefined/null), check weight > 2.2 only.
  const isUnplayed = typeof game.plays === 'number' && game.plays === 0;
  if (ideal.newGame === 'known') {
    if (isUnplayed || (game.w || 0) > 2.2) score *= 0.45;
  } else if (ideal.newGame === 'easy' && isUnplayed && (game.w || 0) > 2.2) {
    score *= 0.85;
  }

  // "Most Want to Play" Anchor: +GROUP.wantBoost clamped at 1.0
  const isAnchor =
    (anchor && String(game.id) === String(anchor.id)) ||
    (ideal.want != null && String(game.id) === String(ideal.want));
  if (isAnchor) {
    score = clamp01(score + GROUP.wantBoost);
  }

  return { score: clamp01(score), parts };
}

/**
 * Group hard filter: exclude only games whose [MinPlayers, MaxPlayers] box range
 * does not include `n` players (0 = unbounded per BGG CSV data).
 * No group-level hard time cutoff.
 */
export function hardFilter(games, ideals, playerCount) {
  const n = playerCount ?? ideals.length;
  const kept = [];
  const excluded = [];
  for (const g of games) {
    const [pmin, pmax] = g.p || [0, 0];
    if ((pmin && n < pmin) || (pmax && n > pmax)) {
      excluded.push({ game: g, reason: 'players' });
      continue;
    }
    kept.push(g);
  }
  return {
    kept,
    excluded,
    eligible: kept,
    excludedCount: excluded.length,
    timeRelaxed: false,
  };
}

/**
 * Rank games for a group.
 * @param {object[]} games resolved game records (tonight's table)
 * @param {object[]} answersList one raw answers object per player
 * @param {{mechanicNames?:string[]}} [opts]
 */
export function rankGames(games, answersList, opts = {}) {
  const ideals = answersList.map(buildIdeal);
  const n = ideals.length;
  const byGameId = new Map(games.map((g) => [String(g.id), g]));
  const anchors = ideals.map((i) => (i.want != null ? byGameId.get(String(i.want)) || null : null));
  const vetoed = new Set(ideals.map((i) => i.veto).filter((v) => v != null).map(String));

  const { kept, excluded } = hardFilter(games, ideals, n);

  const scored = kept.map((game) => {
    const per = ideals.map((ideal, idx) => playerLikeness(game, ideal, anchors[idx]));
    const likeness = per.map((p) => p.score);
    const avg = likeness.reduce((a, b) => a + b, 0) / n;
    const min = Math.min(...likeness);
    const miseryPenalty = likeness.reduce((sum, u) => sum + Math.max(0, GROUP.miseryThreshold - u), 0);
    const wantCount = ideals.filter((i) => i.want != null && String(i.want) === String(game.id)).length;
    const wantGroupBonus = wantCount > 0 ? GROUP.wantGroupBase + GROUP.wantGroupShare * (wantCount / n) : 0;
    const baseGroupScore = Math.max(0, GROUP.avg * avg + GROUP.min * min - GROUP.miseryWeight * miseryPenalty);

    let playerFitMult = GROUP.boxMult;
    if ((game.bp || []).includes(n)) playerFitMult = GROUP.bestMult;
    else if ((game.gp || []).includes(n)) playerFitMult = GROUP.goodMult;

    const score = baseGroupScore * playerFitMult + wantGroupBonus;
    const happiness = likeness.filter((l) => l >= GROUP.happy).length / n;
    return {
      game,
      score,
      baseGroupScore,
      fit: baseGroupScore,
      avg,
      min,
      miseryPenalty,
      playerFitMult,
      happiness,
      per,
    };
  });

  scored.sort((a, b) => b.score - a.score || (b.game.r || 0) - (a.game.r || 0));

  const afterVeto = scored.filter((s) => !vetoed.has(String(s.game.id)));
  const vetoRemoved = scored.length - afterVeto.length;
  const top = afterVeto.slice(0, GROUP.topN);

  const ctx = { ideals, anchors, n, mechanicNames: opts.mechanicNames || [] };
  for (const entry of top) Object.assign(entry, explain(entry, ctx));

  return {
    top,
    vetoCount: vetoed.size,
    vetoRemoved,
    vetoedIds: [...vetoed],
    excluded,
    excludedCount: excluded.length,
    timeRelaxed: false,
    considered: kept.length,
  };
}

/**
 * Re-roll: randomly choose a new #1 among games within GROUP.tieWindow of the top score.
 * Returns a new array (does not mutate).
 */
export function reroll(top, rng = Math.random) {
  if (top.length < 2) return top.slice();
  const best = Math.max(...top.map((t) => t.score));
  const pool = top.filter((t) => best - t.score <= GROUP.tieWindow);
  if (pool.length < 2) return top.slice();
  const currentFirst = top[0];
  const others = pool.filter((t) => t !== currentFirst);
  const chosen = others[Math.floor(rng() * others.length)];
  return [chosen, ...top.filter((t) => t !== chosen)];
}

// ---------------------------------------------------------------------------
// Explanations — anonymous, group level only.

function explain(entry, ctx) {
  const { game, per, min } = entry;
  const { ideals, n } = ctx;
  const reasons = [];
  const warnings = [];

  // Style
  const st = game.st || [];
  let topIdx = -1;
  for (let i = 0; i < st.length; i++) if (st[i] >= 0.3 && (topIdx < 0 || st[i] > st[topIdx])) topIdx = i;
  if (topIdx >= 0) {
    const style = STYLES[topIdx];
    const fans = ideals.filter((i) => i.pref[topIdx] > 0).length;
    const haters = ideals.filter((i) => i.pref[topIdx] < 0).length;
    if (fans && fans >= Math.ceil(n / 2)) {
      reasons.push({ icon: style.emoji, text: n > 1 ? `${fans} of ${n} of you are into ${style.label}` : `You\u2019re into ${style.label}` });
    }
    if (haters) warnings.push({ icon: '⚠️', text: `${style.label} isn\u2019t for everyone tonight` });
  }

  // Time
  const minPlayerMaxTime = Math.min(...ideals.map((i) => i.win[1]));
  const gTime = typicalMinutes(game);
  if (gTime > 0 && gTime <= minPlayerMaxTime) {
    reasons.push({ icon: '⏱️', text: 'Fits everyone\u2019s time' });
  } else if (per.some((p) => p.parts.time < 0.5)) {
    warnings.push({ icon: '⏳', text: 'Runs long for some of you' });
  }

  // Weight
  const avgWant = ideals.reduce((a, i) => a + i.weight, 0) / n;
  const gw = game.w || 0;
  if (gw) {
    if (Math.abs(gw - avgWant) <= 0.6) reasons.push({ icon: '🧠', text: `Right weight for the group (${gw.toFixed(1)}/5)` });
    else if (gw - avgWant > 0.6) warnings.push({ icon: '🏋️', text: 'Heavier than some of you wanted' });
    else warnings.push({ icon: '🪶', text: 'Lighter than some of you wanted' });
  }

  // Player count
  if ((game.bp || []).includes(n)) reasons.push({ icon: '👥', text: `Best with ${n} players` });
  else if ((game.gp || []).includes(n)) reasons.push({ icon: '👥', text: `Plays well with ${n}` });

  // Rating
  const rating = game.r > 0 ? game.r : game.ra;
  if (rating >= 7) reasons.push({ icon: '⭐', text: `Rated ${rating.toFixed(1)} on BGG` });

  // Least misery
  if (n > 1 && min >= GROUP.happy) reasons.push({ icon: '🤗', text: 'Nobody should hate this one' });

  return { reasons, warnings };
}
