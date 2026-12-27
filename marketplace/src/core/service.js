// PlanB Loan 업무 처리. 저장소(db)와 바깥 기능(crypt, hash, files 등)은 ctx 로 받는다.
// 그래서 Cloudflare 서버와 눌러 보는 화면이 같은 코드로 움직인다.
import {
  MAX_RATE, MAX_FEE_PCT, FEE_PCT, KINDS, COLLATERALS, JOBS, DOCS, kstDate, brokerFee, effectiveRate, monthlyPay,
  partnerBlock, needsRecheck, usedScore, match, needsIncomeProof,
} from '../../public/shared/rules.js';
import { VERSION, JOIN_CONSENT, shareConsent } from '../../public/shared/texts.js';

export class Fail extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (m) => { throw new Fail(400, m); };

/** 업체가 손님 정보를 볼 수 있는 상태 */
const LIVE = ['sent', 'reviewing', 'offered', 'accepted', 'contracted', 'funded'];
/** 아직 결론이 나지 않은 상태 */
const OPEN = ['sent', 'reviewing', 'offered'];

const iso = (ctx, plus = 0) => new Date(ctx.now() + plus).toISOString();
const text = (v, label, max = 100) => {
  const s = String(v ?? '').trim();
  if (!s) bad(`${label} 칸을 채워 주세요.`);
  if (s.length > max) bad(`${label} 칸은 ${max}자까지 적을 수 있습니다.`);
  return s;
};
const num = (v, label, min, max) => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replaceAll(',', '') || NaN);
  if (!Number.isFinite(n)) bad(`${label} 칸에 숫자를 적어 주세요.`);
  if (n < min || n > max) bad(`${label} 값은 ${min.toLocaleString('ko')}부터 ${max.toLocaleString('ko')} 사이여야 합니다.`);
  return n;
};
const int = (v, label, min, max) => {
  const n = num(v, label, min, max);
  if (!Number.isInteger(n)) bad(`${label} 칸은 소수점 없이 적어 주세요.`);
  return n;
};
const pick = (v, map, label) => (Object.hasOwn(map, v) ? v : bad(`${label}을(를) 골라 주세요.`));
const date = (v, label) => {
  const s = String(v ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s)) || new Date(s).toISOString().slice(0, 10) !== s) bad(`${label} 날짜를 확인해 주세요.`);
  return s;
};
const phoneNo = (v) => {
  const s = String(v ?? '').replace(/\D/g, '');
  if (!/^01\d{8,9}$/.test(s)) bad('휴대전화번호를 확인해 주세요.');
  return s;
};

const audit = (ctx, action, target, detail = '') =>
  ctx.db.insert('audit', { id: ctx.id(), at: iso(ctx), actor: ctx.user ? `${ctx.user.role}:${ctx.user.partner_id ?? ctx.user.id}${ctx.via ? ':' + ctx.via : ''}` : 'guest', action, target, detail });

function need(ctx, role) {
  if (!ctx.user) throw new Fail(401, '로그인이 필요합니다.');
  if (ctx.user.role !== role) throw new Fail(403, '이 화면을 쓸 수 없는 계정입니다.');
}

// ── 계정 ─────────────────────────────────────────────
async function createUser(ctx, role, loginId, password, partnerId = null) {
  if (String(password ?? '').length < 8) bad('비밀번호는 8자 이상으로 정해 주세요.');
  if (await ctx.db.one('users', { role, login_id: loginId })) throw new Fail(409, '이미 가입된 계정입니다. 로그인해 주세요.');
  const u = { id: ctx.id(), role, login_id: loginId, pw: await ctx.hash.make(password), partner_id: partnerId, fails: 0, locked_until: null, active: 1, created_at: iso(ctx) };
  await ctx.db.insert('users', u);
  return u;
}
async function openSession(ctx, u) {
  const token = ctx.token();
  await ctx.db.insert('sessions', { id: await ctx.sha(token), user_id: u.id, expires_at: iso(ctx, 12 * 3600000) });
  ctx.session = token;
  ctx.user = u;
}

async function login(ctx, role, b) {
  const loginId = role === 'customer' ? phoneNo(b.login_id) : String(b.login_id ?? '').trim().toLowerCase();
  const u = await ctx.db.one('users', { role, login_id: loginId });
  if (u?.locked_until && u.locked_until > iso(ctx)) throw new Fail(429, '여러 번 틀려서 15분 동안 잠겼습니다. 잠시 뒤에 다시 해 주세요.');
  if (!u || !u.active || !(await ctx.hash.check(String(b.password ?? ''), u.pw))) {
    if (u) {
      const fails = u.fails + 1;
      await ctx.db.update('users', { id: u.id }, fails >= 5 ? { fails: 0, locked_until: iso(ctx, 15 * 60000) } : { fails });
    }
    throw new Fail(401, '아이디 또는 비밀번호가 맞지 않습니다.');
  }
  await ctx.db.update('users', { id: u.id }, { fails: 0, locked_until: null });
  await openSession(ctx, u);
  return { ok: true };
}

// ── 손님 ─────────────────────────────────────────────
async function join(ctx, b) {
  const phone = phoneNo(b.login_id);
  const name = text(b.name, '이름', 30);
  const birth = int(b.birth_year, '태어난 해', 1920, Number(kstDate(ctx.now()).slice(0, 4)) - 19);
  if (b.agree !== true) bad('개인정보 수집과 이용에 동의해 주세요.');
  const u = await createUser(ctx, 'customer', phone, b.password);
  await ctx.db.insert('profiles', {
    user_id: u.id, name_enc: await ctx.crypt.enc(name), phone_enc: await ctx.crypt.enc(phone), birth_year: birth,
    job: null, income_month: null, debt_total: null, score_kcb: null, score_nice: null, updated_at: iso(ctx),
  });
  await ctx.db.insert('consents', { id: ctx.id(), user_id: u.id, partner_id: null, application_id: null, kind: 'join', version: VERSION, body: JOIN_CONSENT, ip: ctx.ip, agreed_at: iso(ctx), ended_at: null });
  await openSession(ctx, u);
  return { ok: true };
}

const docView = (d) => ({ id: d.id, kind: d.kind, name: d.name, type: d.type, size: d.size, created_at: d.created_at });

async function me(ctx) {
  need(ctx, 'customer');
  const p = await ctx.db.one('profiles', { user_id: ctx.user.id });
  const docs = await ctx.db.find('documents', { owner: 'user:' + ctx.user.id }, { order: 'created_at desc' });
  const request = (await ctx.db.find('requests', { user_id: ctx.user.id, status: ['open', 'matched'] }, { order: 'created_at desc', limit: 1 }))[0] ?? null;
  return {
    profile: { name: await ctx.crypt.dec(p.name_enc), phone: await ctx.crypt.dec(p.phone_enc), birth_year: p.birth_year, job: p.job, income_month: p.income_month, debt_total: p.debt_total, score_kcb: p.score_kcb, score_nice: p.score_nice },
    docs: docs.map(docView), request,
  };
}

async function saveProfile(ctx, b) {
  need(ctx, 'customer');
  const kcb = int(b.score_kcb || 0, 'KCB 점수', 0, 1000), nice = int(b.score_nice || 0, 'NICE 점수', 0, 1000);
  if (!kcb && !nice) bad('신용점수를 하나 이상 적어 주세요.');
  await ctx.db.update('profiles', { user_id: ctx.user.id }, {
    job: pick(b.job, JOBS, '직업'), income_month: int(b.income_month, '월 소득', 0, 1e9), debt_total: int(b.debt_total, '기존 대출', 0, 1e11),
    score_kcb: kcb, score_nice: nice, updated_at: iso(ctx),
  });
  return { ok: true };
}

async function saveRequest(ctx, b) {
  need(ctx, 'customer');
  const kind = pick(b.kind, KINDS, '대출 종류');
  const row = {
    kind, amount: int(b.amount, '필요한 금액', 500_000, 5e9), months: int(b.months, '기간', 1, 120), purpose: text(b.purpose, '쓰실 곳', 50),
    collateral_type: null, collateral_value: 0, collateral_prior: 0,
  };
  if (kind === 'secured') {
    row.collateral_type = pick(b.collateral_type, COLLATERALS, '담보 종류');
    row.collateral_value = int(b.collateral_value, '담보 시세', 1_000_000, 1e11);
    row.collateral_prior = int(b.collateral_prior || 0, '먼저 잡힌 빚', 0, 1e11);
  }
  const old = await ctx.db.find('requests', { user_id: ctx.user.id, status: ['open', 'matched'] });
  for (const r of old) {
    const apps = await ctx.db.find('applications', { request_id: r.id, status: LIVE });
    if (apps.some((a) => a.status !== 'funded')) throw new Fail(409, '진행 중인 신청이 있습니다. 먼저 끝내거나 취소해 주세요.');
    await ctx.db.update('requests', { id: r.id }, { status: 'closed', closed_at: iso(ctx) });
  }
  const r = { id: ctx.id(), user_id: ctx.user.id, ...row, status: 'open', created_at: iso(ctx), closed_at: null };
  await ctx.db.insert('requests', r);
  return { id: r.id };
}

const partnerPublic = (p) => ({ id: p.id, name: p.name, ceo: p.ceo, reg_no: p.reg_no, reg_org: p.reg_org, reg_expires: p.reg_expires, phone: p.phone, address: p.address, checked_at: p.checked_at, affiliated: !!p.affiliated });

async function replyHours(ctx, partnerId) {
  const done = (await ctx.db.find('applications', { partner_id: partnerId }, { order: 'created_at desc', limit: 50 })).filter((a) => a.replied_at);
  if (!done.length) return null;
  return Math.max(1, Math.round(done.reduce((s, a) => s + Date.parse(a.replied_at) - Date.parse(a.created_at), 0) / done.length / 3600000));
}

/** 지금 손님에게 보여 줄 수 있는 업체와 상품 */
async function listing(ctx) {
  const partners = (await ctx.db.find('partners', { status: 'active' }, { order: 'id asc' })).filter((p) => !partnerBlock(p, ctx.now()));
  const products = partners.length ? await ctx.db.find('products', { partner_id: partners.map((p) => p.id), active: 1 }) : [];
  return { partners, products };
}

async function matches(ctx) {
  need(ctx, 'customer');
  const profile = await ctx.db.one('profiles', { user_id: ctx.user.id });
  if (!profile.job) bad('내 정보를 먼저 채워 주세요.');
  const request = await ctx.db.one('requests', { user_id: ctx.user.id, status: 'open' });
  if (!request) bad('필요한 대출을 먼저 적어 주세요.');
  const { partners, products } = await listing(ctx);
  const sent = new Set((await ctx.db.find('applications', { request_id: request.id })).map((a) => a.partner_id));
  const items = [];
  let checked = 0;
  for (const p of partners) {
    checked++;
    // 한 업체는 조건이 맞는 상품 가운데 금리 상한이 가장 낮은 것 하나만 보여 준다.
    const fit = products.filter((x) => x.partner_id === p.id).map((x) => ({ x, m: match(x, profile, request) })).filter((v) => v.m.ok)
      .sort((a, b) => a.x.rate_max - b.x.rate_max || b.m.limit - a.m.limit)[0];
    if (!fit) continue;
    const { x, m } = fit;
    items.push({
      partner: partnerPublic(p), product_id: x.id, product: x.name, limit: m.limit, rate_min: x.rate_min, rate_max: x.rate_max, late_rate: x.late_rate,
      max_months: x.max_months, early_fee: x.early_fee, extra_cost: x.extra_cost, reply_hours: await replyHours(ctx, p.id), sent: sent.has(p.id),
      consent: shareConsent(p, request),
    });
  }
  return { request, checked, items, need_income: needsIncomeProof(request.amount, profile.birth_year, ctx.now()) };
}

async function apply(ctx, b) {
  need(ctx, 'customer');
  const ids = [...new Set(Array.isArray(b.product_ids) ? b.product_ids : [])];
  if (!ids.length) bad('신청할 업체를 골라 주세요.');
  if (ids.length > 5) bad('한 번에 다섯 곳까지 신청할 수 있습니다.');
  const list = await matches(ctx);
  const chosen = ids.map((i) => list.items.find((x) => x.product_id === i) ?? bad('조건이 바뀐 업체가 있습니다. 목록을 다시 확인해 주세요.'));
  const agreed = Array.isArray(b.agreed) ? b.agreed : [];
  if (chosen.some((c) => !agreed.includes(c.partner.id))) bad('업체마다 정보 제공에 동의해 주세요.');
  const kinds = new Set((await ctx.db.find('documents', { owner: 'user:' + ctx.user.id })).map((d) => d.kind));
  if (!kinds.has('score')) bad('신용점수 화면을 먼저 올려 주세요.');
  if (list.need_income && !kinds.has('income')) bad('이 금액은 법에 따라 소득 증빙이 필요합니다. 서류를 올려 주세요.');
  if (list.request.kind === 'secured' && !kinds.has('collateral')) bad('담보 서류를 먼저 올려 주세요.');
  const at = iso(ctx);
  for (const c of chosen) {
    if (c.sent) continue;
    const id = ctx.id();
    await ctx.db.insert('applications', { id, request_id: list.request.id, user_id: ctx.user.id, partner_id: c.partner.id, product_id: c.product_id, status: 'sent', created_at: at, updated_at: at });
    await ctx.db.insert('consents', { id: ctx.id(), user_id: ctx.user.id, partner_id: c.partner.id, application_id: id, kind: 'share', version: VERSION, body: c.consent, ip: ctx.ip, agreed_at: at, ended_at: null });
    await notifyErp(ctx, c.partner.id, id, 'application.created');
  }
  await audit(ctx, 'apply', list.request.id, `${chosen.length}곳`);
  return { ok: true };
}

const offerView = (a) => a.offer_amount == null ? null : {
  amount: a.offer_amount, rate: a.offer_rate, months: a.offer_months, method: a.offer_method, cost: a.offer_cost, memo: a.offer_memo, until: a.offer_until,
  monthly: monthlyPay(a.offer_amount, a.offer_rate, a.offer_months, a.offer_method),
  effective: Math.round(effectiveRate(a.offer_rate, a.offer_cost, a.offer_amount, a.offer_months) * 100) / 100,
};

async function myApplications(ctx) {
  need(ctx, 'customer');
  const apps = await ctx.db.find('applications', { user_id: ctx.user.id }, { order: 'created_at desc', limit: 50 });
  const out = [];
  for (const a of apps) {
    const p = await ctx.db.one('partners', { id: a.partner_id });
    const r = await ctx.db.one('requests', { id: a.request_id });
    const docs = await ctx.db.find('documents', { owner: 'app:' + a.id });
    out.push({ id: a.id, status: a.status, created_at: a.created_at, updated_at: a.updated_at, reason: a.reason, partner: partnerPublic(p), kind: r.kind, amount: r.amount, months: r.months, offer: offerView(a), contract_date: a.contract_date, contract_ok_at: a.contract_ok_at, funded_date: a.funded_date, funded_amount: a.funded_amount, received_amount: a.received_amount, docs: docs.map(docView) });
  }
  return { items: out };
}

async function mine(ctx, id) {
  need(ctx, 'customer');
  return (await ctx.db.one('applications', { id, user_id: ctx.user.id })) ?? (() => { throw new Fail(404, '신청을 찾지 못했습니다.'); })();
}

/** 상태를 바꾼다. 그 사이 다른 쪽에서 바꿨으면 멈춘다. */
async function move(ctx, a, from, patch) {
  const n = await ctx.db.update('applications', { id: a.id, status: from }, { ...patch, updated_at: iso(ctx) });
  if (!n) throw new Fail(409, '그 사이 상태가 바뀌었습니다. 화면을 새로 확인해 주세요.');
}
const endConsent = (ctx, appId) => ctx.db.update('consents', { application_id: appId, ended_at: null }, { ended_at: iso(ctx) });

async function accept(ctx, id) {
  const a = await mine(ctx, id);
  if (a.status !== 'offered') throw new Fail(409, '승인할 수 있는 제안이 아닙니다.');
  if (a.offer_until < kstDate(ctx.now())) throw new Fail(409, '제안 유효기간이 지났습니다. 업체에 다시 요청해 주세요.');
  const p = await ctx.db.one('partners', { id: a.partner_id });
  const block = partnerBlock(p, ctx.now());
  if (block) throw new Fail(409, `지금은 이 업체와 진행할 수 없습니다. ${block}`);
  if (!(await ctx.db.update('requests', { id: a.request_id, status: 'open' }, { status: 'matched' }))) throw new Fail(409, '이미 다른 제안을 승인하셨습니다.');
  try {
    await move(ctx, a, 'offered', { status: 'accepted', accepted_at: iso(ctx) });
  } catch (e) {
    await ctx.db.update('requests', { id: a.request_id }, { status: 'open' });
    throw e;
  }
  // 고르지 않은 업체는 바로 닫고 손님 정보 열람도 끊는다.
  for (const o of await ctx.db.find('applications', { request_id: a.request_id, status: OPEN })) {
    await move(ctx, o, OPEN, { status: 'closed', reason: '손님이 다른 제안을 골랐습니다.' });
    await endConsent(ctx, o.id);
    await notifyErp(ctx, o.partner_id, o.id, 'application.closed');
  }
  await notifyErp(ctx, a.partner_id, a.id, 'application.accepted');
  await audit(ctx, 'accept', a.id);
  return { ok: true };
}

async function withdraw(ctx, id) {
  const a = await mine(ctx, id);
  const from = [...OPEN, 'accepted'];
  if (!from.includes(a.status)) throw new Fail(409, '계약한 뒤에는 여기에서 취소할 수 없습니다. 업체에 연락해 주세요.');
  await move(ctx, a, from, { status: 'withdrawn', reason: '손님이 취소했습니다.' });
  await endConsent(ctx, a.id);
  if (a.status === 'accepted') await ctx.db.update('requests', { id: a.request_id }, { status: 'open' });
  await notifyErp(ctx, a.partner_id, a.id, 'application.closed');
  await audit(ctx, 'withdraw', a.id);
  return { ok: true };
}

async function confirmContract(ctx, id) {
  const a = await mine(ctx, id);
  if (!['contracted', 'funded'].includes(a.status)) throw new Fail(409, '아직 계약 단계가 아닙니다.');
  await ctx.db.update('applications', { id }, { contract_ok_at: iso(ctx) });
  return { ok: true };
}
async function received(ctx, id, b) {
  const a = await mine(ctx, id);
  if (!['accepted', 'contracted', 'funded'].includes(a.status)) throw new Fail(409, '아직 대출 실행 단계가 아닙니다.');
  await ctx.db.update('applications', { id }, { received_amount: int(b.amount, '받은 금액', 1, 5e9), received_at: iso(ctx) });
  await audit(ctx, 'received', id);
  return { ok: true };
}

// ── 대부업체 ──────────────────────────────────────────
async function partnerJoin(ctx, b) {
  const p = {
    id: ctx.id(), name: text(b.name, '상호', 60), ceo: text(b.ceo, '대표자', 30), biz_no: text(b.biz_no, '사업자등록번호', 20).replace(/\D/g, ''),
    reg_no: text(b.reg_no, '대부업 등록번호', 60), reg_org: text(b.reg_org, '등록기관', 40), reg_expires: date(b.reg_expires, '등록 유효기간'),
    phone: text(b.phone, '등록된 전화번호', 20), address: text(b.address, '영업소 주소', 150), status: 'applied', note: null, affiliated: 0,
    fee_credit: null, fee_secured: null, checked_at: null, created_at: iso(ctx),
  };
  if (p.biz_no.length !== 10) bad('사업자등록번호 열 자리를 확인해 주세요.');
  const email = String(b.login_id ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) bad('이메일 주소를 확인해 주세요.');
  if (b.agree !== true) bad('파트너 약정에 동의해 주세요.');
  const u = await createUser(ctx, 'partner', email, b.password, p.id);
  await ctx.db.insert('partners', p);
  await openSession(ctx, u);
  await audit(ctx, 'partner.apply', p.id);
  return { ok: true };
}

async function myPartner(ctx) {
  need(ctx, 'partner');
  return ctx.db.one('partners', { id: ctx.user.partner_id });
}
async function activePartner(ctx) {
  const p = await myPartner(ctx);
  if (p.status !== 'active') throw new Fail(403, '가입 승인 뒤에 쓸 수 있습니다.');
  return p;
}

async function partnerMe(ctx) {
  const p = await myPartner(ctx);
  const docs = await ctx.db.find('documents', { owner: 'partner:' + p.id });
  return { ...partnerPublic(p), status: p.status, note: p.note, block: partnerBlock(p, ctx.now()), fee: { credit: p.fee_credit ?? FEE_PCT.credit, secured: p.fee_secured ?? FEE_PCT.secured }, erp: { key: !!p.api_key_hash, connected_at: p.connected_at }, docs: docs.map(docView) };
}

async function products(ctx) {
  const p = await activePartner(ctx);
  return { items: await ctx.db.find('products', { partner_id: p.id }, { order: 'created_at asc' }) };
}
async function saveProduct(ctx, b) {
  const p = await activePartner(ctx);
  const kind = pick(b.kind, KINDS, '대출 종류');
  const cols = (Array.isArray(b.collaterals) ? b.collaterals : []).filter((c) => Object.hasOwn(COLLATERALS, c));
  if (kind === 'secured' && !cols.length) bad('받는 담보를 하나 이상 골라 주세요.');
  const row = {
    name: text(b.name, '상품 이름', 40), kind, collaterals: kind === 'secured' ? cols.join(',') : '',
    min_score: int(b.min_score, '최저 신용점수', 0, 1000), min_income: int(b.min_income, '최저 월 소득', 0, 1e9), max_debt: int(b.max_debt || 0, '기존 대출 한도', 0, 1e11),
    min_amount: int(b.min_amount, '최소 금액', 0, 5e9), max_amount: int(b.max_amount, '최대 금액', 500_000, 5e9),
    max_ltv: kind === 'secured' ? int(b.max_ltv, '담보 인정 비율', 1, 100) : 0, max_months: int(b.max_months, '최장 기간', 1, 120),
    rate_min: num(b.rate_min, '최저 금리', 0, MAX_RATE), rate_max: num(b.rate_max, '최고 금리', 0, MAX_RATE), late_rate: num(b.late_rate, '연체 금리', 0, MAX_RATE),
    early_fee: text(b.early_fee, '중도상환 조건', 60), extra_cost: text(b.extra_cost, '추가 비용', 60), active: b.active === false ? 0 : 1,
  };
  if (row.rate_min > row.rate_max) bad('최저 금리가 최고 금리보다 높습니다.');
  if (row.min_amount > row.max_amount) bad('최소 금액이 최대 금액보다 큽니다.');
  if (b.id) {
    if (!(await ctx.db.update('products', { id: String(b.id), partner_id: p.id }, row))) throw new Fail(404, '상품을 찾지 못했습니다.');
  } else await ctx.db.insert('products', { id: ctx.id(), partner_id: p.id, ...row, created_at: iso(ctx) });
  await audit(ctx, 'product.save', p.id, row.name);
  return { ok: true };
}

/** 업체에 보여 주는 신청 한 건. 열람이 끊긴 건은 이름과 연락처를 뺀다. */
async function appForPartner(ctx, a, full) {
  const r = await ctx.db.one('requests', { id: a.request_id });
  const pr = await ctx.db.one('products', { id: a.product_id });
  const live = LIVE.includes(a.status);
  const f = await ctx.db.one('profiles', { user_id: a.user_id });
  const out = {
    id: a.id, status: a.status, created_at: a.created_at, updated_at: a.updated_at, product: pr?.name, kind: r.kind, amount: r.amount, months: r.months, purpose: r.purpose,
    collateral: r.kind === 'secured' ? { type: COLLATERALS[r.collateral_type], value: r.collateral_value, prior: r.collateral_prior } : null,
    customer: live && f ? { name: await ctx.crypt.dec(f.name_enc), phone: await ctx.crypt.dec(f.phone_enc), birth_year: f.birth_year, job: JOBS[f.job], income_month: f.income_month, debt_total: f.debt_total, score_kcb: f.score_kcb, score_nice: f.score_nice, score: usedScore(f) } : null,
    offer: offerView(a), reason: a.reason, accepted_at: a.accepted_at, contract_date: a.contract_date, contract_ok_at: a.contract_ok_at, funded_date: a.funded_date, funded_amount: a.funded_amount,
  };
  if (full) {
    out.docs = [
      ...(live ? await ctx.db.find('documents', { owner: 'user:' + a.user_id }) : []),
      ...(await ctx.db.find('documents', { owner: 'app:' + a.id })),
    ].map(docView);
  }
  return out;
}
async function inbox(ctx) {
  const p = await activePartner(ctx);
  const items = [];
  for (const a of await ctx.db.find('applications', { partner_id: p.id }, { order: 'created_at desc', limit: 100 })) items.push(await appForPartner(ctx, a, false));
  return { items };
}
async function theirs(ctx, id) {
  const p = await activePartner(ctx);
  return (await ctx.db.one('applications', { id, partner_id: p.id })) ?? (() => { throw new Fail(404, '신청을 찾지 못했습니다.'); })();
}
async function openApplication(ctx, id) {
  const a = await theirs(ctx, id);
  if (a.status === 'sent') { await ctx.db.update('applications', { id, status: 'sent' }, { status: 'reviewing', updated_at: iso(ctx) }); a.status = 'reviewing'; }
  if (LIVE.includes(a.status)) await audit(ctx, 'customer.view', id);
  return appForPartner(ctx, a, true);
}

async function offer(ctx, id, b) {
  const a = await theirs(ctx, id);
  const p = await myPartner(ctx);
  const block = partnerBlock(p, ctx.now());
  if (block) throw new Fail(409, block);
  if (!OPEN.includes(a.status)) throw new Fail(409, '제안을 보낼 수 있는 단계가 아닙니다.');
  const amount = int(b.amount, '한도', 100_000, 5e9), months = int(b.months, '기간', 1, 120), rate = num(b.rate, '금리', 0, MAX_RATE), cost = int(b.cost || 0, '추가 비용', 0, amount);
  const eff = effectiveRate(rate, cost, amount, months);
  if (eff > MAX_RATE + 1e-9) bad(`추가 비용까지 더하면 연 ${eff.toFixed(2)}%로 법정 최고금리 ${MAX_RATE}%를 넘습니다.`);
  const until = b.until ? date(b.until, '제안 유효기간') : kstDate(ctx.now() + 3 * 86400000);
  if (until < kstDate(ctx.now())) bad('제안 유효기간이 이미 지난 날짜입니다.');
  await move(ctx, a, OPEN, {
    status: 'offered', replied_at: a.replied_at ?? iso(ctx), offer_amount: amount, offer_rate: rate, offer_months: months,
    offer_method: pick(b.method, { equal: 1, bullet: 1 }, '갚는 방법'), offer_cost: cost, offer_memo: String(b.memo ?? '').slice(0, 300), offer_until: until,
  });
  await audit(ctx, 'offer', id, `${amount}원 ${rate}% ${months}개월`);
  return { ok: true };
}
async function decline(ctx, id, b) {
  const a = await theirs(ctx, id);
  await move(ctx, a, OPEN, { status: 'declined', replied_at: a.replied_at ?? iso(ctx), reason: text(b.reason, '거절 이유', 100) });
  await endConsent(ctx, id);
  await audit(ctx, 'decline', id);
  return { ok: true };
}
async function contract(ctx, id, b) {
  const a = await theirs(ctx, id);
  await move(ctx, a, 'accepted', { status: 'contracted', contract_date: date(b.date, '계약일') });
  await audit(ctx, 'contract', id);
  return { ok: true };
}
async function fund(ctx, id, b) {
  const a = await theirs(ctx, id);
  const amount = int(b.amount, '실행 금액', 1, 5e9), day = date(b.date, '실행일');
  if (day > kstDate(ctx.now())) bad('실행일은 오늘까지만 적을 수 있습니다.');
  if (amount > a.offer_amount) bad('승인받은 한도보다 큰 금액입니다. 한도를 바꾸려면 새 제안이 필요합니다.');
  const p = await myPartner(ctx), r = await ctx.db.one('requests', { id: a.request_id });
  const fee = brokerFee(r.kind, amount, r.kind === 'credit' ? p.fee_credit : p.fee_secured);
  await move(ctx, a, 'contracted', { status: 'funded', funded_amount: amount, funded_date: day });
  await ctx.db.insert('fees', { id: ctx.id(), application_id: id, partner_id: p.id, kind: r.kind, base: amount, pct: fee.pct, amount: fee.amount, cap: fee.cap, month: day.slice(0, 7), status: 'due', created_at: iso(ctx) });
  await ctx.db.update('requests', { id: a.request_id }, { status: 'closed', closed_at: iso(ctx) });
  await audit(ctx, 'fund', id, `${amount}원 수수료 ${fee.amount}원`);
  return { ok: true, fee: fee.amount };
}
async function myFees(ctx) {
  const p = await activePartner(ctx);
  return { items: await ctx.db.find('fees', { partner_id: p.id }, { order: 'created_at desc', limit: 200 }) };
}

// ── 론ERP 연동 ────────────────────────────────────────
async function newErpKey(ctx) {
  const p = await activePartner(ctx);
  const key = 'pbk_' + ctx.token();
  await ctx.db.update('partners', { id: p.id }, { api_key_hash: await ctx.sha(key), hook_url: null, hook_secret_enc: null, connected_at: null });
  await audit(ctx, 'erp.key', p.id);
  return { key };
}
/** 론ERP 서버가 연동 키로 부른다. 알림을 받을 주소를 알려 주고, 서명에 쓸 비밀값을 받아 간다. */
async function connectErp(ctx, b) {
  const p = await activePartner(ctx);
  if (ctx.via !== 'erp') throw new Fail(403, '론ERP 에서만 부를 수 있습니다.');
  const url = String(b.hook_url ?? '');
  if (!ctx.hookAllowed(url)) bad('허용된 론ERP 주소가 아닙니다.');
  const secret = ctx.token();
  await ctx.db.update('partners', { id: p.id }, { hook_url: url, hook_secret_enc: await ctx.crypt.enc(secret), connected_at: iso(ctx) });
  await audit(ctx, 'erp.connect', p.id);
  return { partner: p.name, secret };
}

async function notifyErp(ctx, partnerId, appId, event) {
  const p = await ctx.db.one('partners', { id: partnerId });
  if (!p?.hook_url) return;
  await ctx.db.insert('deliveries', { id: ctx.id(), partner_id: partnerId, application_id: appId, event, status: 'wait', tries: 0, next_at: iso(ctx), error: null, created_at: iso(ctx) });
  ctx.wake?.();
}

/** 밀린 알림을 보낸다. 실패하면 1분, 5분, 30분, 2시간, 6시간 뒤에 다시 보내고 그만둔다. */
export async function deliver(ctx) {
  const waits = [1, 5, 30, 120, 360];
  for (const d of await ctx.db.find('deliveries', { status: 'wait' }, { order: 'created_at asc', limit: 50 })) {
    if (d.next_at > iso(ctx)) continue;
    // 두 곳에서 같은 알림을 잡지 않게 먼저 시각을 민다.
    if (!(await ctx.db.update('deliveries', { id: d.id, status: 'wait', tries: d.tries }, { tries: d.tries + 1, next_at: iso(ctx, waits[d.tries] * 60000) }))) continue;
    try {
      const p = await ctx.db.one('partners', { id: d.partner_id });
      if (!p.hook_url) { await ctx.db.update('deliveries', { id: d.id }, { status: 'cancelled' }); continue; }
      const a = await ctx.db.one('applications', { id: d.application_id });
      const body = JSON.stringify({ id: d.id, event: d.event, at: iso(ctx), application: await appForPartner(ctx, a, false) });
      const ts = String(Math.floor(ctx.now() / 1000));
      await ctx.post(p.hook_url, body, { 'x-planb-timestamp': ts, 'x-planb-signature': await ctx.hmac(await ctx.crypt.dec(p.hook_secret_enc), `${ts}.${body}`) });
      await ctx.db.update('deliveries', { id: d.id }, { status: 'done', error: null });
    } catch (e) {
      await ctx.db.update('deliveries', { id: d.id }, { error: String(e.message).slice(0, 200), ...(d.tries + 1 >= waits.length ? { status: 'failed' } : {}) });
    }
  }
}

// ── 관리자 ────────────────────────────────────────────
async function adminPartners(ctx) {
  need(ctx, 'admin');
  const out = [];
  for (const p of await ctx.db.find('partners', {}, { order: 'created_at desc' })) {
    const docs = await ctx.db.find('documents', { owner: 'partner:' + p.id });
    out.push({ ...partnerPublic(p), biz_no: p.biz_no, status: p.status, note: p.note, created_at: p.created_at, fee_credit: p.fee_credit, fee_secured: p.fee_secured, block: partnerBlock(p, ctx.now()), recheck: needsRecheck(p, ctx.now()), erp: !!p.connected_at, docs: docs.map(docView) });
  }
  return { items: out };
}
async function adminPartner(ctx, id, b) {
  need(ctx, 'admin');
  const p = (await ctx.db.one('partners', { id })) ?? (() => { throw new Fail(404, '업체를 찾지 못했습니다.'); })();
  const act = b.action;
  let patch;
  if (act === 'approve' || act === 'recheck') {
    if (act === 'recheck' && p.status !== 'active') throw new Fail(409, '승인된 업체만 재확인할 수 있습니다.');
    if (b.checked !== true) bad('파인 통합조회에서 등록번호, 상호, 대표자, 전화번호가 모두 같은지 확인하고 표시해 주세요.');
    const exp = date(b.reg_expires, '등록 유효기간');
    if (exp < kstDate(ctx.now())) bad('등록 유효기간이 지난 업체입니다.');
    if (act === 'approve') {
      const have = new Set((await ctx.db.find('documents', { owner: 'partner:' + id })).map((d) => d.kind));
      if (!have.has('biz') || !have.has('lender')) bad('사업자등록증과 대부업등록증이 모두 있어야 승인할 수 있습니다.');
    }
    patch = { status: 'active', reg_expires: exp, checked_at: iso(ctx), note: null, affiliated: act === 'approve' ? (b.affiliated ? 1 : 0) : p.affiliated };
  } else if (act === 'reject' || act === 'suspend') patch = { status: act === 'reject' ? 'rejected' : 'suspended', note: text(b.note, '이유', 200) };
  else if (act === 'fee') {
    patch = { fee_credit: num(b.fee_credit, '신용대출 수수료율', 0, MAX_FEE_PCT), fee_secured: num(b.fee_secured, '담보대출 수수료율', 0, MAX_FEE_PCT) };
  } else bad('처리할 일을 골라 주세요.');
  await ctx.db.update('partners', { id }, patch);
  await audit(ctx, 'partner.' + act, id, patch.note ?? '');
  return { ok: true };
}
async function adminOverview(ctx) {
  need(ctx, 'admin');
  const apps = await ctx.db.find('applications', {}, { order: 'created_at desc', limit: 2000 });
  const names = Object.fromEntries((await ctx.db.find('partners')).map((p) => [p.id, p.name]));
  const count = {};
  for (const a of apps) count[a.status] = (count[a.status] ?? 0) + 1;
  // 손님은 돈을 받았다는데 업체가 실행을 알리지 않은 건. 수수료 누락을 찾는다.
  const missing = apps.filter((a) => a.received_at && (a.status !== 'funded' || a.funded_amount !== a.received_amount))
    .map((a) => ({ id: a.id, partner: names[a.partner_id], received: a.received_amount, funded: a.funded_amount, at: a.received_at }));
  const fees = await ctx.db.find('fees', {}, { order: 'created_at desc', limit: 1000 });
  const failed = (await ctx.db.find('deliveries', { status: 'failed' }, { limit: 50 })).map((d) => ({ id: d.id, partner: names[d.partner_id], error: d.error, at: d.created_at }));
  const offered = apps.filter((a) => a.offer_amount).length;
  return { count, total: apps.length, offered, missing, failed, fees: fees.map((f) => ({ ...f, partner: names[f.partner_id] })) };
}
async function feeDone(ctx, id) {
  need(ctx, 'admin');
  if (!(await ctx.db.update('fees', { id, status: 'due' }, { status: 'paid' }))) throw new Fail(409, '이미 처리한 수수료입니다.');
  await audit(ctx, 'fee.paid', id);
  return { ok: true };
}

// ── 서류 ─────────────────────────────────────────────
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
async function upload(ctx, b, file) {
  if (!ctx.user) throw new Fail(401, '로그인이 필요합니다.');
  let owner;
  if (ctx.user.role === 'customer') { if (!['score', 'income', 'collateral'].includes(b.kind)) bad('서류 종류를 골라 주세요.'); owner = 'user:' + ctx.user.id; }
  else if (ctx.user.role === 'partner' && b.kind === 'contract') {
    const a = await theirs(ctx, String(b.application_id ?? ''));
    if (!['accepted', 'contracted', 'funded'].includes(a.status)) throw new Fail(409, '손님이 승인한 뒤에 계약서를 올릴 수 있습니다.');
    owner = 'app:' + a.id;
  } else if (ctx.user.role === 'partner' && ['biz', 'lender'].includes(b.kind)) owner = 'partner:' + ctx.user.partner_id;
  else bad('서류 종류를 골라 주세요.');
  if (!file || !TYPES.includes(file.type)) bad('사진(JPG, PNG, WEBP)이나 PDF 만 올릴 수 있습니다.');
  if (file.size > 10 * 1024 * 1024) bad('한 파일은 10MB까지 올릴 수 있습니다.');
  const id = ctx.id();
  await ctx.files.put(id, file);
  // 같은 종류를 다시 올리면 새것으로 바꾼다.
  for (const d of await ctx.db.find('documents', { owner, kind: b.kind })) { await ctx.files.remove(d.id); await ctx.db.remove('documents', { id: d.id }); }
  await ctx.db.insert('documents', { id, owner, kind: b.kind, name: String(file.name || DOCS[b.kind]).slice(0, 120), type: file.type, size: file.size, created_at: iso(ctx) });
  return { id };
}
/** 이 사람이 볼 수 있는 서류인지 확인하고 돌려준다. */
export async function document(ctx, id) {
  const d = await ctx.db.one('documents', { id });
  const no = new Fail(404, '서류를 찾지 못했습니다.');
  if (!d || !ctx.user) throw no;
  const [type, owner] = d.owner.split(':');
  const u = ctx.user;
  let ok = false;
  if (type === 'user') ok = u.role === 'customer' ? owner === u.id : u.role === 'partner' && (await ctx.db.find('applications', { user_id: owner, partner_id: u.partner_id, status: LIVE })).length > 0 && (await activePartner(ctx)) != null;
  else if (type === 'partner') ok = u.role === 'admin' || (u.role === 'partner' && owner === u.partner_id);
  else { const a = await ctx.db.one('applications', { id: owner }); ok = (u.role === 'customer' && a.user_id === u.id) || (u.role === 'partner' && a.partner_id === u.partner_id); }
  if (!ok) throw no;
  if (u.role !== 'customer') await audit(ctx, 'document.view', id, d.kind);
  return d;
}

// ── 매일 정리 ──────────────────────────────────────────
export async function daily(ctx) {
  const today = kstDate(ctx.now());
  for (const p of await ctx.db.find('partners', { status: 'active' })) {
    if (p.reg_expires < today) {
      await ctx.db.update('partners', { id: p.id }, { status: 'suspended', note: '대부업 등록 유효기간이 지나 자동으로 멈췄습니다.' });
      await audit(ctx, 'partner.expired', p.id);
    }
  }
  await Promise.all((await ctx.db.find('sessions')).filter((s) => s.expires_at < iso(ctx)).map((s) => ctx.db.remove('sessions', { id: s.id })));
  // 90일 동안 진행이 없는 신청은 닫는다. 닫힌 날부터 다시 90일 뒤에 서류가 지워진다.
  for (const r of await ctx.db.find('requests', { status: 'open' })) {
    if (r.created_at > iso(ctx, -90 * 86400000)) continue;
    if ((await ctx.db.find('applications', { request_id: r.id, status: LIVE })).length) continue;
    await ctx.db.update('requests', { id: r.id, status: 'open' }, { status: 'closed', closed_at: iso(ctx) });
  }
  // 끝난 지 90일이 지난 손님의 서류를 지운다. 진행 중인 신청이 있으면 두고, 계약서는 업체와 손님이 함께 보므로 남긴다.
  const users = new Set((await ctx.db.find('requests', { status: 'closed' })).filter((r) => r.closed_at < iso(ctx, -90 * 86400000)).map((r) => r.user_id));
  for (const u of users) {
    const recent = (await ctx.db.find('requests', { user_id: u })).some((r) => r.status !== 'closed' || r.closed_at >= iso(ctx, -90 * 86400000));
    if (recent) continue;
    for (const d of await ctx.db.find('documents', { owner: 'user:' + u })) { await ctx.files.remove(d.id); await ctx.db.remove('documents', { id: d.id }); }
  }
}

// ── 길 안내 ────────────────────────────────────────────
const ROUTES = [
  ['GET', '/public', async (c) => { const { partners, products: x } = await listing(c); return { partners: partners.map(partnerPublic), products: x.length }; }],
  ['POST', '/join', (c, b) => join(c, b)],
  ['POST', '/login/:role', (c, b, role) => (['customer', 'partner', 'admin'].includes(role) ? login(c, role, b) : bad('계정 종류가 없습니다.'))],
  ['POST', '/logout', async (c) => { if (c.sessionId) await c.db.remove('sessions', { id: c.sessionId }); c.session = ''; return { ok: true }; }],
  ['GET', '/me', (c) => me(c)],
  ['POST', '/profile', (c, b) => saveProfile(c, b)],
  ['POST', '/request', (c, b) => saveRequest(c, b)],
  ['GET', '/matches', (c) => matches(c)],
  ['POST', '/apply', (c, b) => apply(c, b)],
  ['GET', '/applications', (c) => myApplications(c)],
  ['POST', '/applications/:id/accept', (c, b, id) => accept(c, id)],
  ['POST', '/applications/:id/withdraw', (c, b, id) => withdraw(c, id)],
  ['POST', '/applications/:id/contract-ok', (c, b, id) => confirmContract(c, id)],
  ['POST', '/applications/:id/received', (c, b, id) => received(c, id, b)],
  ['POST', '/partner/join', (c, b) => partnerJoin(c, b)],
  ['GET', '/partner/me', (c) => partnerMe(c)],
  ['GET', '/partner/products', (c) => products(c)],
  ['POST', '/partner/products', (c, b) => saveProduct(c, b)],
  ['GET', '/partner/applications', (c) => inbox(c)],
  ['GET', '/partner/applications/:id', (c, b, id) => openApplication(c, id)],
  ['POST', '/partner/applications/:id/offer', (c, b, id) => offer(c, id, b)],
  ['POST', '/partner/applications/:id/decline', (c, b, id) => decline(c, id, b)],
  ['POST', '/partner/applications/:id/contract', (c, b, id) => contract(c, id, b)],
  ['POST', '/partner/applications/:id/fund', (c, b, id) => fund(c, id, b)],
  ['GET', '/partner/fees', (c) => myFees(c)],
  ['POST', '/partner/erp-key', (c) => (c.via ? bad('화면에서만 만들 수 있습니다.') : newErpKey(c))],
  ['POST', '/partner/connect', (c, b) => connectErp(c, b)],
  ['GET', '/admin/overview', (c) => adminOverview(c)],
  ['GET', '/admin/partners', (c) => adminPartners(c)],
  ['POST', '/admin/partners/:id', (c, b, id) => adminPartner(c, id, b)],
  ['POST', '/admin/fees/:id/paid', (c, b, id) => feeDone(c, id)],
  ['POST', '/upload', (c, b, _, file) => upload(c, b, file)],
].map(([m, p, f]) => [m, new RegExp('^' + p.replace(/:\w+/, '([A-Za-z0-9-]+)') + '$'), f]);

/** 첫 관리자. 관리자가 한 명도 없을 때만 만들어진다. */
export async function createAdmin(ctx, b) {
  if ((await ctx.db.find('users', { role: 'admin' }, { limit: 1 })).length) throw new Fail(409, '관리자가 이미 있습니다.');
  await createUser(ctx, 'admin', text(b.login_id, '아이디', 60).toLowerCase(), b.password);
  return { ok: true };
}

export async function handle(ctx, method, path, body = {}, file = null) {
  try {
    for (const [m, re, f] of ROUTES) {
      const hit = m === method && path.match(re);
      if (hit) return { status: 200, body: await f(ctx, body ?? {}, hit[1], file) };
    }
    return { status: 404, body: { message: '없는 주소입니다.' } };
  } catch (e) {
    if (e instanceof Fail) return { status: e.status, body: { message: e.message } };
    if (String(e.message).includes('UNIQUE')) return { status: 409, body: { message: '이미 등록된 내용입니다.' } };
    throw e;
  }
}
