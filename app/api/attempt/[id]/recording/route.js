import { handleUpload } from '@vercel/blob/client';
import { ok, fail, route } from '@/lib/http';
import { loadAttempt } from '@/lib/data';

// Issues short-lived tokens so the browser can upload the screen recording straight to Vercel Blob
// (bypasses the 4.5 MB serverless body limit).
export const POST = route(async (req, { params }) => {
  const { id } = await params;
  if (!process.env.BLOB_READ_WRITE_TOKEN) return fail('Recording storage is not configured.', 501);
  const json = await req.json();
  const result = await handleUpload({
    body: json,
    request: req,
    onBeforeGenerateToken: async (pathname) => {
      const { attempt } = await loadAttempt(id);
      if (!attempt) throw new Error('Unknown test session');
      if (!pathname.startsWith(`recordings/${attempt.testId}/${id}/`)) throw new Error('Invalid upload path');
      if (attempt.submittedAt && Date.now() - attempt.submittedAt > 60 * 60 * 1000)
        throw new Error('Upload window has closed');
      return {
        allowedContentTypes: ['video/webm', 'video/mp4', 'video/x-matroska'],
        maximumSizeInBytes: 2 * 1024 * 1024 * 1024,
        addRandomSuffix: true,
      };
    },
    onUploadCompleted: async () => {},
  });
  return ok(result);
});
