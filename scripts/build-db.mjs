#!/usr/bin/env node
/**
 * Build data/games.json from the Kaggle "Board Game Database from BoardGameGeek"
 * dataset (threnjen, CC BY-SA 3.0).
 *
 * Usage:
 *   node scripts/build-db.mjs [inputDir] [--min-ratings=30] [--images] [--out=data/games.json]
 *
 * inputDir (default: data) must contain games.csv and may contain
 * mechanics.csv, themes.csv and subcategories.csv. user_ratings.csv is NOT used.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCSV, normKey, num } from '../js/csv.js';
import { computeProfile, themeGroupsFor } from '../js/style-map.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name, def) => {
  const a = args.find((x) => x.startsWith(`--${name}`));
  if (!a) return def;
  const [, v] = a.split('=');
  return v === undefined ? true : v;
};
const inputDir = resolve(root, args.find((a) => !a.startsWith('--')) || 'data');
const minRatings = Number(flag('min-ratings', 30));
const includeImages = Boolean(flag('images', false)) && !flag('no-images', false);
const outFile = resolve(root, flag('out', 'data/games.json'));

function readTable(name, required = false) {
  const file = join(inputDir, name);
  if (!existsSync(file)) {
    if (required) {
      console.error(`✖ Missing ${file}\n  Download it from Kaggle (see README) and put it in ${inputDir}`);
      process.exit(1);
    }
    console.warn(`… ${name} not found, skipping`);
    return null;
  }
  const t0 = Date.now();
  const rows = parseCSV(readFileSync(file, 'utf8'));
  console.log(`✔ ${name}: ${rows.length - 1} rows (${Date.now() - t0} ms)`);
  return rows;
}

/** Wide 0/1 table → Map<BGGId, string[] of column names that are 1>. */
function flagTable(rows) {
  const map = new Map();
  if (!rows) return { map, columns: [] };
  const header = rows[0];
  const idCol = header.findIndex((h) => normKey(h) === 'bggid');
  const columns = header.map((h) => h.trim());
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const id = row[idCol];
    const on = [];
    for (let c = 0; c < columns.length; c++) {
      if (c === idCol) continue;
      const v = row[c];
      if (v === '1' || v === '1.0' || v === 'True' || v === 'true') on.push(columns[c]);
    }
    map.set(id, on);
  }
  return { map, columns };
}

/** "[3, 4, 5]" / "3,4" / "4" → [3,4,5] */
function intList(v) {
  if (!v) return [];
  return [...String(v).matchAll(/\d+/g)].map((m) => +m[0]).filter((x) => x > 0 && x < 100);
}

// ---------------------------------------------------------------------------

const gamesRows = readTable('games.csv', true);
const mech = flagTable(readTable('mechanics.csv'));
const themes = flagTable(readTable('themes.csv'));
const subcats = flagTable(readTable('subcategories.csv'));

const header = gamesRows[0].map((h) => h.trim());
const col = (...names) => {
  const keys = names.map(normKey);
  return header.findIndex((h) => keys.includes(normKey(h)));
};
const C = {
  id: col('BGGId'),
  name: col('Name'),
  year: col('YearPublished'),
  weight: col('GameWeight', 'AvgWeight', 'ComplexityAverage'),
  avg: col('AvgRating', 'RatingAverage'),
  bayes: col('BayesAvgRating', 'RatingBayesAverage'),
  minP: col('MinPlayers'),
  maxP: col('MaxPlayers'),
  best: col('BestPlayers'),
  good: col('GoodPlayers'),
  owned: col('NumOwned', 'OwnedUsers'),
  mfgTime: col('MfgPlaytime', 'PlayTime'),
  minTime: col('ComMinPlaytime', 'MinPlayTime'),
  maxTime: col('ComMaxPlaytime', 'MaxPlayTime'),
  nRatings: col('NumUserRatings', 'RatingCount'),
  img: col('ImagePath'),
};
const catCols = header
  .map((h, i) => ({ h, i }))
  .filter(({ h }) => /^cat:/i.test(h));

if (C.id < 0 || C.name < 0) {
  console.error('✖ games.csv must have BGGId and Name columns. Found:', header.slice(0, 20).join(', '));
  process.exit(1);
}

// Mechanic name → compact id (only mechanics actually used get an id)
const mechanicNames = [];
const mechanicIndex = new Map();
const mechId = (name) => {
  if (!mechanicIndex.has(name)) {
    mechanicIndex.set(name, mechanicNames.length);
    mechanicNames.push(name);
  }
  return mechanicIndex.get(name);
};

const out = [];
let skipped = 0;
for (let r = 1; r < gamesRows.length; r++) {
  const row = gamesRows[r];
  const id = row[C.id];
  if (!id) continue;
  const nRatings = C.nRatings >= 0 ? num(row[C.nRatings]) : Infinity;
  if (nRatings < minRatings) {
    skipped++;
    continue;
  }

  const mechanics = mech.map.get(id) || [];
  const cats = catCols.filter(({ i }) => row[i] === '1' || row[i] === '1.0').map(({ h }) => h.replace(/^cat:/i, ''));
  const subs = subcats.map.get(id) || [];
  const featureKeys = new Set([
    ...mechanics.map(normKey),
    ...cats.map((c) => 'cat' + normKey(c)),
    ...subs.map(normKey),
  ]);
  const profile = computeProfile(featureKeys);

  let tMin = num(row[C.minTime]);
  let tMax = num(row[C.maxTime]);
  const mfg = num(row[C.mfgTime]);
  if (!tMin && !tMax) tMin = tMax = mfg;
  if (!tMin) tMin = tMax;
  if (!tMax) tMax = tMin;

  const best = intList(row[C.best]);
  const rec = {
    id: +id,
    n: row[C.name],
    y: num(row[C.year]) || undefined,
    w: +num(row[C.weight]).toFixed(2),
    r: +num(row[C.bayes]).toFixed(2),
    ra: +num(row[C.avg]).toFixed(2),
    p: [num(row[C.minP]), num(row[C.maxP])],
    bp: best,
    gp: intList(row[C.good]),
    t: [tMin, tMax],
    m: mechanics.map(mechId),
    st: profile.st,
    lu: profile.lu,
    in: profile.in,
    mo: profile.mo,
    th: themeGroupsFor([...(themes.map.get(id) || []), ...subs]),
    o: num(row[C.owned]) || undefined,
  };
  if (includeImages && C.img >= 0 && row[C.img]) rec.img = row[C.img];
  out.push(rec);
}

out.sort((a, b) => (b.o || 0) - (a.o || 0));

const cleanRel = (p) => relative(root, p).replace(/\\/g, '/') || '.';

const payload = {
  meta: {
    source: 'Kaggle: Board Game Database from BoardGameGeek (threnjen) — data from BoardGameGeek',
    license: 'CC BY-SA 3.0',
    builtAt: new Date().toISOString(),
    inputDir: cleanRel(inputDir),
    count: out.length,
  },
  mechanics: mechanicNames,
  games: out,
};

mkdirSync(dirname(outFile), { recursive: true });
const json = JSON.stringify(payload);
writeFileSync(outFile, json);
console.log(
  `\n🎲 Wrote ${out.length} games (${skipped} skipped with < ${minRatings} ratings), ` +
  `${mechanicNames.length} mechanics → ${cleanRel(outFile)} (${(json.length / 1024 / 1024).toFixed(2)} MB)`
);
