// 규칙 모음: 조건 맞추기, 금리 한도, 수수료. 서버와 시험 화면이 같은 파일을 쓴다.

/** 법정 최고이자율(연 %). 바뀌면 여기만 고친다. */
export const MAX_RATE = 20;

/** 기본 중개수수료율(%). 대부업체에게만 받는다. 업체별로 따로 정해도 MAX_FEE_PCT 를 넘지 못한다. */
export const FEE_PCT = { credit: 1, secured: 1.5 };
export const MAX_FEE_PCT = 2;

/** 등록 재확인: 30일이 지나면 경고, 45일이 지나면 손님 화면에서 뺀다. */
export const RECHECK_WARN_DAYS = 30;
export const RECHECK_STOP_DAYS = 45;

export const KINDS = { credit: '신용대출', secured: '담보대출' };
export const COLLATERALS = { house: '주택', land: '토지·상가', car: '자동차', deposit: '전월세 보증금' };
export const JOBS = { employee: '직장인', business: '개인사업자', freelancer: '프리랜서', pension: '연금 수급', none: '소득 없음' };
export const DOCS = {
  score: '신용점수 화면', income: '소득 증빙', collateral: '담보 서류(등기부, 자동차등록증)',
  biz: '사업자등록증', lender: '대부업등록증', contract: '대부계약서',
};

const DAY = 86400000;
/** 한국 날짜 'YYYY-MM-DD' */
export const kstDate = (ms) => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);

/**
 * 대부업법 시행령 제6조의8 제2항의 중개수수료 상한.
 * 500만원 이하 3%, 넘는 부분은 2.25%.
 */
export function legalFeeCap(amount) {
  return amount <= 5_000_000 ? Math.floor(amount * 0.03) : 150_000 + Math.floor((amount - 5_000_000) * 0.0225);
}

/** 실행 금액의 수수료(원 단위, 버림). 법정 상한을 넘지 않는다. */
export function brokerFee(kind, amount, partnerPct) {
  const pct = Math.min(partnerPct ?? FEE_PCT[kind], MAX_FEE_PCT);
  const cap = legalFeeCap(amount);
  return { pct, cap, amount: Math.min(Math.floor((amount * pct) / 100), cap) };
}

/**
 * 연 환산 이자율. 이름이 무엇이든 대부와 관련해 받는 돈은 이자로 보므로(대부업법 제8조 제2항)
 * 부대비용을 기간으로 나눠 더한다. 담보권 설정비와 신용조회비는 비용 칸에 넣지 않는다.
 */
export function effectiveRate(rate, cost, amount, months) {
  if (!cost) return rate;
  return rate + ((cost / amount) * 100 * 12) / months;
}

/** 원리금균등이면 월 납입금, 만기일시면 월 이자 */
export function monthlyPay(amount, rate, months, method) {
  const r = rate / 100 / 12;
  if (method === 'bullet') return Math.round(amount * r);
  if (!r) return Math.round(amount / months);
  return Math.round((amount * r) / (1 - Math.pow(1 + r, -months)));
}

/** 업체를 손님에게 보여 줘도 되는가. 이유가 있으면 글로 돌려준다. */
export function partnerBlock(p, now) {
  if (p.status !== 'active') return '가입 승인 전이거나 정지된 업체입니다.';
  if (!p.reg_expires || p.reg_expires < kstDate(now)) return '대부업 등록 유효기간이 지났습니다.';
  if (!p.checked_at || now - Date.parse(p.checked_at) > RECHECK_STOP_DAYS * DAY) return '등록 상태를 다시 확인해야 합니다.';
  return null;
}
export const needsRecheck = (p, now) =>
  p.status === 'active' && (!p.checked_at || now - Date.parse(p.checked_at) > RECHECK_WARN_DAYS * DAY);

/** 두 점수 가운데 낮은 쪽을 쓴다. 하나만 있으면 그것. */
export function usedScore(profile) {
  const s = [profile.score_kcb, profile.score_nice].filter((v) => v > 0);
  return s.length ? Math.min(...s) : 0;
}

/**
 * 업체가 정한 조건(product)에 손님이 맞는지 본다.
 * ok 는 '신청할 수 있음'이지 승인이 아니다. limit 은 조건으로만 계산한 신청 가능 금액.
 */
export function match(product, profile, request) {
  const why = [];
  if (!product.active) why.push('쉬는 상품');
  if (product.kind !== request.kind) why.push('대출 종류');
  if (usedScore(profile) < product.min_score) why.push('신용점수');
  if (profile.income_month < product.min_income) why.push('월 소득');
  if (product.max_debt > 0 && profile.debt_total > product.max_debt) why.push('기존 대출');
  if (request.months > product.max_months) why.push('기간');
  let limit = product.max_amount;
  if (request.kind === 'secured') {
    if (!product.collaterals.split(',').includes(request.collateral_type)) why.push('담보 종류');
    const room = Math.floor((request.collateral_value * product.max_ltv) / 100) - request.collateral_prior;
    limit = Math.min(limit, Math.max(0, room));
  }
  limit = Math.floor(limit / 10000) * 10000;
  if (request.amount < product.min_amount) why.push('최소 금액');
  if (request.amount > limit) why.push('한도');
  return { ok: why.length === 0, why, limit };
}

/**
 * 대부업자가 소득과 부채 서류를 받아야 하는 금액인가(시행령 제4조의3 제2항).
 * 29세 이하이거나 70세 이상이면 100만원, 그 밖에는 300만원을 넘을 때.
 * 태어난 해만 받으므로 만 나이가 갈릴 수 있는 해에는 엄격한 쪽을 따른다.
 */
export function needsIncomeProof(amount, birthYear, now) {
  const age = Number(kstDate(now).slice(0, 4)) - birthYear;
  return amount > (age <= 30 || age >= 70 ? 1_000_000 : 3_000_000);
}

/** 손님이 고르는 정렬. 우리 계열 업체를 앞세우지 않도록 기준이 같으면 업체 식별자 순서로만 둔다. */
export const SORTS = {
  rate: ['금리 낮은 순', (a, b) => a.rate_max - b.rate_max || a.rate_min - b.rate_min],
  limit: ['한도 높은 순', (a, b) => b.limit - a.limit],
  fast: ['답변 빠른 순', (a, b) => (a.reply_hours ?? 999) - (b.reply_hours ?? 999)],
};
