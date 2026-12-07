import { ok, route } from '@/lib/http';
import { clearAdminCookie } from '@/lib/auth';

export const POST = route(async () => {
  await clearAdminCookie();
  return ok({ ok: true });
});
