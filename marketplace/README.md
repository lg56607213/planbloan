# PlanB Loan: 등록 대부업체와 손님을 잇는 대부중개

아직 배포하지 않았다. 금융위원회 대부중개업 등록 전에는 실제 손님을 받지 않는다.
플랜비대부 홈페이지(`../public`, `../functions`)와는 별개의 Cloudflare Worker 다.

## 구조

- `src/core/service.js` 업무 규칙 전부. 실제 서버와 눌러 보는 화면이 같은 코드를 쓴다.
- `src/index.js` Worker(로그인, 암호화, 파일, 예약 실행), `src/store-d1.js` D1, `src/core/store-memory.js` 시험용
- `public/` 손님 `/`, 대부업체 `/partner.html`, 관리자 `/admin.html`. `public/shared/` 는 화면과 서버가 함께 쓰는 규칙과 고지 문구
- `demo/` 눌러 보는 화면 한 파일 만들기. 옆 폴더의 loanerp 화면을 함께 넣는다.

## 돌려 보기

```
npm install
npm test
npx wrangler d1 migrations apply planb-loan --local
npx wrangler dev
npm run demo
```

`.dev.vars` 에 `DATA_KEY`(32바이트 base64), `SETUP_TOKEN` 을 둔다. 저장소에 올리지 않는다.
첫 관리자는 `POST /api/setup` 으로 한 번만 만든다. 만든 뒤 `SETUP_TOKEN` 을 지운다.

## 지키는 규칙

- 손님에게 수수료를 받는 기능을 만들지 않는다(대부업법 제11조의2).
- 수수료는 신용 1%, 담보 1.5%, 업체별 최고 2%. 법정 상한을 넘으면 상한까지만.
- 추가 비용을 이자로 계산해 연 20%를 넘는 제안은 보내지지 않는다.
- 손님이 동의한 업체만 정보를 본다. 다른 제안을 승인하면 나머지 업체는 바로 볼 수 없다.
- 업체 등록은 30일마다 다시 확인한다. 45일이 지나거나 유효기간이 끝나면 손님에게 보이지 않는다.
- 계열 회사는 표시하고 순서에 혜택을 주지 않는다.
- `public/shared/texts.js` 의 동의서와 고지는 초안이다. 변호사 검토를 받은 뒤에 쓴다.

## 론ERP 알림

업체가 연결 키(`pbk_…`)를 론ERP 에 넣으면 론ERP 가 `POST /api/partner/connect` 로 알림 주소를 등록하고 비밀값을 받는다.
신청, 승인, 종료 때 그 주소로 `x-planb-timestamp`, `x-planb-signature`(HMAC-SHA256, `시각.본문`)와 함께 보낸다.
실패하면 1, 5, 30, 120, 360분 간격으로 다시 보내고, 그래도 안 되면 관리자 화면에 뜬다.
받을 수 있는 주소는 `ERP_ORIGINS` 에 적힌 곳뿐이다.
