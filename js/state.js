/**
 * Application state + localStorage persistence for the user's collection.
 * Private session answers are kept strictly in memory and never persisted.
 */

const STORAGE_KEY = 'gamepicker_collection_v1';

export const PLAYER_AVATARS = ['🦊', '🐙', '🦉', '🦝', '🐼', '🐸', '🦁', '🐝', '🦄', '🐳'];

export function playerLabel(index) {
  const emoji = PLAYER_AVATARS[index % PLAYER_AVATARS.length];
  return { name: `Player ${index + 1}`, emoji, full: `Player ${index + 1} ${emoji}` };
}

export const state = {
  collection: [],
  screen: 'collection',
  session: createEmptySession(),
};

function createEmptySession() {
  return {
    playerCount: 3,
    useSubset: false,
    enableVeto: true,
    currentPlayer: 0,
    currentQuestion: 0,
    answers: [],
    draft: null,
    result: null,
    topOrder: [],
  };
}

export function loadCollection() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      state.collection = [];
      return state.collection;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      state.collection = parsed.map((g) => ({
        ...g,
        id: String(g.id),
        enabled: g.enabled !== false,
      }));
    }
  } catch (err) {
    console.warn('Could not read collection from localStorage:', err);
    state.collection = [];
  }
  return state.collection;
}

export function saveCollection() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.collection));
  } catch (err) {
    console.warn('Could not save collection to localStorage:', err);
  }
}

/** Merge new/updated games into collection by id, preserving existing enabled state when updating. */
export function upsertGames(items) {
  const map = new Map(state.collection.map((g) => [String(g.id), g]));
  let added = 0;
  let updated = 0;
  for (const item of items) {
    const id = String(item.id);
    if (map.has(id)) {
      const prev = map.get(id);
      map.set(id, { ...prev, ...item, id, enabled: prev.enabled });
      updated++;
    } else {
      map.set(id, { ...item, id, enabled: item.enabled !== false });
      added++;
    }
  }
  state.collection = [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  saveCollection();
  return { added, updated };
}

export function removeGame(id) {
  const sid = String(id);
  state.collection = state.collection.filter((g) => String(g.id) !== sid);
  saveCollection();
}

export function toggleGame(id) {
  const sid = String(id);
  const g = state.collection.find((x) => String(x.id) === sid);
  if (g) {
    g.enabled = !g.enabled;
    saveCollection();
  }
}

export function setAllEnabled(enabled) {
  for (const g of state.collection) g.enabled = enabled;
  saveCollection();
}

export function clearCollection() {
  state.collection = [];
  saveCollection();
}

export function getTonightGames() {
  if (state.session.useSubset) {
    return state.collection.filter((g) => g.enabled !== false);
  }
  return state.collection.slice();
}

export function resetSession(keepSetup = false) {
  const prevCount = state.session.playerCount;
  const prevSubset = state.session.useSubset;
  const prevVeto = state.session.enableVeto;
  state.session = createEmptySession();
  if (keepSetup) {
    state.session.playerCount = prevCount;
    state.session.useSubset = prevSubset;
    state.session.enableVeto = prevVeto;
  }
}

/** Simple toast notification helper. */
export function showToast(message) {
  const host = document.getElementById('toast-container');
  if (!host) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  host.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, 3000);
}
