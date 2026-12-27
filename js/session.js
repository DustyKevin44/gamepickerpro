/**
 * Game Night Setup, Privacy Curtain Handoff, and Adaptive Private Questionnaire.
 */
import { questionsForPlayerCount, questionnaireModeLabel } from './questions.js';
import { formatPlayers, formatTime, esc } from './db.js';
import {
  state, playerLabel, getTonightGames, resetSession,
} from './state.js';

let onNavigate = () => {};
let gamePickerQuery = '';
let autoAdvanceTimer = null;

function clearAutoAdvance() {
  if (autoAdvanceTimer) {
    clearTimeout(autoAdvanceTimer);
    autoAdvanceTimer = null;
  }
}

export function initSession(navigate) {
  onNavigate = navigate;
}

function createFreshDraft() {
  return {
    time: null,
    weight: null,
    styles: [],
    luck: null,
    interaction: null,
    newGame: null,
    themes: [],
    want: null,
    veto: null,
  };
}

function gamesFittingPlayerCount(games, n) {
  return games.filter((g) => {
    const [pmin, pmax] = g.p || [0, 0];
    if (pmin && n < pmin) return false;
    if (pmax && n > pmax) return false;
    return true;
  });
}

/* ==========================================================================
   1. Game Night Setup Screen
   ========================================================================== */

export function renderSetup() {
  const root = document.getElementById('screen-setup');
  const total = state.collection.length;
  const enabledCount = state.collection.filter((g) => g.enabled !== false).length;
  const n = state.session.playerCount;
  const tonight = getTonightGames();
  const fitting = gamesFittingPlayerCount(tonight, n);
  const mode = questionnaireModeLabel(n, { includeVeto: state.session.enableVeto });

  const avatars = Array.from({ length: n }, (_, i) => {
    const p = playerLabel(i);
    return `<span class="avatar-chip">${p.emoji} ${p.name}</span>`;
  }).join('');

  root.innerHTML = `
    <div class="setup-wrap">
      <div class="section-header">
        <div>
          <h1 class="section-title">Game Night Setup</h1>
          <p class="section-sub">Everyone answers privately on this device. No typed names, no peeking.</p>
        </div>
      </div>

      <div class="card setup-card">
        <div>
          <h3>How many players tonight?</h3>
          <div class="player-count-grid" id="player-count-grid">
            ${Array.from({ length: 10 }, (_, idx) => {
              const count = idx + 1;
              return `<button type="button" class="count-pill ${count === n ? 'selected' : ''}" data-count="${count}">${count}</button>`;
            }).join('')}
          </div>
          <div class="avatar-strip">${avatars}</div>
        </div>

        <div>
          <h3>Which games are on the table?</h3>
          <div class="pool-options">
            <button type="button" class="pool-card ${!state.session.useSubset ? 'selected' : ''}" id="pool-all">
              <strong>Whole collection</strong>
              <span>${total} ${total === 1 ? 'game' : 'games'}</span>
            </button>
            <button type="button" class="pool-card ${state.session.useSubset ? 'selected' : ''}" id="pool-subset">
              <strong>Tonight's shelf only</strong>
              <span>${enabledCount} toggled ${enabledCount === 1 ? 'game' : 'games'}</span>
            </button>
          </div>
        </div>

        <div>
          <h3>Secret Veto</h3>
          <div class="pool-options">
            <button type="button" class="pool-card ${state.session.enableVeto ? 'selected' : ''}" id="veto-on">
              <strong>🤫 Secret Veto enabled</strong>
              <span>Each player can quietly block 1 game</span>
            </button>
            <button type="button" class="pool-card ${!state.session.enableVeto ? 'selected' : ''}" id="veto-off">
              <strong>⚡ No Veto (faster)</strong>
              <span>Skip the veto step for everyone</span>
            </button>
          </div>
        </div>

        <div class="setup-summary ${fitting.length === 0 ? 'warn' : ''}">
          ${fitting.length > 0
            ? `🎲 <strong>${fitting.length}</strong> of ${tonight.length} games support ${n} ${n === 1 ? 'player' : 'players'} · ⚡ <strong>${mode.label}</strong> quiz (${mode.count} quick questions/player).`
            : `⚠️ None of your selected games support ${n} ${n === 1 ? 'player' : 'players'}. Add more games or adjust player count.`}
        </div>

        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;">
          <button type="button" class="btn btn-ghost" id="btn-setup-back">← My Collection</button>
          <button type="button" class="btn btn-primary btn-lg" id="btn-begin-voting" ${fitting.length === 0 ? 'disabled' : ''}>
            Start Private Voting →
          </button>
        </div>
      </div>
    </div>
  `;

  root.querySelectorAll('.count-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.session.playerCount = Number(btn.dataset.count);
      renderSetup();
    });
  });

  root.querySelector('#pool-all')?.addEventListener('click', () => {
    state.session.useSubset = false;
    renderSetup();
  });

  root.querySelector('#pool-subset')?.addEventListener('click', () => {
    state.session.useSubset = true;
    renderSetup();
  });

  root.querySelector('#veto-on')?.addEventListener('click', () => {
    state.session.enableVeto = true;
    renderSetup();
  });

  root.querySelector('#veto-off')?.addEventListener('click', () => {
    state.session.enableVeto = false;
    renderSetup();
  });

  root.querySelector('#btn-setup-back')?.addEventListener('click', () => onNavigate('collection'));

  root.querySelector('#btn-begin-voting')?.addEventListener('click', () => {
    resetSession(true);
    state.session.currentPlayer = 0;
    state.session.currentQuestion = 0;
    state.session.draft = null;
    onNavigate('curtain');
  });
}

/* ==========================================================================
   2. Privacy Curtain Screen
   ========================================================================== */

export function renderCurtain() {
  const root = document.getElementById('screen-curtain');
  const { playerCount, currentPlayer, answers } = state.session;
  const allDone = answers.length >= playerCount;

  if (allDone) {
    root.innerHTML = `
      <div class="curtain-wrap">
        <div class="card curtain-card">
          <div class="curtain-avatar" aria-hidden="true">🎉</div>
          <div class="curtain-eyebrow">All ${playerCount} ${playerCount === 1 ? 'player' : 'players'} locked in</div>
          <h1 class="curtain-title">Ready to reveal!</h1>
          <p class="curtain-sub">Everyone's answers are safely sealed. Gather around the screen to see tonight's pick.</p>
          <div class="curtain-actions">
            <button type="button" class="btn btn-primary btn-lg" id="btn-reveal-results">
              🎲 Reveal Tonight's Game
            </button>
            <button type="button" class="btn btn-ghost btn-sm" id="btn-curtain-cancel">Start over</button>
          </div>
        </div>
      </div>
    `;
    root.querySelector('#btn-reveal-results')?.addEventListener('click', () => onNavigate('results'));
    root.querySelector('#btn-curtain-cancel')?.addEventListener('click', () => {
      resetSession(true);
      onNavigate('setup');
    });
    return;
  }

  const p = playerLabel(currentPlayer);
  const isFirst = currentPlayer === 0;

  root.innerHTML = `
    <div class="curtain-wrap">
      <div class="card curtain-card">
        <div class="curtain-avatar" aria-hidden="true">${p.emoji}</div>
        <div class="curtain-eyebrow">Privacy Lock · Player ${currentPlayer + 1} of ${playerCount}</div>
        <h1 class="curtain-title">${isFirst ? `Hand the phone to ${p.full}` : `Pass the phone to ${p.full}`}</h1>
        <p class="curtain-sub">
          ${isFirst
            ? 'Your answers are private and never shown individually.'
            : 'Previous player\u2019s answers are locked away and hidden.'}
        </p>
        <div class="curtain-actions">
          <button type="button" class="btn btn-primary btn-lg" id="btn-unlock-player">
            Tap when you're ${p.full}
          </button>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-curtain-cancel">Cancel game night</button>
        </div>
      </div>
    </div>
  `;

  root.querySelector('#btn-unlock-player')?.addEventListener('click', () => {
    state.session.currentQuestion = 0;
    state.session.draft = createFreshDraft();
    gamePickerQuery = '';
    onNavigate('quiz');
  });

  root.querySelector('#btn-curtain-cancel')?.addEventListener('click', () => {
    if (answers.length === 0 || confirm('Cancel this game night and discard answers?')) {
      resetSession(true);
      onNavigate('setup');
    }
  });
}

/* ==========================================================================
   3. Private Questionnaire Screen
   ========================================================================== */

export function renderQuiz() {
  clearAutoAdvance();
  const root = document.getElementById('screen-quiz');
  const { currentPlayer, currentQuestion, draft, playerCount, enableVeto } = state.session;
  const activeQuestions = questionsForPlayerCount(playerCount, { includeVeto: enableVeto });
  const q = activeQuestions[currentQuestion];
  const p = playerLabel(currentPlayer);
  const pct = Math.round(((currentQuestion + 1) / activeQuestions.length) * 100);
  const isLast = currentQuestion === activeQuestions.length - 1;

  const canProceed = isQuestionAnswered(q, draft);

  root.innerHTML = `
    <div class="quiz-wrap">
      <div class="quiz-header">
        <span class="player-badge">${p.emoji} ${p.name}</span>
        <span class="quiz-step-label">Question ${currentQuestion + 1} of ${activeQuestions.length}</span>
      </div>
      <div class="progress-track">
        <div class="progress-fill" style="width:${pct}%"></div>
      </div>

      <div class="card quiz-card ${q.danger ? 'danger-card' : ''}">
        <h2 class="quiz-title">${esc(q.title)}</h2>
        ${q.subtitle ? `<p class="quiz-subtitle">${esc(q.subtitle)}</p>` : '<div style="height:12px;"></div>'}

        <div id="quiz-body">
          ${renderQuestionBody(q, draft, playerCount)}
        </div>

        <div class="quiz-footer">
          <button type="button" class="btn btn-ghost" id="btn-q-back">
            ${currentQuestion === 0 ? '← Lock screen' : '← Back'}
          </button>
          <button type="button" class="btn ${isLast ? 'btn-primary' : 'btn-primary'}" id="btn-q-next" ${canProceed ? '' : 'disabled'}>
            ${isLast ? 'Submit & Lock Answers 🔒' : 'Next →'}
          </button>
        </div>
      </div>
    </div>
  `;

  bindQuestionEvents(root, q, activeQuestions);
}

function isQuestionAnswered(q, draft) {
  if (!draft) return false;
  if (q.type === 'single') return draft[q.id] != null;
  // styles has 'meh' defaults; multi, want, veto are all optional/skippable
  return true;
}

function renderQuestionBody(q, draft, playerCount) {
  if (q.type === 'single') {
    const val = draft[q.id];
    return `
      <div class="choice-list">
        ${q.options.map((opt) => `
          <button type="button" class="choice-btn ${val === opt.id ? 'selected' : ''}" data-opt="${esc(opt.id)}">
            <span class="choice-emoji" aria-hidden="true">${opt.emoji}</span>
            <span class="choice-text">
              <strong>${esc(opt.label)}</strong>
              ${opt.sub ? `<span>${esc(opt.sub)}</span>` : ''}
            </span>
          </button>
        `).join('')}
      </div>
    `;
  }

  if (q.type === 'styles') {
    return `
      <div class="rating-legend">
        ${q.ratings.map((r) => `<span>${r.emoji} ${esc(r.label)}</span>`).join('')}
      </div>
      <div class="style-rows">
        ${q.styles.map((st) => {
          const cur = draft.styles?.[st.id] || 'meh';
          return `
            <div class="style-row">
              <div class="style-info">
                <strong>${st.emoji} ${esc(st.label)}</strong>
                <span>${esc(st.desc)}</span>
              </div>
              <div class="rating-pills">
                ${q.ratings.map((r) => `
                  <button
                    type="button"
                    class="rating-pill ${cur === r.id ? 'selected' : ''}"
                    data-style="${esc(st.id)}"
                    data-rating="${esc(r.id)}"
                    title="${esc(r.label)}"
                    aria-label="${esc(st.label)}: ${esc(r.label)}"
                  >${r.emoji}</button>
                `).join('')}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  if (q.type === 'multi') {
    const picked = new Set(draft[q.id] || []);
    return `
      <div class="chip-grid">
        <button type="button" class="chip-btn ${picked.size === 0 ? 'selected' : ''}" id="btn-multi-none">
          ✨ ${esc(q.noneLabel || 'No preference')}
        </button>
        ${q.options.map((opt) => `
          <button type="button" class="chip-btn ${picked.has(opt.id) ? 'selected' : ''}" data-multi="${esc(opt.id)}">
            ${opt.emoji} ${esc(opt.label)}
          </button>
        `).join('')}
      </div>
    `;
  }

  if (q.type === 'game') {
    const tonight = getTonightGames();
    const eligible = gamesFittingPlayerCount(tonight, playerCount);
    const pool = eligible.length ? eligible : tonight;
    const query = gamePickerQuery.trim().toLowerCase();
    const filtered = query ? pool.filter((g) => g.name.toLowerCase().includes(query)) : pool;
    const selectedId = draft[q.id];

    return `
      <div class="game-picker-search">
        <input type="search" id="picker-search-input" class="input" placeholder="Filter tonight's ${pool.length} games…" value="${esc(gamePickerQuery)}">
      </div>
      <div class="game-picker-list">
        <button type="button" class="picker-item ${selectedId == null ? 'selected' : ''}" data-game-pick="">
          <strong>${q.danger ? '✌️ ' : '✨ '}${esc(q.noneLabel || 'No preference')}</strong>
          <span class="picker-item-meta">Skip</span>
        </button>
        ${filtered.map((g) => {
          const isSel = selectedId != null && String(selectedId) === String(g.id);
          return `
            <button type="button" class="picker-item ${isSel ? `selected ${q.danger ? 'danger' : ''}` : ''}" data-game-pick="${esc(g.id)}">
              <strong>${esc(g.name)}</strong>
              <span class="picker-item-meta">${formatPlayers(g.p)} · ${formatTime(g.t)}</span>
            </button>
          `;
        }).join('')}
      </div>
    `;
  }

  return '';
}

function advanceQuestion(activeQuestions) {
  clearAutoAdvance();
  if (state.screen !== 'quiz' || !state.session.draft) return;
  const isLast = state.session.currentQuestion === activeQuestions.length - 1;
  if (isLast) {
    // Lock player's answers and immediately clear draft before handoff
    state.session.answers.push(structuredClone(state.session.draft));
    state.session.draft = null;
    state.session.currentPlayer++;
    state.session.currentQuestion = 0;
    gamePickerQuery = '';
    onNavigate('curtain');
  } else {
    state.session.currentQuestion++;
    gamePickerQuery = '';
    renderQuiz();
  }
}

function bindQuestionEvents(root, q, activeQuestions) {
  const { draft } = state.session;

  if (q.type === 'single') {
    root.querySelectorAll('.choice-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        draft[q.id] = btn.dataset.opt;
        renderQuiz();
        autoAdvanceTimer = setTimeout(() => advanceQuestion(activeQuestions), 140);
      });
    });
  } else if (q.type === 'styles') {
    root.querySelectorAll('.rating-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        draft.styles[btn.dataset.style] = btn.dataset.rating;
        renderQuiz();
      });
    });
  } else if (q.type === 'multi') {
    root.querySelector('#btn-multi-none')?.addEventListener('click', () => {
      draft[q.id] = [];
      renderQuiz();
    });
    root.querySelectorAll('[data-multi]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.multi;
        const arr = draft[q.id] || [];
        if (arr.includes(id)) draft[q.id] = arr.filter((x) => x !== id);
        else draft[q.id] = [...arr, id];
        renderQuiz();
      });
    });
  } else if (q.type === 'game') {
    const search = root.querySelector('#picker-search-input');
    search?.addEventListener('input', (e) => {
      gamePickerQuery = e.target.value;
      const pos = e.target.selectionStart;
      renderQuiz();
      const next = document.getElementById('picker-search-input');
      if (next) {
        next.focus();
        next.setSelectionRange(pos, pos);
      }
    });
    root.querySelectorAll('[data-game-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.gamePick;
        draft[q.id] = val === '' ? null : val;
        renderQuiz();
        if (q.id === 'want') {
          autoAdvanceTimer = setTimeout(() => advanceQuestion(activeQuestions), 140);
        }
      });
    });
  }

  root.querySelector('#btn-q-back')?.addEventListener('click', () => {
    clearAutoAdvance();
    if (state.session.currentQuestion === 0) {
      state.session.draft = null;
      onNavigate('curtain');
    } else {
      state.session.currentQuestion--;
      gamePickerQuery = '';
      renderQuiz();
    }
  });

  root.querySelector('#btn-q-next')?.addEventListener('click', () => {
    if (!isQuestionAnswered(q, draft)) return;
    advanceQuestion(activeQuestions);
  });
}
