import { ok, fail, body, route } from '@/lib/http';
import { loadAttempt, saveAttempt, finalize, setAnswers, cleanAnswers, VIOLATION_TYPES } from '@/lib/data';
import { VIOLATION_LABELS } from '@/lib/client';

export const POST = route(async (req, { params }) => {
  const { attempt, test } = await loadAttempt((await params).id);
  if (!attempt || !test) return fail('Test session not found.', 404);
  const input = await body(req);
  if (!VIOLATION_TYPES.includes(input.type)) return fail('Unknown event type');

  if (attempt.status !== 'in_progress' || !attempt.startedAt)
    return ok({ status: attempt.status, count: attempt.violations.length, max: attempt.maxViolations });

  if (input.answers) await setAnswers(attempt.id, cleanAnswers(test, input.answers));
  attempt.violations.push({ type: input.type, at: Date.now(), reason: null });
  const count = attempt.violations.length;

  if (count > attempt.maxViolations) {
    await finalize(attempt, test, {
      auto: true,
      reason: `Exceeded the maximum of ${attempt.maxViolations} warnings (last: ${VIOLATION_LABELS[input.type]})`,
    });
  } else {
    await saveAttempt(attempt);
  }
  return ok({ status: attempt.status, count, max: attempt.maxViolations, index: count - 1 });
});
