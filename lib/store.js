// Tiny key-value layer.
// On Vercel: Upstash Redis (add it from Vercel → Storage → Upstash Redis; env vars are injected).
// Locally without Redis env vars: a JSON file in .data/db.json so you can try everything offline.
import { Redis } from '@upstash/redis';
import fs from 'fs';
import path from 'path';

const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const redis = url && token ? new Redis({ url, token }) : null;

const FILE = path.join(process.cwd(), '.data', 'db.json');

function ensure() {
  if (!redis && process.env.VERCEL) {
    throw new Error(
      'Database is not configured. In Vercel open Storage → create/connect an Upstash Redis database, then redeploy.'
    );
  }
}

function load() {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    return { kv: {}, sets: {} };
  }
}

function save(db) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(db, null, 2));
}

export async function kvGet(key) {
  ensure();
  if (redis) return (await redis.get(key)) ?? null;
  return load().kv[key] ?? null;
}

export async function kvSet(key, value) {
  ensure();
  if (redis) return void (await redis.set(key, value));
  const db = load();
  db.kv[key] = value;
  save(db);
}

/** Set only if the key does not exist. Returns true if it was set. */
export async function kvSetNX(key, value) {
  ensure();
  if (redis) return (await redis.set(key, value, { nx: true })) === 'OK';
  const db = load();
  if (key in db.kv) return false;
  db.kv[key] = value;
  save(db);
  return true;
}

export async function kvDel(key) {
  ensure();
  if (redis) return void (await redis.del(key));
  const db = load();
  delete db.kv[key];
  save(db);
}

export async function sAdd(key, member) {
  ensure();
  if (redis) return void (await redis.sadd(key, member));
  const db = load();
  const set = new Set(db.sets[key] || []);
  set.add(member);
  db.sets[key] = [...set];
  save(db);
}

export async function sRem(key, member) {
  ensure();
  if (redis) return void (await redis.srem(key, member));
  const db = load();
  db.sets[key] = (db.sets[key] || []).filter((m) => m !== member);
  save(db);
}

export async function sMembers(key) {
  ensure();
  if (redis) return (await redis.smembers(key)) || [];
  return load().sets[key] || [];
}
