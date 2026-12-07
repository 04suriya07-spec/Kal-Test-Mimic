// Vercel Blob can be connected two ways:
//  - classic: a BLOB_READ_WRITE_TOKEN env var
//  - newer:   BLOB_STORE_ID (+ BLOB_WEBHOOK_PUBLIC_KEY) and Vercel's built-in OIDC token, no read-write token
// Both are supported; the browser is told which upload flow to use.
export function blobMode() {
  if (process.env.BLOB_READ_WRITE_TOKEN) return 'token';
  if (process.env.BLOB_STORE_ID) return 'presigned';
  return null;
}

export const recordingEnabled = () => !!blobMode();
