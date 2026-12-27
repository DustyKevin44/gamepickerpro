/**
 * My Collection screen:
 * - BGG CSV drag-and-drop / file picker + "Load sample collection" button
 * - Search & add from local DB (data/games.json)
 * - Manual multiple-choice "Add / Describe Game" modal (uses profileFromTraits)
 * - Searchable card grid with tonight toggles & remove controls
 */
import { parseCSVObjects, pick, num } from './csv.js';
import { STYLES, THEME_GROUPS, profileFromTraits } from './style-map.js';
import { TIME_OPTIONS, WEIGHT_OPTIONS, LUCK_OPTIONS, INTERACTION_OPTIONS } from './questions.js';
import { getGameById, searchDB, topStylesFor, formatPlayers, formatTime, esc } from './db.js';
import {
  state, upsertGames, removeGame, toggleGame, setAllEnabled, clearCollection, showToast,
} from './state.js';

let searchFilter = '';
let importOwnedOnly = true;
let importSkipExpansions = true;
let onNavigate = () => {};

function parseIntList(v) {
  if (!v) return [];
  return [...String(v).matchAll(/\d+/g)].map((m) => +m[0]).filter((x) => x > 0 && x < 100);
}

/**
 * Parse a BGG collection CSV export and merge games into state.collection.
 * Ignores personal `rating` column; matches on `objectid` → DB, falling back to export fields.
 */
export function importBggCsv(csvText) {
  const { headers, records } = parseCSVObjects(csvText);
  if (!records.length) {
    showToast('No rows found in CSV file.');
    return null;
  }

  const hasOwnCol = headers.some((h) => h.toLowerCase().replace(/[^a-z0-9]/g, '') === 'own');
  const imported = [];
  let matchedDb = 0;
  let fallback = 0;
  let skippedUnowned = 0;
  let skippedExpansions = 0;

  for (const rec of records) {
    const ownVal = pick(rec, 'own');
    if (importOwnedOnly && hasOwnCol && num(ownVal, 0) !== 1) {
      skippedUnowned++;
      continue;
    }

    const itemType = String(pick(rec, 'itemtype') || '').toLowerCase().trim();
    const objType = String(pick(rec, 'objecttype') || '').toLowerCase().trim();
    if (importSkipExpansions && (itemType === 'expansion' || objType === 'boardgameexpansion')) {
      skippedExpansions++;
      continue;
    }

    const rawId = String(pick(rec, 'objectid', 'bggid') || '').trim();
    const rawName = String(pick(rec, 'objectname', 'name') || '').trim();
    if (!rawName && !rawId) continue;

    const playsRaw = pick(rec, 'numplays');
    const plays = playsRaw !== undefined && playsRaw !== '' && Number.isFinite(parseFloat(playsRaw))
      ? Math.max(0, Math.floor(parseFloat(playsRaw)))
      : undefined;

    const dbGame = rawId ? getGameById(rawId) : null;
    if (dbGame) {
      imported.push({
        ...dbGame,
        plays,
        source: 'db',
      });
      matchedDb++;
    } else {
      // Fallback for newer games not in data/games.json (personal `rating` intentionally ignored)
      const minP = num(pick(rec, 'minplayers'), 0);
      const maxP = num(pick(rec, 'maxplayers'), minP);
      const playingTime = num(pick(rec, 'playingtime'), 0);
      const minT = num(pick(rec, 'minplaytime'), playingTime);
      const maxT = num(pick(rec, 'maxplaytime'), playingTime || minT);
      const weight = num(pick(rec, 'avgweight', 'weight'), 0);
      const bayes = num(pick(rec, 'baverage'), 0);
      const avg = num(pick(rec, 'average'), 0);
      const year = num(pick(rec, 'yearpublished', 'year'), 0) || undefined;

      imported.push({
        id: rawId || `bgg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: rawName || `Game #${rawId}`,
        year,
        w: +weight.toFixed(2),
        r: +bayes.toFixed(2),
        ra: +avg.toFixed(2),
        p: [minP, maxP],
        bp: parseIntList(pick(rec, 'bggbestplayers')),
        gp: parseIntList(pick(rec, 'bggrecplayers')),
        t: [minT, maxT],
        m: [],
        st: [0, 0, 0, 0, 0, 0, 0],
        lu: 0.4,
        in: 0.4,
        mo: 0,
        th: [],
        plays,
        source: 'bgg',
      });
      fallback++;
    }
  }

  const { added, updated } = upsertGames(imported);
  const parts = [`Imported ${imported.length} games (${matchedDb} matched DB`];
  if (fallback) parts[0] += `, ${fallback} from CSV`;
  parts[0] += ')';
  if (skippedExpansions) parts.push(`${skippedExpansions} expansions skipped`);
  if (skippedUnowned) parts.push(`${skippedUnowned} not owned skipped`);
  showToast(parts.join(' · '));
  return { imported: imported.length, added, updated, matchedDb, fallback, skippedExpansions, skippedUnowned };
}

export function initCollection(navigate) {
  onNavigate = navigate;
}

export function renderCollection() {
  const root = document.getElementById('screen-collection');
  const total = state.collection.length;
  const enabledCount = state.collection.filter((g) => g.enabled !== false).length;

  const q = searchFilter.trim().toLowerCase();
  const visible = q
    ? state.collection.filter((g) => g.name.toLowerCase().includes(q))
    : state.collection;

  root.innerHTML = `
    <div class="section-header">
      <div>
        <h1 class="section-title">My Collection</h1>
        <p class="section-sub">Import your BoardGameGeek CSV, search the database, or add games manually. Saved locally on this device.</p>
      </div>
      <button type="button" class="btn btn-primary btn-lg" id="btn-start-night" ${total === 0 ? 'disabled' : ''}>
        Start Game Night →
      </button>
    </div>

    <div class="card import-panel">
      <div class="dropzone" id="csv-dropzone" tabindex="0" role="button" aria-label="Import BoardGameGeek CSV">
        <div class="dropzone-icon" aria-hidden="true">📥</div>
        <div class="dropzone-title">Drop your BoardGameGeek collection CSV here, or click to browse</div>
        <div class="dropzone-sub">Matches games against the local DB &amp; ignores personal ratings</div>
        <input type="file" id="csv-file-input" accept=".csv,text/csv" class="hidden">
      </div>
      <div class="import-options">
        <div class="checkbox-row">
          <label><input type="checkbox" id="opt-owned-only" ${importOwnedOnly ? 'checked' : ''}> Owned only (<code>own = 1</code>)</label>
          <label><input type="checkbox" id="opt-skip-exp" ${importSkipExpansions ? 'checked' : ''}> Skip expansions</label>
        </div>
        <div class="import-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-load-sample">✨ Load sample collection</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-open-db-search">🔍 Search &amp; add from DB</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-open-manual">＋ Add manually</button>
        </div>
      </div>
    </div>

    ${total > 0 ? `
      <div class="collection-toolbar">
        <div class="toolbar-search">
          <input type="search" id="coll-search" class="input" placeholder="Filter your ${total} games…" value="${esc(searchFilter)}">
        </div>
        <div class="toolbar-right">
          <span class="badge badge-accent">${enabledCount} / ${total} enabled for tonight</span>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-enable-all">All</button>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-enable-none">None</button>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-clear-coll">Clear</button>
        </div>
      </div>

      ${visible.length ? `
        <div class="game-grid" id="collection-grid">
          ${visible.map(renderGameCard).join('')}
        </div>
      ` : `
        <div class="card empty-state">
          <div class="empty-state-icon">🔎</div>
          <h3>No matching games</h3>
          <p>No games in your collection match "${esc(searchFilter)}".</p>
        </div>
      `}
    ` : `
      <div class="card empty-state">
        <div class="empty-state-icon">🎲</div>
        <h3>Your shelf is empty</h3>
        <p>Drop a BoardGameGeek CSV export above, search the built-in catalog, or load the 26-game sample collection to try it out right away.</p>
        <button type="button" class="btn btn-primary" id="btn-empty-sample">✨ Load sample collection</button>
      </div>
    `}
  `;

  bindCollectionEvents(root);
  updateNavCount();
}

function renderGameCard(g) {
  const styles = topStylesFor(g, 2);
  const rating = g.r > 0 ? g.r : g.ra;
  return `
    <article class="card game-card ${g.enabled === false ? 'disabled' : ''}" data-game-id="${esc(g.id)}">
      <div class="game-card-top">
        <div class="game-card-title">
          ${esc(g.name)}${g.year ? `<span class="game-card-year">(${g.year})</span>` : ''}
        </div>
        <button type="button" class="icon-btn btn-remove-game" data-id="${esc(g.id)}" title="Remove from collection" aria-label="Remove ${esc(g.name)}">✕</button>
      </div>
      <div class="game-meta-row">
        <span class="badge">👥 ${formatPlayers(g.p)}</span>
        <span class="badge">⏱️ ${formatTime(g.t)}</span>
        ${g.w > 0 ? `<span class="badge">⚖️ ${g.w.toFixed(1)}</span>` : ''}
        ${rating > 0 ? `<span class="badge badge-rating">⭐ ${rating.toFixed(1)}</span>` : ''}
      </div>
      ${styles.length ? `
        <div class="game-meta-row">
          ${styles.map((s) => `<span class="badge badge-accent">${s.emoji} ${esc(s.label)}</span>`).join('')}
        </div>
      ` : ''}
      <div class="game-card-footer">
        <label class="tonight-toggle">
          <input type="checkbox" class="toggle-tonight-cb" data-id="${esc(g.id)}" ${g.enabled !== false ? 'checked' : ''}>
          Tonight's shelf
        </label>
        ${typeof g.plays === 'number' ? `<span class="badge">${g.plays} ${g.plays === 1 ? 'play' : 'plays'}</span>` : ''}
      </div>
    </article>
  `;
}

export function updateNavCount() {
  const badge = document.getElementById('nav-coll-count');
  if (badge) badge.textContent = String(state.collection.length);
}

function bindCollectionEvents(root) {
  const dropzone = root.querySelector('#csv-dropzone');
  const fileInput = root.querySelector('#csv-file-input');

  const handleFile = async (file) => {
    if (!file) return;
    const text = await file.text();
    importBggCsv(text);
    renderCollection();
  };

  dropzone?.addEventListener('click', () => fileInput?.click());
  dropzone?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput?.click();
    }
  });
  dropzone?.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone?.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone?.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    const file = e.dataTransfer?.files?.[0];
    handleFile(file);
  });
  fileInput?.addEventListener('change', (e) => {
    handleFile(e.target.files?.[0]);
    e.target.value = '';
  });

  root.querySelector('#opt-owned-only')?.addEventListener('change', (e) => {
    importOwnedOnly = e.target.checked;
  });
  root.querySelector('#opt-skip-exp')?.addEventListener('change', (e) => {
    importSkipExpansions = e.target.checked;
  });

  const loadSample = async () => {
    try {
      const res = await fetch('data/sample-collection.csv');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      importBggCsv(text);
      renderCollection();
    } catch (err) {
      showToast(`Failed to load sample collection: ${err.message}`);
    }
  };
  root.querySelector('#btn-load-sample')?.addEventListener('click', loadSample);
  root.querySelector('#btn-empty-sample')?.addEventListener('click', loadSample);

  root.querySelector('#btn-open-db-search')?.addEventListener('click', openDbSearchModal);
  root.querySelector('#btn-open-manual')?.addEventListener('click', openManualGameModal);
  root.querySelector('#btn-start-night')?.addEventListener('click', () => onNavigate('setup'));

  const searchInput = root.querySelector('#coll-search');
  searchInput?.addEventListener('input', (e) => {
    searchFilter = e.target.value;
    const pos = e.target.selectionStart;
    renderCollection();
    const next = document.getElementById('coll-search');
    if (next) {
      next.focus();
      next.setSelectionRange(pos, pos);
    }
  });

  root.querySelector('#btn-enable-all')?.addEventListener('click', () => {
    setAllEnabled(true);
    renderCollection();
  });
  root.querySelector('#btn-enable-none')?.addEventListener('click', () => {
    setAllEnabled(false);
    renderCollection();
  });
  root.querySelector('#btn-clear-coll')?.addEventListener('click', () => {
    if (confirm('Remove all games from your saved collection?')) {
      clearCollection();
      renderCollection();
      showToast('Collection cleared.');
    }
  });

  root.querySelectorAll('.toggle-tonight-cb').forEach((cb) => {
    cb.addEventListener('change', (e) => {
      toggleGame(e.target.dataset.id);
      renderCollection();
    });
  });

  root.querySelectorAll('.btn-remove-game').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      removeGame(e.currentTarget.dataset.id);
      renderCollection();
    });
  });
}

/* ==========================================================================
   Modal Helpers (DB Search + Manual Multiple-Choice Game Entry)
   ========================================================================== */

function openModal(html) {
  const backdrop = document.getElementById('modal-backdrop');
  const card = document.getElementById('modal-card');
  card.innerHTML = html;
  backdrop.classList.remove('hidden');

  const close = () => {
    backdrop.classList.add('hidden');
    card.innerHTML = '';
  };
  backdrop.onclick = (e) => {
    if (e.target === backdrop) close();
  };
  card.querySelectorAll('[data-close-modal]').forEach((btn) => btn.addEventListener('click', close));
  return { card, close };
}

function openDbSearchModal() {
  const { card } = openModal(`
    <div class="modal-header">
      <h2>Search Database</h2>
      <button type="button" class="icon-btn" data-close-modal aria-label="Close">✕</button>
    </div>
    <div class="form-group">
      <input type="search" id="db-search-input" class="input" placeholder="Search board games (e.g. Gloomhaven, Brass, Azul)…" autofocus>
    </div>
    <div id="db-search-results" class="game-picker-list"></div>
  `);

  const input = card.querySelector('#db-search-input');
  const list = card.querySelector('#db-search-results');

  const renderList = () => {
    const ownedIds = new Set(state.collection.map((g) => String(g.id)));
    const matches = searchDB(input.value, 30);
    if (!matches.length) {
      list.innerHTML = `<p style="color:var(--text-muted);text-align:center;padding:20px 0;">No games found.</p>`;
      return;
    }
    list.innerHTML = matches.map((g) => {
      const has = ownedIds.has(String(g.id));
      return `
        <div class="picker-item">
          <div>
            <strong>${esc(g.name)}</strong> ${g.year ? `<span style="color:var(--text-dim);font-size:0.8rem;">(${g.year})</span>` : ''}
            <div class="picker-item-meta">${formatPlayers(g.p)} · ${formatTime(g.t)}${g.w ? ` · ⚖️ ${g.w.toFixed(1)}` : ''}</div>
          </div>
          <button type="button" class="btn btn-sm ${has ? 'btn-ghost' : 'btn-primary'} btn-db-add" data-id="${esc(g.id)}" ${has ? 'disabled' : ''}>
            ${has ? 'Added ✓' : '+ Add'}
          </button>
        </div>
      `;
    }).join('');

    list.querySelectorAll('.btn-db-add').forEach((btn) => {
      btn.addEventListener('click', () => {
        const g = getGameById(btn.dataset.id);
        if (g) {
          upsertGames([{ ...g, source: 'db' }]);
          renderCollection();
          renderList();
          showToast(`Added ${g.name}`);
        }
      });
    });
  };

  input.addEventListener('input', renderList);
  renderList();
  setTimeout(() => input.focus(), 30);
}

function openManualGameModal() {
  const { card, close } = openModal(`
    <div class="modal-header">
      <h2>Add &amp; Describe a Game</h2>
      <button type="button" class="icon-btn" data-close-modal aria-label="Close">✕</button>
    </div>
    <form id="manual-game-form">
      <div class="form-group">
        <label class="form-label" for="mg-name">Game Name</label>
        <input type="text" id="mg-name" class="input" required placeholder="e.g. Heat: Pedal to the Metal">
      </div>
      <div class="form-row-2 form-group">
        <div>
          <label class="form-label" for="mg-minp">Min Players</label>
          <select id="mg-minp" class="input">
            ${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}" ${n === 2 ? 'selected' : ''}>${n}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="form-label" for="mg-maxp">Max Players</label>
          <select id="mg-maxp" class="input">
            ${[1, 2, 3, 4, 5, 6, 7, 8, 10, 12].map((n) => `<option value="${n}" ${n === 4 ? 'selected' : ''}>${n}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-row-2 form-group">
        <div>
          <label class="form-label" for="mg-time">Typical Play Time</label>
          <select id="mg-time" class="input">
            ${TIME_OPTIONS.map((o, idx) => `<option value="${o.id}" ${idx === 1 ? 'selected' : ''}>${o.emoji} ${esc(o.label)} (${esc(o.sub)})</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="form-label" for="mg-weight">Complexity / Weight</label>
          <select id="mg-weight" class="input">
            ${WEIGHT_OPTIONS.map((o, idx) => `<option value="${o.value}" ${idx === 2 ? 'selected' : ''}>${o.emoji} ${esc(o.label)}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">Game Mode</label>
        <div class="chip-grid" id="mg-mode-group">
          <button type="button" class="chip-btn selected" data-mode="competitive">⚔️ Competitive</button>
          <button type="button" class="chip-btn" data-mode="coop">🤝 Cooperative</button>
          <button type="button" class="chip-btn" data-mode="team">👥 Team / Semi-coop</button>
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">Play Styles (pick any that fit)</label>
        <div class="chip-grid" id="mg-styles-group">
          ${STYLES.map((s) => `<button type="button" class="chip-btn" data-style="${s.id}">${s.emoji} ${esc(s.label)}</button>`).join('')}
        </div>
      </div>
      <div class="form-row-2 form-group">
        <div>
          <label class="form-label" for="mg-luck">Luck Level</label>
          <select id="mg-luck" class="input">
            ${LUCK_OPTIONS.map((o, idx) => `<option value="${o.value}" ${idx === 1 ? 'selected' : ''}>${o.emoji} ${esc(o.label)}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="form-label" for="mg-inter">Player Interaction</label>
          <select id="mg-inter" class="input">
            ${INTERACTION_OPTIONS.map((o, idx) => `<option value="${o.value}" ${idx === 1 ? 'selected' : ''}>${o.emoji} ${esc(o.label)}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">Themes (optional)</label>
        <div class="chip-grid" id="mg-themes-group">
          ${THEME_GROUPS.map((t) => `<button type="button" class="chip-btn" data-theme="${t.id}">${t.emoji} ${esc(t.label)}</button>`).join('')}
        </div>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:18px;">
        <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
        <button type="submit" class="btn btn-primary">Save to Collection</button>
      </div>
    </form>
  `);

  let selectedMode = 'competitive';
  card.querySelectorAll('#mg-mode-group .chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedMode = btn.dataset.mode;
      card.querySelectorAll('#mg-mode-group .chip-btn').forEach((b) => b.classList.toggle('selected', b === btn));
    });
  });

  const selectedStyles = new Set();
  card.querySelectorAll('#mg-styles-group .chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.style;
      if (selectedStyles.has(id)) selectedStyles.delete(id);
      else selectedStyles.add(id);
      btn.classList.toggle('selected', selectedStyles.has(id));
    });
  });

  const selectedThemes = new Set();
  card.querySelectorAll('#mg-themes-group .chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.theme;
      if (selectedThemes.has(id)) selectedThemes.delete(id);
      else selectedThemes.add(id);
      btn.classList.toggle('selected', selectedThemes.has(id));
    });
  });

  card.querySelector('#manual-game-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = card.querySelector('#mg-name').value.trim();
    if (!name) return;
    const minP = Number(card.querySelector('#mg-minp').value);
    const maxP = Math.max(minP, Number(card.querySelector('#mg-maxp').value));
    const timeOpt = TIME_OPTIONS.find((o) => o.id === card.querySelector('#mg-time').value) || TIME_OPTIONS[1];
    const weight = Number(card.querySelector('#mg-weight').value);
    const luck = Number(card.querySelector('#mg-luck').value);
    const interaction = Number(card.querySelector('#mg-inter').value);

    const profile = profileFromTraits({
      mode: selectedMode,
      styles: [...selectedStyles],
      luck,
      interaction,
    });

    const tMin = timeOpt.win[0] || 20;
    const tMax = Math.min(timeOpt.win[1], 180);

    upsertGames([{
      id: `custom_${Date.now()}`,
      name,
      w: weight,
      r: 0,
      ra: 0,
      p: [minP, maxP],
      bp: [],
      gp: [],
      t: [tMin, tMax],
      m: [],
      st: profile.st,
      lu: profile.lu,
      in: profile.in,
      mo: profile.mo,
      th: [...selectedThemes],
      source: 'manual',
    }]);
    close();
    renderCollection();
    showToast(`Added ${name} to your collection!`);
  });
}
