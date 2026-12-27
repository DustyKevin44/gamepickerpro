#!/usr/bin/env node
/**
 * Automated Node test suite for CSV parsing, real dataset, adaptive questionnaire,
 * similarity primitives, and updated scoring engine.
 * Run with: node tests/run-tests.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseCSV, parseCSVObjects, normKey, pick, num } from '../js/csv.js';
import {
  cosine, jaccard, asymmetricScore, softStyleMatch, closeness, typicalMinutes,
} from '../js/similarity.js';
import {
  QUESTIONS, questionsForPlayerCount, questionnaireModeLabel,
} from '../js/questions.js';
import {
  WEIGHTS, GROUP, buildIdeal, ratingScore, playerLikeness, hardFilter, rankGames, reroll,
} from '../js/scoring.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const db = JSON.parse(readFileSync(resolve(root, 'data/games.json'), 'utf8'));
const gamesById = new Map(db.games.map((g) => [g.id, { ...g, name: g.n }]));
const allGames = [...gamesById.values()];

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ✔ ${name}`);
  } catch (err) {
    failed++;
    console.error(`  ✖ ${name}`);
    console.error(`    ${err.stack || err.message}`);
  }
}

function approx(actual, expected, eps = 1e-6, msg = '') {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `${msg ? msg + ': ' : ''}expected ${actual} ≈ ${expected} (±${eps})`
  );
}

console.log('\n1. Real Dataset & Sample Cleanup');

test('data/games.json is built from the real Kaggle dataset and sample raw files are removed', () => {
  assert.ok(db.games.length > 1000, `Expected > 1000 games in real DB, got ${db.games.length}`);
  assert.ok(gamesById.has(30549), 'Pandemic (30549) should exist in real DB');
  assert.ok(gamesById.has(13), 'Catan (13) should exist in real DB');
  assert.equal(existsSync(resolve(root, 'data/sample-raw')), false, 'data/sample-raw should be removed');
  assert.equal(existsSync(resolve(root, 'scripts/make-sample-data.mjs')), false, 'scripts/make-sample-data.mjs should be removed');
  assert.equal(existsSync(resolve(root, 'data/sample-collection.csv')), true, 'data/sample-collection.csv should remain for showcase');
});

console.log('\n2. js/csv.js');

test('parseCSV handles quoted commas, escaped quotes, embedded newlines, CRLF, and UTF-8 BOM', () => {
  const raw = '\uFEFFa,b,c\r\n"hello, world","say ""hi""","line1\nline2"\r\n1,2,3\r\n';
  const rows = parseCSV(raw);
  assert.deepEqual(rows, [
    ['a', 'b', 'c'],
    ['hello, world', 'say "hi"', 'line1\nline2'],
    ['1', '2', '3'],
  ]);
});

test('parseCSVObjects parses sample BGG collection export headers and pick/normKey/num work', () => {
  const csv = readFileSync(resolve(root, 'data/sample-collection.csv'), 'utf8');
  const { headers, records } = parseCSVObjects(csv);
  assert.ok(headers.includes('objectname'));
  assert.ok(headers.includes('objectid'));
  assert.ok(headers.includes('itemtype'));
  assert.ok(records.length >= 25);

  const first = records[0];
  assert.equal(pick(first, 'Object_Name', 'objectname'), first.objectname);
  assert.equal(normKey('Cat:Strategy!'), 'catstrategy');
  assert.equal(num('3.5'), 3.5);
  assert.equal(num('N/A', -1), -1);
});

console.log('\n3. js/similarity.js');

test('cosine & jaccard handle normal and edge cases', () => {
  approx(cosine([1, 0, 1], [1, 0, 1]), 1);
  approx(cosine([1, 0], [0, 1]), 0);
  approx(cosine([1, 0], [-1, 0]), -1);
  assert.equal(cosine([0, 0, 0], [1, 2, 3]), 0);
  assert.equal(cosine([], []), 0);

  assert.equal(jaccard([], []), 0);
  assert.equal(jaccard([1, 2], [3, 4]), 0);
  approx(jaccard([1, 2, 3], [2, 3, 4]), 0.5);
  approx(typicalMinutes({ t: [30, 60] }), 45);
  approx(closeness(0.5, 0.5), 1);
});

test('asymmetricScore uses 1 - dist^1.5 with steeper over-penalty than under-penalty', () => {
  assert.equal(asymmetricScore(2.5, 2.5, 4), 1.0);
  // Over by 1.0 on scale 4: dist = (1/4) * 2.5 = 0.625 -> 1 - 0.625^1.5
  approx(asymmetricScore(3.5, 2.5, 4), 1 - Math.pow(0.625, 1.5));
  // Under by 1.0 on scale 4: dist = (1/4) * 0.7 = 0.175 -> 1 - 0.175^1.5
  approx(asymmetricScore(1.5, 2.5, 4), 1 - Math.pow(0.175, 1.5));
  assert.ok(asymmetricScore(3.5, 2.5, 4) < asymmetricScore(1.5, 2.5, 4), 'Over-penalty must be steeper');
  // Large overage clamps at 0
  assert.equal(asymmetricScore(5.0, 1.0, 4), 0);
});

test('softStyleMatch rewards hitting 1+ selected styles without over-penalizing extra tags', () => {
  assert.equal(softStyleMatch([], [1, 0, 0, 0, 0, 0, 0]), 0.5);
  // Selected ['coop', 'euro'], game has strong coop (1.0) and extra thematic (0.9) -> 0.75 * 1.0 + 0.25 * 0.5 = 0.875
  approx(softStyleMatch(['coop', 'euro'], [1.0, 0, 0, 0, 0, 0.9, 0]), 0.875);
  // Single selected style hit at 1.0 -> 1.0
  approx(softStyleMatch(['coop'], [1.0, 0.8, 0.5, 0, 0, 0, 0]), 1.0);
});

console.log('\n4. js/questions.js');

test('adaptive questionnaire scales down for larger groups while keeping Secret Veto and multi-select styles', () => {
  const stylesQ = QUESTIONS.find((q) => q.id === 'styles');
  assert.equal(stylesQ?.type, 'multi');

  const q2 = questionsForPlayerCount(2);
  const q4 = questionsForPlayerCount(4);
  const q6 = questionsForPlayerCount(6);
  assert.equal(q2.length, 9);
  assert.equal(q4.length, 7);
  assert.equal(q6.length, 5);
  assert.ok(q6.some((q) => q.id === 'veto'), '6-player express mode must keep Secret Veto when enabled');
  const q6NoVeto = questionsForPlayerCount(6, { includeVeto: false });
  assert.equal(q6NoVeto.length, 4);
  assert.ok(!q6NoVeto.some((q) => q.id === 'veto'), '6-player express mode should omit veto when disabled');
  assert.equal(questionnaireModeLabel(6, { includeVeto: false }).count, 4);
  assert.equal(questionnaireModeLabel(6).label, 'Express');
  assert.equal(questionnaireModeLabel(4).label, 'Streamlined');
  assert.equal(questionnaireModeLabel(2).label, 'Full');
});

console.log('\n5. js/scoring.js');

const baseAnswer = (overrides = {}) => ({
  time: '60',
  weight: 'medium',
  styles: [],
  luck: 'some',
  interaction: 'little',
  newGame: 'yes',
  themes: [],
  want: null,
  veto: null,
  ...overrides,
});

test('WEIGHTS sum to 1.00 and match the spec', () => {
  const sum = Object.values(WEIGHTS).reduce((a, b) => a + b, 0);
  approx(sum, 1.0);
  assert.deepEqual(WEIGHTS, {
    weight: 0.25,
    time: 0.25,
    style: 0.18,
    interaction: 0.12,
    luck: 0.10,
    theme: 0.05,
    rating: 0.05,
  });
});

test('play time cliff sets time subscore to 0 when gameTime > playerMaxTime * 1.25 and no group hard time cutoff', () => {
  const ideal = buildIdeal(baseAnswer({ time: '60' })); // max = 60, cliff > 75
  const longGame = {
    id: 9001, name: 'Marathon', w: 2.6, r: 7.5, ra: 7.5, p: [2, 4], bp: [3], gp: [2, 3, 4],
    t: [90, 90], m: [], st: [0, 0.8, 0, 0, 0, 0, 0], lu: 0.55, in: 0.4, mo: 0, th: [],
  };
  const { parts } = playerLikeness(longGame, ideal, null);
  assert.equal(parts.time, 0);

  const { kept } = hardFilter([longGame], [ideal], 3);
  assert.equal(kept.length, 1, 'hardFilter must not exclude games for play time');
});

test('player count hard filter excludes outside [MinPlayers, MaxPlayers] and applies 1.00 / 0.94 / 0.70 multipliers', () => {
  const fivePlayers = Array.from({ length: 5 }, () => baseAnswer({ time: '120' }));
  const { kept } = hardFilter(allGames.slice(0, 100), fivePlayers.map(buildIdeal));
  const keptIds = new Set(kept.map((g) => g.id));
  assert.ok(!keptIds.has(30549), 'Pandemic (2-4p) should be excluded for 5 players');
  assert.ok(!keptIds.has(13), 'Catan (3-4p) should be excluded for 5 players');

  const mkGame = (id, bp, gp) => ({
    id, name: `G${id}`, w: 2.6, r: 7.5, ra: 7.5, p: [2, 5], bp, gp,
    t: [45, 45], m: [], st: [0, 0, 0, 0, 0, 0, 0], lu: 0.55, in: 0.4, mo: 0, th: [],
  });
  const bestG = mkGame(1, [3], [2, 4]);
  const goodG = mkGame(2, [4], [3]);
  const boxG = mkGame(3, [4], [2]);
  const res = rankGames([boxG, goodG, bestG], [baseAnswer(), baseAnswer(), baseAnswer()]);
  assert.deepEqual(res.top.map((e) => e.game.id), [1, 2, 3]);
  assert.equal(res.top[0].playerFitMult, 1.00);
  assert.equal(res.top[1].playerFitMult, 0.94);
  assert.equal(res.top[2].playerFitMult, 0.70);
  approx(res.top[1].score / res.top[0].score, 0.94);
  approx(res.top[2].score / res.top[0].score, 0.70);
});

test('"No new rules" applies × 0.45 for unplayed or weight > 2.2, checking weight > 2.2 only when plays is unknown', () => {
  const idealKnown = buildIdeal(baseAnswer({ newGame: 'known', weight: 'light' }));
  const idealYes = buildIdeal(baseAnswer({ newGame: 'yes', weight: 'light' }));
  const base = {
    id: 500, name: 'Test', w: 1.9, r: 7.0, ra: 7.0, p: [2, 4], bp: [], gp: [],
    t: [45, 45], m: [], st: [0, 0, 0, 0, 0, 0, 0], lu: 0.55, in: 0.4, mo: 0, th: [],
  };

  // Unknown plays + light (<= 2.2): NO 0.45 penalty
  const uKnownLight = playerLikeness(base, idealKnown, null).score;
  const uYesLight = playerLikeness(base, idealYes, null).score;
  approx(uKnownLight, uYesLight);

  // Unknown plays + weight > 2.2: 0.45 penalty
  const heavyUnknown = { ...base, w: 2.5 };
  approx(playerLikeness(heavyUnknown, idealKnown, null).score, playerLikeness(heavyUnknown, idealYes, null).score * 0.45);

  // Explicitly unplayed (plays === 0) + light: 0.45 penalty
  const unplayedLight = { ...base, plays: 0 };
  approx(playerLikeness(unplayedLight, idealKnown, null).score, uYesLight * 0.45);
});

test('"Most Want to Play" anchor adds +GROUP.wantBoost (+0.30) to U(p, g) clamped at 1.0 and boosts group rank', () => {
  const g = {
    id: 777, name: 'Anchor', w: 2.6, r: 8.5, ra: 8.5, p: [2, 6], bp: [6], gp: [],
    t: [60, 60], m: [], st: [1, 0, 0, 0, 0, 0, 0], lu: 0.55, in: 0.4, mo: 1, th: [],
  };
  const noAnchor = buildIdeal(baseAnswer({ styles: ['coop'], want: null }));
  const withAnchor = buildIdeal(baseAnswer({ styles: ['coop'], want: 777 }));
  const s0 = playerLikeness(g, noAnchor, null).score;
  const s1 = playerLikeness(g, withAnchor, g).score;
  approx(s1, Math.min(1.0, s0 + GROUP.wantBoost));

  // In a 6-player group where 2 players pick different preferred games, both appear in Top 10
  const pool = allGames.filter((x) => (!x.p[0] || 6 >= x.p[0]) && (!x.p[1] || 6 <= x.p[1])).slice(0, 20);
  const timeCompatible = pool.filter((x) => (x.t[1] || 0) <= 75);
  const prefA = timeCompatible[timeCompatible.length - 1];
  const prefB = timeCompatible[timeCompatible.length - 2];
  const res = rankGames(pool, [
    baseAnswer({ want: prefA.id }),
    baseAnswer({ want: prefB.id }),
    baseAnswer(),
    baseAnswer(),
    baseAnswer(),
    baseAnswer(),
  ]);
  const topIds = new Set(res.top.map((e) => e.game.id));
  assert.ok(topIds.has(prefA.id), 'Preferred game A should rank in Top 10');
  assert.ok(topIds.has(prefB.id), 'Preferred game B should rank in Top 10');
  for (const e of res.top) {
    const texts = [...(e.reasons || []), ...(e.warnings || [])].map((x) => x.text.toLowerCase());
    assert.ok(!texts.some((t) => t.includes('most-wanted') || t.includes('craving')), 'Explanations must not reveal preferences');
  }
});

test('group aggregation computes 0.7*avg + 0.3*min - 0.15*miseryPenalty and secret veto removes from top 10', () => {
  const g1 = {
    id: 10, name: 'Divisive', w: 4.5, r: 8.0, ra: 8.0, p: [2, 4], bp: [3], gp: [],
    t: [180, 180], m: [], st: [0, 1, 0, 0, 0, 0, 0], lu: 0.1, in: 0.9, mo: 0, th: [],
  };
  const p1 = baseAnswer({ time: '240', weight: 'brain', luck: 'pure', interaction: 'face', styles: ['euro'] });
  const p2 = baseAnswer({ time: '30', weight: 'feather', luck: 'dice', interaction: 'alone', styles: ['party'] });
  const p3 = baseAnswer({ time: '30', weight: 'feather', luck: 'dice', interaction: 'alone', styles: ['party'] });

  const res = rankGames([g1], [p1, p2, p3]);
  const entry = res.top[0];
  const u = entry.per.map((x) => x.score);
  const avg = u.reduce((a, b) => a + b, 0) / 3;
  const min = Math.min(...u);
  const expectedMisery = u.reduce((s, val) => s + Math.max(0, 0.40 - val), 0);
  const expectedBase = Math.max(0, 0.7 * avg + 0.3 * min - 0.15 * expectedMisery);

  assert.ok(expectedMisery > 0, 'Expected at least one player under 0.40 for miseryPenalty check');
  approx(entry.miseryPenalty, expectedMisery);
  approx(entry.score, expectedBase * 1.00);

  // Secret veto check
  const vetoRes = rankGames(allGames.slice(0, 50), [
    baseAnswer({ want: 30549 }),
    baseAnswer({ want: 30549 }),
    baseAnswer({ veto: 30549 }),
  ]);
  assert.ok(!vetoRes.top.some((e) => e.game.id === 30549), 'Vetoed game must be removed from top 10');
});

test('reroll() only swaps among close ties within GROUP.tieWindow', () => {
  const a = { game: { id: 1 }, score: 0.85 };
  const b = { game: { id: 2 }, score: 0.85 - GROUP.tieWindow + 0.005 };
  const c = { game: { id: 3 }, score: 0.50 };

  const rolled = reroll([a, b, c], () => 0);
  assert.equal(rolled[0].game.id, 2);
  assert.deepEqual(rolled.map((x) => x.game.id), [2, 1, 3]);

  const noTies = reroll([a, c], () => 0);
  assert.equal(noTies[0].game.id, 1);
});

console.log(`\nDone: ${passed} passed, ${failed} failed.\n`);
if (failed > 0) process.exit(1);
