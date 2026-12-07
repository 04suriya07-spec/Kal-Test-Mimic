import { ok, fail, route } from '@/lib/http';
import { loadAttempt, saveAttempt, finalize, deadlineOf } from '@/lib/data';

// Called when the candidate has shared their screen and entered full-screen.
// The first call starts the clock; any later call is a re-join (page reload) and counts as a violation.
export const POST = route(async (req, { params }) => {
  const { attempt, test } = await loadAttempt((await params).id);
  if (!attempt || !test) return fail('Test session not found.', 404);

  if (attempt.status === 'in_progress') {
    const now = Date.now();
    if (!attempt.startedAt) attempt.startedAt = now;
    else attempt.violations.push({ type: 'rejoin', at: now, reason: 'Reloaded or re-opened the test page' });

    if (attempt.violations.length > attempt.maxViolations) {
      await finalize(attempt, test, {
        auto: true,
        reason: `Exceeded the maximum of ${attempt.maxViolations} warnings (re-opened the test)`,
      });
    } else {
      await saveAttempt(attempt);
    }
  }

  return ok({
    status: attempt.status,
    submitReason: attempt.submitReason || '',
    deadline: deadlineOf(attempt),
    violations: attempt.violations.length,
    now: Date.now(),
  });
});
