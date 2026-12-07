import { ok, route } from '@/lib/http';
import { isAdmin } from '@/lib/auth';
import { blobMode, recordingEnabled } from '@/lib/blob';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  const admin = await isAdmin();
  return ok({
    admin,
    storage: admin
      ? {
          database: !!(
            (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) &&
            (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN)
          ),
          recordings: recordingEnabled(),
          blobMode: blobMode(),
          onVercel: !!process.env.VERCEL,
        }
      : undefined,
  });
});
