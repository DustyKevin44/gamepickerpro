/**
 * App entrypoint & screen router.
 */
import { loadDB, esc } from './db.js';
import { state, loadCollection, resetSession, showToast } from './state.js';
import { initCollection, renderCollection, updateNavCount } from './collection.js';
import { initSession, renderSetup, renderCurtain, renderQuiz } from './session.js';
import { initResults, renderResults } from './results.js';

const SCREENS = ['collection', 'setup', 'curtain', 'quiz', 'results'];

function navigate(screen) {
  state.screen = screen;

  for (const s of SCREENS) {
    const el = document.getElementById(`screen-${s}`);
    if (el) el.classList.toggle('hidden', s !== screen);
  }

  // Hide top nav during private voting / curtain so players can't accidentally navigate away
  const nav = document.getElementById('topbar-nav');
  const isPrivate = screen === 'curtain' || screen === 'quiz';
  if (nav) nav.classList.toggle('hidden', isPrivate);

  document.querySelectorAll('.nav-pill').forEach((pill) => {
    pill.classList.toggle('active', pill.dataset.screen === screen);
  });

  window.scrollTo({ top: 0, behavior: 'instant' });

  if (screen === 'collection') renderCollection();
  else if (screen === 'setup') renderSetup();
  else if (screen === 'curtain') renderCurtain();
  else if (screen === 'quiz') renderQuiz();
  else if (screen === 'results') renderResults(true);
}

async function boot() {
  const loading = document.getElementById('loading-banner');
  try {
    await loadDB();
    loadCollection();
    updateNavCount();

    initCollection(navigate);
    initSession(navigate);
    initResults(navigate);

    document.getElementById('nav-collection')?.addEventListener('click', () => navigate('collection'));
    document.getElementById('nav-setup')?.addEventListener('click', () => {
      if (state.collection.length === 0) {
        showToast('Add at least one game to your collection first.');
        navigate('collection');
        return;
      }
      navigate('setup');
    });
    document.getElementById('brand-btn')?.addEventListener('click', () => {
      if (state.screen === 'curtain' || state.screen === 'quiz') {
        if (!confirm('Leave private voting and return to your collection? Current answers will be discarded.')) {
          return;
        }
        resetSession(true);
      }
      navigate('collection');
    });

    if (loading) loading.classList.add('hidden');
    navigate('collection');
  } catch (err) {
    console.error(err);
    if (loading) {
      loading.innerHTML = `<span style="color:#fca5a5;">Failed to initialize app: ${esc(err.message)}</span>`;
    }
  }
}

boot();
