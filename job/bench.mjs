// Store readers, before and after: one krnl-serve on a fresh database, seeded with rpc calls, then
//  1. a page's first batch (the issues page's ten queries), cold after a start and warm one after another;
//  2. fifty clients at once, each sending that batch again and again for a fixed time.
// Usage: node bench.mjs <krnl-serve> <label> <out.json>. ATLAS_RPC_LIMIT is raised so the limit plays no part.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [bin, label, outFile] = process.argv.slice(2);
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-'));
const ui = path.join(work, 'ui');
fs.mkdirSync(ui);
fs.writeFileSync(path.join(ui, 'index.html'), '<!doctype html><title>bench</title>');
const db = path.join(work, 'krnl.db');
const key = crypto.randomBytes(32).toString('hex');
const CLIENTS = 50;
const LOAD_MS = 20_000;

let core;
function start() {
  core = spawn(bin, ['--db', db, '--key-hex', key, '--ui', ui, '--name', 'Bench', '--email', 'bench@example.com'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ATLAS_RPC_LIMIT: '100000000', NO_COLOR: '1', RUST_LOG: 'warn' },
  });
  core.stderr.on('data', () => {});
  return new Promise((resolve, reject) => {
    let out = '';
    core.stdout.on('data', (c) => {
      out += c;
      const line = out.split('\n').find((l) => l.startsWith('{'));
      if (line) resolve(JSON.parse(line));
    });
    core.on('exit', (code) => reject(new Error(`krnl-serve exited ${code}`)));
  });
}
async function stop() {
  const gone = new Promise((r) => core.once('exit', r));
  core.kill('SIGTERM');
  await gone;
}

let c;
async function post(calls) {
  const res = await fetch(`${c.url.replace(/\/$/, '')}/api/rpc`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${c.token}` },
    body: JSON.stringify({ calls }),
  });
  if (!res.ok) throw new Error(`rpc ${res.status}`);
  return (await res.json()).results;
}
async function one(kind, p, args) {
  const [r] = await post([{ kind, path: p, args }]);
  if (r.status !== 'success') throw new Error(`${p}: ${r.errorMessage}`);
  return r.value;
}

/** Open store files of the core: each SQLCipher connection holds the database open. */
function dbFds() {
  try {
    return fs.readdirSync(`/proc/${core.pid}/fd`).filter((fd) => {
      try {
        return fs.readlinkSync(`/proc/${core.pid}/fd/${fd}`) === db;
      } catch {
        return false;
      }
    }).length;
  } catch {
    return -1;
  }
}

const stats = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const at = (q) => +s[Math.min(s.length - 1, Math.floor(s.length * q))].toFixed(1);
  return { n: s.length, median: at(0.5), p90: at(0.9), p95: at(0.95), p99: at(0.99), max: +s[s.length - 1].toFixed(1) };
};

c = await start();
await one('mutation', 'users:ensure', { name: 'Bench', email: 'bench@example.com' });
const ws = await one('mutation', 'workspaces:create', { name: 'Bench' });
const workspaceId = typeof ws === 'string' ? ws : ws.workspaceId ?? ws._id;
const pr = await one('mutation', 'projects:create', { workspaceId, name: 'Bench project' });
const projectId = typeof pr === 'string' ? pr : pr.projectId ?? pr._id;
for (let b = 0; b < 4; b++) {
  const calls = Array.from({ length: 50 }, (_, i) => ({
    kind: 'mutation',
    path: 'issues:create',
    args: { projectId, title: `Issue ${b * 50 + i} with a title long enough to be a real one`, status: ['todo', 'in_progress', 'done'][i % 3], priority: i % 4 },
  }));
  const rs = await post(calls);
  const bad = rs.find((r) => r.status !== 'success');
  if (bad) throw new Error(`issues:create: ${bad.errorMessage}`);
}

// The issues page's first batch, as the browser sent it on core-fixes (presence:room is hosted only).
const BATCH = [
  ['github:forProject', { projectId }],
  ['github:proposals', { projectId }],
  ['members:mentionable', { workspaceId }],
  ['issues:list', { projectId, closedLimit: 30 }],
  ['users:me', {}],
  ['workspaces:get', { workspaceId }],
  ['workspaces:mine', {}],
  ['inbox:unreadCount', { workspaceId }],
  ['inbox:waitingCount', { workspaceId }],
  ['templates:list', { workspaceId }],
].map(([p, args]) => ({ kind: 'query', path: p, args }));
const check = await post(BATCH);
const failed = check.filter((r) => r.status !== 'success').map((r, i) => `${BATCH[i].path}: ${r.errorMessage}`);

async function timed() {
  const t0 = performance.now();
  await post(BATCH);
  return performance.now() - t0;
}

// 1a. Cold: the first batch after a start, ten starts.
const cold = [];
for (let i = 0; i < 10; i++) {
  await stop();
  c = await start();
  cold.push(await timed());
}
// 1b. Warm, one after another.
for (let i = 0; i < 20; i++) await timed();
const warm = [];
for (let i = 0; i < 300; i++) warm.push(await timed());

// 2. Fifty clients at once.
const fds = [];
const sampler = setInterval(() => fds.push(dbFds()), 50);
const idle = dbFds();
const lat = [];
const end = performance.now() + LOAD_MS;
await Promise.all(
  Array.from({ length: CLIENTS }, async () => {
    while (performance.now() < end) lat.push(await timed());
  }),
);
clearInterval(sampler);
const load = { clients: CLIENTS, seconds: LOAD_MS / 1000, batches: lat.length, perSecond: +(lat.length / (LOAD_MS / 1000)).toFixed(1), latency: stats(lat), dbFds: { idle, peak: Math.max(...fds), median: stats(fds).median } };

await stop();
const out = { label, readersEnv: process.env.KRNL_STORE_READERS ?? null, cpus: os.cpus().length, failed, cold: stats(cold), warm: stats(warm), load };
fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out));
fs.rmSync(work, { recursive: true, force: true });
