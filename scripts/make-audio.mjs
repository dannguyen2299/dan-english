// Tạo sẵn toàn bộ audio cho từ và câu ví dụ, để lúc học bấm là nghe ngay.
import fs from 'node:fs'
import { audioFile, speak, stopTts } from '../server/tts.mjs'
// Chạy song song: node scripts/make-audio.mjs 0/3 & node scripts/make-audio.mjs 1/3 & ...
const [part, of] = (process.argv[2] || '0/1').split('/').map(Number)
const units = JSON.parse(fs.readFileSync(import.meta.dirname + '/../content/vocab.json', 'utf8'))
const pairs = JSON.parse(fs.readFileSync(import.meta.dirname + '/../content/pairs.json', 'utf8'))
const texts = [...new Set([...units.flatMap(u => u.words.flatMap(w => [w.en, w.ex, ...w.more.map(m => m[0])])), ...pairs.flatMap(g => g.pairs.flat().map(p => p.en))])].filter((t, i) => i % of === part && !fs.existsSync(audioFile(t)))
let n = 0, bad = 0
await Promise.all(texts.map(async t => { if (!await speak(t)) bad++; if (++n % 100 === 0) console.log(`${n}/${texts.length}`) }))
stopTts()
console.log(`Xong ${n - bad} file, ${bad} lỗi`)
process.exitCode = bad ? 1 : 0
