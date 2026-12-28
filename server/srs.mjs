// Lặp lại ngắt quãng kiểu Leitner. Hộp càng cao, càng lâu mới phải ôn lại.
export const INTERVALS = [0, 1, 2, 4, 8, 16, 35] // ngày
export const MAX_BOX = INTERVALS.length - 1
const startOfDay = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime() }
const addDays = (t, n) => { const d = new Date(startOfDay(t)); d.setDate(d.getDate() + n); return d.getTime() }

/**
 * kind: 'seen'   mới xem hoặc chép lại chữ đang hiện → chỉ ghi nhận là đã gặp
 *       'recall' tự nhớ ra → đúng thì lên hộp, sai thì tụt
 */
export function next(prev, { kind, correct }, now = Date.now()) {
  const p = prev ?? { box: 0, due: startOfDay(now), right: 0, wrong: 0 }
  if (kind === 'seen') return p
  if (!correct) return { ...p, box: Math.max(0, p.box - 2), due: startOfDay(now), wrong: p.wrong + 1 }
  // Đúng nhiều lần trong cùng một ngày không được cộng dồn hộp.
  if (p.due > now) return { ...p, right: p.right + 1 }
  const box = Math.min(MAX_BOX, p.box + 1)
  return { ...p, box, due: addDays(now, INTERVALS[box]), right: p.right + 1 }
}
export const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
/** days: các khóa ngày có học. Hôm nay chưa học thì chuỗi vẫn giữ tính từ hôm qua. */
export function streak(days, now = Date.now()) {
  const set = new Set(days); let t = startOfDay(now), n = 0
  if (!set.has(dayKey(t))) t = addDays(t, -1)
  while (set.has(dayKey(t))) { n++; t = addDays(t, -1) }
  return n
}
