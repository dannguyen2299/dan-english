export const $ = (s, r = document) => r.querySelector(s)
export const $$ = (s, r = document) => [...r.querySelectorAll(s)]
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
export const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]] } return a }
export const wait = ms => new Promise(r => setTimeout(r, ms))
export const letters = s => s.toLowerCase().replace(/[^a-z0-9]/g, '')

export async function api(path, body) {
  let r
  try { r = await fetch('/api/' + path, body instanceof Blob ? { method: 'POST', headers: { 'content-type': body.type }, body } : body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }
  catch { throw new Error('Mất kết nối với máy chủ. Kiểm tra máy đang chạy web và Wi-Fi.') }
  const j = await r.json()
  if (!r.ok) throw new Error(j.error || 'Có lỗi xảy ra')
  return j
}
let toastT
export function toast(m, ms = 3500) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms) }
export const IME_MSG = 'Bộ gõ tiếng Việt đang bật. Hãy chuyển sang tiếng Anh để gõ từ.'

// ---- Âm thanh: dùng chung một thẻ audio để iPhone không chặn sau lần chạm đầu tiên
const player = new Audio()
let finish = null
const url = t => '/api/tts?t=' + encodeURIComponent(t)
/** Đọc một từ hoặc câu. Promise xong khi đọc hết, hoặc khi bị câu khác chen vào. */
export function say(text) {
  finish?.()
  return new Promise(res => {
    const done = () => { if (finish !== done) return; finish = null; clearTimeout(t); player.onended = player.onerror = null; music.duck(false); res() }
    const t = setTimeout(done, 9000)
    finish = done; music.duck(true)
    const fallback = () => {
      if (finish !== done) return
      if (!window.speechSynthesis) return done()
      const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = .9; u.onend = u.onerror = done
      speechSynthesis.cancel(); speechSynthesis.speak(u)
    }
    player.onended = done; player.onerror = fallback
    player.src = url(text)
    player.play().catch(e => { if (e.name === 'NotAllowedError') done() })
  })
}
export const hush = () => { player.pause(); window.speechSynthesis?.cancel(); finish?.() }
export const preload = text => { if (text) fetch(url(text)).catch(() => {}) }
let ac
export const audioCtx = () => ctx()
const ctx = () => { ac ??= new AudioContext(); if (ac.state === 'suspended') ac.resume(); return ac }

// ---- Nhạc nền: chỉnh âm lượng qua GainNode vì iPhone không cho đổi volume của thẻ audio
const LOUD = { menu: .16 }, GAME = .3, SOFT = { menu: .04 }, GSOFT = .07
export const music = {
  on: (() => { try { return localStorage.getItem('music') !== '0' } catch { return true } })(),
  gain: null, src: null, job: 0, talking: false,
  mode: null,
  vol() { return this.talking ? SOFT[this.mode] ?? GSOFT : LOUD[this.mode] ?? GAME },
  level(v, t = .25) { if (this.gain) this.gain.gain.setTargetAtTime(v, ac.currentTime, t / 3) },
  /** Máy đang đọc từ thì nhạc nhỏ lại cho dễ nghe. */
  duck(b) { this.talking = b; this.level(this.vol(), b ? .08 : .5) },
  async play(mode) {
    if (this.mode === mode) return // đang phát rồi, chuyển trang không phát lại từ đầu
    this.stop(); if (!this.on) return
    this.mode = mode
    const job = ++this.job; this.held = false
    try {
      const c = ctx(), list = (await api('music'))[mode]; if (!list?.length) return
      const r = await fetch(list[Math.random() * list.length | 0]); if (!r.ok) return
      const buffer = await c.decodeAudioData(await r.arrayBuffer()); if (job !== this.job) return // đã thoát hoặc tạm dừng
      this.gain = c.createGain(); this.gain.gain.value = 0; this.gain.connect(c.destination)
      this.src = c.createBufferSource(); this.src.buffer = buffer; this.src.loop = true; this.src.connect(this.gain); this.src.start()
      if (this.held) this.src.playbackRate.value = 0
      this.level(this.vol(), 1)
    } catch (e) { if (job === this.job) this.mode = null; console.warn('Không phát được nhạc nền', e) }
  },
  pause(b) { this.held = b; if (this.src) this.src.playbackRate.value = b ? 0 : 1 },
  stop() { this.job++; this.src?.stop(); this.gain?.disconnect(); this.src = this.gain = this.mode = null },
  toggle(mode) { this.on = !this.on; try { localStorage.setItem('music', this.on ? '1' : '0') } catch {} this.on ? this.play(mode) : this.stop() },
  /** Nút bật/tắt, dùng cho mọi trang ngoài game. */
  button(b) {
    const draw = () => { b.textContent = 'Nhạc: ' + (this.on ? 'bật' : 'tắt'); b.setAttribute('aria-pressed', this.on) }
    b.onclick = e => { e.stopPropagation(); this.toggle('menu'); draw() }; draw()
  },
}
// Trình duyệt chỉ cho phát tiếng sau lần chạm hoặc bấm phím đầu tiên
for (const ev of ['click', 'touchend', 'keydown']) addEventListener(ev, () => { if (music.on && ac?.state === 'suspended' && !document.hidden) ac.resume() }, true)
document.addEventListener('visibilitychange', () => { if (ac) document.hidden ? ac.suspend() : ac.resume() })
export function blip(freq = 660, dur = .06, type = 'triangle', vol = .06) {
  try {
    ctx()
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime
    o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * 1.4, t + dur)
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur)
  } catch {}
}
