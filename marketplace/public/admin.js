import { app, html, man, won, day, time, field, input, mark, chip, STATUS } from './ui.js';
import { KINDS, DOCS, MAX_FEE_PCT, FEE_PCT } from './shared/rules.js';

const PS = { applied: '확인 대기', active: '이용 중', suspended: '정지', rejected: '반려' };
const FINE = 'https://fines.fss.or.kr/fines/plis/moneyLenderSearch/MoneyLenderSearch.getMoneyLenderList.do';
const pages = {
  login: () => html`<section class="pad narrow"><h1>관리자 로그인</h1><form data-form="login">${field('아이디', input('login_id', '', 'autocomplete="username" required'))}${field('비밀번호', input('password', '', 'type="password" autocomplete="current-password" required'))}<button class="btn big full">로그인</button></form></section>`,
  partners: (s) => { const wait = s.partners.filter((p) => p.status === 'applied'), re = s.partners.filter((p) => p.recheck); return html`<div class="split ${s.open ? 'has' : ''}"><section class="list"><h1>${wait.length ? `가입 확인 ${wait.length}곳` : '확인할 가입 신청이 없습니다'}</h1>${re.length ? html`<p class="warnbar">등록 재확인이 필요한 업체 ${re.length}곳</p>` : ''}
    <ul class="rows">${[...wait, ...s.partners.filter((p) => p.status !== 'applied')].map((p) => html`<li><button data-do="open" data-arg="${p.id}" class="${s.open === p.id ? 'on' : ''}"><span><b>${p.name}</b><small>${p.reg_no}</small></span><span><small>${p.checked_at ? `${day(p.checked_at)} 확인` : `${time(p.created_at)} 신청`}</small></span>${chip({ applied: 'sent', active: 'funded', suspended: 'declined', rejected: 'closed' }[p.status], p.recheck ? '재확인' : PS[p.status])}</button></li>`)}</ul></section><section class="detail">${s.open ? one(s, s.partners.find((p) => p.id === s.open)) : html`<p class="empty">업체를 고르세요.</p>`}</section></div>`; },
  money: (s) => { const o = s.over, due = o.fees.filter((f) => f.status === 'due'), base = o.fees.reduce((n, f) => n + f.base, 0); return html`<section class="pad"><h1>받을 수수료 ${won(due.reduce((n, f) => n + f.amount, 0))}</h1>
    <ol class="funnel">${[['신청', o.total], ['제안', o.offered], ['승인', (o.count.accepted ?? 0) + (o.count.contracted ?? 0) + (o.count.funded ?? 0)], ['실행', o.count.funded ?? 0]].map(([l, n]) => html`<li><b>${n}</b>${l}</li>`)}</ol><p class="sub">실행 금액 합계 ${man(base)}</p>
    ${o.missing.length ? html`<h2>실행 신고가 다른 건</h2><p class="sub">손님은 돈을 받았다고 했는데 업체가 알리지 않았거나 금액이 다른 건입니다.</p>${o.missing.map((m) => html`<div class="wait"><b>${m.partner}</b><span>손님 ${won(m.received)}, 업체 ${m.funded ? won(m.funded) : '신고 없음'}</span></div>`)}` : ''}
    ${o.failed.length ? html`<h2>론ERP 전송 실패</h2>${o.failed.map((m) => html`<div class="wait"><b>${m.partner}</b><span>${m.error}</span></div>`)}` : ''}
    <h2>수수료 장부</h2><table class="stack"><thead><tr><th>실행 월</th><th>업체</th><th>종류</th><th class="n">실행 금액</th><th class="n">수수료</th><th>입금</th></tr></thead><tbody>${o.fees.map((f) => html`<tr><td data-l="실행 월">${f.month}</td><td data-l="업체">${f.partner}</td><td data-l="종류">${KINDS[f.kind]}</td><td data-l="실행 금액" class="n">${won(f.base)}</td><td data-l="수수료" class="n">${won(f.amount)}</td><td data-l="입금">${f.status === 'paid' ? '확인함' : html`<button class="btn small ghost" data-do="paid" data-arg="${f.id}">입금 확인</button>`}</td></tr>`)}</tbody></table>${o.fees.length ? '' : html`<p class="empty">아직 실행된 대출이 없습니다.</p>`}</section>`; },
};
const F = (l, v) => html`<div><dt>${l}</dt><dd>${v}</dd></div>`;
const one = (s, p) => html`<button class="link back" data-do="unopen">목록으로</button><header class="dhead"><h2>${p.name}</h2>${chip(p.status === 'active' ? 'funded' : 'sent', PS[p.status])}</header>
  <dl class="facts">${F('대부업 등록번호', p.reg_no)}${F('등록기관', p.reg_org)}${F('대표자', p.ceo)}${F('등록 전화번호', p.phone)}${F('사업자등록번호', p.biz_no.replace(/^(\d{3})(\d{2})(\d{5})$/, '$1-$2-$3'))}${F('주소', p.address)}${F('론ERP', p.erp ? '연결됨' : '연결 안 함')}</dl>
  <div class="doclist">${p.docs.map((d) => html`<a class="doc" href="${s.docUrl(d.id)}" target="_blank" rel="noopener">${DOCS[d.kind]}</a>`)}${p.docs.length < 2 ? html`<p class="hint">서류 ${p.docs.length}개만 올라왔습니다.</p>` : ''}</div>${p.note ? html`<p class="memo">${p.note}</p>` : ''}
  <form data-form="check" class="next"><h3>${p.status === 'active' ? '등록 상태 재확인' : '등록 대조'}</h3><p><a href="${FINE}" target="_blank" rel="noopener">금융감독원 등록대부업체 통합조회</a>에서 찾아 비교하세요. 등록증 위조가 있었으므로 전화번호까지 봅니다.</p>
    <input type="hidden" name="action" value="${p.status === 'active' ? 'recheck' : 'approve'}">${field('조회 화면의 등록 유효기간', input('reg_expires', p.reg_expires, 'type="date" required'))}
    <label class="check"><input type="checkbox" name="checked" required><span>등록번호, 상호, 대표자, 전화번호가 모두 같습니다</span></label>${p.status === 'active' ? '' : html`<label class="check"><input type="checkbox" name="affiliated"><span>우리 계열 회사입니다(손님에게 표시)</span></label>`}
    <button class="btn">${p.status === 'active' ? '재확인 완료' : '확인하고 가입시키기'}</button></form>
  ${p.status === 'active' ? html`<form data-form="fee" class="inline">${field('신용 수수료율', html`<span class="unit">${input('fee_credit', p.fee_credit ?? FEE_PCT.credit, 'inputmode="decimal" required')}<i>%</i></span>`)}${field('담보 수수료율', html`<span class="unit">${input('fee_secured', p.fee_secured ?? FEE_PCT.secured, 'inputmode="decimal" required')}<i>%</i></span>`)}<button class="btn ghost">저장</button></form><p class="hint">최고 ${MAX_FEE_PCT}%까지 정할 수 있습니다.</p>` : ''}
  <form data-form="stop" class="inline"><input type="hidden" name="action" value="${p.status === 'applied' ? 'reject' : 'suspend'}">${field(p.status === 'applied' ? '반려 이유' : '정지 이유', input('note', '', 'required'))}<button class="btn ghost">${p.status === 'applied' ? '반려' : '정지'}</button></form>`;

const view = (s) => html`<div class="desk"><header class="top"><span class="brand">${mark}<span>PlanB Loan <small>관리자</small></span></span>${s.in ? html`<nav><button data-do="partners" ${s.page === 'partners' ? 'aria-current=page' : ''}>업체 확인</button><button data-do="money" ${s.page === 'money' ? 'aria-current=page' : ''}>수수료와 현황</button><button data-do="logout">나가기</button></nav>` : ''}</header><main>${pages[s.page](s)}</main></div>`;

export function mountAdmin(root, api) {
  const again = async (a) => { a.s.partners = (await api.call('GET', '/admin/partners')).items; a.render(); };
  const send = (msg) => async (a, v) => { await api.call('POST', '/admin/partners/' + a.s.open, v); await again(a); a.toast(msg); };
  const act = {
    async init(a) { try { await act.partners(a); a.set({ in: true }); } catch { a.go('login', { in: false }); } },
    async login(a, v) { await api.call('POST', '/login/admin', v); a.s.in = true; await act.partners(a); },
    async logout(a) { await api.call('POST', '/logout'); a.go('login', { in: false, partners: [], over: null, open: null }); },
    async partners(a) { a.s.partners = (await api.call('GET', '/admin/partners')).items; a.go('partners'); },
    async money(a) { a.s.over = await api.call('GET', '/admin/overview'); a.go('money'); },
    async open(a, id) { a.set({ open: id }); }, async unopen(a) { a.set({ open: null }); },
    check: send('등록 확인을 남겼습니다.'), stop: send('처리했습니다.'),
    async fee(a, v) { await send('수수료율을 저장했습니다.')(a, { action: 'fee', ...v }); },
    async paid(a, id) { await api.call('POST', `/admin/fees/${id}/paid`); await act.money(a); },
  };
  const a = app(root, { view, act, state: { page: 'login', in: false, partners: [], over: null, open: null, docUrl: api.docUrl } });
  a.render(); a.run('init');
  a.refresh = async () => { if (!a.s.in || root.contains(document.activeElement) && document.activeElement.form) return; if (a.s.page === 'money') { a.s.over = await api.call('GET', '/admin/overview'); a.render(); } else await again(a); };
  return a;
}
