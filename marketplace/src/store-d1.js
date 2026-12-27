// D1 저장소. 표와 칸 이름은 코드에서만 오지만, 만일을 위해 글자도 검사한다.
const id = (s) => { if (!/^[a-z_]+$/.test(s)) throw new Error('이름 오류: ' + s); return s; };

function clause(where) {
  const sql = [], args = [];
  for (const [k, v] of Object.entries(where)) {
    if (Array.isArray(v)) {
      if (!v.length) { sql.push('0'); continue; }
      sql.push(`${id(k)} IN (${v.map(() => '?').join(',')})`); args.push(...v);
    } else if (v === null) sql.push(`${id(k)} IS NULL`);
    else { sql.push(`${id(k)} = ?`); args.push(v); }
  }
  return { sql: sql.length ? ' WHERE ' + sql.join(' AND ') : '', args };
}

export function d1Store(db) {
  return {
    async find(table, where = {}, { order, limit } = {}) {
      const w = clause(where);
      let q = `SELECT * FROM ${id(table)}${w.sql}`;
      if (order) { const [c, d] = order.split(' '); const x = d === 'desc' ? 'DESC' : 'ASC'; q += ` ORDER BY ${id(c)} ${x}, rowid ${x}`; }
      if (limit) q += ` LIMIT ${Number(limit)}`;
      return (await db.prepare(q).bind(...w.args).all()).results;
    },
    async one(table, where) { return (await this.find(table, where, { limit: 1 }))[0] ?? null; },
    async insert(table, row) {
      const k = Object.keys(row).map(id);
      await db.prepare(`INSERT INTO ${id(table)} (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).bind(...Object.values(row)).run();
    },
    async update(table, where, patch) {
      const w = clause(where), k = Object.keys(patch);
      const r = await db.prepare(`UPDATE ${id(table)} SET ${k.map((c) => id(c) + ' = ?').join(', ')}${w.sql}`).bind(...Object.values(patch), ...w.args).run();
      return r.meta.changes;
    },
    async remove(table, where) {
      const w = clause(where);
      if (!w.sql) throw new Error('조건 없는 삭제');
      await db.prepare(`DELETE FROM ${id(table)}${w.sql}`).bind(...w.args).run();
    },
  };
}
