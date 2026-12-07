import { del } from '@vercel/blob';
import { ok, fail, route } from '@/lib/http';
import { requireAdmin } from '@/lib/auth';
import { getAttempt, kvDel, sRem } from '@/lib/data';
import { recordingEnabled } from '@/lib/blob';

// Delete an attempt (also lets the candidate take the test again).
export const DELETE = route(async (req, { params }) => {
  await requireAdmin();
  const { id } = await params;
  const a = await getAttempt(id);
  if (!a) return fail('Attempt not found', 404);
  const urls = (a.recordings || []).map((r) => r.url);
  if (urls.length && recordingEnabled()) {
    try {
      await del(urls);
    } catch (e) {
      console.error('Could not delete recordings', e);
    }
  }
  await kvDel(`attempt:${id}`);
  await kvDel(`answers:${id}`);
  await kvDel(`taken:${a.testId}:${a.email}`);
  await sRem(`attempts:${a.testId}`, id);
  return ok({ ok: true });
});
