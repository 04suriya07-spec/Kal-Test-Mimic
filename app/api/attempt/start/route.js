import { ok, fail, body, route } from '@/lib/http';
import { getTest, newId, kvSetNX, kvGet, kvSet, saveAttempt, sAdd, loadAttempt } from '@/lib/data';

export const POST = route(async (req) => {
  const input = await body(req);
  const test = await getTest(String(input.code || '').trim().toUpperCase());
  if (!test || !test.active) return fail('Invalid or inactive test code.', 404);
  if (!test.questions.length) return fail('This test has no questions yet.', 400);

  const name = String(input.name || '').trim().slice(0, 100);
  const email = String(input.email || '').trim().toLowerCase().slice(0, 200);
  if (!name) return fail('Please enter your full name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('Please enter a valid email address.');

  // One attempt per email per test.
  const lockKey = `taken:${test.id}:${email}`;
  const id = newId();
  if (!(await kvSetNX(lockKey, id))) {
    const { attempt } = await loadAttempt(await kvGet(lockKey));
    if (attempt?.status === 'in_progress') return ok({ attemptId: attempt.id, resumed: true });
    if (attempt) return fail('You have already taken this test.', 409);
    await kvSet(lockKey, id); // stale lock
  }

  await saveAttempt({
    id,
    testId: test.id,
    testTitle: test.title,
    name,
    email,
    status: 'in_progress',
    createdAt: Date.now(),
    startedAt: null,
    durationMinutes: test.durationMinutes,
    maxViolations: test.maxViolations,
    violations: [],
    recordings: [],
    userAgent: (req.headers.get('user-agent') || '').slice(0, 300),
  });
  await sAdd(`attempts:${test.id}`, id);
  return ok({ attemptId: id });
});
