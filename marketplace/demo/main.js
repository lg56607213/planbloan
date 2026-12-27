// 눌러 보는 화면. 실제 서비스와 같은 업무 코드(src/core)를 브라우저 안의 가짜 저장소로 돌린다.
import { handle, deliver, createAdmin } from '../src/core/service.js';
import { memoryStore } from '../src/core/store-memory.js';
import { mountCustomer } from '../public/customer.js';
import { mountPartner } from '../public/partner.js';
import { mountAdmin } from '../public/admin.js';
import { mountErp } from './erp.js';

const $ = (s) => document.querySelector(s);
const db = memoryStore(), hooks = {};
const PW = 'planb-demo';
let n = 0;
const uid = () => (++n).toString(16).padStart(24, '0');
function actor(via) {
  const c = {
    db, now: () => Date.now(), id: uid, token: () => uid() + uid(), sha: async (s) => 'h:' + s, hmac: async () => 'demo',
    hash: { make: async (p) => 'p:' + p, check: async (p, h) => h === 'p:' + p }, crypt: { enc: async (s) => s, dec: async (s) => s },
    files: { put: async () => {}, get: async () => null, remove: async () => {} }, hookAllowed: () => true, ip: '', user: null, via,
    post: async (url, body) => hooks[url]?.(JSON.parse(body)), wake: () => setTimeout(() => deliver(actor()).then(refresh), 600),
  };
  return c;
}
function api(ctx) {
  return {
    async call(method, path, body) {
      let file = null;
      if (body instanceof FormData) { file = body.get('file'); body = Object.fromEntries([...body].filter(([k]) => k !== 'file')); }
      const r = await handle(ctx, method, path, body ?? {}, file);
      if (r.status !== 200) throw Object.assign(new Error(r.body.message), { status: r.status });
      if (method === 'POST') setTimeout(refresh, 50);
      return structuredClone(r.body);
    },
    docUrl: () => '#doc',
  };
}
let views = [];
const refresh = () => views.forEach((v) => v?.refresh?.());

const later = (y) => `${new Date().getFullYear() + y}-06-30`;
const LENDERS = [
  { name: '예시하나대부', reg_no: '2026-예시구-0001', phone: '02-000-0001', prods: [
    { name: '직장인 신용', kind: 'credit', min_score: 500, min_income: 15e5, max_debt: 0, min_amount: 1e6, max_amount: 2e7, max_months: 60, rate_min: 14.9, rate_max: 19.9 },
    { name: '주택 추가 담보', kind: 'secured', min_score: 0, min_income: 0, max_debt: 0, min_amount: 1e7, max_amount: 3e8, max_months: 60, rate_min: 10.9, rate_max: 17.9, collaterals: ['house', 'land'], max_ltv: 85 }] },
  { name: '예시두리대부', reg_no: '2026-예시구-0002', phone: '02-000-0002', prods: [
    { name: '누구나 신용', kind: 'credit', min_score: 350, min_income: 1e6, max_debt: 0, min_amount: 1e6, max_amount: 5e6, max_months: 36, rate_min: 17.9, rate_max: 20 },
    { name: '자동차 담보', kind: 'secured', min_score: 0, min_income: 0, max_debt: 0, min_amount: 2e6, max_amount: 5e7, max_months: 48, rate_min: 13.9, rate_max: 19.5, collaterals: ['car'], max_ltv: 80 }] },
  { name: '예시세움대부', reg_no: '2026-예시구-0003', phone: '02-000-0003', prods: [
    { name: '700점 이상 신용', kind: 'credit', min_score: 700, min_income: 2e6, max_debt: 5e7, min_amount: 3e6, max_amount: 3e7, max_months: 60, rate_min: 11.9, rate_max: 16.9 }] },
];
const file = () => new File(['예시'], '예시 서류.png', { type: 'image/png' });

async function seed() {
  const a = actor(), A = api(a);
  await createAdmin(a, { login_id: 'demo', password: PW });
  await A.call('POST', '/login/admin', { login_id: 'demo', password: PW });
  const out = [];
  for (const [i, l] of [...LENDERS, { name: '예시새싹대부', reg_no: '2026-예시구-0004', phone: '02-000-0004', prods: [] }].entries()) {
    const c = actor(), P = api(c);
    await P.call('POST', '/partner/join', { login_id: `lender${i + 1}@example.com`, password: PW, name: l.name, ceo: '홍길동', biz_no: '000-00-0000' + i, reg_no: l.reg_no, reg_org: '예시시', reg_expires: later(2), phone: l.phone, address: '예시시 예시로 1', agree: true });
    for (const kind of ['biz', 'lender']) { const f = new FormData(); f.set('kind', kind); f.set('file', file()); await P.call('POST', '/upload', f); }
    const { id } = await P.call('GET', '/partner/me');
    if (l.prods.length) {
      await A.call('POST', '/admin/partners/' + id, { action: 'approve', checked: true, reg_expires: later(2) });
      for (const p of l.prods) await P.call('POST', '/partner/products', { late_rate: 20, early_fee: '수수료 없음', extra_cost: '없음', active: true, ...p });
    }
    out.push({ c, P });
  }
  return { admin: a, lenders: out };
}

// 적기 번거로운 칸은 예시 값으로 미리 채운다.
const SAMPLE = {
  join: { name: '김예시', login_id: '010-0000-1234', birth_year: '1988', password: PW },
  login: { login_id: '010-0000-1234', password: PW },
  profile: { income_month: '280', debt_total: '500', score_kcb: '612', score_nice: '640' },
  request: { amount: '500', purpose: '생활비', collateral_value: '30000', collateral_prior: '12000' },
};
const SAMPLE_P = { offer: { rate: '18.5', memo: '재직 확인 뒤 오늘 바로 가능합니다.' } };
function prefill(root, sample) {
  const fill = () => root.querySelectorAll('form[data-form]').forEach((f) => Object.entries(sample[f.dataset.form] ?? {}).forEach(([k, v]) => { const e = f.elements[k]; if (e && !e.dataset.filled && (e.value === '' || e.value === '0')) { e.value = v; } if (e) e.dataset.filled = '1'; }));
  new MutationObserver(fill).observe(root, { childList: true });
  fill();
}
// 실제 파일은 받지 않는다. 올리기를 누르면 예시 서류가 올라간다.
function sampleUpload(root, view) {
  root.addEventListener('click', (e) => {
    const input = e.target.closest('label')?.querySelector('input[type=file]');
    if (input) {
      e.preventDefault(); e.stopPropagation();
      const f = file();
      view().run('upload', null, { files: [f], dataset: input.dataset });
    }
    if (e.target.closest('a[href="#doc"], .pb-docs a, a.doc')) { e.preventDefault(); e.stopPropagation(); views[0].toast('여기서는 서류를 예시로만 표시합니다.'); }
  }, true);
}

function show(side) {
  document.body.dataset.side = side;
  document.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.side === side));
  document.querySelectorAll('.stage > [data-pane]').forEach((p) => p.classList.toggle('on', p.dataset.pane === side));
}

const { admin, lenders } = await seed();
const first = lenders[0];
const roots = { c: $('#c'), p: $('#p'), a: $('#a') };
prefill(roots.c, SAMPLE); prefill(roots.p, SAMPLE_P);
sampleUpload(roots.c, () => views[0]); sampleUpload(roots.p, () => views[1]); sampleUpload(roots.a, () => views[2]);
views = [mountCustomer(roots.c, api(actor())), mountPartner(roots.p, api(first.c)), mountAdmin(roots.a, api(admin))];

// 첫 번째 업체는 론ERP 를 연결해 둔 상태로 시작한다.
const { key } = await first.P.call('POST', '/partner/erp-key');
const erpCtx = actor('erp');
erpCtx.user = { id: 'erp', role: 'partner', partner_id: first.c.user.partner_id };
await api(erpCtx).call('POST', '/partner/connect', { hook_url: 'demo:erp' });
void key;
const erp = mountErp($('#e'), api(erpCtx), { onAlert: () => document.querySelector('.tabs [data-side=e]').classList.add('new'), sample: SAMPLE_P.offer });
hooks['demo:erp'] = erp.receive;
views.push(erp);

document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => { show(b.dataset.side); b.classList.remove('new'); refresh(); }));
show(matchMedia('(min-width:1000px)').matches ? 'e' : 'c');
$('.wait-load')?.remove();
