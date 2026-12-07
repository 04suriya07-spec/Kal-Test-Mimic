import { ok, body, route } from '@/lib/http';
import { requireAdmin } from '@/lib/auth';
import { listTests, createTest, sMembers } from '@/lib/data';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  await requireAdmin();
  const tests = await listTests();
  const rows = await Promise.all(
    tests.map(async (t) => ({
      id: t.id,
      title: t.title,
      durationMinutes: t.durationMinutes,
      maxViolations: t.maxViolations,
      active: t.active,
      createdAt: t.createdAt,
      questionCount: t.questions.length,
      attemptCount: (await sMembers(`attempts:${t.id}`)).length,
    }))
  );
  return ok({ tests: rows });
});

export const POST = route(async (req) => {
  await requireAdmin();
  const input = await body(req);
  const test = await createTest({
    title: input.title,
    durationMinutes: input.durationMinutes,
    maxViolations: input.maxViolations,
  });
  return ok({ test }, 201);
});
