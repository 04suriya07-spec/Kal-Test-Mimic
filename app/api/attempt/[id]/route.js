import { ok, fail, route } from '@/lib/http';
import { loadAttempt, publicTest, deadlineOf, getAnswers } from '@/lib/data';
import { blobMode, recordingEnabled } from '@/lib/blob';

export const dynamic = 'force-dynamic';

export const GET = route(async (req, { params }) => {
  const { attempt, test } = await loadAttempt((await params).id);
  if (!attempt) return fail('Test session not found. Please log in again.', 404);
  if (!test) return fail('This test no longer exists.', 410);
  const base = {
    id: attempt.id,
    name: attempt.name,
    status: attempt.status,
    submitReason: attempt.submitReason || '',
    testTitle: test.title,
    now: Date.now(),
  };
  if (attempt.status !== 'in_progress') return ok(base);
  return ok({
    ...base,
    startedAt: attempt.startedAt,
    deadline: deadlineOf(attempt),
    violations: attempt.violations.length,
    maxViolations: attempt.maxViolations,
    durationMinutes: attempt.durationMinutes,
    answers: await getAnswers(attempt.id),
    test: publicTest(test),
    recordingEnabled: recordingEnabled(),
    uploadMode: blobMode(),
    requireCamera: test.requireCamera !== false, // older tests default to on
  });
});
