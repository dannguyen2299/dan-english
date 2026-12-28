import fs from 'node:fs'
import path from 'node:path'
import { dayKey } from './srs.mjs'
const KEEP = 14
const NAME = /^english-\d{4}-\d\d-\d\d\.db$/

/** Chép database ra một file hoàn chỉnh, an toàn cả khi web đang chạy. */
export function snapshot(db, file) {
  const tmp = `${file}.${process.pid}.tmp`
  fs.rmSync(tmp, { force: true })
  db.prepare('VACUUM INTO ?').run(tmp)
  fs.renameSync(tmp, file)
  return file
}
export const latest = dir => fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => NAME.test(f)).sort().at(-1)?.slice(8, 18) ?? null : null
/** Mỗi ngày một bản, giữ 14 bản gần nhất. */
export function daily(db, dir, now = Date.now()) {
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `english-${dayKey(now)}.db`)
  if (fs.existsSync(file)) return false
  snapshot(db, file)
  for (const f of fs.readdirSync(dir).filter(f => NAME.test(f)).sort().slice(0, -KEEP)) fs.rmSync(path.join(dir, f))
  return true
}
