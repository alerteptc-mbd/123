'use strict';
/**
 * Lưu trữ đơn giản bằng 1 file JSON (đủ cho quy mô gia đình).
 * Ghi an toàn: ghi ra file tạm rồi rename. Có bản sao lưu hằng ngày.
 */
const fs = require('fs');
const path = require('path');

class Store {
  constructor(file) {
    this.file = file;
    this.data = { version: 1, families: {} };
    this.timer = null;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (fs.existsSync(file)) {
      this.data = JSON.parse(fs.readFileSync(file, 'utf8'));
    }
    this.reindex();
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

  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 200);
  }

  flush() {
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

module.exports = { Store };
