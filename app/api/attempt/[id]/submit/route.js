import { ok, fail, body, route } from '@/lib/http';
import { loadAttempt, finalize } from '@/lib/data';

export const POST = route(async (req, { params }) => {
  const { attempt, test } = await loadAttempt((await params).id);
  if (!attempt || !test) return fail('Test session not found.', 404);
  const input = await body(req);
  const auto = !!input.auto;
  await finalize(attempt, test, {
    answers: input.answers,
    auto,
    reason: auto ? String(input.reason || 'Auto-submitted').slice(0, 300) : 'Submitted by candidate',
  });
  // The score is deliberately not returned to the candidate.
  return ok({ status: attempt.status, submitReason: attempt.submitReason });
});
