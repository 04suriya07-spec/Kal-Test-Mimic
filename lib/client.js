// Browser-side helpers shared by candidate and admin pages.

export async function api(path, data, method) {
  const res = await fetch(path, {
    method: method || (data === undefined ? 'GET' : 'POST'),
    headers: data === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
    cache: 'no-store',
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.details = json.details;
    throw err;
  }
  return json;
}

export const letter = (i) => String.fromCharCode(65 + i);

export const VIOLATION_LABELS = {
  fullscreen_exit: 'Exited full-screen mode',
  tab_switch: 'Switched to another tab or window',
  window_blur: 'Test window lost focus',
  screen_share_stopped: 'Stopped screen sharing',
  camera_stopped: 'Turned off camera or microphone',
  rejoin: 'Reloaded / re-opened the test',
};

export const STATUS_LABELS = {
  not_started: 'Not started',
  in_progress: 'In progress',
  submitted: 'Submitted',
  auto_submitted: 'Auto-submitted',
};

export function fmtTime(ts) {
  return ts ? new Date(ts).toLocaleString() : '—';
}

export function downloadText(filename, text, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function toCSV(rows) {
  return rows
    .map((r) => r.map((c) => {
      const s = String(c ?? '');
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }).join(','))
    .join('\r\n');
}

const rid = () => Math.random().toString(36).slice(2, 10);

// ---------- question import (CSV / TSV pasted from Excel / JSON) ----------

export function parseDelimited(text) {
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const delim = firstLine.includes('\t') ? '\t' : ',';
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"' && cell === '') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
}

function resolveAnswer(ans, options) {
  const a = String(ans ?? '').trim();
  if (/^[A-Ha-h]$/.test(a)) return a.toUpperCase().charCodeAt(0) - 65;
  if (/^\d+$/.test(a)) return Number(a) - 1; // 1-based
  const idx = options.findIndex((o) => o.toLowerCase() === a.toLowerCase());
  return idx;
}

/**
 * Accepts:
 *  CSV/TSV rows:  question, option A, option B, [C, D, ...], answer
 *    answer = letter (A–H), 1-based number, or the exact option text. Header row optional.
 *  JSON: [{ "question": "...", "options": ["..",".."], "answer": "B" }]
 */
export function importQuestions(text) {
  const errors = [];
  const questions = [];
  const t = text.trim();
  if (!t) return { questions, errors: ['Nothing to import'] };

  let items = [];
  if (t.startsWith('[') || t.startsWith('{')) {
    try {
      const j = JSON.parse(t);
      const arr = Array.isArray(j) ? j : j.questions || [];
      items = arr.map((x) => ({
        text: x.question ?? x.text,
        options: x.options || [],
        answer: x.answer,
        correctIndex: x.correct,
      }));
    } catch (e) {
      return { questions, errors: ['Invalid JSON: ' + e.message] };
    }
  } else {
    let rows = parseDelimited(t);
    if (rows[0] && /^(question|questions|q)$/i.test(rows[0][0])) rows = rows.slice(1);
    items = rows.map((r) => {
      while (r.length && !r[r.length - 1]) r.pop();
      return { text: r[0], options: r.slice(1, -1), answer: r[r.length - 1] };
    });
  }

  items.forEach((it, i) => {
    const n = i + 1;
    const options = (it.options || []).map((o) => String(o).trim()).filter(Boolean);
    const qtext = String(it.text ?? '').trim();
    let correct = Number.isInteger(it.correctIndex) ? it.correctIndex : resolveAnswer(it.answer, options);
    if (!qtext) return errors.push(`Row ${n}: missing question text`);
    if (options.length < 2) return errors.push(`Row ${n}: needs at least 2 options`);
    if (options.length > 8) return errors.push(`Row ${n}: more than 8 options`);
    if (!(correct >= 0 && correct < options.length))
      return errors.push(`Row ${n}: answer "${it.answer ?? ''}" doesn't match an option`);
    questions.push({ id: rid(), text: qtext, options, correct });
  });
  return { questions, errors };
}

export const SAMPLE_CSV = toCSV([
  ['question', 'option A', 'option B', 'option C', 'option D', 'answer'],
  ['What does HTML stand for?', 'Hyper Text Markup Language', 'High Tech Modern Language', 'Home Tool Markup Language', 'Hyperlinks Text Mark Language', 'A'],
  ['2 + 2 * 2 = ?', '8', '6', '4', '10', 'B'],
  ['Which of these is a JavaScript framework?', 'Django', 'Laravel', 'React', 'Flask', 'React'],
]);
