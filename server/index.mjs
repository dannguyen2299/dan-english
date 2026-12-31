import http from 'node:http'
import https from 'node:https'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { next, dayKey, streak, MAX_BOX } from './srs.mjs'
import { daily, latest, snapshot } from './backup.mjs'
import { cert } from './cert.mjs'
import { ipaOf } from '../content/ipa.mjs'
import { speak, stopTts } from './tts.mjs'
import { canListen, listen, stopStt, warmStt } from './stt.mjs'
import { compare } from './compare.mjs'

const root = path.resolve(import.meta.dirname, '..')
const PORT = Number(process.env.PORT || 4400)
const HOST = process.env.HOST || '0.0.0.0'
const DB = process.env.DB || path.join(root, 'data/english.db')
const BACKUP = process.env.BACKUP_DIR || path.join(path.dirname(DB), 'backup')
const TLS_PORT = Number(process.env.TLS_PORT || PORT + 43)
const pairs = JSON.parse(fs.readFileSync(path.join(root, 'content/pairs.json'), 'utf8'))
const builtin = JSON.parse(fs.readFileSync(path.join(root, 'content/vocab.json'), 'utf8'))

const db = new DatabaseSync(DB)
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS profile(id INTEGER PRIMARY KEY, name TEXT NOT NULL, avatar TEXT NOT NULL, goal INTEGER NOT NULL DEFAULT 30);
CREATE TABLE IF NOT EXISTS progress(profile INTEGER NOT NULL REFERENCES profile(id) ON DELETE CASCADE, word TEXT NOT NULL,
  box INTEGER NOT NULL, due INTEGER NOT NULL, right INTEGER NOT NULL, wrong INTEGER NOT NULL, PRIMARY KEY(profile, word));
CREATE TABLE IF NOT EXISTS day(profile INTEGER NOT NULL REFERENCES profile(id) ON DELETE CASCADE, day TEXT NOT NULL,
  xp INTEGER NOT NULL DEFAULT 0, right INTEGER NOT NULL DEFAULT 0, wrong INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(profile, day));
CREATE TABLE IF NOT EXISTS best(profile INTEGER NOT NULL REFERENCES profile(id) ON DELETE CASCADE, game TEXT NOT NULL, score INTEGER NOT NULL, wpm INTEGER NOT NULL, PRIMARY KEY(profile, game));
CREATE TABLE IF NOT EXISTS custom_unit(id INTEGER PRIMARY KEY, title TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS custom_word(id INTEGER PRIMARY KEY, unit INTEGER NOT NULL REFERENCES custom_unit(id) ON DELETE CASCADE,
  en TEXT NOT NULL, vi TEXT NOT NULL, ex TEXT NOT NULL, ex_vi TEXT NOT NULL);`)
const q = Object.fromEntries(Object.entries({
  profiles: 'SELECT * FROM profile ORDER BY id', profile: 'SELECT * FROM profile WHERE id=?',
  addProfile: 'INSERT INTO profile(name,avatar) VALUES(?,?)', setGoal: 'UPDATE profile SET goal=? WHERE id=?', delProfile: 'DELETE FROM profile WHERE id=?',
  prog: 'SELECT word,box,due,right,wrong FROM progress WHERE profile=?', progOne: 'SELECT box,due,right,wrong FROM progress WHERE profile=? AND word=?',
  putProg: 'INSERT INTO progress VALUES(?,?,?,?,?,?) ON CONFLICT(profile,word) DO UPDATE SET box=excluded.box,due=excluded.due,right=excluded.right,wrong=excluded.wrong',
  days: 'SELECT day,xp,right,wrong FROM day WHERE profile=? ORDER BY day',
  putDay: 'INSERT INTO day VALUES(?,?,?,?,?) ON CONFLICT(profile,day) DO UPDATE SET xp=xp+excluded.xp,right=right+excluded.right,wrong=wrong+excluded.wrong',
  best: 'SELECT game,score,wpm FROM best WHERE profile=?',
  putBest: 'INSERT INTO best VALUES(?,?,?,?) ON CONFLICT(profile,game) DO UPDATE SET score=max(score,excluded.score),wpm=max(wpm,excluded.wpm)',
  cUnits: 'SELECT * FROM custom_unit ORDER BY id', cWords: 'SELECT * FROM custom_word ORDER BY id',
  addUnit: 'INSERT INTO custom_unit(title) VALUES(?)', addWord: 'INSERT INTO custom_word(unit,en,vi,ex,ex_vi) VALUES(?,?,?,?,?)', delUnit: 'DELETE FROM custom_unit WHERE id=?',
  delProg: 'DELETE FROM progress WHERE word IN (SELECT \'c/\'||id FROM custom_word WHERE unit=?)',
}).map(([k, s]) => [k, db.prepare(s)]))

function customUnits() {
  const words = q.cWords.all()
  return q.cUnits.all().map(u => ({ id: 'c' + u.id, level: 'Của nhà mình', title: u.title, custom: true,
    words: words.filter(w => w.unit === u.id).map(w => ({ id: 'c/' + w.id, en: w.en, vi: w.vi, ex: w.ex, exVi: w.ex_vi, pos: '', img: '', ipa: ipaOf(w.en) })) }))
}
const allUnits = () => [...builtin, ...customUnits()]
class Bad extends Error { constructor(m, code = 400) { super(m); this.code = code } }
const text = (v, max, label) => { v = String(v ?? '').trim(); if (!v || v.length > max) throw new Bad(`${label} phải có từ 1 đến ${max} ký tự`); return v }
const who = id => q.profile.get(Number(id)) ?? (() => { throw new Bad('Không tìm thấy người học', 404) })()

function summary(p) {
  const days = q.days.all(p.id), today = days.find(d => d.day === dayKey())
  return { ...p, xpToday: today?.xp ?? 0, streak: streak(days.map(d => d.day)) }
}
const XP = { seen: 1, copy: 1, recall: 2 }
const api = {
  'GET /api/profiles': () => q.profiles.all().map(summary),
  'POST /api/profiles': b => { const r = q.addProfile.run(text(b.name, 24, 'Tên'), text(b.avatar, 16, 'Hình')); return summary(who(r.lastInsertRowid)) },
  'POST /api/profiles/goal': b => { const g = Number(b.goal); if (!Number.isInteger(g) || g < 5 || g > 500) throw new Bad('Mục tiêu từ 5 đến 500'); q.setGoal.run(g, who(b.profile).id); return summary(who(b.profile)) },
  'POST /api/profiles/delete': b => { q.delProfile.run(who(b.profile).id); return {} },
  // Bỏ thêm file mp3 vào public/music/<màn> là game tự dùng, không cần khởi động lại
  'GET /api/music': () => Object.fromEntries(['menu', 'shark', 'meteor', 'honey'].map(m => {
    const d = path.join(root, 'public/music', m)
    return [m, (fs.existsSync(d) ? fs.readdirSync(d) : []).filter(f => /\.(mp3|ogg|m4a)$/i.test(f)).map(f => `/music/${m}/${encodeURIComponent(f)}`)]
  })),
  'GET /api/units': () => allUnits(),
  'GET /api/state': (_, u) => { const p = who(u.get('profile')); return { profile: summary(p), progress: q.prog.all(p.id), days: q.days.all(p.id), best: q.best.all(p.id), maxBox: MAX_BOX, today: dayKey() } },
  'POST /api/answer': b => {
    const p = who(b.profile)
    if (!XP[b.kind]) throw new Bad('Loại câu trả lời không hợp lệ')
    const word = text(b.word, 120, 'Từ')
    if (!allUnits().some(u => u.words.some(w => w.id === word))) throw new Bad('Không có từ này', 404)
    const correct = !!b.correct, n = next(q.progOne.get(p.id, word), { kind: b.kind === 'recall' ? 'recall' : 'seen', correct })
    q.putProg.run(p.id, word, n.box, n.due, n.right, n.wrong)
    const recall = b.kind === 'recall'
    q.putDay.run(p.id, dayKey(), correct ? XP[b.kind] : 0, +(recall && correct), +(recall && !correct))
    return { word, ...n, ...(({ xpToday, streak }) => ({ xpToday, streak }))(summary(p)) }
  },
  // Luyện nghe phân biệt và luyện nói: chỉ cộng điểm ngày, không đụng lịch ôn từ
  'POST /api/practice': b => { const p = who(b.profile); q.putDay.run(p.id, dayKey(), b.correct ? 1 : 0, 0, 0); return summary(p) },
  'GET /api/pairs': () => pairs,
  'GET /api/info': () => ({ tls: tls ? TLS_PORT : null, backup: latest(BACKUP), listen: canListen() }),
  'POST /api/listen/warm': () => { warmStt(); return {} },
  'POST /api/best': b => { q.putBest.run(who(b.profile).id, text(b.game, 20, 'Game'), Math.max(0, b.score | 0), Math.max(0, b.wpm | 0)); return {} },
  'POST /api/custom': b => {
    const title = text(b.title, 60, 'Tên bộ từ')
    if (!Array.isArray(b.words) || !b.words.length || b.words.length > 200) throw new Bad('Mỗi bộ có từ 1 đến 200 từ')
    const rows = b.words.map((w, i) => {
      const en = text(w.en, 40, `Dòng ${i + 1}: từ`)
      if (!/^[A-Za-z][A-Za-z' -]*$/.test(en)) throw new Bad(`Dòng ${i + 1}: "${en}" chỉ được gồm chữ cái tiếng Anh, dấu cách, ' và -`)
      return [en, text(w.vi, 120, `Dòng ${i + 1}: nghĩa`), String(w.ex ?? '').trim().slice(0, 200), String(w.exVi ?? '').trim().slice(0, 200)]
    })
    db.exec('BEGIN')
    try { const id = q.addUnit.run(title).lastInsertRowid; rows.forEach(r => q.addWord.run(id, ...r)); db.exec('COMMIT'); rows.forEach(r => { speak(r[0]); if (r[2]) speak(r[2]) }); return { id: 'c' + id } }
    catch (e) { db.exec('ROLLBACK'); throw e }
  },
  'POST /api/custom/delete': b => { const id = Number(String(b.id).slice(1)); q.delProg.run(id); q.delUnit.run(id); return {} },
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4' }
function sendFile(req, res, file, cache) {
  const size = fs.statSync(file).size, h = { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': cache, 'accept-ranges': 'bytes' }
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '') // Safari trên iPhone cần Range để phát audio
  if (m && +m[1] < size) {
    const s = +m[1], e = Math.min(m[2] ? +m[2] : size - 1, size - 1)
    res.writeHead(206, { ...h, 'content-range': `bytes ${s}-${e}/${size}`, 'content-length': e - s + 1 }); fs.createReadStream(file, { start: s, end: e }).pipe(res)
  } else { res.writeHead(200, { ...h, 'content-length': size }); fs.createReadStream(file).pipe(res) }
}
async function body(req) {
  if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new Bad('Cần gửi JSON', 415)
  let s = ''; for await (const c of req) { s += c; if (s.length > 200_000) throw new Bad('Nội dung quá dài', 413) }
  try { return JSON.parse(s) ?? {} } catch { throw new Bad('JSON không hợp lệ') }
}
async function sound(req) {
  if (!/^audio\//.test(req.headers['content-type'] || '')) throw new Bad('Cần gửi bản ghi âm', 415)
  const a = []; let n = 0
  for await (const c of req) { n += c.length; if (n > 3_000_000) throw new Bad('Bản ghi âm quá dài', 413); a.push(c) }
  if (!n) throw new Bad('Bản ghi âm trống')
  return Buffer.concat(a)
}
const pub = path.join(root, 'public')
const handler = async (req, res) => {
  const json = (code, o) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)) }
  try {
    const url = new URL(req.url, 'http://x'), route = api[`${req.method} ${url.pathname}`]
    if (route) return json(200, route(req.method === 'POST' ? await body(req) : null, url.searchParams))
    if (req.method === 'GET' && url.pathname === '/api/backup') {
      const f = snapshot(db, path.join(os.tmpdir(), `vo-tu-vung-${process.pid}-${Date.now()}.db`)), data = fs.readFileSync(f); fs.rmSync(f)
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="vo-tu-vung-${dayKey()}.db"`, 'cache-control': 'no-store' }); return res.end(data)
    }
    if (req.method === 'POST' && url.pathname === '/api/listen') {
      const target = text(url.searchParams.get('t'), 200, 'Câu'), audio = await sound(req)
      if (!canListen()) throw new Bad('Chưa cài phần nghe câu. Chạy npm run setup trên máy đang mở web.', 503)
      const heard = await listen(audio)
      if (heard === null) throw new Bad('Máy không nghe được bản ghi này. Hãy đọc lại.', 422)
      return json(200, { heard, ...compare(target, heard) })
    }
    if (url.pathname === '/api/tts') { const f = await speak(text(url.searchParams.get('t'), 200, 'Câu')); return f ? sendFile(req, res, f, 'public, max-age=31536000') : json(503, { error: 'Chưa cài giọng đọc' }) }
    const file = path.join(pub, path.normalize(decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)))
    if (req.method === 'GET' && file.startsWith(pub + path.sep) && fs.statSync(file, { throwIfNoEntry: false })?.isFile())
      return sendFile(req, res, file, /\/(emoji|fonts|music)\//.test(url.pathname) ? 'public, max-age=2592000' : 'no-cache')
    json(404, { error: 'Không tìm thấy' })
  } catch (e) { if (!e.code || typeof e.code !== 'number') console.error(e); if (!res.headersSent) json(typeof e.code === 'number' ? e.code : 500, { error: typeof e.code === 'number' ? e.message : 'Lỗi máy chủ' }); else res.end() }
}
const server = http.createServer(handler)
const ips = Object.entries(os.networkInterfaces()).filter(([n]) => !/^(docker|br-|veth)/.test(n)).flatMap(([, a]) => a).filter(i => i.family === 'IPv4' && !i.internal).map(i => i.address)
let tls = null
if (HOST === '0.0.0.0' || process.env.TLS_PORT) try {
  tls = https.createServer(cert(path.join(root, 'data/cert'), ips), handler)
  tls.on('error', e => { console.error('Không mở được cổng HTTPS:', e.message); tls = null }); tls.listen(TLS_PORT, HOST)
} catch (e) { console.error('Không tạo được chứng chỉ, điện thoại sẽ không dùng được micro:', e.message) }
const backup = () => { try { if (daily(db, BACKUP)) console.log('Đã sao lưu vào', BACKUP) } catch (e) { console.error('Sao lưu thất bại:', e.message) } }
backup(); setInterval(backup, 3600e3).unref()
server.listen(PORT, HOST, () => {
  console.log(`\n  Trên máy này:   http://localhost:${PORT}`)
  if (HOST === '0.0.0.0') for (const ip of ips) console.log(`  Máy khác/điện thoại cùng Wi-Fi:   http://${ip}:${PORT}\n  Luyện nói trên điện thoại:        https://${ip}:${TLS_PORT}`)
  console.log()
})
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { stopTts(); stopStt(); server.close(); db.close(); process.exit(0) })
