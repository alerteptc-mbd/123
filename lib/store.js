'use strict';
/**
 * Lưu trữ dữ liệu. Toàn bộ dữ liệu nằm trong bộ nhớ (quy mô gia đình rất nhỏ),
 * mỗi thay đổi được ghi xuống:
 *  - FileStore: 1 file JSON (chạy trên máy nhà / VPS có ổ đĩa)
 *  - PgStore:   PostgreSQL, mỗi gia đình 1 dòng JSONB (dùng cho host miễn phí
 *               như Render – ổ đĩa bị xóa mỗi lần khởi động lại)
 */
const fs = require('fs');
const path = require('path');

class BaseStore {
  constructor() {
    this.data = { version: 1, families: {} };
  }

  reindex() {
    this.byCode = new Map();
    this.byToken = new Map();
    this.byHook = new Map();
    for (const f of Object.values(this.data.families)) {
      this.byCode.set(f.code, f.id);
      for (const d of f.devices) {
        this.byToken.set(d.tokenHash, { familyId: f.id, deviceId: d.id });
        if (d.hookToken) this.byHook.set(d.hookToken, { familyId: f.id, deviceId: d.id });
      }
    }
  }
}

class FileStore extends BaseStore {
  constructor(file) {
    super();
    this.file = file;
    this.timer = null;
    this.kind = 'file ' + file;
  }

  async init() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    if (fs.existsSync(this.file)) this.data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    this.reindex();
  }

  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 200);
  }

  async flush() {
    clearTimeout(this.timer);
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data));
    fs.renameSync(tmp, this.file);
    // backup 1 lần/ngày, giữ 14 bản
    const day = new Date().toISOString().slice(0, 10);
    const dir = path.join(path.dirname(this.file), 'backup');
    const bk = path.join(dir, `db-${day}.json`);
    if (!fs.existsSync(bk)) {
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(this.file, bk);
      const all = fs.readdirSync(dir).filter((x) => x.startsWith('db-')).sort();
      for (const old of all.slice(0, Math.max(0, all.length - 14))) fs.unlinkSync(path.join(dir, old));
    }
  }
}

class PgStore extends BaseStore {
  constructor(url) {
    super();
    const { Pool } = require('pg');
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
    this.pool = new Pool({ connectionString: url, max: 3, ssl: local ? false : { rejectUnauthorized: false } });
    this.pool.on('error', (e) => console.error('PG pool error:', e.message));
    this.dirty = new Set();
    this.timer = null;
    this.writing = Promise.resolve();
    this.kind = 'PostgreSQL';
  }

  async init() {
    await this.pool.query(`CREATE TABLE IF NOT EXISTS families (
      id TEXT PRIMARY KEY, data JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    const { rows } = await this.pool.query('SELECT id, data FROM families');
    for (const r of rows) this.data.families[r.id] = r.data;
    this.reindex();
  }

  /** đánh dấu gia đình cần ghi; không truyền id = ghi tất cả */
  save(familyId) {
    if (familyId) this.dirty.add(familyId);
    else for (const id of Object.keys(this.data.families)) this.dirty.add(id);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush().catch((e) => console.error('Lưu PG lỗi:', e.message)), 300);
  }

  flush() {
    clearTimeout(this.timer);
    const ids = [...this.dirty];
    this.dirty.clear();
    // ghi tuần tự để không đè thứ tự
    this.writing = this.writing.then(async () => {
      for (const id of ids) {
        const f = this.data.families[id];
        try {
          if (f) {
            await this.pool.query(
              `INSERT INTO families (id, data, updated_at) VALUES ($1, $2, now())
               ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
              [id, JSON.stringify(f)]
            );
          } else {
            await this.pool.query('DELETE FROM families WHERE id = $1', [id]);
          }
        } catch (e) {
          this.dirty.add(id); // thử lại lần sau
          console.error('Lưu PG lỗi:', e.message);
          clearTimeout(this.timer);
          this.timer = setTimeout(() => this.flush(), 5000);
        }
      }
    });
    return this.writing;
  }

  async close() {
    await this.flush();
    await this.pool.end();
  }
}

function createStore({ databaseUrl, dataFile }) {
  return databaseUrl ? new PgStore(databaseUrl) : new FileStore(dataFile);
}

module.exports = { createStore, FileStore, PgStore };
