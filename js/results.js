/**
 * Reveal & Results screen:
 * - Animated shuffle / card-flip reveal
 * - Winner hero card, group happiness meter, anonymous "why" bullets & warnings
 * - Top 10 ranked list (secret vetoes silently omitted)
 * - Near-tie re-roll button using reroll()
 */
import { rankGames, reroll, GROUP } from './scoring.js';
import { getDB, topStylesFor, formatPlayers, formatTime, esc } from './db.js';
import { state, getTonightGames, resetSession, showToast } from './state.js';

let onNavigate = () => {};
let shuffleTimer = null;

export function initResults(navigate) {
  onNavigate = navigate;
}

export function renderResults(withAnimation = true) {
  const root = document.getElementById('screen-results');
  if (shuffleTimer) {
    clearInterval(shuffleTimer);
    shuffleTimer = null;
  }

  // Compute ranking once per completed voting session
  if (!state.session.result) {
    const tonight = getTonightGames();
    const mechanicNames = getDB()?.mechanics || [];
    const res = rankGames(tonight, state.session.answers, { mechanicNames });
    state.session.result = res;
    state.session.topOrder = res.top.slice();
  }

  const res = state.session.result;
  const top = state.session.topOrder;

  if (!top.length) {
    root.innerHTML = `
      <div class="results-wrap">
        <div class="card empty-state">
          <div class="empty-state-icon">🤷</div>
          <h2>No games left to pick!</h2>
          <p>Between player count filters and secret vetoes, no games remained in tonight's pool. Try adding more games or running a new vote.</p>
          <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary" id="btn-empty-new-night">New Game Night</button>
            <button type="button" class="btn btn-secondary" id="btn-empty-collection">My Collection</button>
          </div>
        </div>
      </div>
    `;
    root.querySelector('#btn-empty-new-night')?.addEventListener('click', () => {
      resetSession(true);
      onNavigate('setup');
    });
    root.querySelector('#btn-empty-collection')?.addEventListener('click', () => {
      resetSession(true);
      onNavigate('collection');
    });
    return;
  }

  if (withAnimation) {
    playRevealAnimation(root, top, res);
  } else {
    renderResultsContent(root, top, res, false);
  }
}

function playRevealAnimation(root, top, res) {
  const candidates = top.slice(0, Math.min(top.length, 6)).map((e) => e.game.name);
  let tick = 0;

  root.innerHTML = `
    <div class="results-wrap">
      <div class="reveal-stage">
        <div class="winner-card shuffling" style="text-align:center;padding:56px 24px;">
          <div class="winner-eyebrow" style="justify-content:center;">🎲 Shuffling the table…</div>
          <div class="winner-title" id="shuffle-title">${esc(candidates[0])}</div>
        </div>
      </div>
    </div>
  `;

  const titleEl = root.querySelector('#shuffle-title');
  shuffleTimer = setInterval(() => {
    tick++;
    if (titleEl) titleEl.textContent = candidates[tick % candidates.length];
    if (tick >= 7) {
      clearInterval(shuffleTimer);
      shuffleTimer = null;
      renderResultsContent(root, top, res, true);
    }
  }, 130);
}

function renderResultsContent(root, top, res, animateFlip) {
  const winner = top[0];
  const g = winner.game;
  const n = state.session.answers.length;
  const matchPct = Math.round(winner.score * 100);
  const happyPct = Math.round(winner.happiness * 100);
  const happyPlayers = Math.round(winner.happiness * n);
  const styles = topStylesFor(g, 3);
  const rating = g.r > 0 ? g.r : g.ra;

  const bestScore = Math.max(...top.map((t) => t.score));
  const closeTieCount = top.filter((t) => bestScore - t.score <= GROUP.tieWindow).length;
  const canReroll = closeTieCount >= 2;

  root.innerHTML = `
    <div class="results-wrap">
      <div class="reveal-stage">
        <article class="winner-card ${animateFlip ? 'flipped' : ''}">
          <div class="winner-eyebrow">🏆 Tonight's Pick</div>
          <div class="winner-header">
            <div>
              <h1 class="winner-title">${esc(g.name)}</h1>
              <div class="game-meta-row" style="margin-top:10px;">
                <span class="badge">👥 ${formatPlayers(g.p)}</span>
                <span class="badge">⏱️ ${formatTime(g.t)}</span>
                ${g.w > 0 ? `<span class="badge">⚖️ ${g.w.toFixed(1)}/5</span>` : ''}
                ${rating > 0 ? `<span class="badge badge-rating">⭐ ${rating.toFixed(1)} BGG</span>` : ''}
                ${styles.map((s) => `<span class="badge badge-accent">${s.emoji} ${esc(s.label)}</span>`).join('')}
              </div>
            </div>
            <div class="match-pill">${matchPct}% match</div>
          </div>

          <div class="happiness-box">
            <div class="happiness-top">
              <span>Group Happiness</span>
              <span>${happyPct}% (${happyPlayers} of ${n} ${n === 1 ? 'player' : 'players'} happy)</span>
            </div>
            <div class="meter-track">
              <div class="meter-fill" style="width:${happyPct}%"></div>
            </div>
          </div>

          ${(winner.reasons?.length || winner.warnings?.length) ? `
            <ul class="reason-list">
              ${(winner.reasons || []).map((r) => `<li><span>${r.icon}</span><span>${esc(r.text)}</span></li>`).join('')}
              ${(winner.warnings || []).map((w) => `<li class="warning"><span>${w.icon}</span><span>${esc(w.text)}</span></li>`).join('')}
            </ul>
          ` : ''}

          <div class="winner-actions">
            <button type="button" class="btn btn-primary" id="btn-reroll" ${canReroll ? '' : 'disabled'} title="${canReroll ? `${closeTieCount} close contenders` : 'Clear winner — no near ties'}">
              🎲 Re-roll near-tie${canReroll ? ` (${closeTieCount})` : ''}
            </button>
            <button type="button" class="btn btn-secondary" id="btn-new-night">🔄 New Game Night</button>
            <button type="button" class="btn btn-ghost" id="btn-results-coll">My Collection</button>
          </div>
        </article>
      </div>

      <div class="top10-heading">
        <h2>Top ${top.length} for Tonight</h2>
        <span class="badge">${res.considered} considered</span>
      </div>

      <div class="top10-list" id="top10-list">
        ${top.map((entry, idx) => renderRankRow(entry, idx)).join('')}
      </div>
    </div>
  `;

  root.querySelector('#btn-reroll')?.addEventListener('click', () => {
    const next = reroll(state.session.topOrder);
    if (next[0].game.id !== state.session.topOrder[0].game.id) {
      state.session.topOrder = next;
      renderResultsContent(root, next, res, true);
      showToast(`Re-rolled to ${next[0].game.name}!`);
    }
  });

  root.querySelector('#btn-new-night')?.addEventListener('click', () => {
    resetSession(true);
    onNavigate('setup');
  });

  root.querySelector('#btn-results-coll')?.addEventListener('click', () => {
    resetSession(true);
    onNavigate('collection');
  });
}

function renderRankRow(entry, idx) {
  const g = entry.game;
  const pct = Math.round(entry.score * 100);
  const rating = g.r > 0 ? g.r : g.ra;
  const topReasons = (entry.reasons || []).slice(0, 3);
  return `
    <div class="card rank-row ${idx === 0 ? 'is-first' : ''}" data-game-id="${esc(g.id)}">
      <div class="rank-num">${idx + 1}</div>
      <div class="rank-body">
        <div class="rank-top">
          <div class="rank-name">${esc(g.name)}</div>
          <div class="rank-score">${pct}%</div>
        </div>
        <div class="game-meta-row" style="margin-top:6px;">
          <span class="badge">👥 ${formatPlayers(g.p)}</span>
          <span class="badge">⏱️ ${formatTime(g.t)}</span>
          ${g.w > 0 ? `<span class="badge">⚖️ ${g.w.toFixed(1)}</span>` : ''}
          ${rating > 0 ? `<span class="badge badge-rating">⭐ ${rating.toFixed(1)}</span>` : ''}
        </div>
        ${topReasons.length ? `
          <div class="rank-reasons">
            ${topReasons.map((r) => `<span class="badge">${r.icon} ${esc(r.text)}</span>`).join('')}
          </div>
        ` : ''}
      </div>
    </div>
  `;
}
