import crypto from 'crypto';
import { kvGet, kvSet, kvSetNX, kvDel, sAdd, sRem, sMembers } from './store';

const CODE_ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const GRACE_MS = 2 * 60 * 1000; // server-side grace after the timer before a test is force-closed

export const VIOLATION_TYPES = ['fullscreen_exit', 'tab_switch', 'window_blur', 'screen_share_stopped', 'camera_stopped', 'rejoin'];

export function makeCode(n = 6) {
  return Array.from(crypto.randomBytes(n), (b) => CODE_ALPHA[b % CODE_ALPHA.length]).join('');
}

export const newId = () => crypto.randomBytes(16).toString('hex');

// ---------- validation ----------

const clampInt = (v, min, max, dflt) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};

export function sanitizeQuestions(input) {
  const errors = [];
  const seen = new Set();
  const questions = [];
  (Array.isArray(input) ? input : []).forEach((q, i) => {
    const n = i + 1;
    const text = String(q?.text ?? '').trim().slice(0, 5000);
    const options = (Array.isArray(q?.options) ? q.options : [])
      .map((o) => String(o ?? '').trim().slice(0, 1000));
    const correct = Number(q?.correct);
    if (!text) errors.push(`Question ${n}: text is empty`);
    if (options.length < 2) errors.push(`Question ${n}: needs at least 2 options`);
    if (options.length > 8) errors.push(`Question ${n}: at most 8 options`);
    if (options.some((o) => !o)) errors.push(`Question ${n}: an option is empty`);
    if (!Number.isInteger(correct) || correct < 0 || correct >= options.length)
      errors.push(`Question ${n}: choose the correct option`);
    let id = typeof q?.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(q.id) ? q.id : '';
    if (!id || seen.has(id)) id = crypto.randomBytes(5).toString('hex');
    seen.add(id);
    questions.push({ id, text, options, correct });
  });
  return { questions, errors };
}

export function sanitizeTestFields(input, base = {}) {
  const t = { ...base };
  if ('title' in input) t.title = String(input.title ?? '').trim().slice(0, 200) || 'Untitled test';
  if ('instructions' in input) t.instructions = String(input.instructions ?? '').slice(0, 5000);
  if ('durationMinutes' in input) t.durationMinutes = clampInt(input.durationMinutes, 1, 600, 30);
  if ('maxViolations' in input) t.maxViolations = clampInt(input.maxViolations, 0, 20, 3);
  if ('active' in input) t.active = !!input.active;
  if ('requireCamera' in input) t.requireCamera = !!input.requireCamera;
  return t;
}

// ---------- tests ----------

export async function getTest(id) {
  if (!id) return null;
  return kvGet(`test:${String(id).trim().toUpperCase()}`);
}

export async function saveTest(test) {
  test.updatedAt = Date.now();
  await kvSet(`test:${test.id}`, test);
  await sAdd('tests', test.id);
  return test;
}

export async function createTest(fields) {
  let id;
  do id = makeCode();
  while (await getTest(id));
  const test = sanitizeTestFields(
    { title: 'Untitled test', durationMinutes: 30, maxViolations: 3, active: true, requireCamera: true, instructions: '', ...fields },
    { id, questions: [], createdAt: Date.now() }
  );
  return saveTest(test);
}

export async function deleteTest(id) {
  await kvDel(`test:${id}`);
  await sRem('tests', id);
}

export async function listTests() {
  const ids = await sMembers('tests');
  const tests = await Promise.all(ids.map(getTest));
  return tests.filter(Boolean).sort((a, b) => b.createdAt - a.createdAt);
}

/** What a candidate may see: never the correct answers. */
export function publicTest(t) {
  return {
    id: t.id,
    title: t.title,
    instructions: t.instructions || '',
    durationMinutes: t.durationMinutes,
    maxViolations: t.maxViolations,
    questions: t.questions.map(({ id, text, options }) => ({ id, text, options })),
  };
}

// ---------- attempts ----------

export const getAttempt = (id) => kvGet(`attempt:${id}`);
export const saveAttempt = (a) => kvSet(`attempt:${a.id}`, a);
export const getAnswers = async (id) => (await kvGet(`answers:${id}`)) || {};
export const setAnswers = (id, answers) => kvSet(`answers:${id}`, answers);
export { kvSetNX, kvGet, kvSet, kvDel, sAdd, sRem, sMembers };

export async function listAttempts(testId) {
  const ids = await sMembers(`attempts:${testId}`);
  const all = await Promise.all(ids.map(getAttempt));
  return all.filter(Boolean);
}

export const deadlineOf = (a) => (a.startedAt ? a.startedAt + a.durationMinutes * 60000 : null);

export function cleanAnswers(test, answers) {
  const out = {};
  for (const q of test.questions) {
    const v = answers?.[q.id];
    if (Number.isInteger(v) && v >= 0 && v < q.options.length) out[q.id] = v;
  }
  return out;
}

export function grade(test, answers) {
  let score = 0;
  for (const q of test.questions) if (answers?.[q.id] === q.correct) score++;
  return { score, total: test.questions.length };
}

/** Close an attempt (idempotent). */
export async function finalize(attempt, test, { answers, auto = false, reason } = {}) {
  if (attempt.status !== 'in_progress') return attempt;
  const final = cleanAnswers(test, answers ?? (await getAnswers(attempt.id)));
  await setAnswers(attempt.id, final);
  const { score, total } = grade(test, final);
  const now = Date.now();
  const dl = deadlineOf(attempt);
  Object.assign(attempt, {
    status: auto ? 'auto_submitted' : 'submitted',
    submittedAt: now,
    submitReason: reason || (auto ? 'Auto-submitted' : 'Submitted by candidate'),
    answers: final,
    score,
    total,
    late: !!(dl && now > dl + 60000),
  });
  await saveAttempt(attempt);
  return attempt;
}

/** Load an attempt + its test, force-closing it if the time ran out long ago. */
export async function loadAttempt(id) {
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) return {};
  const attempt = await getAttempt(id);
  if (!attempt) return {};
  const test = await getTest(attempt.testId);
  if (test && attempt.status === 'in_progress' && attempt.startedAt && Date.now() > deadlineOf(attempt) + GRACE_MS) {
    await finalize(attempt, test, { auto: true, reason: 'Time expired (browser did not submit)' });
  }
  return { attempt, test };
}
