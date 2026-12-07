import { ok, fail, body, route } from '@/lib/http';
import { checkPassword, setAdminCookie, adminConfigured } from '@/lib/auth';

export const POST = route(async (req) => {
  if (!adminConfigured()) return fail('ADMIN_PASSWORD is not set in the Vercel environment variables.', 500);
  const { password } = await body(req);
  if (!checkPassword(password)) return fail('Wrong password', 401);
  await setAdminCookie();
  return ok({ ok: true });
});
