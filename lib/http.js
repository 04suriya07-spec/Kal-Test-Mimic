import { NextResponse } from 'next/server';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const ok = (data, status = 200) => NextResponse.json(data, { status });
export const fail = (error, status = 400, extra = {}) => NextResponse.json({ error, ...extra }, { status });

export async function body(req) {
  try {
    return (await req.json()) || {};
  } catch {
    return {};
  }
}

/** Wrap a route handler with uniform error handling. */
export function route(handler) {
  return async (req, ctx) => {
    try {
      return await handler(req, ctx);
    } catch (e) {
      if (e instanceof HttpError) return fail(e.message, e.status);
      console.error(e);
      return fail(e?.message || 'Server error', 500);
    }
  };
}
