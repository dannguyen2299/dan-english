import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { daily, latest } from '../server/backup.mjs'
test('mỗi ngày một bản, mở lại được, chỉ giữ 14 bản', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bk-')); t.after(() => fs.rmSync(dir, { recursive: true }))
  const db = new DatabaseSync(path.join(dir, 'a.db')); db.exec('PRAGMA journal_mode=WAL; CREATE TABLE t(x); INSERT INTO t VALUES(7)')
  const out = path.join(dir, 'backup'), day = d => new Date(2026, 0, d, 9).getTime()
  assert.equal(daily(db, out, day(1)), true); assert.equal(daily(db, out, day(1)), false)
  for (let d = 2; d <= 20; d++) daily(db, out, day(d))
  assert.equal(fs.readdirSync(out).length, 14); assert.equal(latest(out), '2026-01-20')
  const copy = new DatabaseSync(path.join(out, 'english-2026-01-20.db')); assert.equal(copy.prepare('SELECT x FROM t').get().x, 7); copy.close(); db.close()
})
