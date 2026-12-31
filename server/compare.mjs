import { ipaOf } from '../content/ipa.mjs'
const SHORT = new Map(Object.entries({ "won't": 'will not', "can't": 'can not', cannot: 'can not', "let's": 'let us', ok: 'okay',
  ...'zero one two three four five six seven eight nine ten eleven twelve'.split(' ') }))
/** Đưa về cùng một dạng để "don't" khớp "do not", "2" khớp "two". */
function parts(w) {
  w = w.toLowerCase().replace(/[’‘]/g, "'").replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '')
  if (!w) return []
  return (SHORT.get(w) ?? w.replace(/n't$/, ' not').replace(/'m$/, ' am').replace(/'re$/, ' are').replace(/'ll$/, ' will').replace(/'ve$/, ' have')
    .replace(/^(he|she|it|that|what|where|who|there|here|how)'s$/, '$1 is')).split(' ')
}
const split = s => s.replace(/[-–—]/g, ' ').split(/\s+/).flatMap((w, i) => parts(w).map(p => ({ p, i })))
/** Từ đồng âm (two/too) tính là đúng vì tai không phân biệt được. */
const same = (a, b) => a === b || (ipaOf(a) !== '' && ipaOf(a) === ipaOf(b))

/** So câu mẫu với lời máy nghe được. words: từng từ của câu mẫu kèm ok; extra: từ đọc thừa hoặc nghe thành từ khác. */
export function compare(target, heard) {
  const shown = target.replace(/[-–—]/g, ' ').split(/\s+/).filter(Boolean), a = split(shown.join(' ')), b = split(heard)
  const cost = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(Infinity)), from = cost.map(r => r.map(() => null))
  cost[0][0] = 0
  const step = (i, j, di, dj, c, ok) => { if (i + di <= a.length && j + dj <= b.length && cost[i][j] + c < cost[i + di][j + dj]) { cost[i + di][j + dj] = cost[i][j] + c; from[i + di][j + dj] = [di, dj, ok] } }
  for (let i = 0; i <= a.length; i++) for (let j = 0; j <= b.length; j++) {
    if (i < a.length && j < b.length) { const ok = same(a[i].p, b[j].p); step(i, j, 1, 1, ok ? 0 : 1.5, ok) }
    if (i + 1 < a.length && j < b.length && a[i].p + a[i + 1].p === b[j].p) step(i, j, 2, 1, 0, true) // "ice cream" nghe thành "icecream"
    if (i < a.length && j + 1 < b.length && a[i].p === b[j].p + b[j + 1].p) step(i, j, 1, 2, 0, true)
    step(i, j, 1, 0, 1, false); step(i, j, 0, 1, 1, false)
  }
  const bad = new Set(), extra = []
  for (let i = a.length, j = b.length; i || j;) {
    const [di, dj, ok] = from[i][j]
    if (!ok) { for (let k = i - di; k < i; k++) bad.add(a[k].i); for (let k = j - dj; k < j; k++) extra.unshift(b[k].p) }
    i -= di; j -= dj
  }
  const words = shown.map((w, i) => ({ w, ok: !bad.has(i) }))
  return { words, extra, ok: !bad.size && !extra.length }
}
