import { $, esc, shuffle, letters, say, hush, preload, toast, blip, music, IME_MSG } from './core.js'
export const GAMES = {
  shark: { name: 'Bắn cá mập', desc: 'Nhìn chữ trên cá, gõ thật nhanh', kind: 'copy', help: 'Gõ đủ từ để đẩy lùi cá mập' },
  meteor: { name: 'Chặn thiên thạch', desc: 'Nhìn nghĩa tiếng Việt, gõ từ tiếng Anh', kind: 'recall', help: 'Nhìn nghĩa, gõ từ tiếng Anh trước khi chạm đất' },
  honey: { name: 'Hứng giọt mật', desc: 'Nghe máy đọc, gõ từ trước khi giọt rơi', kind: 'recall', help: 'Nghe rồi gõ từ trước khi giọt mật chạm đất' },
}
export const LEVELS = { easy: ['Dễ', 18, 3], normal: ['Vừa', 13, 4], hard: ['Khó', 9, 5] } // giây để đi hết màn, số con cùng lúc

export function game(root, { mode, words, level, title, best, answer, onExit, onEnd }) {
  const G = GAMES[mode], [levelName, baseTime, maxAlive] = LEVELS[level], cap = mode === 'honey' ? 1 : maxAlive
  root.innerHTML = `<section class="game ${mode}"><canvas></canvas>
    <input class="cap" aria-label="Gõ từ tiếng Anh" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false">
    <div class="hud"><span class="ttl">${esc(title)}</span><span class="hearts" aria-label="Mạng còn lại"></span><span><b id="wpm">0</b> từ/phút</span><span><b id="score">0</b> điểm</span><span class="lv">${levelName}</span><button id="music" aria-pressed="${music.on}">Nhạc: ${music.on ? 'bật' : 'tắt'}</button><button id="pause">Tạm dừng</button></div>
    <p class="help">${G.help}. <kbd>↑</kbd> nghe lại, <kbd>Esc</kbd> tạm dừng</p>
    <div class="over" hidden></div></section>`
  const el = $('.game'), cv = $('canvas', el), ctx = cv.getContext('2d'), input = $('.cap', el), over = $('.over', el)
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  music.stop() // tắt nhạc trang chính, nhạc của màn chơi bắt đầu khi bấm Bắt đầu
  let W = 0, H = 0, raf = 0, last = 0, clock = 0, playing = false, ended = false
  let hearts = 3, score = 0, typed = 0, spawnIn = .3, speed = 1, target = null, lastWord = null, shake = 0
  const queue = shuffle(words), retried = new Set(), missed = new Map(), total = queue.length
  let foes = [], shots = [], bits = [], pops = [], cleared = 0
  const imgs = new Map()
  const pic = w => { if (!w.img) return null; let i = imgs.get(w.img); if (!i) { i = new Image(); i.src = w.img; imgs.set(w.img, i) } return i.complete && i.naturalWidth ? i : null }
  words.forEach(pic)
  const size = () => {
    const v = window.visualViewport; W = innerWidth; H = Math.round(v?.height ?? innerHeight)
    el.style.height = H + 'px'; el.style.top = (v?.offsetTop ?? 0) + 'px'
    const d = Math.min(devicePixelRatio || 1, 2); cv.width = W * d; cv.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0)
  }
  size(); addEventListener('resize', size); visualViewport?.addEventListener('resize', size)
  const small = () => W < 640
  const ship = () => mode === 'shark' ? { x: small() ? 48 : 80, y: H * .52 } : { x: W / 2, y: H - (small() ? 34 : 84) }
  const floor = () => H - (small() ? 64 : 130)
  const hud = () => {
    $('.hearts', el).innerHTML = [0, 1, 2].map(i => `<svg viewBox="0 0 24 24" class="${i < hearts ? '' : 'off'}"><path d="M12 21S3 14.6 3 8.6A4.8 4.8 0 0112 6a4.8 4.8 0 019 2.6C21 14.6 12 21 12 21z"/></svg>`).join('')
    $('#score').textContent = score; $('#wpm').textContent = wpm()
  }
  const wpm = () => clock > 3 ? Math.round(typed / 5 / (clock / 60)) : 0

  function spawn() {
    const heads = new Set(foes.filter(f => !f.dead).map(f => f.key[0]))
    let i = queue.findIndex(w => !heads.has(letters(w.en)[0])); if (i < 0) return false
    const w = queue.splice(i, 1)[0], f = { w, key: letters(w.en), n: 0, dead: 0, hit: 0, wob: Math.random() * 6 }
    if (mode === 'shark') {
      const rows = small() ? 4 : 5, used = foes.filter(f => !f.dead).map(f => f.row), free = [...Array(rows).keys()].filter(r => !used.includes(r))
      f.row = free[Math.random() * free.length | 0] ?? 0; f.x = W + 90; f.y = 0
    } else {
      const lanes = small() ? 2 : 4, used = foes.filter(f => !f.dead).map(f => f.row), free = [...Array(lanes).keys()].filter(r => !used.includes(r))
      f.lanes = lanes; f.row = mode === 'honey' ? -1 : free[Math.random() * free.length | 0] ?? 0; f.y = 40; f.x = 0
    }
    foes.push(f); preload(w.en); if (mode === 'honey') { lastWord = w; say(w.en) }
    return true
  }
  const place = f => { // vị trí theo hàng hoặc làn, tính lại mỗi khung để xoay màn hình không bị lệch
    if (mode === 'shark') { const rows = small() ? 4 : 5, a = 88, b = H - (small() ? 90 : 130); f.y = a + (b - a) * (f.row + .4) / rows + (still ? 0 : Math.sin(clock * 1.6 + f.wob) * 5) }
    else f.x = f.row < 0 ? W / 2 + (still ? 0 : Math.sin(clock + f.wob) * 12) : W * (f.row + .5) / f.lanes
  }

  function feed(ch) {
    if (!playing) return
    if (!target || target.dead) target = foes.filter(f => !f.dead && f.key[0] === ch).sort((a, b) => mode === 'shark' ? a.x - b.x : b.y - a.y)[0] ?? null
    if (!target) return miss()
    if (target.key[target.n] !== ch) { target.hit = -.25; return miss() }
    target.n++; typed++; target.hit = .18
    const s = ship(); shots.push({ x: s.x, y: s.y, f: target, t: 0 }); blip(500 + target.n * 45)
    if (target.n === target.key.length) kill(target)
    hud()
  }
  const miss = () => { shake = .12; blip(160, .08, 'square', .03) }
  function kill(f) {
    f.dead = .001; target = null; cleared++; score += 5 + f.key.length; speed = Math.min(1.8, speed * 1.02); lastWord = f.w
    // Gõ đúng: máy đọc từ, hiện nghĩa, rồi con kế tiếp bơi ra
    say(f.w.en); blip(900, .18); answer(f.w, G.kind, !retried.has(f.w.id) || G.kind === 'recall')
    pops.push({ w: f.w, x: f.x, y: f.y, t: 0, ok: true })
    for (let i = 0; i < 14; i++) { const a = Math.random() * 6.28, v = 40 + Math.random() * 130; bits.push({ x: f.x, y: f.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, r: 2 + Math.random() * 5 }) }
    spawnIn = Math.min(spawnIn, .7)
  }
  function lose(f) {
    foes = foes.filter(x => x !== f); if (target === f) target = null
    hearts--; shake = .35; missed.set(f.w.id, f.w); lastWord = f.w; say(f.w.en); blip(120, .3, 'sawtooth', .05)
    if (G.kind === 'recall') answer(f.w, 'recall', false)
    pops.push({ w: f.w, x: mode === 'shark' ? Math.max(f.x, 130) : f.x, y: Math.min(f.y, floor() - 60), t: 0, ok: false })
    if (!retried.has(f.w.id)) { retried.add(f.w.id); queue.push(f.w) }
    hud()
  }

  // ---- Vẽ
  const FONT = '"Be Vietnam Pro",sans-serif'
  const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r) }
  function backdrop() {
    const g = ctx.createLinearGradient(0, 0, 0, H), c = { shark: ['#0d7f95', '#0a4f78', '#07284f'], meteor: ['#120f2e', '#2a1d4f', '#6d3454'], honey: ['#8fd0ea', '#cbe9ea', '#f7e9bd'] }[mode]
    c.forEach((x, i) => g.addColorStop(i / 2, x)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
    const t = still ? 0 : clock
    if (mode === 'shark') {
      for (let i = 0; i < 5; i++) { const x = W * (.1 + i * .22) + Math.sin(t * .25 + i) * 30; ctx.fillStyle = `rgba(170,240,240,${.05 + .025 * Math.sin(t * .6 + i * 2)})`; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 60, 0); ctx.lineTo(x - 120, H); ctx.lineTo(x - 300, H); ctx.fill() }
      ctx.fillStyle = '#0b3a5c'; ctx.beginPath(); ctx.moveTo(0, H); for (let x = 0; x <= W + 20; x += 20) ctx.lineTo(x, H - 34 - Math.sin(x * .008) * 14); ctx.lineTo(W, H); ctx.fill()
      for (let i = 0; i < W / 70; i++) { const x = i * 70 + (i * 37 % 40), h = 30 + (i * 53 % 46); ctx.strokeStyle = i % 3 ? '#1c7a72' : '#b4527c'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, H - 18); ctx.quadraticCurveTo(x + 10, H - 18 - h / 2, x + Math.sin(t + i) * 9, H - 18 - h); ctx.stroke() }
      ctx.fillStyle = 'rgba(210,245,250,.28)'; for (let i = 0; i < 22; i++) { const y = H - ((t * (14 + i % 5 * 6) + i * 97) % H); ctx.beginPath(); ctx.arc((i * 173) % W + Math.sin(t + i) * 6, y, 1.5 + i % 4, 0, 7); ctx.fill() }
    } else if (mode === 'meteor') {
      ctx.fillStyle = '#fff'; for (let i = 0; i < 90; i++) { ctx.globalAlpha = .3 + .5 * Math.abs(Math.sin(t * .7 + i)); ctx.fillRect((i * 197) % W, (i * 131) % (H * .8), i % 7 ? 1.5 : 2.6, i % 7 ? 1.5 : 2.6) } ctx.globalAlpha = 1
      ctx.fillStyle = '#1b1230'; for (let i = 0, x = 0; x < W; i++) { const w = 34 + (i * 29 % 40), h = 26 + (i * 47 % 52); ctx.fillStyle = '#1b1230'; ctx.fillRect(x, H - h, w - 3, h); ctx.fillStyle = '#ffc861'; for (let k = 0; k < 3; k++) if ((i + k) % 2) ctx.fillRect(x + 7 + k * 9, H - h + 9, 4, 5); x += w }
    } else {
      ctx.fillStyle = 'rgba(255,255,255,.75)'; for (let i = 0; i < 4; i++) { const x = (i * 380 + t * 9) % (W + 260) - 130, y = 110 + i * 57 % 150; for (const [a, b, r] of [[0, 0, 26], [28, -10, 32], [60, 0, 24]]) { ctx.beginPath(); ctx.arc(x + a, y + b, r, 0, 7); ctx.fill() } }
      ctx.fillStyle = '#79b46a'; ctx.beginPath(); ctx.moveTo(0, H); for (let x = 0; x <= W + 20; x += 20) ctx.lineTo(x, H - 48 - Math.sin(x * .006 + 1) * 16); ctx.lineTo(W, H); ctx.fill()
      for (let i = 0; i < W / 64; i++) { const x = i * 64 + 20, y = H - 34 + (i * 31 % 18); ctx.fillStyle = i % 2 ? '#fff' : '#f59db8'; for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.arc(x + Math.cos(k * 1.257) * 6, y + Math.sin(k * 1.257) * 6, 4.4, 0, 7); ctx.fill() } ctx.fillStyle = '#f0a81e'; ctx.beginPath(); ctx.arc(x, y, 3.8, 0, 7); ctx.fill() }
    }
  }
  function player() {
    const { x, y } = ship(); ctx.save(); ctx.translate(x, y + (still ? 0 : Math.sin(clock * 2) * 4)); if (small()) ctx.scale(.7, .7)
    if (mode === 'shark') { // tàu ngầm
      ctx.fillStyle = '#f2b632'; ctx.beginPath(); ctx.ellipse(0, 0, 46, 25, 0, 0, 7); ctx.fill(); ctx.fillRect(-14, -40, 24, 20); ctx.fillStyle = '#d6921c'; ctx.fillRect(-4, -52, 5, 14); ctx.fillRect(-4, -54, 16, 5)
      ctx.beginPath(); ctx.moveTo(-42, 0); ctx.lineTo(-62, -17); ctx.lineTo(-62, 17); ctx.fill()
      ctx.beginPath(); ctx.ellipse(0, 12, 38, 11, 0, 0, 3.14); ctx.fill()
      for (const a of [-16, 8]) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(a, -3, 9, 0, 7); ctx.fill(); ctx.fillStyle = '#1d6f93'; ctx.beginPath(); ctx.arc(a, -3, 6, 0, 7); ctx.fill() }
      ctx.fillStyle = '#7f8ea0'; ctx.fillRect(38, -5, 20, 10)
    } else if (mode === 'meteor') { // pháo
      const f = target, a = f ? Math.atan2(f.y - y, f.x - x) + Math.PI / 2 : 0
      ctx.save(); ctx.rotate(a); ctx.fillStyle = '#9fb3d1'; ctx.fillRect(-7, -48, 14, 42); ctx.fillStyle = '#ff7a59'; ctx.fillRect(-9, -52, 18, 8); ctx.restore()
      ctx.fillStyle = '#5a6fa0'; ctx.beginPath(); ctx.arc(0, 8, 28, Math.PI, 0); ctx.fill(); ctx.fillRect(-36, 8, 72, 14)
    } else { // hũ mật
      ctx.fillStyle = '#e39a17'; rr(-30, -20, 60, 50, 14); ctx.fill(); ctx.fillStyle = '#fff3cf'; rr(-20, -4, 40, 20, 4); ctx.fill(); ctx.fillStyle = '#8a5a12'; rr(-34, -30, 68, 13, 5); ctx.fill()
    }
    ctx.restore()
  }
  function shark(f) {
    ctx.save(); ctx.translate(f.x, f.y); const k = small() ? .72 : 1; ctx.scale(k, k)
    if (f.dead) { ctx.globalAlpha = Math.max(0, 1 - f.dead / .7); ctx.scale(-1, 1); ctx.translate(-f.dead * 160, 0) }
    const tail = still ? 0 : Math.sin(clock * 7 + f.wob) * 7
    ctx.fillStyle = '#7fb3c4'; ctx.beginPath(); ctx.moveTo(44, 0); ctx.lineTo(80, -26 + tail); ctx.lineTo(68, 0 + tail * .5); ctx.lineTo(80, 24 + tail); ctx.closePath(); ctx.fill()
    ctx.beginPath(); ctx.moveTo(-6, -18); ctx.quadraticCurveTo(10, -44, 22, -45); ctx.quadraticCurveTo(18, -28, 26, -14); ctx.fill()
    ctx.fillStyle = f.hit > 0 ? '#d9f4fa' : '#93c6d5'; ctx.beginPath(); ctx.moveTo(-62, 2); ctx.quadraticCurveTo(-30, -27, 10, -22); ctx.quadraticCurveTo(40, -16, 54, 0); ctx.quadraticCurveTo(30, 22, -10, 23); ctx.quadraticCurveTo(-46, 21, -62, 2); ctx.fill()
    ctx.fillStyle = '#eaf6f8'; ctx.beginPath(); ctx.moveTo(-56, 7); ctx.quadraticCurveTo(-10, 14, 42, 6); ctx.quadraticCurveTo(20, 22, -10, 23); ctx.quadraticCurveTo(-42, 21, -56, 7); ctx.fill()
    ctx.fillStyle = '#6fa4b6'; ctx.beginPath(); ctx.moveTo(-4, 10); ctx.lineTo(14, 36); ctx.lineTo(18, 10); ctx.fill()
    ctx.strokeStyle = '#6399ab'; ctx.lineWidth = 2; for (const a of [-14, -8, -2]) { ctx.beginPath(); ctx.arc(a - 8, 0, 9, -.8, .8); ctx.stroke() }
    ctx.fillStyle = '#12303f'; ctx.beginPath(); ctx.arc(-38, -6, 4, 0, 7); ctx.fill(); ctx.strokeStyle = '#12303f'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(-46, -14); ctx.lineTo(-32, -11); ctx.stroke()
    ctx.fillStyle = '#fff'; for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-52 + i * 6, 7 + i * .8); ctx.lineTo(-49 + i * 6, 13 + i * .8); ctx.lineTo(-46 + i * 6, 8 + i * .8); ctx.fill() }
    ctx.restore()
  }
  function rock(f) {
    ctx.save(); ctx.translate(f.x, f.y); if (f.dead) { ctx.globalAlpha = Math.max(0, 1 - f.dead / .35); ctx.scale(1 + f.dead * 2, 1 + f.dead * 2) }
    const g = ctx.createLinearGradient(0, 0, 0, -100); g.addColorStop(0, 'rgba(255,150,60,.75)'); g.addColorStop(1, 'rgba(255,90,60,0)'); ctx.fillStyle = g
    ctx.beginPath(); ctx.moveTo(-26, 0); ctx.quadraticCurveTo(0, -150, 26, 0); ctx.fill()
    ctx.fillStyle = f.hit > 0 ? '#e2b79a' : '#9a7266'; ctx.beginPath(); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283, r = 27 + (i * 7 % 6); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) } ctx.closePath(); ctx.fill()
    const i = pic(f.w); if (i) ctx.drawImage(i, -17, -17, 34, 34); ctx.restore()
  }
  function drop(f) {
    ctx.save(); ctx.translate(f.x, f.y); if (f.dead) { ctx.globalAlpha = Math.max(0, 1 - f.dead / .35); ctx.scale(1 + f.dead, 1 - f.dead) }
    ctx.fillStyle = f.hit > 0 ? '#ffd35c' : '#efa51d'; ctx.beginPath(); ctx.moveTo(0, -58); ctx.bezierCurveTo(12, -26, 38, -10, 38, 14); ctx.arc(0, 14, 38, 0, Math.PI); ctx.bezierCurveTo(-38, -10, -12, -26, 0, -58); ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(-16, 8, 6, 12, .4, 0, 7); ctx.fill()
    ctx.strokeStyle = '#6b420a'; ctx.fillStyle = '#6b420a'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-8, 10); ctx.lineTo(-2, 10); ctx.lineTo(6, 3); ctx.lineTo(6, 25); ctx.lineTo(-2, 18); ctx.lineTo(-8, 18); ctx.fill(); ctx.beginPath(); ctx.arc(8, 14, 9, -.8, .8); ctx.stroke(); ctx.restore()
  }
  /** Nhãn dưới vật thể. Bắn cá: hiện chữ. Hai màn kia: chỉ hiện chữ đã gõ và số ô còn lại. */
  function label(f) {
    if (f.dead) return
    const show = mode === 'shark', chars = [...f.w.en], fs = small() ? 19 : 25, y0 = f.y + (mode === 'shark' ? (small() ? 40 : 54) : mode === 'meteor' ? 56 : 80)
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    let y = y0
    if (mode === 'meteor') {
      const max = W / f.lanes - 14, vi = f.w.vi + (f.w.amb ? ` (${f.w.en[0]}…)` : ''); let s = small() ? 15 : 18; do ctx.font = `600 ${s--}px ${FONT}`; while (ctx.measureText(vi).width > max - 20 && s > 11)
      const w = Math.min(max, ctx.measureText(vi).width + 22); ctx.fillStyle = 'rgba(12,8,30,.72)'; rr(f.x - w / 2, y - 15, w, 30, 8); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillText(vi, f.x, y + 1, max - 12); y += 34
    }
    const step = Math.min(fs * .84, (mode === 'meteor' ? W / f.lanes - 20 : W * .8) / chars.length), w = step * chars.length + 18
    let x = f.x; if (mode === 'shark') x = Math.min(Math.max(f.x, w / 2 + 6), Math.max(W - w / 2 - 6, f.x > W ? f.x : 0))
    ctx.fillStyle = f === target ? 'rgba(4,16,38,.85)' : 'rgba(4,16,38,.62)'; rr(x - w / 2, y - fs * .72, w, fs * 1.44, 8); ctx.fill()
    if (f === target) { ctx.strokeStyle = f.hit < 0 ? '#ff6b6b' : '#ffd35c'; ctx.lineWidth = 2; ctx.stroke() }
    ctx.font = `700 ${Math.min(fs, step * 1.25)}px ${FONT}`; let n = 0
    chars.forEach((c, i) => {
      const L = /[a-z0-9]/i.test(c), idx = L ? n++ : -1, cx = x - w / 2 + 9 + step * (i + .5), got = L && idx < f.n
      if (got) { ctx.fillStyle = '#ffd35c'; ctx.fillText(c, cx, y + 1) }
      else if (!L || show) { ctx.fillStyle = '#fff'; ctx.fillText(c, cx, y + 1) }
      if (L && (!show && !got || f === target && idx === f.n)) { ctx.fillStyle = f === target && idx === f.n ? '#ffd35c' : 'rgba(255,255,255,.65)'; ctx.fillRect(cx - step * .32, y + fs * .5, step * .64, 2.5) }
    })
  }
  function pop(p) {
    const a = p.t < .12 ? p.t / .12 : Math.min(1, (2 - p.t) / .4), i = pic(p.w); ctx.globalAlpha = Math.max(0, a)
    ctx.font = `700 21px ${FONT}`; const w1 = ctx.measureText(p.w.en).width; ctx.font = `600 15px ${FONT}`
    const w = Math.min(W - 16, Math.max(w1, ctx.measureText(p.w.vi).width) + (i ? 74 : 32)), x = Math.min(Math.max(p.x - w / 2, 8), W - w - 8), y = Math.max(70, p.y - 34 - (still ? 0 : p.t * 14))
    ctx.fillStyle = '#fbfcfe'; rr(x, y, w, 60, 10); ctx.fill(); if (i) ctx.drawImage(i, x + 12, y + 11, 38, 38)
    const tx = x + (i ? 60 : 16); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = p.ok ? '#1f7a4d' : '#c02a35'; ctx.font = `700 21px ${FONT}`; ctx.fillText(p.w.en, tx, y + 22); ctx.fillStyle = '#2a2d55'; ctx.font = `600 15px ${FONT}`; ctx.fillText(p.w.vi, tx, y + 44, w - (tx - x) - 10); ctx.globalAlpha = 1
  }

  function tick(now) {
    raf = requestAnimationFrame(tick); const dt = Math.min(.05, (now - last) / 1000 || 0); last = now
    if (playing) {
      clock += dt; spawnIn -= dt; shake = Math.max(0, shake - dt)
      const alive = foes.filter(f => !f.dead).length
      if (spawnIn <= 0 && alive < cap && queue.length && spawn()) spawnIn = baseTime / cap / speed * .55
      else if (!alive && queue.length) spawnIn = Math.min(spawnIn, .7)
      for (const f of [...foes]) {
        f.hit = f.hit > 0 ? Math.max(0, f.hit - dt) : Math.min(0, f.hit + dt)
        if (f.dead) { f.dead += dt; if (f.dead > .7) foes = foes.filter(x => x !== f); continue }
        place(f)
        if (mode === 'shark') { f.x -= (W - ship().x) / baseTime * speed * dt; if (f.x < ship().x + (small() ? 60 : 105)) lose(f) }
        else { f.y += (floor() - 40) / baseTime * speed * dt; if (f.y > floor()) lose(f) }
      }
      for (const s of shots) s.t += dt * 6; shots = shots.filter(s => s.t < 1)
      for (const b of bits) { b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt } bits = bits.filter(b => b.t < .7)
      for (const p of pops) p.t += dt; pops = pops.filter(p => p.t < 2)
      if ((hearts <= 0 || !queue.length && !foes.length) && !pops.length) return finish()
      if (hearts <= 0) { queue.length = 0; foes = [] }
      $('#wpm').textContent = wpm()
    }
    ctx.save(); if (shake && !still) ctx.translate(Math.sin(now) * shake * 14, 0)
    backdrop(); player()
    for (const f of foes) ({ shark, meteor: rock, honey: drop })[mode](f)
    for (const f of foes) if (f !== target) label(f); if (target) label(target)
    for (const s of shots) { const x = s.x + (s.f.x - s.x) * s.t, y = s.y + (s.f.y - s.y) * s.t, a = Math.atan2(s.f.y - s.y, s.f.x - s.x); ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = mode === 'shark' ? '#b6fbff' : '#ffd35c'; ctx.beginPath(); ctx.ellipse(0, 0, 13, 4, 0, 0, 7); ctx.fill(); ctx.restore() }
    for (const b of bits) { ctx.globalAlpha = 1 - b.t / .7; ctx.fillStyle = { shark: '#d4fbff', meteor: '#ffb066', honey: '#ffc53d' }[mode]; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill() } ctx.globalAlpha = 1
    pops.forEach(pop); ctx.restore()
  }
  function finish() { if (ended) return; ended = true; playing = false; cancelAnimationFrame(raf); music.stop(); onEnd({ total, cleared, score, wpm: wpm(), won: hearts > 0, missed: [...missed.values()] }) }

  let started = false
  function menu(first) {
    playing = false; music.pause(true); over.hidden = false
    over.innerHTML = `<div class="sheet"><h2>${first ? G.name : 'Đang tạm dừng'}</h2><p>${first ? G.help + '. Gõ đúng, máy sẽ đọc từ đó rồi sang từ tiếp theo.' : `Đã xong ${cleared} trên ${total} từ.`}</p>${first && best ? `<p>Kỷ lục của bạn: ${best.score} điểm, ${best.wpm} từ/phút</p>` : ''}<div class="row"><button class="primary" id="go">${first ? 'Bắt đầu' : 'Chơi tiếp'} <kbd>Enter</kbd></button><button id="quit">Thoát</button></div></div>`
    $('#go').onclick = resume; $('#quit').onclick = onExit; $('#go').focus()
  }
  function resume() { over.hidden = true; playing = true; if (started) music.pause(false); else { started = true; music.play(mode) } last = performance.now(); input.value = prev = ''; input.focus({ preventScroll: true }); if (mode === 'honey' && lastWord && foes.length) say(lastWord.en) }
  let prev = ''
  input.oninput = () => {
    const v = input.value
    if (/[^\x00-\x7f]/.test(v)) { toast(IME_MSG); input.value = prev = ''; return }
    if (v.length > prev.length) for (const c of letters(v.startsWith(prev) ? v.slice(prev.length) : v.slice(-1))) feed(c)
    else if (v.length < prev.length && target) { target.n = 0; target = null } // xóa để đổi mục tiêu
    prev = v; if (v.length > 120) input.value = prev = ''
  }
  const key = e => {
    if (e.key === 'Escape') { e.preventDefault(); playing ? menu(false) : resume() }
    if (e.key === 'ArrowUp') { e.preventDefault(); const w = mode === 'meteor' ? lastWord : mode === 'shark' ? target?.w ?? lastWord : lastWord; if (w) say(w.en) }
  }
  addEventListener('keydown', key)
  const hide = () => { if (document.hidden && playing) menu(false) }
  document.addEventListener('visibilitychange', hide)
  cv.onpointerdown = e => { e.preventDefault(); input.focus({ preventScroll: true }); if (mode === 'honey' && playing && lastWord) say(lastWord.en) }
  $('#music').onclick = e => { music.toggle(mode); e.currentTarget.textContent = 'Nhạc: ' + (music.on ? 'bật' : 'tắt'); e.currentTarget.setAttribute('aria-pressed', music.on); input.focus({ preventScroll: true }) }
  $('#pause').onclick = () => playing && menu(false)
  hud(); menu(true); raf = requestAnimationFrame(tick)
  return () => { ended = true; playing = false; cancelAnimationFrame(raf); hush(); music.stop(); removeEventListener('keydown', key); removeEventListener('resize', size); visualViewport?.removeEventListener('resize', size); document.removeEventListener('visibilitychange', hide) }
}
