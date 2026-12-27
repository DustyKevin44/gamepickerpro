/**
 * Mapping from BoardGameGeek mechanics / categories to high-level game traits.
 *
 * This is THE tuning file. Every rule key is matched against a game's feature keys
 * (normalized mechanic names, "cat<name>" for the Kaggle Cat:* columns and
 * normalized subcategory names) using "startsWith", so e.g. "workerplacement" also
 * matches "Worker Placement, Different Worker Types".
 *
 * Shared by the Node build script (scripts/build-db.mjs) and the browser app.
 */
import { normKey } from './csv.js';

/** The 7 play styles players rate in the questionnaire. Order = index in a game's `st` vector. */
export const STYLES = [
  { id: 'coop', emoji: '🤝', label: 'Cooperative', desc: 'Win or lose together' },
  { id: 'euro', emoji: '⚙️', label: 'Euro / Engine-building', desc: 'Build an efficient engine, score points' },
  { id: 'conflict', emoji: '⚔️', label: 'Highly interactive', desc: 'Take that, fight, negotiate, backstab' },
  { id: 'party', emoji: '🎉', label: 'Party / Social', desc: 'Laughs, talking, big groups' },
  { id: 'bluff', emoji: '🕵️', label: 'Bluffing & Deduction', desc: 'Hidden roles, lies, figuring it out' },
  { id: 'thematic', emoji: '🗺️', label: 'Thematic / Adventure', desc: 'Story, immersion, epic moments' },
  { id: 'abstract', emoji: '🧩', label: 'Abstract / Puzzly', desc: 'Clean rules, pure brain puzzles' },
];

/** Per-style rules: [featureKey, weight]. A style score is the clamped sum of matched weights. */
const STYLE_RULES = {
  coop: [
    ['cooperativegame', 1.0],
    ['semicooperativegame', 0.6],
    ['teambasedgame', 0.35],
    ['communicationlimits', 0.1],
  ],
  euro: [
    ['catstrategy', 0.4],
    ['workerplacement', 0.55],
    ['engine', 0.5], // "Engine Building" (newer BGG mechanic)
    ['techtrees', 0.35],
    ['income', 0.3],
    ['automaticresourcegrowth', 0.3],
    ['rondel', 0.4],
    ['contracts', 0.3],
    ['deckbagandpoolbuilding', 0.3],
    ['endgamebonuses', 0.25],
    ['victorypointsasaresource', 0.2],
    ['tileplacement', 0.2],
    ['setcollection', 0.15],
    ['market', 0.2],
    ['actiondrafting', 0.2],
    ['actionpoints', 0.15],
    ['opendrafting', 0.1],
    ['closeddrafting', 0.1],
    ['variableplayerpowers', 0.05],
  ],
  conflict: [
    ['catwar', 0.6],
    ['takethat', 0.6],
    ['areamajority', 0.45],
    ['playerelimination', 0.5],
    ['negotiation', 0.45],
    ['alliances', 0.4],
    ['trading', 0.3],
    ['bribery', 0.35],
    ['killsteal', 0.3],
    ['kingofthehill', 0.4],
    ['tugofwar', 0.3],
    ['zoneofcontrol', 0.3],
    ['cardplayconflictresolution', 0.3],
    ['auction', 0.2],
    ['areamovement', 0.15],
    ['criticalhitsandfailures', 0.15],
  ],
  party: [
    ['catparty', 0.9],
    ['acting', 0.6],
    ['singing', 0.6],
    ['playerjudge', 0.5],
    ['voting', 0.35],
    ['communicationlimits', 0.35],
    ['questionsandanswers', 0.4],
    ['realtime', 0.3],
    ['speedmatching', 0.35],
    ['wordgame', 0.3],
    ['targetedclues', 0.25],
    ['bingo', 0.3],
  ],
  bluff: [
    ['hiddenroles', 0.8],
    ['traitorgame', 0.7],
    ['bettingandbluffing', 0.7],
    ['deduction', 0.6],
    ['roleswithasymmetricinformation', 0.5],
    ['hiddenmovement', 0.5],
    ['induction', 0.4],
    ['secretunitdeployment', 0.4],
    ['memory', 0.15],
  ],
  thematic: [
    ['catthematic', 0.8],
    ['narrativechoice', 0.5],
    ['roleplaying', 0.5],
    ['storytelling', 0.4],
    ['scenariomissioncampaigngame', 0.4],
    ['legacygame', 0.4],
    ['campaignbattlecarddriven', 0.3],
    ['exploration', 0.3],
    ['miniatures', 0.25],
    ['variableplayerpowers', 0.15],
    ['events', 0.1],
  ],
  abstract: [
    ['catabstract', 0.9],
    ['puzzle', 0.4],
    ['staticcapture', 0.4],
    ['mancala', 0.4],
    ['patternbuilding', 0.35],
    ['patternmovement', 0.3],
    ['connections', 0.3],
    ['enclosure', 0.3],
    ['polyominoes', 0.25],
    ['linedrawing', 0.2],
    ['gridmovement', 0.2],
    ['squaregrid', 0.15],
    ['hexagongrid', 0.1],
  ],
};

/** Luck: base + adjustments, clamped to 0..1. */
const LUCK_BASE = 0.3;
const LUCK_RULES = [
  ['rollspinandmove', 0.35],
  ['dicerolling', 0.25],
  ['pushyourluck', 0.25],
  ['randomproduction', 0.2],
  ['chitpullsystem', 0.15],
  ['dieiconresolution', 0.15],
  ['criticalhitsandfailures', 0.15],
  ['statcheckresolution', 0.15],
  ['rerollingandlocking', 0.1],
  ['catchildrens', 0.15],
  ['catparty', 0.1],
  ['bettingandbluffing', 0.05],
  ['catabstract', -0.25],
  ['workerplacement', -0.08],
  ['techtrees', -0.05],
  ['programmedmovement', -0.05],
  ['auction', -0.05],
];

/** Interaction: base + adjustments, clamped to 0..1. */
const INTERACTION_BASE = 0.3;
const INTERACTION_RULES = [
  ['takethat', 0.3],
  ['negotiation', 0.3],
  ['areamajority', 0.25],
  ['trading', 0.25],
  ['catwar', 0.25],
  ['playerelimination', 0.2],
  ['alliances', 0.2],
  ['bribery', 0.2],
  ['hiddenroles', 0.2],
  ['catparty', 0.2],
  ['auction', 0.15],
  ['voting', 0.15],
  ['traitorgame', 0.15],
  ['cooperativegame', 0.15],
  ['teambasedgame', 0.15],
  ['communicationlimits', 0.1],
  ['realtime', 0.1],
  ['workerplacement', 0.05],
  ['tileplacement', -0.05],
  ['patternbuilding', -0.05],
  ['setcollection', -0.03],
  ['paperandpencil', -0.1],
  ['solosolitairegame', -0.05],
];

/** Theme groups offered in the questionnaire. `match` = normalized BGG category/theme names (startsWith). */
export const THEME_GROUPS = [
  { id: 'fantasy', emoji: '🐉', label: 'Fantasy', match: ['fantasy', 'fairytale', 'medieval'] },
  { id: 'scifi', emoji: '🚀', label: 'Sci-fi & Space', match: ['sciencefiction', 'scifi', 'spaceexploration', 'space', 'futuristic', 'robots', 'aliens'] },
  { id: 'historical', emoji: '🏛️', label: 'Historical', match: ['ancient', 'medieval', 'renaissance', 'americanwest', 'worldwar', 'civilwar', 'napoleonic', 'prehistoric', 'historical', 'ageofreason', 'postnapoleonic', 'americanrevolutionarywar', 'colonial'] },
  { id: 'nature', emoji: '🌿', label: 'Nature & Animals', match: ['animals', 'environmental', 'farming', 'nature', 'birds', 'gardening', 'dinosaurs'] },
  { id: 'horror', emoji: '🧟', label: 'Horror', match: ['horror', 'zombies', 'cthulhu', 'monsters', 'vampires'] },
  { id: 'economic', emoji: '💰', label: 'Economic & Building', match: ['economic', 'industry', 'trains', 'transportation', 'citybuilding', 'civilization', 'trade'] },
  { id: 'myth', emoji: '⚡', label: 'Mythology', match: ['mythology'] },
  { id: 'nautical', emoji: '🏴‍☠️', label: 'Pirates & Sea', match: ['pirates', 'nautical'] },
  { id: 'adventure', emoji: '🧭', label: 'Adventure & Exploration', match: ['adventure', 'exploration'] },
  { id: 'mystery', emoji: '🔎', label: 'Mystery & Spies', match: ['murder', 'mystery', 'spies', 'crime', 'detective'] },
];

const clamp01 = (x) => Math.max(0, Math.min(1, x));

function matchedWeight(rules, keys) {
  let sum = 0;
  for (const [rk, w] of rules) {
    for (const k of keys) {
      if (k.startsWith(rk)) {
        sum += w;
        break; // each rule counts once
      }
    }
  }
  return sum;
}

/**
 * Compute the high-level trait profile for a game from its feature keys.
 * @param {Iterable<string>} featureKeys normalized keys (mechanics, "cat<x>", subcategories)
 * @returns {{st:number[], lu:number, in:number, mo:number}}
 */
export function computeProfile(featureKeys) {
  const keys = [...featureKeys];
  const st = STYLES.map((s) => +clamp01(matchedWeight(STYLE_RULES[s.id], keys)).toFixed(2));
  const lu = +clamp01(LUCK_BASE + matchedWeight(LUCK_RULES, keys)).toFixed(2);
  const inter = +clamp01(INTERACTION_BASE + matchedWeight(INTERACTION_RULES, keys)).toFixed(2);
  let mo = 0; // competitive
  if (keys.some((k) => k.startsWith('cooperativegame'))) mo = 1;
  else if (keys.some((k) => k.startsWith('semicooperativegame') || k.startsWith('teambasedgame'))) mo = 0.5;
  return { st, lu, in: inter, mo };
}

/** Map raw BGG theme/category names to our theme group ids. */
export function themeGroupsFor(themeNames) {
  const keys = [...themeNames].map((t) => normKey(String(t).replace(/^theme[_\s]*/i, '')));
  return THEME_GROUPS.filter((g) => keys.some((k) => g.match.some((m) => k.startsWith(m)))).map((g) => g.id);
}

/**
 * Build a profile for a manually described game (all multiple choice).
 * @param {{mode:'competitive'|'coop'|'team', styles:string[], luck:number, interaction:number}} t
 */
export function profileFromTraits(t) {
  const st = STYLES.map((s) => (t.styles?.includes(s.id) ? 0.8 : 0));
  if (t.mode === 'coop') st[0] = 1;
  return {
    st,
    lu: t.luck ?? 0.4,
    in: t.interaction ?? 0.4,
    mo: t.mode === 'coop' ? 1 : t.mode === 'team' ? 0.5 : 0,
  };
}
