-- PlanB Loan 첫 표. 금액은 원 단위 정수, 시각은 UTC ISO 글자.
-- *_enc 칸은 DATA_KEY 로 암호화한 값이다. 이름과 전화번호를 평문으로 두지 않는다.
CREATE TABLE users (
  id TEXT PRIMARY KEY, role TEXT NOT NULL, login_id TEXT NOT NULL, pw TEXT NOT NULL,
  partner_id TEXT, fails INTEGER NOT NULL DEFAULT 0, locked_until TEXT, active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL, UNIQUE (role, login_id)
);
CREATE TABLE sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE TABLE profiles (
  user_id TEXT PRIMARY KEY, name_enc TEXT NOT NULL, phone_enc TEXT NOT NULL, birth_year INTEGER NOT NULL,
  job TEXT, income_month INTEGER, debt_total INTEGER, score_kcb INTEGER, score_nice INTEGER, updated_at TEXT NOT NULL
);
CREATE TABLE requests (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL, amount INTEGER NOT NULL, months INTEGER NOT NULL,
  purpose TEXT, collateral_type TEXT, collateral_value INTEGER, collateral_prior INTEGER,
  status TEXT NOT NULL, created_at TEXT NOT NULL, closed_at TEXT
);
CREATE INDEX requests_user ON requests (user_id, status);
CREATE TABLE documents (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL,
  size INTEGER NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX documents_owner ON documents (owner);
CREATE TABLE partners (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, ceo TEXT NOT NULL, biz_no TEXT NOT NULL, reg_no TEXT NOT NULL,
  reg_org TEXT NOT NULL, reg_expires TEXT, phone TEXT NOT NULL, address TEXT NOT NULL,
  status TEXT NOT NULL, note TEXT, affiliated INTEGER NOT NULL DEFAULT 0, fee_credit REAL, fee_secured REAL,
  checked_at TEXT, api_key_hash TEXT, hook_url TEXT, hook_secret_enc TEXT, connected_at TEXT, created_at TEXT NOT NULL
);
CREATE TABLE products (
  id TEXT PRIMARY KEY, partner_id TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL, collaterals TEXT NOT NULL DEFAULT '',
  min_score INTEGER NOT NULL, min_income INTEGER NOT NULL, max_debt INTEGER NOT NULL, min_amount INTEGER NOT NULL,
  max_amount INTEGER NOT NULL, max_ltv INTEGER NOT NULL, max_months INTEGER NOT NULL,
  rate_min REAL NOT NULL, rate_max REAL NOT NULL, late_rate REAL NOT NULL, early_fee TEXT NOT NULL, extra_cost TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
);
CREATE INDEX products_partner ON products (partner_id);
CREATE TABLE applications (
  id TEXT PRIMARY KEY, request_id TEXT NOT NULL, user_id TEXT NOT NULL, partner_id TEXT NOT NULL, product_id TEXT NOT NULL,
  status TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, replied_at TEXT,
  offer_amount INTEGER, offer_rate REAL, offer_months INTEGER, offer_method TEXT, offer_cost INTEGER, offer_memo TEXT, offer_until TEXT,
  reason TEXT, accepted_at TEXT, contract_date TEXT, contract_ok_at TEXT, funded_date TEXT, funded_amount INTEGER, received_amount INTEGER, received_at TEXT
);
CREATE INDEX applications_partner ON applications (partner_id, created_at);
CREATE INDEX applications_user ON applications (user_id);
CREATE INDEX applications_request ON applications (request_id);
CREATE TABLE consents (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, partner_id TEXT, application_id TEXT, kind TEXT NOT NULL,
  version TEXT NOT NULL, body TEXT NOT NULL, ip TEXT, agreed_at TEXT NOT NULL, ended_at TEXT
);
CREATE INDEX consents_application ON consents (application_id);
CREATE TABLE fees (
  id TEXT PRIMARY KEY, application_id TEXT NOT NULL UNIQUE, partner_id TEXT NOT NULL, kind TEXT NOT NULL, base INTEGER NOT NULL,
  pct REAL NOT NULL, amount INTEGER NOT NULL, cap INTEGER NOT NULL, month TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL
);
-- 론ERP 로 보낼 알림. 개인정보는 여기에 넣지 않고 보낼 때 읽는다.
CREATE TABLE deliveries (
  id TEXT PRIMARY KEY, partner_id TEXT NOT NULL, application_id TEXT NOT NULL, event TEXT NOT NULL,
  status TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, next_at TEXT NOT NULL, error TEXT, created_at TEXT NOT NULL
);
CREATE INDEX deliveries_status ON deliveries (status, next_at);
CREATE TABLE audit (id TEXT PRIMARY KEY, at TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT, detail TEXT);
