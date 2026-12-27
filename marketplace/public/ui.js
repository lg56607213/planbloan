// 화면 공통 도구. 값은 모두 html`` 안에서 글자로 바꿔 넣는다(태그로 해석되지 않는다).
const RAW = Symbol('raw');
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const out = (v) => (v == null || v === false ? '' : Array.isArray(v) ? v.map(out).join('') : v[RAW] ?? esc(v));
export const html = (s, ...v) => ({ [RAW]: s.reduce((a, x, i) => a + out(v[i - 1]) + x) });
export const draw = (el, h) => { el.innerHTML = out(h); };

export const won = (n) => (n == null ? '' : Number(n).toLocaleString('ko-KR') + '원');
/** 1억 2,300만원처럼 읽기 쉽게 */
export function man(n) {
  if (!n) return '0원';
  const e = Math.floor(n / 1e8), m = Math.floor((n % 1e8) / 1e4), w = n % 1e4;
  return [e && `${e.toLocaleString('ko')}억`, m && `${m.toLocaleString('ko')}만`, w && w.toLocaleString('ko')].filter(Boolean).join(' ') + '원';
}
export const day = (s) => (s ? new Date(Date.parse(s) + 9 * 36e5).toISOString().slice(0, 10).replaceAll('-', '.') : '');
export const time = (s) => { const d = new Date(Date.parse(s) + 9 * 36e5).toISOString(); return `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일 ${d.slice(11, 16)}`; };

/** 서버를 부르는 기본 방법. 눌러 보는 화면에서는 다른 것으로 바꿔 끼운다. */
export function serverApi(role) {
  return {
    async call(method, path, body) {
      const form = body instanceof FormData;
      const r = await fetch('/api' + path, { method, headers: { 'x-role': role, ...(body && !form ? { 'content-type': 'application/json' } : {}) }, body: body && (form ? body : JSON.stringify(body)) }).catch(() => null);
      if (!r) throw new Error('인터넷 연결을 확인해 주세요.');
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(j.message ?? '잠시 문제가 생겼습니다.'), { status: r.status });
      return j;
    },
    docUrl: (id) => `/api/docs/${id}?role=${role}`,
  };
}

/** 폼을 값 묶음으로. data-man 은 만원 단위 칸이라 원으로 바꾸고, 같은 이름의 체크칸은 배열로 모은다. */
export function values(form) {
  const o = {};
  for (const e of form.elements) {
    if (!e.name || (e.type === 'radio' && !e.checked)) continue;
    if (e.type === 'checkbox') { if (e.dataset.list !== undefined) { (o[e.name] ??= []); if (e.checked) o[e.name].push(e.value); } else o[e.name] = e.checked; continue; }
    if (e.type === 'file') continue;
    const v = e.value.trim();
    o[e.name] = e.dataset.man !== undefined ? (v === '' ? '' : Math.round(Number(v.replaceAll(',', '')) * 10000)) : v;
  }
  return o;
}

/**
 * 화면 하나를 붙인다. view 는 상태를 받아 html 을 돌려주고, act 는 data-do 단추와 data-form 폼이 부르는 일이다.
 * 한 문서에 여러 개를 붙여도 서로 섞이지 않는다.
 */
export function app(root, { view, act, state, poll }) {
  const s = { ...state, busy: false };
  let toastTimer;
  const self = {
    s, root,
    render() {
      const keep = root.contains(document.activeElement) ? document.activeElement : null;
      const at = keep?.name && keep.form?.dataset.form ? [keep.form.dataset.form, keep.name] : null;
      draw(root, view(s));
      if (at) root.querySelector(`form[data-form="${at[0]}"]`)?.elements[at[1]]?.focus?.({ preventScroll: true });
    },
    set(patch) { Object.assign(s, patch); self.render(); },
    go(page, patch = {}) { self.set({ page, error: '', sheet: null, ...patch }); (root.closest('.scroller') ?? window).scrollTo?.(0, 0); root.querySelector('h1,h2')?.setAttribute('tabindex', '-1'); root.querySelector('h1,h2')?.focus({ preventScroll: true }); },
    toast(msg, bad) {
      let t = root.parentNode.querySelector(':scope > .toast');
      if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); root.after(t); }
      t.textContent = msg; t.classList.toggle('bad', !!bad); t.classList.add('on');
      clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3500);
    },
    async run(name, arg, el) {
      if (s.busy) return;
      s.busy = true; root.classList.add('busy');
      try { await act[name](self, arg, el); } catch (e) { self.toast(e.message, true); } finally { s.busy = false; root.classList.remove('busy'); }
    },
  };
  root.addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b && root.contains(b) && b.type !== 'checkbox') { e.preventDefault(); self.run(b.dataset.do, b.dataset.arg, b); } });
  root.addEventListener('submit', (e) => { e.preventDefault(); self.run(e.target.dataset.form, values(e.target), e.target); });
  root.addEventListener('change', (e) => { const b = e.target.closest('[data-change]'); if (b) self.run(b.dataset.change, b.type === 'checkbox' ? b : b.value, b); });
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && s.sheet) self.set({ sheet: null }); });
  if (poll) setInterval(() => { if (!document.hidden && !s.busy) act[poll](self, true).catch(() => {}); }, 8000);
  return self;
}

export const field = (label, control, hint) => html`<label class="field"><span>${label}</span>${control}${hint && html`<small>${hint}</small>`}</label>`;
export const input = (name, v = '', a = '') => ({ [RAW]: `<input name="${esc(name)}" value="${esc(v)}" ${a}>` });
/** 만원 단위 금액 칸 */
export const manInput = (name, v, a = '') => ({ [RAW]: `<span class="unit"><input name="${esc(name)}" value="${v == null || v === '' ? '' : v / 10000}" inputmode="decimal" data-man required ${a}><i>만원</i></span>` });
export const select = (name, map, v, a = '') => ({ [RAW]: `<select name="${esc(name)}" ${a}>${Object.entries(map).map(([k, l]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(Array.isArray(l) ? l[0] : l)}</option>`).join('')}</select>` });
export const radios = (name, map, v) => html`<div class="seg" role="radiogroup">${Object.entries(map).map(([k, l]) => html`<label><input type="radio" name="${name}" value="${k}" ${k === v ? 'checked' : ''} data-change="pick"><span>${l}</span></label>`)}</div>`;
export const mark = html`<svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><path d="M5 4h13.5a8 8 0 0 1 3.6 15.1A7 7 0 0 1 19 28H5z" fill="currentColor"/><path d="m10.5 15.6 4 4 7.6-8.6" fill="none" stroke="var(--on-logo,#fff)" stroke-width="3"/></svg>`;
export const STATUS = { sent: '신청함', reviewing: '심사 중', offered: '제안 도착', declined: '거절', accepted: '승인', contracted: '계약', funded: '실행 완료', closed: '종료', withdrawn: '취소' };
export const chip = (s, l) => html`<span class="chip s-${s}">${l ?? STATUS[s]}</span>`;
