import { ok, fail, route } from '@/lib/http';
import { requireAdmin } from '@/lib/auth';
import { getTest, listAttempts, loadAttempt, getAnswers, grade, cleanAnswers } from '@/lib/data';

export const dynamic = 'force-dynamic';

export const GET = route(async (req, { params }) => {
  await requireAdmin();
  const test = await getTest((await params).id);
  if (!test) return fail('Test not found', 404);
  const list = await listAttempts(test.id);
  const attempts = await Promise.all(
    list.map(async (a0) => {
      const { attempt: a } = await loadAttempt(a0.id); // also closes timed-out attempts
      const answers = a.status === 'in_progress' ? cleanAnswers(test, await getAnswers(a.id)) : a.answers || {};
      const { score, total } = grade(test, answers); // re-graded against current answer key
      return {
        id: a.id,
        name: a.name,
        email: a.email,
        status: a.status === 'in_progress' && !a.startedAt ? 'not_started' : a.status,
        createdAt: a.createdAt,
        startedAt: a.startedAt,
        submittedAt: a.submittedAt || null,
        submitReason: a.submitReason || '',
        late: !!a.late,
        score,
        total,
        violations: a.violations || [],
        recordings: a.recordings || [],
        recordingErrors: a.recordingErrors || [],
        userAgent: a.userAgent || '',
        answers,
      };
    })
  );
  attempts.sort((x, y) => (y.createdAt || 0) - (x.createdAt || 0));
  return ok({ attempts });
});
