import { ok, fail, body, route } from '@/lib/http';
import { loadAttempt, setAnswers, cleanAnswers } from '@/lib/data';

// Autosave of answers while the test is running (answers live in their own key to avoid write races).
export const POST = route(async (req, { params }) => {
  const { attempt, test } = await loadAttempt((await params).id);
  if (!attempt || !test) return fail('Test session not found.', 404);
  if (attempt.status !== 'in_progress') return ok({ status: attempt.status });
  const { answers } = await body(req);
  await setAnswers(attempt.id, cleanAnswers(test, answers));
  return ok({ status: attempt.status });
});
