import { handleUpload, handleUploadPresigned } from '@vercel/blob/client';
import { issueSignedToken } from '@vercel/blob';
import { ok, fail, route } from '@/lib/http';
import { loadAttempt } from '@/lib/data';
import { blobMode } from '@/lib/blob';

export const dynamic = 'force-dynamic';

const ALLOWED = ['video/webm', 'video/mp4', 'video/x-matroska'];
const MAX_BYTES = 2 * 1024 * 1024 * 1024;

// Authorises the browser to upload one recording part straight to Vercel Blob
// (bypasses the 4.5 MB serverless body limit).
async function checkPath(id, pathname) {
  const { attempt } = await loadAttempt(id);
  if (!attempt) throw new Error('Unknown test session');
  if (!pathname.startsWith(`recordings/${attempt.testId}/${id}/`)) throw new Error('Invalid upload path');
  if (attempt.submittedAt && Date.now() - attempt.submittedAt > 60 * 60 * 1000) throw new Error('Upload window has closed');
}

export const POST = route(async (req, { params }) => {
  const { id } = await params;
  const mode = blobMode();
  if (!mode) return fail('Recording storage is not configured.', 501);
  const json = await req.json();

  if (mode === 'token') {
    const result = await handleUpload({
      body: json,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        await checkPath(id, pathname);
        return { allowedContentTypes: ALLOWED, maximumSizeInBytes: MAX_BYTES, addRandomSuffix: true };
      },
      onUploadCompleted: async () => {},
    });
    return ok(result);
  }

  // Newer OIDC-connected stores: hand out a presigned URL scoped to exactly this file.
  const result = await handleUploadPresigned({
    body: json,
    request: req,
    getSignedToken: async (pathname) => {
      await checkPath(id, pathname);
      const validUntil = Date.now() + 30 * 60 * 1000;
      const token = await issueSignedToken({
        pathname,
        operations: ['put'],
        allowedContentTypes: ALLOWED,
        maximumSizeInBytes: MAX_BYTES,
        validUntil,
      });
      return { token, urlOptions: { allowedContentTypes: ALLOWED, maximumSizeInBytes: MAX_BYTES, validUntil } };
    },
  });
  return ok(result);
});
