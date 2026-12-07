import { ok, fail, body, route } from '@/lib/http';
import { loadAttempt, saveAttempt } from '@/lib/data';

// Attach the candidate's explanation to a violation.
export const POST = route(async (req, { params }) => {
  const { attempt } = await loadAttempt((await params).id);
  if (!attempt) return fail('Test session not found.', 404);
  const { index, reason } = await body(req);
  const v = attempt.violations?.[index];
  const text = String(reason || '').trim().slice(0, 1000);
  if (!v) return fail('Unknown warning');
  if (!text) return fail('Reason is empty');
  if (!v.reason) {
    v.reason = text;
    v.reasonAt = Date.now();
    await saveAttempt(attempt);
  }
  return ok({ ok: true });
});
