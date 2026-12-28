// Chỉ chạy một lần: tải font về máy từ CSS của Google Fonts (cả hai font đều theo giấy phép OFL).
import fs from 'node:fs'
const d = import.meta.dirname + '/../public/fonts/'; let css = fs.readFileSync(d + 'g.css', 'utf8')
const blocks = [...css.matchAll(/\/\* (\S+) \*\/\s*(@font-face \{[^}]+\})/g)].filter(m => ['vietnamese', 'latin', 'latin-ext'].includes(m[1]))
const out = await Promise.all(blocks.map(async ([, sub, b]) => {
  const fam = /family: '([^']+)'/.exec(b)[1].replaceAll(' ', ''), w = /weight: (\d+)/.exec(b)[1], url = /url\(([^)]+)\)/.exec(b)[1], n = `${fam}-${w}-${sub}.woff2`
  fs.writeFileSync(d + n, Buffer.from(await (await fetch(url)).arrayBuffer())); return b.replace(url, '/fonts/' + n)
}))
fs.writeFileSync(d + 'fonts.css', out.join('\n')); fs.unlinkSync(d + 'g.css'); console.log(out.length, 'font')
