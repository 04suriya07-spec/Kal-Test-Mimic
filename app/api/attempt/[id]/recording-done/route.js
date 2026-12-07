import { ok, fail, body, route } from '@/lib/http';
import { loadAttempt, saveAttempt } from '@/lib/data';

// The browser reports each finished recording part (or an upload problem) so the admin can see it.
export const POST = route(async (req, { params }) => {
  const { attempt } = await loadAttempt((await params).id);
  if (!attempt) return fail('Test session not found.', 404);
  const input = await body(req);

  if (input.error) {
    attempt.recordingErrors = [...(attempt.recordingErrors || []), { at: Date.now(), message: String(input.error).slice(0, 300) }].slice(-20);
    await saveAttempt(attempt);
    return ok({ ok: true });
  }

  let u;
  try {
    u = new URL(input.url);
  } catch {
    return fail('Bad URL');
  }
  if (!u.hostname.endsWith('.blob.vercel-storage.com') || !u.pathname.includes(`/recordings/${attempt.testId}/${attempt.id}/`))
    return fail('Bad URL');

  attempt.recordings = attempt.recordings || [];
  if (!attempt.recordings.some((r) => r.url === input.url)) {
    attempt.recordings.push({
      kind: input.kind === 'camera' ? 'camera' : 'screen',
      url: input.url,
      size: Number(input.size) || 0,
      startedAt: Number(input.startedAt) || Date.now(),
      endedAt: Number(input.endedAt) || Date.now(),
    });
    attempt.recordings.sort((a, b) => a.startedAt - b.startedAt);
    await saveAttempt(attempt);
  }
  return ok({ ok: true });
});
