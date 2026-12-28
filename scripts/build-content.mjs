// Gộp content/units-*.txt + phiên âm thành content/vocab.json, đồng thời tải hình emoji (SVG) về máy.
import fs from 'node:fs'
import path from 'node:path'
import { ipaOf } from '../content/ipa.mjs'
const root = path.resolve(import.meta.dirname, '..')
const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const units = [], errors = []
const read = f => fs.readFileSync(`${root}/content/${f}`, 'utf8').split('\n').filter(l => l.trim())
const has = (en, s) => new RegExp(`\\b${en}\\b`, 'i').test(s)
const word = (u, en, pos, emoji, vi, ...ex) => {
  if (!ipaOf(en)) errors.push(`${en}: thiếu phiên âm`)
  const list = []; for (let i = 0; i < ex.length; i += 2) { if (!has(en, ex[i])) errors.push(`${en}: câu "${ex[i]}" không chứa từ`); if (!ex[i + 1]) errors.push(`${en}: thiếu bản dịch`); list.push([ex[i], ex[i + 1]]) }
  if (list.length !== 2) errors.push(`${en}: cần đúng 2 câu ví dụ`)
  u.words.push({ id: `${u.id}/${slug(en)}`, en, pos, emoji, vi, ex: list[0][0], exVi: list[0][1], more: list.slice(1), ipa: ipaOf(en) })
}
const ex2 = new Map(read('ex2.txt').map(l => { const [w, ...r] = l.split('|'); return [w, r] }))
for (const f of fs.readdirSync(root + '/content').filter(f => /^units-.*\.txt$/.test(f)).sort())
  for (const line of read(f)) {
    if (line[0] === '#') { const [level, title] = line.slice(1).split('|').map(s => s.trim()); units.push({ id: slug(level + ' ' + title), level, title, words: [] }); continue }
    const p = line.split('|').map(s => s.trim())
    if (p.length !== 6) { errors.push(`${f}: sai số cột: ${line}`); continue }
    word(units.at(-1), ...p, ...(ex2.get(p[0]) ?? []))
  }
// Từ nói thông dụng: xếp theo thứ tự trong file, mỗi bài 12 từ. Chỉ thêm vào cuối file để mã bài cũ không đổi.
const common = read('common-1.txt').concat(read('common-2.txt'), read('common-3.txt'))
common.forEach((line, i) => {
  const p = line.split('|').map(s => s.trim()), n = Math.floor(i / 12) + 1
  if (p.length !== 8) return errors.push(`common: sai số cột: ${line}`)
  if (i % 12 === 0) units.push({ id: 'thong-dung-' + n, level: 'Từ nói thông dụng', title: `Thông dụng ${n}`, words: [] })
  word(units.at(-1), ...p)
})
const seen = new Map()
for (const u of units) for (const w of u.words) { if (seen.has(w.en)) errors.push(`trùng: ${w.en} (${seen.get(w.en)}, ${u.id})`); seen.set(w.en, u.id) }
if (errors.length) { console.log(errors.join('\n')); process.exit(1) }
const code = e => [...e].map(c => c.codePointAt(0).toString(16).padStart(4, '0')).filter(c => c !== 'fe0f').join('_')
const need = [...new Set(units.flatMap(u => u.words.map(w => w.emoji).filter(Boolean)))]
let miss = 0
await Promise.all(Array.from({ length: 24 }, async () => {
  while (need.length) {
    const e = need.pop(), out = `${root}/public/emoji/${code(e)}.svg`
    if (fs.existsSync(out)) continue
    const r = await fetch(`https://raw.githubusercontent.com/googlefonts/noto-emoji/v2.047/svg/emoji_u${code(e)}.svg`)
    if (r.ok) fs.writeFileSync(out, await r.text()); else { miss++; console.log('không có hình', e, code(e)) }
  }
}))
for (const u of units) for (const w of u.words) w.img = w.emoji && fs.existsSync(`${root}/public/emoji/${code(w.emoji)}.svg`) ? `/emoji/${code(w.emoji)}.svg` : ''
fs.writeFileSync(root + '/content/vocab.json', JSON.stringify(units))
console.log(`${units.length} bài, ${seen.size} từ, ${miss} hình thiếu, ${errors.length} lỗi`)
// Cặp từ dễ nhầm cho phần nghe phân biệt
const groups = []
for (const l of read('pairs.txt')) {
  if (l[0] === '#') { const [title, tip] = l.slice(1).split('|').map(s => s.trim()); groups.push({ id: groups.length + 1, title, tip, pairs: [] }); continue }
  const pair = l.split('|').map(x => { const [en, vi] = x.split(':'); return { en, vi, ipa: ipaOf(en) } })
  if (pair.length !== 2 || pair.some(p => !p.ipa || !p.vi) || pair[0].ipa === pair[1].ipa) { console.log('Cặp từ lỗi:', l, pair.map(p => p.ipa)); process.exit(1) }
  groups.at(-1).pairs.push(pair)
}
fs.writeFileSync(root + '/content/pairs.json', JSON.stringify(groups))
console.log(`${groups.length} nhóm, ${groups.flatMap(g => g.pairs).length} cặp từ`)
