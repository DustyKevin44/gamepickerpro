/**
 * Questionnaire definitions. Pure data (no DOM) so both the UI and the scoring
 * engine can import it. Every question is multiple choice.
 */
import { STYLES, THEME_GROUPS } from './style-map.js';

export const TIME_OPTIONS = [
  { id: '30', emoji: '⚡', label: 'Quick', sub: 'Up to 30 min', win: [0, 30] },
  { id: '60', emoji: '☕', label: 'An hour-ish', sub: '30 – 60 min', win: [30, 60] },
  { id: '120', emoji: '🍕', label: 'A proper session', sub: '1 – 2 hours', win: [60, 120] },
  { id: '240', emoji: '🌙', label: 'All night', sub: '2 hours +', win: [120, 300] },
];

export const WEIGHT_OPTIONS = [
  { id: 'feather', emoji: '🪶', label: 'Feather-light', sub: 'Explain in 2 minutes', value: 1.3 },
  { id: 'light', emoji: '🎈', label: 'Light', sub: 'Easy, a few decisions', value: 1.9 },
  { id: 'medium', emoji: '⚖️', label: 'Medium', sub: 'Some meaty choices', value: 2.6 },
  { id: 'meaty', emoji: '🥩', label: 'Meaty', sub: 'Real strategy', value: 3.4 },
  { id: 'brain', emoji: '🧠', label: 'Brain-burner', sub: 'Bring it on', value: 4.2 },
];

export const STYLE_RATINGS = [
  { id: 'love', emoji: '😍', label: 'Love', value: 1 },
  { id: 'like', emoji: '🙂', label: 'Like', value: 0.5 },
  { id: 'meh', emoji: '😐', label: 'Meh', value: 0 },
  { id: 'no', emoji: '🙅', label: 'Not tonight', value: -1 },
];

export const LUCK_OPTIONS = [
  { id: 'dice', emoji: '🎲', label: 'Bring on the dice', sub: 'Chaos is fun', value: 0.85 },
  { id: 'some', emoji: '🍀', label: 'Some luck is fine', sub: 'Keeps it exciting', value: 0.55 },
  { id: 'skill', emoji: '🎯', label: 'Mostly skill', sub: 'Little randomness', value: 0.3 },
  { id: 'pure', emoji: '♟️', label: 'Pure skill', sub: 'Best player wins', value: 0.1 },
];

export const INTERACTION_OPTIONS = [
  { id: 'alone', emoji: '🧘', label: 'Leave me alone', sub: 'Build my own thing', value: 0.15 },
  { id: 'little', emoji: '👀', label: 'A little', sub: 'Some indirect competition', value: 0.4 },
  { id: 'plenty', emoji: '🗣️', label: 'Plenty', sub: 'Lots of back and forth', value: 0.65 },
  { id: 'face', emoji: '🔥', label: 'In-your-face', sub: 'Attack, steal, negotiate', value: 0.9 },
];

export const NEWGAME_OPTIONS = [
  { id: 'yes', emoji: '✨', label: 'Yes please', sub: 'Teach me something new' },
  { id: 'easy', emoji: '👌', label: 'If it\u2019s easy', sub: 'Nothing too heavy to learn' },
  { id: 'known', emoji: '🏠', label: 'Only games we know', sub: 'No rules explanations tonight' },
];

/**
 * Ordered question list. `type`:
 *  - single: pick exactly one option
 *  - styles: rate every style
 *  - multi: pick any (or none)
 *  - game: pick one game from tonight's games or skip
 */
export const QUESTIONS = [
  { id: 'time', type: 'single', title: 'How much time are you up for?', options: TIME_OPTIONS },
  { id: 'weight', type: 'single', title: 'How heavy should it be?', options: WEIGHT_OPTIONS },
  {
    id: 'styles',
    type: 'multi',
    title: 'What play styles sound good?',
    subtitle: 'Tap any you\u2019re in the mood for — or skip',
    options: STYLES,
    noneLabel: 'Any style',
  },
  { id: 'luck', type: 'single', title: 'Luck or skill?', options: LUCK_OPTIONS },
  { id: 'interaction', type: 'single', title: 'How much player interaction?', options: INTERACTION_OPTIONS },
  { id: 'newGame', type: 'single', title: 'Up for learning a new game?', options: NEWGAME_OPTIONS },
  {
    id: 'themes',
    type: 'multi',
    title: 'Any theme you\u2019re in the mood for?',
    subtitle: 'Tap any number — or none',
    options: THEME_GROUPS,
    noneLabel: 'No preference',
  },
  {
    id: 'want',
    type: 'game',
    title: 'Which game do you most want to play?',
    subtitle: 'We\u2019ll favour games like it (co-op vs PvP, style, weight…)',
    noneLabel: 'No preference',
  },
  {
    id: 'veto',
    type: 'game',
    optional: true,
    title: 'Secret veto',
    subtitle: 'Optional. Pick one game you really don\u2019t want — it will be quietly removed from the top 10.',
    noneLabel: 'No veto',
    danger: true,
  },
];

export const byId = (list, id) => list.find((o) => o.id === id);

const EXPRESS_IDS = new Set(['time', 'weight', 'styles', 'want', 'veto']);
const STREAMLINED_IDS = new Set(['time', 'weight', 'styles', 'interaction', 'newGame', 'want', 'veto']);

/**
 * Adaptive question list based on group size so larger groups finish faster
 * while keeping the highest-weight signals and optional Secret Veto.
 */
export function questionsForPlayerCount(playerCount = 3, opts = {}) {
  const includeVeto = opts.includeVeto !== false;
  let list = QUESTIONS;
  if (playerCount >= 6) list = QUESTIONS.filter((q) => EXPRESS_IDS.has(q.id));
  else if (playerCount >= 4) list = QUESTIONS.filter((q) => STREAMLINED_IDS.has(q.id));
  return includeVeto ? list : list.filter((q) => q.id !== 'veto');
}

export function questionnaireModeLabel(playerCount = 3, opts = {}) {
  const count = questionsForPlayerCount(playerCount, opts).length;
  if (playerCount >= 6) return { label: 'Express', count };
  if (playerCount >= 4) return { label: 'Streamlined', count };
  return { label: 'Full', count };
}
