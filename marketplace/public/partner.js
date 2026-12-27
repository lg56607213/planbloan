import { app, html, man, won, day, time, field, input, manInput, select, radios, mark, chip } from './ui.js';
import { KINDS, COLLATERALS, DOCS, MAX_RATE, kstDate } from './shared/rules.js';

const today = () => kstDate(Date.now());
const pages = {
  login: () => html`<section class="pad narrow"><h1>대부업체 로그인</h1><form data-form="login">${field('이메일', input('login_id', '', 'type="email" autocomplete="username" required'))}${field('비밀번호', input('password', '', 'type="password" autocomplete="current-password" required'))}<button class="btn big full">로그인</button></form><p class="sub">아직 파트너가 아니신가요? <button class="link" data-do="page" data-arg="join">파트너 신청</button></p></section>`,
  join: () => html`<section class="pad"><h1>파트너 신청</h1><p class="sub">등록증을 확인한 뒤 가입이 끝납니다. 가입비와 월 이용료는 없고, 대출이 실행됐을 때만 수수료를 냅니다.</p><form data-form="join" class="grid">
    ${field('상호', input('name', '', 'required'))}${field('대표자', input('ceo', '', 'required'))}${field('사업자등록번호', input('biz_no', '', 'inputmode="numeric" required'))}${field('대부업 등록번호', input('reg_no', '', 'required'))}${field('등록기관', input('reg_org', '', 'placeholder="서울특별시" required'))}${field('등록 유효기간', input('reg_expires', '', 'type="date" required'))}
    ${field('등록된 전화번호', input('phone', '', 'type="tel" required'), '등록증에 적힌 광고용 번호')}${field('영업소 주소', input('address', '', 'required'))}${field('이메일', input('login_id', '', 'type="email" required'), '로그인에 씁니다')}${field('비밀번호', input('password', '', 'type="password" autocomplete="new-password" minlength="8" required'), '8자 이상')}
    <label class="check wide"><input type="checkbox" name="agree" required><span>대부중개 위탁 조건에 동의합니다. 수수료는 실행 금액 기준 신용 1%, 담보 1.5%이고 업체별 협의로도 2%를 넘지 않습니다. 받은 손님 정보는 심사와 계약에만 씁니다.</span></label><button class="btn big wide">신청하기</button></form></section>`,
  pending: (s) => { const have = new Map(s.me.docs.map((d) => [d.kind, d])); return html`<section class="pad narrow"><h1>${{ applied: '확인을 기다리고 있습니다', rejected: '신청이 반려됐습니다', suspended: '이용이 멈춰 있습니다' }[s.me.status]}</h1>${s.me.note ? html`<p class="memo">${s.me.note}</p>` : html`<p class="sub">두 서류를 올리시면 담당자가 등록 내용을 대조합니다.</p>`}
    <ul class="uploads">${['biz', 'lender'].map((k) => html`<li class="${have.has(k) ? 'ok' : ''}"><span><b>${DOCS[k]}</b><small>${have.get(k)?.name ?? 'JPG, PNG, PDF'}</small></span><label class="btn small ${have.has(k) ? 'ghost' : ''}">${have.has(k) ? '바꾸기' : '올리기'}<input type="file" class="vh" accept="image/jpeg,image/png,image/webp,application/pdf" data-change="upload" data-kind="${k}"></label></li>`)}</ul></section>`; },

  inbox: (s) => html`<div class="split ${s.open ? 'has' : ''}"><section class="list"><h1>대출 신청 ${s.apps.filter((a) => ['sent', 'reviewing'].includes(a.status)).length}건 답변 대기</h1>
    ${s.apps.length ? html`<ul class="rows">${s.apps.map((a) => html`<li><button data-do="open" data-arg="${a.id}" class="${s.open?.id === a.id ? 'on' : ''}"><span><b>${a.customer?.name ?? '종료된 신청'}</b><small>${time(a.created_at)}</small></span><span><b>${man(a.amount)}</b><small>${KINDS[a.kind]}${a.customer ? `, ${a.customer.score}점` : ''}</small></span>${chip(a.status, a.status === 'sent' ? '새 신청' : a.status === 'offered' ? '제안 보냄' : null)}</button></li>`)}</ul>` : html`<p class="empty">아직 신청이 없습니다. 상품 조건을 등록하면 맞는 손님에게 보입니다.</p>`}</section>
    <section class="detail">${s.open ? detail(s) : html`<p class="empty">왼쪽에서 신청을 고르세요.</p>`}</section></div>`,

  products: (s) => { const e = s.edit; if (e) { const k = s.kind ?? e.kind ?? 'credit', cols = (e.collaterals || '').split(','); return html`<section class="pad"><h1>${e.id ? '상품 고치기' : '상품 등록'}</h1><p class="sub">이 조건에 맞는 손님에게만 우리 업체가 보입니다.</p><form data-form="product" class="grid"><input type="hidden" name="id" value="${e.id ?? ''}">
      <div class="wide">${radios('kind', KINDS, k)}</div>${field('상품 이름', input('name', e.name, 'required'))}${field('최저 신용점수', input('min_score', e.min_score ?? 0, 'inputmode="numeric" required'), 'KCB와 NICE 중 낮은 점수 기준')}
      ${field('최저 월 소득', manInput('min_income', e.min_income ?? 0))}${field('기존 대출 상한', manInput('max_debt', e.max_debt ?? 0), '0이면 보지 않음')}${field('최소 금액', manInput('min_amount', e.min_amount ?? 1e6))}${field('최대 금액', manInput('max_amount', e.max_amount))}
      ${k === 'secured' ? html`<fieldset class="wide"><legend>받는 담보</legend>${Object.entries(COLLATERALS).map(([c, l]) => html`<label class="check"><input type="checkbox" name="collaterals" data-list value="${c}" ${cols.includes(c) ? 'checked' : ''}><span>${l}</span></label>`)}</fieldset>${field('담보 인정 비율', html`<span class="unit">${input('max_ltv', e.max_ltv || 70, 'inputmode="numeric" required')}<i>%</i></span>`, '먼저 잡힌 빚을 포함한 비율')}` : ''}
      ${field('최장 기간', html`<span class="unit">${input('max_months', e.max_months ?? 36, 'inputmode="numeric" required')}<i>개월</i></span>`)}${field('최저 금리', html`<span class="unit">${input('rate_min', e.rate_min, 'inputmode="decimal" required')}<i>%</i></span>`)}${field('최고 금리', html`<span class="unit">${input('rate_max', e.rate_max, 'inputmode="decimal" required')}<i>%</i></span>`, `연 ${MAX_RATE}% 이내`)}${field('연체 금리', html`<span class="unit">${input('late_rate', e.late_rate ?? 20, 'inputmode="decimal" required')}<i>%</i></span>`)}
      ${field('중도상환 조건', input('early_fee', e.early_fee ?? '수수료 없음', 'required'))}${field('추가 비용', input('extra_cost', e.extra_cost ?? '없음', 'required'))}
      <label class="check wide"><input type="checkbox" name="active" ${e.active === 0 ? '' : 'checked'}><span>손님에게 보이기</span></label><div class="row wide"><button class="btn">저장</button><button type="button" class="btn ghost" data-do="products">취소</button></div></form></section>`; }
    return html`<section class="pad"><div class="bar"><h1>상품과 조건</h1><button class="btn" data-do="edit">상품 등록</button></div><ul class="cards wide2">${s.products.map((p) => html`<li><header class="offerhead"><b>${p.name}</b>${p.active ? '' : chip('closed', '쉬는 중')}</header><dl><div><dt>신용점수</dt><dd>${p.min_score ? `${p.min_score}점 이상` : '안 봄'}</dd></div><div><dt>금액</dt><dd>${man(p.max_amount)}까지</dd></div><div><dt>금리</dt><dd>연 ${p.rate_min}~${p.rate_max}%</dd></div></dl><p class="fine">${KINDS[p.kind]}, 월 소득 ${man(p.min_income)} 이상, ${p.max_months}개월까지${p.kind === 'secured' ? `, ${p.collaterals.split(',').map((c) => COLLATERALS[c]).join('와 ')} 시세의 ${p.max_ltv}%` : ''}</p><button class="btn small ghost" data-do="edit" data-arg="${p.id}">고치기</button></li>`)}</ul></section>`; },

  fees: (s) => html`<section class="pad"><h1>수수료 ${won(s.fees.filter((f) => f.status === 'due').reduce((n, f) => n + f.amount, 0))} 정산 예정</h1><p class="sub">신용대출 ${s.me.fee.credit}%, 담보대출 ${s.me.fee.secured}%. 대출이 실행된 건에만 생기고, 대부업법이 정한 상한을 넘지 않습니다.</p>
    <table class="stack"><thead><tr><th>실행 월</th><th>종류</th><th class="n">실행 금액</th><th class="n">수수료율</th><th class="n">수수료</th><th>상태</th></tr></thead><tbody>${s.fees.map((f) => html`<tr><td data-l="실행 월">${f.month}</td><td data-l="종류">${KINDS[f.kind]}</td><td data-l="실행 금액" class="n">${won(f.base)}</td><td data-l="수수료율" class="n">${f.pct}%</td><td data-l="수수료" class="n">${won(f.amount)}</td><td data-l="상태">${f.status === 'paid' ? '입금 확인' : '정산 예정'}</td></tr>`)}</tbody></table>${s.fees.length ? '' : html`<p class="empty">아직 실행된 대출이 없습니다.</p>`}</section>`,

  erp: (s) => html`<section class="pad narrow"><h1>론ERP 연결</h1><p>연결하면 새 신청이 론ERP 화면에 바로 뜨고, 한도와 금리 제안도 론ERP에서 보낼 수 있습니다.</p>
    ${s.me.erp.connected_at ? html`<p class="ok">${time(s.me.erp.connected_at)}에 연결됐습니다.</p>` : ''}
    ${s.key ? html`<div class="key"><code>${s.key}</code><button class="btn small" data-do="copy">복사</button></div><p class="hint">이 키는 지금 한 번만 보입니다. 론ERP의 여신관리, 중개 신청함 화면에 붙여 넣으세요.</p>` : html`<button class="btn" data-do="newKey">${s.me.erp.key ? '키 새로 만들기' : '연결 키 만들기'}</button>${s.me.erp.key ? html`<p class="hint">새로 만들면 지금 연결은 끊깁니다.</p>` : ''}`}</section>`,
};

const F = (l, v) => html`<div><dt>${l}</dt><dd>${v}</dd></div>`;
function detail(s) {
  const a = s.open, c = a.customer;
  return html`<button class="link back" data-do="unopen">목록으로</button><header class="dhead"><h2>${c?.name ?? '종료된 신청'}</h2>${chip(a.status, a.status === 'offered' ? '제안 보냄' : null)}</header>
  <dl class="facts">${F('신청', `${KINDS[a.kind]} ${man(a.amount)}, ${a.months}개월`)}${F('쓰실 곳', a.purpose)}${c ? html`${F('연락처', c.phone.replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3'))}${F('신용점수', `KCB ${c.score_kcb || '없음'}, NICE ${c.score_nice || '없음'}`)}${F('직업과 소득', `${c.job}, 월 ${man(c.income_month)}`)}${F('기존 대출', man(c.debt_total))}` : ''}${a.collateral ? html`${F('담보', `${a.collateral.type}, 시세 ${man(a.collateral.value)}`)}${F('먼저 잡힌 빚', man(a.collateral.prior))}` : ''}</dl>
  ${a.docs?.length ? html`<div class="doclist">${a.docs.map((d) => html`<a class="doc" href="${s.docUrl(d.id)}" target="_blank" rel="noopener">${DOCS[d.kind]}</a>`)}</div>` : ''}
  ${a.reason ? html`<p class="memo">${a.reason}</p>` : ''}
  ${['sent', 'reviewing', 'offered'].includes(a.status) ? html`<form data-form="offer" class="grid"><h3 class="wide">${a.offer ? '제안 고치기' : '한도와 금리 제안'}</h3>${field('한도', manInput('amount', a.offer?.amount ?? a.amount))}${field('금리', html`<span class="unit">${input('rate', a.offer?.rate ?? '', 'inputmode="decimal" required')}<i>%</i></span>`)}${field('기간', html`<span class="unit">${input('months', a.offer?.months ?? a.months, 'inputmode="numeric" required')}<i>개월</i></span>`)}${field('갚는 방법', select('method', { equal: '원리금 균등', bullet: '만기 일시' }, a.offer?.method))}${field('추가 비용', manInput('cost', a.offer?.cost ?? 0), '이자로 계산됩니다')}${field('유효기간', input('until', a.offer?.until ?? '', 'type="date"'), '비우면 사흘')}
    <div class="wide">${field('손님에게 한마디', input('memo', a.offer?.memo ?? '', 'maxlength="300"'))}</div><div class="row wide"><button class="btn">${a.offer ? '다시 보내기' : '제안 보내기'}</button></div></form>
    <form data-form="decline" class="inline">${field('거절 이유', input('reason', '', 'required placeholder="소득 확인이 어렵습니다"'))}<button class="btn ghost">거절</button></form>` : ''}
  ${a.offer && !['sent', 'reviewing', 'offered'].includes(a.status) ? html`<dl class="big">${F('승인 한도', man(a.offer.amount))}${F('금리', `연 ${a.offer.rate}%`)}${F('기간', `${a.offer.months}개월`)}</dl>` : ''}
  ${['accepted', 'contracted'].includes(a.status) ? html`<div class="next"><h3>${a.status === 'accepted' ? '손님이 승인했습니다. 본인 확인을 하고 계약하세요' : '대출금을 보내셨으면 실행을 등록하세요'}</h3>
    <label class="btn small ghost">대부계약서 올리기<input type="file" class="vh" accept="application/pdf,image/jpeg,image/png" data-change="upload" data-kind="contract"></label>
    ${a.status === 'accepted' ? html`<form data-form="contract" class="inline">${field('계약일', input('date', today(), 'type="date" required'))}<button class="btn">계약 완료</button></form>` : html`<form data-form="fund" class="inline">${field('실행 금액', manInput('amount', a.offer.amount))}${field('실행일', input('date', today(), 'type="date" required'))}<button class="btn">실행 등록</button></form>`}</div>` : ''}
  ${a.status === 'funded' ? html`<p class="ok">${day(a.funded_date)}에 ${won(a.funded_amount)}을 실행했습니다.</p>` : ''}`;
}

const view = (s) => html`<div class="desk"><header class="top"><span class="brand">${mark}<span>PlanB Loan <small>대부업체</small></span></span>${s.me ? html`<nav>${s.me.status === 'active' ? [['inbox', '신청함'], ['products', '상품과 조건'], ['fees', '수수료'], ['erp', '론ERP']].map(([k, l]) => html`<button data-do="${k}" ${s.page === k ? 'aria-current=page' : ''}>${l}${k === 'inbox' && s.fresh ? html`<i class="dot">${s.fresh}</i>` : ''}</button>`) : ''}<button data-do="logout">나가기</button></nav>` : ''}</header><main>${s.me?.block && s.me.status === 'active' ? html`<p class="warnbar">${s.me.block} 손님에게 보이지 않고 있습니다.</p>` : ''}${pages[s.page](s)}</main></div>`;

export function mountPartner(root, api) {
  const enter = async (a) => { a.s.me = await api.call('GET', '/partner/me'); if (a.s.me.status === 'active') await act.inbox(a); else a.go('pending'); };
  const reopen = async (a) => { a.s.apps = (await api.call('GET', '/partner/applications')).items; if (a.s.open) a.s.open = await api.call('GET', '/partner/applications/' + a.s.open.id); a.render(); };
  const step = (path, msg) => async (a, v) => { await api.call('POST', `/partner/applications/${a.s.open.id}/${path}`, v); await reopen(a); a.toast(msg); };
  const act = {
    async init(a) { try { await enter(a); } catch { a.go('login', { me: null }); } },
    page: (a, p) => a.go(p),
    async login(a, v) { await api.call('POST', '/login/partner', v); await enter(a); },
    async join(a, v) { await api.call('POST', '/partner/join', v); await enter(a); },
    async logout(a) { await api.call('POST', '/logout'); a.go('login', { me: null, open: null, apps: [] }); },
    async inbox(a) { a.s.apps = (await api.call('GET', '/partner/applications')).items; a.go('inbox', { fresh: 0 }); },
    async check(a) {
      if (a.s.me?.status !== 'active') return;
      const items = (await api.call('GET', '/partner/applications')).items, known = new Map(a.s.apps.map((x) => [x.id, x.status]));
      const fresh = items.filter((x) => !known.has(x.id)), ok = items.filter((x) => x.status === 'accepted' && known.has(x.id) && known.get(x.id) !== 'accepted');
      if (JSON.stringify(items) === JSON.stringify(a.s.apps)) return;
      a.s.apps = items;
      if (a.s.page !== 'inbox') a.s.fresh = (a.s.fresh ?? 0) + fresh.length;
      // 제안을 적는 중이면 화면을 다시 그리지 않는다. 적던 내용이 지워지기 때문이다.
      const typing = root.contains(document.activeElement) && document.activeElement.form;
      if (a.s.open && ok.some((x) => x.id === a.s.open.id)) await reopen(a);
      else if (!typing && !a.s.edit) a.render();
      if (fresh[0]) a.toast(`새 대출 신청: ${KINDS[fresh[0].kind]} ${man(fresh[0].amount)}`);
      else if (ok[0]) a.toast(`${ok[0].customer.name}님이 제안을 승인했습니다.`);
    },
    async open(a, id) { a.s.open = await api.call('GET', '/partner/applications/' + id); a.s.apps = (await api.call('GET', '/partner/applications')).items; a.render(); root.querySelector('.detail')?.scrollIntoView?.({ block: 'nearest' }); },
    async unopen(a) { a.set({ open: null }); },
    offer: step('offer', '제안을 보냈습니다.'), decline: step('decline', '거절을 알렸습니다.'), contract: step('contract', '계약을 등록했습니다.'), fund: step('fund', '실행을 등록했습니다.'),
    async upload(a, _, el) {
      if (!el.files[0]) return;
      const f = new FormData(); f.set('kind', el.dataset.kind); f.set('file', el.files[0]);
      if (el.dataset.kind === 'contract') f.set('application_id', a.s.open.id);
      await api.call('POST', '/upload', f);
      if (el.dataset.kind === 'contract') await reopen(a); else { a.s.me = await api.call('GET', '/partner/me'); a.render(); }
      a.toast('서류를 올렸습니다.');
    },
    async products(a) { a.s.products = (await api.call('GET', '/partner/products')).items; a.go('products', { edit: null, kind: null }); },
    async edit(a, id) { a.go('products', { edit: a.s.products.find((p) => p.id === id) ?? {}, kind: null }); },
    async pick(a, v) { a.set({ kind: v }); },
    async product(a, v) { await api.call('POST', '/partner/products', v); await act.products(a); a.toast('저장했습니다.'); },
    async fees(a) { a.s.fees = (await api.call('GET', '/partner/fees')).items; a.go('fees'); },
    async erp(a) { a.s.me = await api.call('GET', '/partner/me'); a.go('erp', { key: null }); },
    async newKey(a) { const { key } = await api.call('POST', '/partner/erp-key'); a.s.me = await api.call('GET', '/partner/me'); a.set({ key }); },
    async copy(a) { await navigator.clipboard.writeText(a.s.key); a.toast('복사했습니다.'); },
  };
  const a = app(root, { view, act, poll: 'check', state: { page: 'login', me: null, apps: [], products: [], fees: [], open: null, docUrl: api.docUrl } });
  a.render(); a.run('init');
  a.refresh = () => act.check(a);
  return a;
}
