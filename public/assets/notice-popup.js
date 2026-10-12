/* 공지 팝업
   사이트에 처음 들어오면 아래 NOTICES 를 띄운다. 넓은 화면은 나란히, 좁은 화면은 하나씩.
   - 닫기               : 이번 방문(탭) 동안 그 공지를 다시 띄우지 않는다
   - 오늘 하루 보지 않기 : 오늘 동안 그 공지를 띄우지 않는다
   공지 하나를 내릴 때는 NOTICES 에서 그 항목만 지운다.
   전부 내릴 때는 각 HTML 의 <script src="/assets/notice-popup.js"> 줄과 이 파일,
   site.css 의 '공지 팝업' 규칙을 지운다. */
(function () {
  var NOTICES = [
    {
      // 2026-10-12~ 휴대전화 사칭 주의
      key: 'pb_popup_phone_warn',
      tone: 'warn',
      badge: '주의',
      title: '사칭 전화 주의 안내',
      date: '고객님께 꼭 알려드립니다',
      body:
        '<p>당사의 <b>휴대전화 연락</b>은<br>아래 두 번호로만 이루어집니다.</p>' +
        '<div class="np-phones">' +
          '<a href="tel:010-5660-7213">010-5660-7213</a>' +
          '<a href="tel:010-9381-6536">010-9381-6536</a>' +
        '</div>' +
        '<div class="np-alert"><span class="np-mark" aria-hidden="true">!</span>' +
          '<span>이 번호가 아닌 다른 휴대전화로 온 연락은 <b>당사가 아닙니다.</b> 꼭 유의해 주세요.</span></div>' +
        '<p class="np-small">의심되는 연락은 대표전화 <a href="tel:02-6925-0517">02-6925-0517</a> 로 확인해 주세요.</p>',
    },
    {
      // 2026-10-06~ 신용대출 취급 중지
      key: 'pb_popup_credit_stop',
      badge: '공지',
      title: '신용대출 취급 중지 안내',
      date: '시행일 2026년 10월 06일',
      body:
        '<p>2026년 10월 06일부터 <b>신용대출</b> 취급을 중지합니다.<br>이용에 참고해 주시기 바랍니다.</p>' +
        '<div class="np-ok"><span class="np-check" aria-hidden="true">✓</span>담보대출은 정상 진행합니다.</div>' +
        '<div class="np-actions">' +
          '<a class="btn btn-blue" href="/loan/secured">담보대출 알아보기</a>' +
          '<a class="btn np-tel" href="tel:02-6925-0517">전화 상담 02-6925-0517</a>' +
        '</div>',
    },
  ];

  var d = new Date();
  var today = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();   // 방문자 기준 날짜

  function hidden(key) {
    try {
      return sessionStorage.getItem(key) === '1' || localStorage.getItem(key) === today;
    } catch (e) { return false; }   // 저장소를 못 쓰면 매번 띄운다
  }

  var list = NOTICES.filter(function (n) { return !hidden(n.key); });
  if (!list.length) return;

  var wrap = document.createElement('div');
  wrap.className = 'np-overlay';
  wrap.innerHTML = list.map(function (n, i) {
    return '<div class="np-card' + (n.tone ? ' np-' + n.tone : '') + '" data-key="' + n.key + '" tabindex="-1" ' +
             'role="dialog" aria-modal="true" aria-labelledby="np-title-' + i + '">' +
      '<div class="np-head">' +
        '<span class="np-badge">' + n.badge + '</span>' +
        '<h2 id="np-title-' + i + '">' + n.title + '</h2>' +
        '<span class="np-date">' + n.date + '</span>' +
      '</div>' +
      '<div class="np-body">' + n.body + '</div>' +
      '<div class="np-foot">' +
        '<button type="button" data-np="today">오늘 하루 보지 않기</button>' +
        '<button type="button" data-np="close">닫기</button>' +
      '</div>' +
    '</div>';
  }).join('');

  function remember(key, mode) {
    try {
      sessionStorage.setItem(key, '1');
      if (mode === 'today') localStorage.setItem(key, today);
    } catch (e) {}
  }

  function closeCard(card, mode) {
    remember(card.getAttribute('data-key'), mode);
    card.remove();
    var next = wrap.querySelector('.np-card');
    if (next) next.focus({ preventScroll: true });
    else { wrap.remove(); document.removeEventListener('keydown', onKey); }
  }

  function closeAll() {
    [].slice.call(wrap.querySelectorAll('.np-card')).forEach(function (c) { remember(c.getAttribute('data-key'), 'close'); });
    wrap.remove();
    document.removeEventListener('keydown', onKey);
  }

  function onKey(e) {
    if (e.key !== 'Escape') return;
    var c = wrap.querySelector('.np-card');
    if (c) closeCard(c, 'close');
  }

  wrap.addEventListener('click', function (e) {
    var t = e.target;
    if (t === wrap) return closeAll();                      // 바깥 어두운 곳을 누르면 모두 닫는다
    var m = t.getAttribute && t.getAttribute('data-np');
    if (m) closeCard(t.closest('.np-card'), m);
  });
  document.addEventListener('keydown', onKey);

  function show() {
    document.body.appendChild(wrap);
    var card = wrap.querySelector('.np-card');
    if (card) card.focus({ preventScroll: true });   // 키보드 사용자를 팝업 안으로 옮긴다
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show);
  else show();
})();
