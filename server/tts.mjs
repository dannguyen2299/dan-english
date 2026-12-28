import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createInterface } from 'node:readline'
import fs from 'node:fs'
import path from 'node:path'
const root = path.resolve(import.meta.dirname, '..')
const VOICE = 'en_US-hfc_female-medium'
const dir = path.join(root, 'data/audio')
fs.mkdirSync(dir, { recursive: true })

// Từ đứng một mình mà giọng máy chọn nhầm cách đọc. Phần trong [[ ]] là âm vị đưa thẳng cho Piper.
const SAY = { live: '[[ lˈɪv ]]', use: '[[ jˈuːz ]]', close: '[[ klˈoʊz ]]', increase: '[[ ɪŋkɹˈiːs ]]' }
const spoken = t => SAY[t.toLowerCase()] ?? t
export const audioFile = text => path.join(dir, createHash('sha1').update(VOICE + '|' + spoken(text)).digest('hex') + '.mp3')

let proc = null, seq = 0
const waiting = new Map()     // id -> resolve
const inflight = new Map()    // file -> promise
function start() {
  const py = path.join(root, 'data/venv/bin/python'), model = path.join(root, `data/voice/${VOICE}.onnx`)
  if (!fs.existsSync(py) || !fs.existsSync(model)) return null
  const p = spawn(py, [path.join(root, 'server/tts.py'), model], { stdio: ['pipe', 'pipe', 'inherit'] })
  const end = () => { if (proc !== p) return; proc = null; for (const r of waiting.values()) r(false); waiting.clear() }
  p.on('exit', end); p.on('error', end); p.stdin.on('error', () => {})
  createInterface({ input: p.stdout }).on('line', l => { const { id, ok } = JSON.parse(l); waiting.get(id)?.(ok); waiting.delete(id) })
  return p
}
/** Trả về đường dẫn mp3, hoặc null nếu máy chưa cài giọng đọc. */
export async function speak(text) {
  const out = audioFile(text)
  if (fs.existsSync(out)) return out
  if (!inflight.has(out)) {
    proc ??= start()
    if (!proc) return null
    const id = ++seq
    inflight.set(out, new Promise(res => { waiting.set(id, res); proc.stdin.write(JSON.stringify({ id, text: spoken(text), out }) + '\n') })
      .finally(() => inflight.delete(out)))
  }
  return (await inflight.get(out)) ? out : null
}
export const stopTts = () => proc?.stdin.end()
