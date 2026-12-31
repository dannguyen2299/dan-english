import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const root = path.resolve(import.meta.dirname, '..')
const PY = path.join(root, 'data/venv/bin/python'), MODEL = path.join(root, 'data/whisper/small.en')
const IDLE = 10 * 60e3 // model chiếm khoảng 1GB RAM nên tắt khi không ai luyện đọc

let proc = null, seq = 0, idle = null
const waiting = new Map() // id -> resolve
export const canListen = () => fs.existsSync(PY) && fs.existsSync(path.join(MODEL, 'model.bin'))
function start() {
  const p = spawn(PY, [path.join(root, 'server/stt.py'), MODEL], { stdio: ['pipe', 'pipe', 'inherit'] })
  const end = () => { if (proc !== p) return; proc = null; for (const r of waiting.values()) r(null); waiting.clear() }
  p.on('exit', end); p.on('error', end); p.stdin.on('error', () => {})
  createInterface({ input: p.stdout }).on('line', l => { const m = JSON.parse(l); waiting.get(m.id)?.(m.ok ? m.text : null); waiting.delete(m.id) })
  return p
}
export const stopStt = () => { clearTimeout(idle); const p = proc; proc = null; p?.stdin.end() }
/** Nạp sẵn model để câu đầu tiên không phải chờ. */
export function warmStt() {
  if (!canListen()) return
  proc ??= start(); clearTimeout(idle)
  idle = setTimeout(() => waiting.size ? warmStt() : stopStt(), IDLE); idle.unref()
}
/** Chép lời đoạn ghi âm. Trả về chuỗi (rỗng nếu không có tiếng nói), hoặc null nếu lỗi. Bản ghi bị xóa ngay sau đó. */
export async function listen(audio) {
  warmStt(); if (!proc) return null
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vo-tu-vung-doc-')), file = path.join(dir, 'a')
  try {
    fs.writeFileSync(file, audio); const id = ++seq
    return await new Promise(res => { waiting.set(id, res); proc.stdin.write(JSON.stringify({ id, file }) + '\n') })
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}
