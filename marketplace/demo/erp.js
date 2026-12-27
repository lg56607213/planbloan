// 론ERP 의 '중개 신청함' 화면을 그대로 가져와 돌린다(빌드할 때 loanerp 저장소의 파일을 넣는다).
import { SCRIPT_MOUNT } from 'erp-page';

const LABEL = { 'application.created': '새 대출 신청이 왔습니다.', 'application.accepted': '손님이 제안을 승인했습니다.', 'application.closed': '중개 신청 한 건이 종료됐습니다.' };
const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function mountErp(root, api, { onAlert, sample }) {
  const bus = new EventTarget();
  const reply = (status, body) => ({ ok: status === 200, status, json: async () => body });
  const fetch = async (url, o = {}) => {
    const path = url.replace('/api/planb', ''), body = o.body && JSON.parse(o.body);
    try {
      if (path === '/state') return reply(200, { enabled: true, connected: true, partner: '예시하나대부' });
      if (path === '/requests') return reply(200, (await api.call('GET', '/partner/applications')).items);
      const [, , id, act] = path.split('/');
      if (act) await api.call('POST', `/partner/applications/${id}/${act}`, body);
      return reply(200, await api.call('GET', '/partner/applications/' + id));
    } catch (e) { return reply(400, { message: e.message }); }
  };
  SCRIPT_MOUNT({ fetch, API_BASE_URL: '', escHtml, bus });
  const detail = root.querySelector('#detail');
  new MutationObserver(() => { const f = detail.querySelector('[data-action=offer]'); if (f && !f.elements.rate.value) Object.entries(sample).forEach(([k, v]) => { f.elements[k].value = v; }); }).observe(detail, { childList: true });
  root.addEventListener('click', (e) => { if (e.target.id === 'toCustomer') { e.stopPropagation(); alertBox('론ERP 고객등록 화면에 이름과 연락처가 채워집니다.'); } }, true);
  const changed = () => bus.dispatchEvent(new Event('planb:changed'));
  function alertBox(text) {
    const b = root.closest('[data-pane]').querySelector('.planb-alert');
    b.querySelector('span').textContent = text; b.hidden = false;
    clearTimeout(alertBox.t); alertBox.t = setTimeout(() => { b.hidden = true; }, 7000);
  }
  async function count() {
    const n = (await api.call('GET', '/partner/applications')).items.filter((x) => x.status === 'sent').length;
    root.querySelector('.now').textContent = '중개 신청함' + (n ? ` (${n})` : '');
  }
  return { refresh: () => { changed(); count(); }, receive: (m) => { changed(); count(); if (LABEL[m.event]) { alertBox(LABEL[m.event]); onAlert(); } } };
}
