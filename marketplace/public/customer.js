import { app, html, man, won, day, field, input, manInput, select, radios, mark, chip } from './ui.js';
import { KINDS, COLLATERALS, JOBS, DOCS, SORTS, MAX_RATE } from './shared/rules.js';
import { JOIN_CONSENT, NOTICE, WARNING } from './shared/texts.js';

const seal = html`<svg class="seal" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" stroke-width="4"/><circle cx="50" cy="50" r="38" fill="none" stroke="currentColor" stroke-width="1.5"/><text x="50" y="46" text-anchor="middle">등록</text><text x="50" y="70" text-anchor="middle">확인</text></svg>`;

const legal = html`<footer class="legal"><p><b>이자율 연 ${MAX_RATE}% 이내, 연체이자율 연 ${MAX_RATE}% 이내.</b> 추가 비용과 중도상환 조건은 업체마다 다르며 신청 전에 보여 드립니다.</p>
<p><b>중개수수료를 요구하거나 받는 것은 불법입니다.</b> ${WARNING}</p><p>PlanB Loan 은 대부중개업 등록을 준비하고 있으며, 지금은 시험 화면입니다.</p></footer>`;

const stepsBar = (n) => html`<ol class="steps">${['내 정보', '필요한 대출', '업체 고르기', '제안 받기'].map((l, i) => html`<li class="${i < n ? 'done' : i === n ? 'now' : ''}" ${i === n ? 'aria-current=step' : ''}>${l}</li>`)}</ol>`;

const pages = {
  home: (s) => html`
    <section class="hero"><div class="hero-t"><h1>등록을 확인한 대부업체만<br>보여 드립니다</h1>
      <p>내 조건에 맞는 곳을 찾고, 한도와 금리를 받아 본 뒤에 고르세요. 손님은 수수료를 내지 않습니다.</p>
      <div class="row"><button class="btn big" data-do="start">대출 찾기</button>${s.me ? '' : html`<button class="btn ghost big" data-do="page" data-arg="login">로그인</button>`}</div></div>
      <div class="cert" aria-hidden="true"><b>대부업등록증</b><dl><dt>상호</dt><dd>${s.pub?.partners[0]?.name ?? '등록 업체'}</dd><dt>등록번호</dt><dd>${s.pub?.partners[0]?.reg_no ?? '확인 중'}</dd><dt>유효기간</dt><dd>${s.pub?.partners[0]?.reg_expires?.replaceAll('-', '.') ?? ''}까지</dd></dl>${seal}</div></section>
    <section class="pad"><h2>지금 함께하는 업체 ${s.pub ? s.pub.partners.length : ''}곳</h2><p class="sub">사업자등록증과 대부업등록증을 받아 확인하고, 매달 등록 상태를 다시 봅니다.</p>
      <ul class="plist">${(s.pub?.partners ?? []).map((p) => html`<li><b>${p.name}</b><span>${p.reg_no}</span><span>${p.reg_org}, ${p.phone}</span><span class="ok">${day(p.checked_at)} 확인</span>${p.affiliated ? html`<em>PlanB 계열 회사</em>` : ''}</li>`)}</ul></section>
    <section class="pad"><h2>빌리시기 전에 꼭 보세요</h2><ul class="notice">${NOTICE.map((n) => html`<li>${n}</li>`)}</ul></section>${legal}`,

  join: () => html`<section class="pad narrow"><h1>가입하기</h1><form data-form="join">
      ${field('이름', input('name', '', 'autocomplete="name" required'))}${field('휴대전화번호', input('login_id', '', 'type="tel" autocomplete="tel" inputmode="numeric" required'))}
      ${field('태어난 해', input('birth_year', '', 'inputmode="numeric" placeholder="1985" maxlength="4" required'))}${field('비밀번호', input('password', '', 'type="password" autocomplete="new-password" minlength="8" required'), '8자 이상')}
      <details class="terms"><summary>개인정보 수집과 이용 동의 내용</summary><pre>${JOIN_CONSENT}</pre></details>
      <label class="check"><input type="checkbox" name="agree" required><span>위 내용에 동의합니다</span></label>
      <button class="btn big full">가입하고 시작하기</button></form><p class="sub">이미 가입하셨나요? <button class="link" data-do="page" data-arg="login">로그인</button></p></section>`,
  login: () => html`<section class="pad narrow"><h1>로그인</h1><form data-form="login">${field('휴대전화번호', input('login_id', '', 'type="tel" autocomplete="username" required'))}${field('비밀번호', input('password', '', 'type="password" autocomplete="current-password" required'))}
      <button class="btn big full">로그인</button></form><p class="sub">처음이신가요? <button class="link" data-do="page" data-arg="join">가입하기</button></p></section>`,

  profile: (s) => { const p = s.me.profile; return html`${stepsBar(0)}<section class="pad narrow"><h1>${p.name}님의 정보</h1><form data-form="profile">
      ${field('하시는 일', select('job', JOBS, p.job ?? 'employee'))}
      <div class="two">${field('월 소득', manInput('income_month', p.income_month))}${field('기존 대출 합계', manInput('debt_total', p.debt_total ?? 0))}</div>
      <div class="two">${field('KCB 점수', input('score_kcb', p.score_kcb || '', 'inputmode="numeric" placeholder="612"'))}${field('NICE 점수', input('score_nice', p.score_nice || '', 'inputmode="numeric" placeholder="640"'))}</div>
      <p class="hint">토스, 카카오페이, 네이버페이의 신용점수 화면에서 볼 수 있습니다. 하나만 적으셔도 되고, 둘 다 적으시면 낮은 점수로 찾습니다.</p>
      <button class="btn big full">다음</button></form></section>`; },

  request: (s) => { const k = s.kind ?? s.me.request?.kind ?? 'credit', r = s.me.request?.kind === k ? s.me.request : {}; return html`${stepsBar(1)}<section class="pad narrow"><h1>어떤 대출이 필요하세요?</h1><form data-form="request">
      ${radios('kind', KINDS, k)}
      <div class="two">${field('필요한 금액', manInput('amount', r.amount))}${field('갚을 기간', html`<span class="unit">${input('months', r.months ?? 24, 'inputmode="numeric" required')}<i>개월</i></span>`)}</div>
      ${field('쓰실 곳', input('purpose', r.purpose ?? '', 'placeholder="생활비, 사업 자금" maxlength="50" required'))}
      ${k === 'secured' ? html`${field('담보 종류', select('collateral_type', COLLATERALS, r.collateral_type ?? 'house'))}<div class="two">${field('담보 시세', manInput('collateral_value', r.collateral_value))}${field('먼저 잡힌 빚', manInput('collateral_prior', r.collateral_prior ?? 0), '등기부의 근저당, 전세보증금 합계')}</div>` : ''}
      <button class="btn big full">조건 맞는 업체 찾기</button></form></section>`; },

  match: (s) => { const m = s.matches, list = [...m.items].sort(SORTS[s.sort][1]), sel = s.sel; return html`${stepsBar(2)}<section class="pad"><h1>${m.items.length ? `${m.items.length}곳에 신청할 수 있습니다` : '지금 조건에 맞는 곳이 없습니다'}</h1>
      <p class="sub">등록 업체 ${m.checked}곳의 조건과 맞춰 본 결과입니다. 승인이 아니며, 실제 한도와 금리는 업체가 심사한 뒤에 정합니다.</p>
      ${m.items.length ? html`<div class="bar"><span>${KINDS[m.request.kind]} ${man(m.request.amount)}, ${m.request.months}개월</span>${select('sort', SORTS, s.sort, 'data-change="sort" aria-label="정렬"')}</div>
      <ul class="cards">${list.map((x) => html`<li class="${sel.includes(x.product_id) ? 'on' : ''}"><label class="pickrow"><input type="checkbox" data-change="toggle" value="${x.product_id}" ${sel.includes(x.product_id) ? 'checked' : ''} ${x.sent ? 'disabled' : ''}><span><b>${x.partner.name}</b><small>${x.partner.reg_no}, ${day(x.partner.checked_at)} 등록 확인</small></span>${x.sent ? chip('sent') : ''}</label>
        <dl><div><dt>금리</dt><dd>연 ${x.rate_min}~${x.rate_max}%</dd></div><div><dt>신청 한도</dt><dd>${man(x.limit)}</dd></div><div><dt>답변</dt><dd>${x.reply_hours ? `보통 ${x.reply_hours}시간` : '기록 없음'}</dd></div></dl>
        <p class="fine">연체 금리 연 ${x.late_rate}%. 중도상환 ${x.early_fee}. 추가 비용 ${x.extra_cost}. ${x.partner.affiliated ? 'PlanB 계열 회사이며 순서에 혜택을 주지 않습니다.' : ''}</p></li>`)}</ul>
      <div class="sticky"><button class="btn big full" data-do="docs" ${sel.length ? '' : 'disabled'}>${sel.length ? `${sel.length}곳에 신청하기` : '신청할 곳을 골라 주세요'}</button></div>` : html`<p>금액을 줄이거나 기간을 바꾸면 맞는 곳이 나올 수 있습니다. 등록하지 않은 업체의 연락은 받지 마세요. 정책서민금융 상담은 서민금융진흥원 1397입니다.</p>`}
      <button class="btn ghost full" data-do="page" data-arg="request">조건 바꾸기</button></section>`; },

  docs: (s) => { const need = ['score', ...(s.matches.need_income ? ['income'] : []), ...(s.matches.request.kind === 'secured' ? ['collateral'] : [])], have = new Map(s.me.docs.map((d) => [d.kind, d]));
    const chosen = s.matches.items.filter((x) => s.sel.includes(x.product_id)), ready = need.every((k) => have.has(k)); return html`${stepsBar(2)}<section class="pad narrow"><h1>서류와 동의</h1>
      <p class="sub">${s.matches.need_income ? '이 금액부터는 대부업법에 따라 업체가 소득 서류를 받아야 합니다.' : '신용점수 화면만 있으면 됩니다.'}</p>
      <ul class="uploads">${need.map((k) => html`<li class="${have.has(k) ? 'ok' : ''}"><span><b>${DOCS[k]}</b><small>${have.get(k)?.name ?? 'JPG, PNG, PDF'}</small></span><label class="btn small ${have.has(k) ? 'ghost' : ''}">${have.has(k) ? '바꾸기' : '올리기'}<input type="file" class="vh" accept="image/jpeg,image/png,image/webp,application/pdf" data-change="upload" data-kind="${k}"></label></li>`)}</ul>
      <form data-form="apply"><h2>정보를 받을 업체</h2><p class="sub">동의하신 업체에만 이름과 연락처가 전달됩니다.</p>
      ${chosen.map((x) => html`<div class="agree"><label class="check"><input type="checkbox" name="agreed" data-list value="${x.partner.id}" required><span><b>${x.partner.name}</b>에 내 정보를 제공하는 데 동의합니다</span></label><details class="terms"><summary>자세한 내용</summary><pre>${x.consent}</pre></details></div>`)}
      <button class="btn big full" ${ready ? '' : 'disabled'}>${ready ? '신청 보내기' : '서류를 먼저 올려 주세요'}</button></form><button class="btn ghost full" data-do="page" data-arg="match">업체 다시 고르기</button></section>`; },

  my: (s) => { const live = s.apps.filter((a) => ['sent', 'reviewing', 'offered'].includes(a.status)), picked = s.apps.filter((a) => ['accepted', 'contracted', 'funded'].includes(a.status)), done = s.apps.filter((a) => ['declined', 'closed', 'withdrawn'].includes(a.status)), offers = live.filter((a) => a.offer);
    return html`${stepsBar(3)}<section class="pad"><h1>${picked[0] ? { accepted: '계약을 기다리고 있습니다', contracted: '계약했습니다', funded: '대출이 실행됐습니다' }[picked[0].status] : offers.length ? `제안 ${offers.length}개가 도착했습니다` : live.length ? '업체가 심사하고 있습니다' : '진행 중인 신청이 없습니다'}</h1>
      ${picked.map((a) => html`<article class="deal"><header><b>${a.partner.name}</b>${chip(a.status)}</header>${terms(a.offer)}
        <ol class="track">${[['accepted', '제안 승인'], ['contracted', '계약서 받기'], ['funded', '대출금 받기']].map(([k, l], i) => html`<li class="${['accepted', 'contracted', 'funded'].indexOf(a.status) >= i ? 'done' : ''}">${l}</li>`)}</ol>
        ${a.status === 'accepted' ? html`<p>${a.partner.name}(${a.partner.phone})에서 연락드립니다. 목록에 있는 번호가 맞는지 확인하고 받으세요.</p>` : ''}
        ${a.docs.map((d) => html`<a class="doc" href="${s.docUrl(d.id)}" target="_blank" rel="noopener">${DOCS[d.kind]} 보기 <small>${d.name}</small></a>`)}
        ${a.status !== 'accepted' && !a.contract_ok_at ? html`<button class="btn full" data-do="contractOk" data-arg="${a.id}">계약서를 받았습니다</button>` : ''}
        ${a.status !== 'accepted' && a.contract_ok_at && !a.received_amount ? html`<form data-form="received" class="inline"><input type="hidden" name="id" value="${a.id}">${field('통장에 들어온 금액', manInput('amount', a.offer.amount))}<button class="btn">받았습니다</button></form>` : ''}
        ${a.received_amount ? html`<p class="ok">${won(a.received_amount)}을 받으셨습니다.</p>` : ''}</article>`)}
      ${offers.length ? html`<ul class="cards">${[...offers].sort((a, b) => a.offer.effective - b.offer.effective).map((a, i) => html`<li><header class="offerhead"><b>${a.partner.name}</b>${i === 0 && offers.length > 1 ? html`<span class="best">가장 낮은 금리</span>` : ''}</header>${terms(a.offer)}${a.offer.memo ? html`<p class="memo">${a.offer.memo}</p>` : ''}
        <div class="row"><button class="btn" data-do="askAccept" data-arg="${a.id}">이 제안 승인하기</button><button class="btn ghost" data-do="withdraw" data-arg="${a.id}">취소</button></div><p class="fine">${a.offer.until.replaceAll('-', '.')}까지 승인할 수 있습니다.</p></li>`)}</ul>` : ''}
      ${live.filter((a) => !a.offer).map((a) => html`<div class="wait"><b>${a.partner.name}</b>${chip(a.status)}<button class="link" data-do="withdraw" data-arg="${a.id}">취소</button></div>`)}
      ${done.length ? html`<h2>끝난 신청</h2>${done.map((a) => html`<div class="wait"><b>${a.partner.name}</b>${chip(a.status)}<small>${a.reason}</small></div>`)}` : ''}
      ${!live.length && !picked.some((a) => a.status !== 'funded') ? html`<button class="btn big full" data-do="page" data-arg="request">새로 찾기</button>` : ''}</section>`; },
};

const terms = (o) => html`<dl class="big"><div><dt>한도</dt><dd>${man(o.amount)}</dd></div><div><dt>금리</dt><dd>연 ${o.rate}%</dd></div><div><dt>${o.method === 'equal' ? '매달 내는 돈' : '매달 이자'}</dt><dd>${won(o.monthly)}</dd></div></dl>
  <p class="fine">${o.months}개월, ${o.method === 'equal' ? '원리금 균등' : '만기에 원금 상환'}. 추가 비용 ${o.cost ? `${won(o.cost)}(포함하면 연 ${o.effective}%)` : '없음'}.</p>`;

const sheet = (s) => { const a = s.sheet && s.apps.find((x) => x.id === s.sheet); return a && html`<div class="veil"><div class="sheet" role="dialog" aria-modal="true" aria-label="제안 승인"><h2>${a.partner.name}의 제안을 승인할까요?</h2>${terms(a.offer)}<p>승인하시면 다른 업체에 보낸 신청은 닫히고, 그 업체들은 더 이상 정보를 볼 수 없습니다. 계약서를 쓰기 전까지 취소할 수 있습니다.</p>
  <div class="row"><button class="btn" data-do="accept" data-arg="${a.id}">승인하기</button><button class="btn ghost" data-do="close">돌아가기</button></div></div></div>`; };

const view = (s) => html`<div class="cust"><header class="top"><button class="brand" data-do="page" data-arg="home">${mark}<span>PlanB Loan</span></button>${s.me ? html`<nav><button data-do="find">대출 찾기</button><button data-do="my">내 신청</button><button data-do="logout">나가기</button></nav>` : ''}</header><main>${pages[s.page](s)}</main>${sheet(s)}</div>`;

export function mountCustomer(root, api) {
  const load = async (a) => { a.s.me = await api.call('GET', '/me'); };
  const act = {
    async init(a) { a.s.pub = await api.call('GET', '/public'); try { await load(a); } catch { a.s.me = null; } a.render(); },
    page: (a, p) => a.go(p),
    start: (a) => (a.s.me ? act.find(a) : a.go('join')),
    find: (a) => a.go(a.s.me.profile.job ? 'request' : 'profile'),
    async join(a, v) { await api.call('POST', '/join', v); await load(a); a.go('profile'); },
    async login(a, v) { await api.call('POST', '/login/customer', v); await load(a); const r = await api.call('GET', '/applications'); a.s.apps = r.items; a.go(r.items.length ? 'my' : 'profile'); },
    async logout(a) { await api.call('POST', '/logout'); a.go('home', { me: null, apps: [] }); },
    async profile(a, v) { await api.call('POST', '/profile', v); await load(a); a.go('request'); },
    async pick(a, v) { a.set({ kind: v }); },
    async request(a, v) { await api.call('POST', '/request', v); await load(a); a.s.matches = await api.call('GET', '/matches'); a.go('match', { sel: [] }); },
    async sort(a, v) { a.set({ sort: v }); },
    async toggle(a, el) { a.set({ sel: el.checked ? [...a.s.sel, el.value] : a.s.sel.filter((x) => x !== el.value) }); },
    docs: (a) => a.go('docs'),
    async upload(a, _, el) {
      if (!el.files[0]) return;
      const f = new FormData(); f.set('kind', el.dataset.kind); f.set('file', el.files[0]);
      await api.call('POST', '/upload', f); await load(a); a.render(); a.toast('서류를 올렸습니다.');
    },
    async apply(a, v) { await api.call('POST', '/apply', { product_ids: a.s.sel, agreed: v.agreed }); await act.my(a); a.toast('신청을 보냈습니다.'); },
    async my(a, quiet) {
      if (quiet === true && (a.s.page !== 'my' || !a.s.me || a.s.sheet)) return;
      const before = JSON.stringify(a.s.apps), r = await api.call('GET', '/applications');
      const fresh = r.items.filter((x) => x.offer && !a.s.apps?.find((y) => y.id === x.id)?.offer).length;
      a.s.apps = r.items;
      if (quiet === true) { if (JSON.stringify(r.items) !== before) { a.render(); if (fresh) a.toast('새 제안이 도착했습니다.'); } } else a.go('my');
    },
    async askAccept(a, id) { a.set({ sheet: id }); a.root.querySelector('.sheet .btn')?.focus(); },
    async close(a) { a.set({ sheet: null }); },
    async accept(a, id) { await api.call('POST', `/applications/${id}/accept`); await load(a); await act.my(a); },
    async withdraw(a, id) { await api.call('POST', `/applications/${id}/withdraw`); await act.my(a); a.toast('신청을 취소했습니다.'); },
    async contractOk(a, id) { await api.call('POST', `/applications/${id}/contract-ok`); await act.my(a); },
    async received(a, v) { await api.call('POST', `/applications/${v.id}/received`, { amount: v.amount }); await act.my(a); },
  };
  const a = app(root, { view, act, poll: 'my', state: { page: 'home', me: null, pub: null, apps: [], sel: [], sort: 'rate', sheet: null, docUrl: api.docUrl } });
  a.render(); a.run('init');
  a.refresh = () => act.my(a, true);
  return a;
}
