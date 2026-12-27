/**
 * Loads data/games.json, indexes games by BGGId, and exposes search + formatting helpers.
 */
import { STYLES } from './style-map.js';

let dbCache = null;

/** Escape HTML special characters for safe template interpolation. */
export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Normalize a raw record from data/games.json into the app's canonical shape. */
function normalizeDbGame(raw) {
  return {
    id: String(raw.id),
    name: raw.n || raw.name || 'Untitled',
    year: raw.y || undefined,
    w: raw.w || 0,
    r: raw.r || 0,
    ra: raw.ra || 0,
    p: Array.isArray(raw.p) ? raw.p : [0, 0],
    bp: Array.isArray(raw.bp) ? raw.bp : [],
    gp: Array.isArray(raw.gp) ? raw.gp : [],
    t: Array.isArray(raw.t) ? raw.t : [0, 0],
    m: Array.isArray(raw.m) ? raw.m : [],
    st: Array.isArray(raw.st) ? raw.st : [0, 0, 0, 0, 0, 0, 0],
    lu: raw.lu ?? 0.4,
    in: raw.in ?? 0.4,
    mo: raw.mo ?? 0,
    th: Array.isArray(raw.th) ? raw.th : [],
    o: raw.o || 0,
    img: raw.img || undefined,
  };
}

/** Fetch and index data/games.json once. */
export async function loadDB() {
  if (dbCache) return dbCache;
  const res = await fetch('data/games.json');
  if (!res.ok) throw new Error(`Failed to load data/games.json (${res.status})`);
  const raw = await res.json();
  const games = (raw.games || []).map(normalizeDbGame);
  const byId = new Map(games.map((g) => [String(g.id), g]));
  dbCache = {
    meta: raw.meta || {},
    mechanics: raw.mechanics || [],
    games,
    byId,
  };
  return dbCache;
}

export function getDB() {
  return dbCache;
}

export function getGameById(id) {
  return dbCache?.byId.get(String(id)) || null;
}

/** Search the loaded database by game name (prefix matches first, then popularity). */
export function searchDB(query, limit = 30) {
  if (!dbCache) return [];
  const q = String(query || '').trim().toLowerCase();
  if (!q) return dbCache.games.slice(0, limit);
  const prefix = [];
  const sub = [];
  for (const g of dbCache.games) {
    const low = g.name.toLowerCase();
    if (low.startsWith(q)) prefix.push(g);
    else if (low.includes(q)) sub.push(g);
    if (prefix.length >= limit && sub.length >= limit) break;
  }
  return [...prefix, ...sub].slice(0, limit);
}

/** Return up to `max` dominant style objects for a game. */
export function topStylesFor(game, max = 2) {
  const st = game.st || [];
  return STYLES
    .map((style, idx) => ({ style, score: st[idx] || 0 }))
    .filter((x) => x.score >= 0.3)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((x) => x.style);
}

export function formatPlayers(p) {
  const [min, max] = p || [0, 0];
  if (!min && !max) return '? players';
  if (min === max || !max) return `${min}p`;
  if (!min) return `up to ${max}p`;
  return `${min}–${max}p`;
}

export function formatTime(t) {
  const [min, max] = t || [0, 0];
  if (!min && !max) return '? min';
  if (min === max || !max) return `${min}m`;
  if (!min) return `${max}m`;
  return `${min}–${max}m`;
}
