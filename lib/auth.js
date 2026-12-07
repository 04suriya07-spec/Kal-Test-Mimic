import crypto from 'crypto';
import { cookies } from 'next/headers';
import { HttpError } from './http';

const COOKIE = 'kal_admin';

function adminPassword() {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  if (process.env.VERCEL) return null; // never fall back to a default password in production
  return 'admin123'; // local development only
}

function sessionToken() {
  const p = adminPassword();
  return p ? crypto.createHmac('sha256', p).update('kal-admin-session-v1').digest('hex') : null;
}

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();

export function checkPassword(input) {
  const p = adminPassword();
  if (!p || typeof input !== 'string') return false;
  return crypto.timingSafeEqual(sha(input), sha(p));
}

export async function isAdmin() {
  const token = sessionToken();
  if (!token) return false;
  const got = (await cookies()).get(COOKIE)?.value;
  return !!got && crypto.timingSafeEqual(sha(got), sha(token));
}

export async function requireAdmin() {
  if (!(await isAdmin())) throw new HttpError(401, 'Not logged in');
}

export async function setAdminCookie() {
  (await cookies()).set(COOKIE, sessionToken(), {
    httpOnly: true,
    sameSite: 'lax',
    secure: !!process.env.VERCEL, // Vercel is always https; local `next start` runs on plain http
    path: '/',
    maxAge: 60 * 60 * 12,
  });
}

export async function clearAdminCookie() {
  (await cookies()).delete(COOKIE);
}

export const adminConfigured = () => !!adminPassword();
