// 시험과 눌러 보는 화면에서 쓰는 기억 저장소. store-d1.js 와 쓰는 법이 같다.
const fits = (row, where) => Object.entries(where).every(([k, v]) => (Array.isArray(v) ? v.includes(row[k]) : (row[k] ?? null) === v));

export function memoryStore() {
  const t = {};
  const rows = (n) => (t[n] ??= []);
  return {
    async find(table, where = {}, { order, limit } = {}) {
      let r = rows(table).filter((x) => fits(x, where));
      if (order) {
        const [col, dir] = order.split(' ');
        const s = dir === 'desc' ? -1 : 1;
        r = r.map((x, i) => [x, i]).sort(([a, i], [b, j]) => (a[col] < b[col] ? -s : a[col] > b[col] ? s : s * (i - j))).map(([x]) => x);
      }
      return r.slice(0, limit ?? Infinity).map((x) => ({ ...x }));
    },
    async one(table, where) { return (await this.find(table, where, { limit: 1 }))[0] ?? null; },
    async insert(table, row) {
      if (table === 'users' && rows(table).some((x) => x.role === row.role && x.login_id === row.login_id)) throw new Error('UNIQUE');
      rows(table).push({ ...row });
    },
    async update(table, where, patch) {
      let n = 0;
      for (const x of rows(table)) if (fits(x, where)) { Object.assign(x, patch); n++; }
      return n;
    },
    async remove(table, where) { t[table] = rows(table).filter((x) => !fits(x, where)); },
  };
}
