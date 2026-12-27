import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, deliver, daily, document, createAdmin } from '../src/core/service.js';
import { memoryStore } from '../src/core/store-memory.js';
import { brokerFee, legalFeeCap, effectiveRate, monthlyPay, needsIncomeProof, match } from '../public/shared/rules.js';

let n = 0;
function world() {
  const db = memoryStore(), files = new Map(), sent = [];
  const w = { t: Date.parse('2027-01-04T03:00:00Z'), db, files, sent, down: false };
  w.actor = (via) => {
    const c = {
      db, now: () => w.t, id: () => 'id' + String(++n).padStart(6, '0'), token: () => 'tok' + ++n, sha: async (s) => 'h:' + s, hmac: async (k, m) => `sig(${k})`,
      hash: { make: async (p) => 'p:' + p, check: async (p, h) => h === 'p:' + p }, crypt: { enc: async (s) => 'E(' + s + ')', dec: async (s) => s.slice(2, -1) },
      files: { put: async (i, f) => files.set(i, f), get: async (i) => files.get(i), remove: async (i) => files.delete(i) },
      hookAllowed: (u) => u.startsWith('https://erp2.planbloan.co.kr/planb/hook/'), ip: '', user: null, via,
      post: async (url, body, h) => { if (w.down) throw new Error('꺼짐'); sent.push({ url, body: JSON.parse(body), h }); },
    };
    c.call = async (m, p, b, f) => { const r = await handle(c, m, p, b, f); return r; };
    c.ok = async (m, p, b, f) => { const r = await c.call(m, p, b, f); assert.equal(r.status, 200, `${p}: ${r.body.message}`); return r.body; };
    c.no = async (status, m, p, b, f) => { const r = await c.call(m, p, b, f); assert.equal(r.status, status, `${p}: ${JSON.stringify(r.body)}`); return r.body.message; };
    return c;
  };
  return w;
}
const pdf = { name: 'a.pdf', type: 'application/pdf', size: 1000 };
const credit = { name: '직장인 신용', kind: 'credit', min_score: 500, min_income: 1_500_000, max_debt: 0, min_amount: 1_000_000, max_amount: 20_000_000, max_months: 60, rate_min: 15, rate_max: 19.9, late_rate: 20, early_fee: '없음', extra_cost: '없음' };

async function partner(w, admin, email, name, prods) {
  const p = w.actor();
  await p.ok('POST', '/partner/join', { login_id: email, password: 'password1', name, ceo: '김대표', biz_no: '123-45-67890', reg_no: '2026-서울-0001', reg_org: '서울특별시', reg_expires: '2028-06-30', phone: '02-000-0000', address: '서울', agree: true });
  const { id } = await p.ok('GET', '/partner/me');
  await p.no(403, 'GET', '/partner/applications');
  assert.match(await admin.no(400, 'POST', '/admin/partners/' + id, { action: 'approve', checked: true, reg_expires: '2028-06-30' }), /모두 있어야/);
  await p.ok('POST', '/upload', { kind: 'biz' }, pdf);
  await p.ok('POST', '/upload', { kind: 'lender' }, pdf);
  await admin.no(400, 'POST', '/admin/partners/' + id, { action: 'approve', reg_expires: '2028-06-30' });
  await admin.ok('POST', '/admin/partners/' + id, { action: 'approve', checked: true, reg_expires: '2028-06-30' });
  for (const x of prods) await p.ok('POST', '/partner/products', x);
  p.pid = id;
  return p;
}
async function adminOf(w) { const a = w.actor(); await createAdmin(a, { login_id: 'boss', password: 'password1' }); await a.ok('POST', '/login/admin', { login_id: 'boss', password: 'password1' }); return a; }
async function customer(w, phone = '010-0000-0001') {
  const c = w.actor();
  await c.ok('POST', '/join', { login_id: phone, password: 'password1', name: '홍길동', birth_year: 1985, agree: true });
  await c.ok('POST', '/profile', { job: 'employee', income_month: 2_800_000, debt_total: 5_000_000, score_kcb: 612, score_nice: 640 });
  return c;
}

test('수수료: 신용 1%, 담보 1.5%, 최고 2%, 법정 상한', () => {
  assert.equal(brokerFee('credit', 5_000_000, null).amount, 50_000);
  assert.equal(brokerFee('secured', 50_000_000, null).amount, 750_000);
  assert.equal(brokerFee('credit', 10_000_000, 9).pct, 2);
  assert.equal(legalFeeCap(5_000_000), 150_000);
  assert.equal(legalFeeCap(10_000_000), 262_500);
});
test('금리와 납입금 계산', () => {
  assert.equal(effectiveRate(18, 200_000, 10_000_000, 12), 20);
  assert.equal(monthlyPay(10_000_000, 12, 12, 'equal'), 888_488);
  assert.equal(monthlyPay(10_000_000, 12, 12, 'bullet'), 100_000);
});
test('소득 증빙이 필요한 금액', () => {
  const now = Date.parse('2027-01-04');
  assert.equal(needsIncomeProof(3_000_000, 1985, now), false);
  assert.equal(needsIncomeProof(3_010_000, 1985, now), true);
  assert.equal(needsIncomeProof(1_010_000, 1999, now), true);
});
test('담보 한도는 시세 × 인정 비율 − 먼저 잡힌 빚', () => {
  const p = { ...credit, kind: 'secured', active: 1, collaterals: 'house', max_ltv: 80, max_amount: 5e8, min_score: 0, min_income: 0 };
  const r = { kind: 'secured', amount: 50_000_000, months: 12, collateral_type: 'house', collateral_value: 300_000_000, collateral_prior: 180_000_000 };
  assert.deepEqual(match(p, {}, r), { ok: true, why: [], limit: 60_000_000 });
  assert.deepEqual(match(p, {}, { ...r, amount: 70_000_000 }).why, ['한도']);
});

test('가입부터 실행까지, 고르지 않은 업체는 정보 열람이 끊긴다', async () => {
  const w = world(), admin = await adminOf(w);
  const p1 = await partner(w, admin, 'a@x.kr', '가나대부', [credit]);
  const p2 = await partner(w, admin, 'b@x.kr', '다라대부', [{ ...credit, rate_max: 18 }]);
  const p3 = await partner(w, admin, 'c@x.kr', '마바대부', [{ ...credit, min_score: 700 }]);
  // 론ERP 연결
  const { key } = await p1.ok('POST', '/partner/erp-key');
  const erp = w.actor('erp'); erp.user = { id: 'erp', role: 'partner', partner_id: p1.pid };
  assert.equal(await erp.no(400, 'POST', '/partner/connect', { hook_url: 'https://evil.example/planb/hook/1' }), '허용된 론ERP 주소가 아닙니다.');
  await p1.no(403, 'POST', '/partner/connect', { hook_url: 'https://erp2.planbloan.co.kr/planb/hook/1' });
  await erp.ok('POST', '/partner/connect', { hook_url: 'https://erp2.planbloan.co.kr/planb/hook/1' });
  assert.ok(key.startsWith('pbk_'));

  const c = await customer(w);
  await c.ok('POST', '/request', { kind: 'credit', amount: 10_000_000, months: 24, purpose: '생활비' });
  const m = await c.ok('GET', '/matches');
  assert.deepEqual(m.items.map((x) => x.partner.name).sort(), ['가나대부', '다라대부']);
  assert.equal((await p1.ok('GET', '/partner/applications')).items.length, 0);
  const ids = m.items.map((x) => x.product_id), agreed = m.items.map((x) => x.partner.id);
  await c.no(400, 'POST', '/apply', { product_ids: ids, agreed: [agreed[0]] });
  assert.match(await c.no(400, 'POST', '/apply', { product_ids: ids, agreed }), /신용점수/);
  await c.ok('POST', '/upload', { kind: 'score' }, pdf);
  assert.match(await c.no(400, 'POST', '/apply', { product_ids: ids, agreed }), /소득 증빙/);
  await c.ok('POST', '/upload', { kind: 'income' }, pdf);
  await c.ok('POST', '/apply', { product_ids: ids, agreed });
  await c.ok('POST', '/apply', { product_ids: ids, agreed }); // 두 번 눌러도 한 번만
  assert.equal((await p3.ok('GET', '/partner/applications')).items.length, 0);

  await deliver(w.actor());
  assert.equal(w.sent.length, 1);
  assert.equal(w.sent[0].body.event, 'application.created');
  assert.equal(w.sent[0].body.application.customer.name, '홍길동');
  assert.ok(w.sent[0].h['x-planb-signature']);

  const a1 = (await p1.ok('GET', '/partner/applications')).items[0], a2 = (await p2.ok('GET', '/partner/applications')).items[0];
  await p2.no(404, 'GET', '/partner/applications/' + a1.id);
  const doc = (await p1.ok('GET', '/partner/applications/' + a1.id)).docs[0];
  assert.ok(await document(p1, doc.id));
  await assert.rejects(document(p3, doc.id));
  assert.match(await p1.no(400, 'POST', `/partner/applications/${a1.id}/offer`, { amount: 8_000_000, months: 12, rate: 19.9, cost: 100_000, method: 'equal' }), /최고금리/);
  await erp.ok('POST', `/partner/applications/${a1.id}/offer`, { amount: 8_000_000, months: 24, rate: 18.5, method: 'equal' });
  await p2.ok('POST', `/partner/applications/${a2.id}/offer`, { amount: 10_000_000, months: 24, rate: 17.9, method: 'equal' });
  await c.no(409, 'POST', '/request', { kind: 'credit', amount: 5_000_000, months: 24, purpose: '생활비' });
  await c.ok('POST', `/applications/${a1.id}/accept`);
  await c.no(409, 'POST', `/applications/${a2.id}/accept`);
  const closed = (await p2.ok('GET', '/partner/applications')).items[0];
  assert.equal(closed.status, 'closed'); assert.equal(closed.customer, null);
  await assert.rejects(document(p2, doc.id));

  await p1.no(409, 'POST', `/partner/applications/${a1.id}/fund`, { amount: 8_000_000, date: '2027-01-04' });
  await p1.ok('POST', '/upload', { kind: 'contract', application_id: a1.id }, pdf);
  await p1.ok('POST', `/partner/applications/${a1.id}/contract`, { date: '2027-01-04' });
  await c.ok('POST', `/applications/${a1.id}/contract-ok`);
  await c.ok('POST', `/applications/${a1.id}/received`, { amount: 8_000_000 });
  assert.equal((await admin.ok('GET', '/admin/overview')).missing.length, 1);
  await p1.no(400, 'POST', `/partner/applications/${a1.id}/fund`, { amount: 9_000_000, date: '2027-01-04' });
  assert.equal((await p1.ok('POST', `/partner/applications/${a1.id}/fund`, { amount: 8_000_000, date: '2027-01-04' })).fee, 80_000);
  await p1.no(409, 'POST', `/partner/applications/${a1.id}/fund`, { amount: 8_000_000, date: '2027-01-04' });
  const o = await admin.ok('GET', '/admin/overview');
  assert.equal(o.missing.length, 0); assert.equal(o.fees.length, 1);
  await admin.ok('POST', `/admin/fees/${o.fees[0].id}/paid`);
  await c.ok('POST', '/request', { kind: 'credit', amount: 5_000_000, months: 24, purpose: '생활비' });
});

test('론ERP 가 꺼져 있으면 나중에 다시 보낸다', async () => {
  const w = world(), admin = await adminOf(w), p = await partner(w, admin, 'a@x.kr', '가나대부', [credit]);
  const erp = w.actor('erp'); erp.user = { id: 'erp', role: 'partner', partner_id: p.pid };
  await erp.ok('POST', '/partner/connect', { hook_url: 'https://erp2.planbloan.co.kr/planb/hook/1' });
  const c = await customer(w);
  await c.ok('POST', '/upload', { kind: 'score' }, pdf); 
  await c.ok('POST', '/request', { kind: 'credit', amount: 2_000_000, months: 12, purpose: '생활비' });
  const m = await c.ok('GET', '/matches');
  await c.ok('POST', '/apply', { product_ids: [m.items[0].product_id], agreed: [m.items[0].partner.id] });
  w.down = true; await deliver(w.actor()); assert.equal(w.sent.length, 0);
  w.down = false; await deliver(w.actor()); assert.equal(w.sent.length, 0); // 1분이 지나지 않음
  w.t += 61000; await deliver(w.actor()); assert.equal(w.sent.length, 1);
  await deliver(w.actor()); assert.equal(w.sent.length, 1);
});

test('등록이 만료되거나 재확인이 늦은 업체는 손님에게 보이지 않는다', async () => {
  const w = world(), admin = await adminOf(w), p = await partner(w, admin, 'a@x.kr', '가나대부', [credit]);
  const guest = w.actor();
  assert.equal((await guest.ok('GET', '/public')).partners.length, 1);
  w.t += 31 * 86400000;
  assert.equal((await admin.ok('GET', '/admin/partners')).items[0].recheck, true);
  assert.equal((await guest.ok('GET', '/public')).partners.length, 1);
  w.t += 15 * 86400000;
  assert.equal((await guest.ok('GET', '/public')).partners.length, 0);
  await admin.ok('POST', '/admin/partners/' + p.pid, { action: 'recheck', checked: true, reg_expires: '2028-06-30' });
  assert.equal((await guest.ok('GET', '/public')).partners.length, 1);
  w.t = Date.parse('2028-07-01T00:00:00Z'); await daily(w.actor());
  assert.equal((await admin.ok('GET', '/admin/partners')).items[0].status, 'suspended');
});

test('다섯 번 틀리면 15분 잠긴다', async () => {
  const w = world(); await customer(w);
  const c = w.actor(), b = { login_id: '01000000001', password: 'wrongpass' };
  for (let i = 0; i < 5; i++) await c.no(401, 'POST', '/login/customer', b);
  await c.no(429, 'POST', '/login/customer', { ...b, password: 'password1' });
  w.t += 16 * 60000; await c.ok('POST', '/login/customer', { ...b, password: 'password1' });
});
test('끝난 지 90일이 지나면 서류를 지운다', async () => {
  const w = world(), c = await customer(w);
  await c.ok('POST', '/upload', { kind: 'score' }, pdf);
  await c.ok('POST', '/request', { kind: 'credit', amount: 2_000_000, months: 12, purpose: '생활비' });
  w.t += 91 * 86400000; await daily(w.actor()); assert.equal(w.files.size, 1);
  w.t += 91 * 86400000; await daily(w.actor()); assert.equal(w.files.size, 0);
});
