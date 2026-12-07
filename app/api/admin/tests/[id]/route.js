import { ok, fail, body, route } from '@/lib/http';
import { requireAdmin } from '@/lib/auth';
import { getTest, saveTest, deleteTest, sanitizeTestFields, sanitizeQuestions } from '@/lib/data';

export const dynamic = 'force-dynamic';

export const GET = route(async (req, { params }) => {
  await requireAdmin();
  const test = await getTest((await params).id);
  if (!test) return fail('Test not found', 404);
  return ok({ test });
});

export const PUT = route(async (req, { params }) => {
  await requireAdmin();
  const test = await getTest((await params).id);
  if (!test) return fail('Test not found', 404);
  const input = await body(req);
  const next = sanitizeTestFields(input, test);
  if ('questions' in input) {
    const { questions, errors } = sanitizeQuestions(input.questions);
    if (errors.length) return fail('Please fix the questions before saving', 400, { details: errors });
    next.questions = questions;
  }
  return ok({ test: await saveTest(next) });
});

export const DELETE = route(async (req, { params }) => {
  await requireAdmin();
  await deleteTest((await params).id);
  return ok({ ok: true });
});
