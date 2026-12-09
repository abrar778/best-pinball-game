// Mahogany Royale — Grand Hall Pinball: the hall leaderboard.
//
// One file, one job: the local top-8 leaderboard. The game is static
// files with no server, so the board lives in localStorage on the
// player's own machine: the eight best scores the hall has seen, with
// three-letter initials. A fresh hall starts with five invented
// legends to beat; a score that makes the top eight earns its initials
// on the game-over screen. Nothing here touches the DOM — the renderer
// asks for rows and paints them.

export const LEADERBOARD_KEY = 'mahoganyRoyaleLeaderboard';
export const LEADERBOARD_MAX = 8;

// Five invented hall legends, modest enough that a good game beats
// them: the board is a chase, not a wall. Names are original. Every
// entry carries a `mode` — 'normal' or 'time' — so a TIME RUSH score
// wears its T mark on the board.
const SEED_BOARD = [
  { name: 'ADA', score: 25000, mode: 'normal' },
  { name: 'ROY', score: 18000, mode: 'normal' },
  { name: 'GIL', score: 12000, mode: 'normal' },
  { name: 'MAE', score: 8000, mode: 'normal' },
  { name: 'KIT', score: 5000, mode: 'normal' },
];

function cleanName(name) {
  return String(name || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 3);
}

function validBoard(value) {
  if (!Array.isArray(value)) return false;
  return value.every(
    (e) =>
      e &&
      typeof e === 'object' &&
      typeof e.name === 'string' &&
      Number.isFinite(e.score) &&
      e.score > 0,
  );
}

export function loadBoard(storage) {
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  try {
    const raw = store && store.getItem(LEADERBOARD_KEY);
    if (!raw) return SEED_BOARD.map((e) => ({ ...e, id: `seed-${e.name}` }));
    const parsed = JSON.parse(raw);
    if (!validBoard(parsed)) return SEED_BOARD.map((e) => ({ ...e, id: `seed-${e.name}` }));
    return parsed
      .slice(0, LEADERBOARD_MAX)
      .map((e, i) => ({
        name: cleanName(e.name) || 'YOU',
        score: Math.floor(e.score),
        mode: e.mode === 'time' ? 'time' : 'normal',
        id: e.id || `old-${i}`,
      }));
  } catch (err) {
    return SEED_BOARD.map((e) => ({ ...e, id: `seed-${e.name}` }));
  }
}

export function saveBoard(board, storage) {
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  try {
    if (store) {
      store.setItem(
        LEADERBOARD_KEY,
        JSON.stringify(board.map((e) => ({ name: e.name, score: e.score, mode: e.mode || 'normal', id: e.id }))),
      );
    }
  } catch (err) {
    // Private mode or a host that forbids storage: the board just
    // lives for this session, and the game plays on.
  }
}

export function qualifies(board, score) {
  if (!Number.isFinite(score) || score <= 0) return false;
  if (board.length < LEADERBOARD_MAX) return true;
  return score > board[board.length - 1].score;
}

export function addEntry(board, name, score, mode, storage) {
  const entry = {
    name: cleanName(name) || 'YOU',
    score: Math.floor(score),
    mode: mode === 'time' ? 'time' : 'normal',
    id: `e-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
  };
  const next = [...board, entry].sort((a, b) => b.score - a.score).slice(0, LEADERBOARD_MAX);
  saveBoard(next, storage);
  return { board: next, entry, rank: next.indexOf(entry) };
}

export function formatScore(n) {
  return Number(n).toLocaleString('en-US');
}

// One row per entry, plain HTML the renderer drops into the board.
// The newest entry takes the `new` class so it reads as yours.
export function boardRowsHtml(board, highlightId) {
  return board
    .map(
      (e, i) =>
        `<div class="board-row${e.id === highlightId ? ' new' : ''}"><span class="board-rank">${i + 1}</span><span class="board-name">${e.name}</span><span class="board-score">${formatScore(e.score)}</span>${e.mode === 'time' ? '<span class="board-mode" title="TIME RUSH">T</span>' : ''}</div>`,
    )
    .join('');
}
