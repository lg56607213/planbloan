// Cloudflare Worker 입구. 화면은 public/ 에서 바로 나가고 /api/* 만 여기로 온다.
import { handle, deliver, daily, document, createAdmin, Fail } from './core/service.js';
import { d1Store } from './store-d1.js';

const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (u) => btoa(String.fromCharCode(...new Uint8Array(u)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (u) => [...new Uint8Array(u)].map((x) => x.toString(16).padStart(2, '0')).join('');
const random = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));

/** 이름, 전화번호, 서류를 잠그는 열쇠. DATA_KEY 는 32바이트를 base64 로 적은 비밀값. */
async function cipher(env) {
  const raw = unb64(env.DATA_KEY ?? '');
  if (raw.length !== 32) throw new Error('DATA_KEY 비밀값이 없습니다.');
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const lock = async (bytes) => {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
    const out = new Uint8Array(12 + body.length); out.set(iv); out.set(body, 12);
    return out;
  };
  const open = (all) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, key, all.slice(12));
  return { lock, open, enc: async (s) => b64(await lock(enc.encode(s))), dec: async (s) => dec.decode(await open(unb64(s))) };
}

const ITER = 100_000; // Workers 가 허용하는 최대 반복 수
async function pbkdf2(password, salt) {
  const k = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, k, 256);
}
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const hash = {
  async make(p) { const s = crypto.getRandomValues(new Uint8Array(16)); return `${b64(s)}.${b64(await pbkdf2(p, s))}`; },
  async check(p, stored) { const [s, h] = stored.split('.'); return same(b64(await pbkdf2(p, unb64(s))), h); },
};
const hmac = async (secret, msg) => hex(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), enc.encode(msg)));

async function context(env, exec, request) {
  const crypt = await cipher(env);
  const ctx = {
    db: d1Store(env.DB), now: () => Date.now(), id: () => random(12), token: () => random(24), sha, hmac, hash, crypt,
    ip: request?.headers.get('cf-connecting-ip') ?? '', user: null,
    files: {
      put: async (id, f) => env.DOCS.put(id, await crypt.lock(new Uint8Array(await f.arrayBuffer()))),
      get: async (id) => { const o = await env.DOCS.get(id); return o && crypt.open(new Uint8Array(await o.arrayBuffer())); },
      remove: (id) => env.DOCS.delete(id),
    },
    hookAllowed(url) {
      try { const u = new URL(url); return (env.ERP_ORIGINS ?? '').split(',').includes(u.origin) && u.pathname.startsWith('/planb/hook/'); } catch { return false; }
    },
    async post(url, body, headers) {
      const r = await fetch(url, { method: 'POST', body, headers: { 'content-type': 'application/json; charset=utf-8', ...headers }, redirect: 'manual', signal: AbortSignal.timeout(10_000) });
      if (!r.ok) throw new Error('론ERP 응답 ' + r.status);
    },
    wake() { this.dirty = true; },
  };
  return ctx;
}

async function identify(ctx, request) {
  const bearer = request.headers.get('authorization')?.match(/^Bearer (pbk_[0-9a-f]+)$/)?.[1];
  if (bearer) {
    const p = await ctx.db.one('partners', { api_key_hash: await sha(bearer) });
    if (!p) throw new Fail(401, '연동 키가 맞지 않습니다.');
    ctx.user = { id: 'erp', role: 'partner', partner_id: p.id }; ctx.via = 'erp';
    return;
  }
  // 손님, 업체, 관리자가 한 브라우저에서 따로 로그인할 수 있게 역할마다 쿠키를 나눈다.
  const role = request.headers.get('x-role') ?? new URL(request.url).searchParams.get('role') ?? 'customer';
  ctx.cookie = 'pb_' + (['partner', 'admin'].includes(role) ? role : 'customer');
  const token = request.headers.get('cookie')?.match(new RegExp(`(?:^|; )${ctx.cookie}=([0-9a-f]+)`))?.[1];
  if (!token) return;
  ctx.sessionId = await sha(token);
  const s = await ctx.db.one('sessions', { id: ctx.sessionId });
  if (s && s.expires_at > new Date().toISOString()) { const u = await ctx.db.one('users', { id: s.user_id }); if (u?.active) ctx.user = u; }
}

const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

export default {
  async fetch(request, env, exec) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    const path = url.pathname.slice(4);
    try {
      const ctx = await context(env, exec, request);
      if (request.method !== 'GET') {
        // 다른 사이트에서 보낸 요청을 막는다. 론ERP 는 서버끼리 부르므로 origin 이 없다.
        const origin = request.headers.get('origin');
        if (origin && origin !== url.origin) return json(403, { message: '다른 사이트에서 보낸 요청입니다.' });
      }
      await identify(ctx, request);
      if (path === '/setup' && request.method === 'POST') {
        const b = await request.json();
        if (!env.SETUP_TOKEN || !same(String(b.token ?? ''), env.SETUP_TOKEN)) return json(404, { message: '없는 주소입니다.' });
        return json(200, await createAdmin(ctx, b));
      }
      const doc = request.method === 'GET' && path.match(/^\/docs\/([0-9a-f]+)$/);
      if (doc) {
        const d = await document(ctx, doc[1]);
        const bytes = await ctx.files.get(d.id);
        if (!bytes) throw new Fail(404, '서류를 찾지 못했습니다.');
        return new Response(bytes, { headers: { 'content-type': d.type, 'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(d.name)}`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" } });
      }
      let body = {}, file = null;
      if (request.method === 'POST') {
        if ((request.headers.get('content-type') ?? '').startsWith('multipart/form-data')) {
          const f = await request.formData();
          file = f.get('file'); f.delete('file'); body = Object.fromEntries(f);
        } else body = await request.json().catch(() => ({}));
      }
      const r = await handle(ctx, request.method, path, body, file);
      if (ctx.dirty) exec.waitUntil(deliver(ctx));
      const h = {};
      if (ctx.session !== undefined) h['set-cookie'] = `${ctx.cookie}=${ctx.session}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${ctx.session ? 43200 : 0}${url.protocol === 'https:' ? '; Secure' : ''}`;
      return json(r.status, r.body, h);
    } catch (e) {
      if (e instanceof Fail) return json(e.status, { message: e.message });
      console.error(path, e.stack);
      return json(500, { message: '잠시 문제가 생겼습니다. 다시 시도해 주세요.' });
    }
  },
  async scheduled(event, env, exec) {
    const ctx = await context(env, exec, null);
    await deliver(ctx);
    if (event.cron === '10 15 * * *') await daily(ctx); // 한국시간 0시 10분
  },
};
