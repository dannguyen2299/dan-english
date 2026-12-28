import { $, $$, esc, shuffle, wait, say, hush, preload, blip, audioCtx } from './core.js'

// ---------- Nghe phân biệt cặp từ
export function ear(root, { group, onExit, onAnswer, onEnd }) {
  const queue = shuffle(group.pairs.flatMap(p => [{ p, k: 0 }, { p, k: 1 }])), total = queue.length
  let done = 0, alive = true, go = null, cur = null; const missed = new Set()
  root.innerHTML = `<section class="drill"><div class="bar"><button class="quiet" id="exit">Thoát</button><div class="meter"><span></span></div><span class="count"></span></div><div class="card" id="card"></div></section>`
  $('#exit').onclick = onExit
  const card = $('#card'), play = () => say(cur.p[cur.k].en)
  const key = e => {
    if (e.key === 'Escape') onExit()
    if (e.key === 'ArrowUp') { e.preventDefault(); play() }
    if (/^[12]$/.test(e.key)) $$('.opts button', card)[e.key - 1]?.click()
    if (e.key === 'Enter' && go && e.target.tagName !== 'BUTTON') go()
  }
  addEventListener('keydown', key)
  ;(async () => {
    while (queue.length && alive) {
      cur = queue.shift(); go = null
      $('.meter span', root).style.transform = `scaleX(${done / total})`; $('.count', root).textContent = `${done}/${total}`
      card.innerHTML = `<div class="prompt"><button class="ear" aria-label="Nghe lại"><img src="/ear.svg" alt=""></button><p class="mean">Bạn vừa nghe từ nào?</p></div><div class="opts">${cur.p.map((w, i) => `<button><kbd>${i + 1}</kbd><span><b>${esc(w.en)}</b> <span class="ipa">${esc(w.ipa)}</span><small>${esc(w.vi)}</small></span></button>`).join('')}</div><div class="after" aria-live="polite"></div><div class="tools"></div>`
      $('.ear', card).onclick = play; play()
      const i = await new Promise(r => $$('.opts button', card).forEach((b, i) => b.onclick = () => r(i)))
      if (!alive) return
      const ok = i === cur.k; onAnswer(ok)
      $$('.opts button', card).forEach((b, k) => { b.disabled = true; b.className = k === cur.k ? 'right' : k === i ? 'wrong' : '' })
      blip(ok ? 880 : 180, .15, ok ? 'triangle' : 'square', .05)
      if (ok) { done++; await wait(650) }
      else {
        missed.add(cur.p); queue.splice(Math.min(3, queue.length), 0, cur)
        $('.after', card).innerHTML = `<p>${esc(group.tip)}</p><p class="sub">Nghe lại cả hai từ:</p>`
        $('.tools', card).innerHTML = `${cur.p.map((w, i) => `<button data-i="${i}">${esc(w.en)}</button>`).join('')}<button class="primary" id="nx">Tiếp tục <kbd>Enter</kbd></button>`
        const pair = cur.p; $$('[data-i]', card).forEach(b => b.onclick = () => say(pair[b.dataset.i].en))
        const next = new Promise(r => go = r); $('#nx').onclick = () => go(); $('#nx').focus()
        ;(async () => { await wait(300); for (const w of pair) if (alive && cur.p === pair && $('#nx')) { await say(w.en); await wait(250) } })()
        await next
      }
    }
    if (alive) onEnd({ total, missed: [...missed] })
  })()
  return () => { alive = false; hush(); removeEventListener('keydown', key) }
}

// ---------- Đọc theo mẫu: ghi âm rồi nghe so sánh. Âm thanh chỉ nằm trong trình duyệt, không gửi đi đâu.
const HARD = { s: 's', z: 'z', t: 't', d: 'd', k: 'k', ɡ: 'g', p: 'p', b: 'b', ʃ: 'sh', ʒ: 'zh', θ: 'th', ð: 'th', f: 'f', v: 'v', l: 'l' }
export function finalTip(ipa) {
  const s = ipa.replace(/\//g, ''), m = /([^aeiouɑɔəɪʊæʌɜˈˌ ]+)$/.exec(s)
  if (!m) return ''
  const c = m[1], n = [...c.replace(/tʃ|dʒ/g, 'X')].length
  if (n === 1 && !/tʃ|dʒ/.test(c) && !HARD[c]) return ''
  return n > 1 && !/^r.$/.test(c) ? `Đọc đủ cụm âm cuối /${c}/, đừng bỏ bớt âm nào.` : `Nhớ đọc rõ âm cuối /${c.replace(/^r(?=.)/, '')}/, người Việt hay bỏ mất âm này.`
}
/** Cắt khoảng lặng hai đầu để hai dải sóng khớp nhau. */
function trim(buf) {
  const d = buf.getChannelData(0), win = Math.round(buf.sampleRate * .01), lv = []
  for (let i = 0; i + win <= d.length; i += win) { let s = 0; for (let k = i; k < i + win; k++) s += d[k] * d[k]; lv.push(Math.sqrt(s / win)) }
  const max = Math.max(...lv, 0), th = Math.max(max * .07, .003), a = lv.findIndex(v => v > th), b = lv.findLastIndex(v => v > th)
  return { max, from: a < 0 ? 0 : Math.max(0, a - 4) * .01, to: a < 0 ? 0 : Math.min(lv.length, b + 9) * .01, lv }
}
function wave(cv, t, color, span) {
  const r = cv.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2); cv.width = r.width * dpr; cv.height = r.height * dpr
  const c = cv.getContext('2d'); c.scale(dpr, dpr); c.fillStyle = color
  const a = Math.round(t.from * 100), n = Math.round(span * 100), w = r.width / n
  for (let i = 0; i < n; i++) { const v = t.lv[a + i]; if (v === undefined || a + i > t.to * 100) break; const h = Math.max(2, v / (t.max || 1) * (r.height - 6)); c.fillRect(i * w, (r.height - h) / 2, Math.max(1, w - 1), h) }
}
export function speaking(root, { words, onExit, onAnswer, onEnd }) {
  const queue = [...words], total = queue.length, missed = []
  let done = 0, alive = true, rec = null, stream = null, src = null
  root.innerHTML = `<section class="drill"><div class="bar"><button class="quiet" id="exit">Thoát</button><div class="meter"><span></span></div><span class="count"></span></div><div class="card" id="card"></div></section>`
  $('#exit').onclick = onExit
  const card = $('#card')
  const key = e => {
    if (e.key === 'Escape') onExit()
    if (e.key === 'ArrowUp') { e.preventDefault(); $('#model')?.click() }
    if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); $('#rec')?.click() }
  }
  addEventListener('keydown', key)
  const stopMic = () => { stream?.getTracks().forEach(t => t.stop()); stream = null }
  const playBuf = (buf, t) => new Promise(r => { hush(); src?.stop(); const s = src = audioCtx().createBufferSource(); s.buffer = buf; s.connect(audioCtx().destination); s.onended = r; s.start(0, t.from, Math.max(.05, t.to - t.from)) })

  function show() {
    const w = queue[0]; if (!w) return onEnd({ total, missed })
    if (queue[1]) preload(queue[1].en)
    $('.meter span', root).style.transform = `scaleX(${done / total})`; $('.count', root).textContent = `${done}/${total}`
    const tip = finalTip(w.ipa)
    card.innerHTML = `<div class="prompt">${w.img ? `<img class="pic" src="${w.img}" alt="">` : ''}<h1>${esc(w.en)}</h1><p class="ipa">${esc(w.ipa)}</p><p class="mean">${esc(w.vi)}</p>${tip ? `<p class="tip">${esc(tip)}</p>` : ''}</div>
      <div class="tools"><button id="model"><kbd>↑</kbd> Nghe mẫu</button><button id="rec" class="primary">Bấm rồi đọc</button></div><p class="sub" id="msg" role="status"></p><div id="cmp"></div>`
    $('#model').onclick = () => { if (!rec) say(w.en) }
    $('#rec').onclick = () => rec ? rec.stop() : record(w)
    say(w.en)
  }
  async function record(w) {
    const msg = t => { const m = $('#msg'); if (m) m.textContent = t }
    hush(); src?.stop()
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }) }
    catch (e) { return msg(e.name === 'NotAllowedError' ? 'Trình duyệt đang chặn micro. Hãy cho phép micro ở biểu tượng cạnh thanh địa chỉ rồi thử lại.' : 'Không tìm thấy micro trên máy này.') }
    if (!alive || queue[0] !== w) return stopMic()
    const parts = []; rec = new MediaRecorder(stream)
    const limit = setTimeout(() => rec?.stop(), w.en.length > 14 ? 5000 : 3000)
    rec.ondataavailable = e => e.data.size && parts.push(e.data)
    rec.onstop = async () => {
      clearTimeout(limit); const type = rec.mimeType; rec = null; stopMic()
      if (!alive || queue[0] !== w) return
      const b = $('#rec'); b.classList.remove('on'); b.textContent = 'Đọc lại'
      try {
        const c = audioCtx(), mine = await c.decodeAudioData(await new Blob(parts, { type }).arrayBuffer()), model = await c.decodeAudioData(await (await fetch('/api/tts?t=' + encodeURIComponent(w.en))).arrayBuffer())
        if (!alive || queue[0] !== w) return
        const a = trim(model), m = trim(mine)
        if (m.max < .01) return msg('Chưa nghe thấy tiếng. Hãy đọc to hơn hoặc lại gần micro.')
        msg('')
        compare(w, model, a, mine, m)
      } catch { msg('Không đọc được đoạn ghi âm. Hãy thử lại.') }
    }
    rec.start(); const b = $('#rec'); b.classList.add('on'); b.textContent = 'Đang nghe, bấm để dừng'; msg('')
  }
  async function compare(w, model, a, mine, m) {
    const box = $('#cmp'), span = Math.max(a.to - a.from, m.to - m.from, .3), css = getComputedStyle(document.documentElement)
    box.innerHTML = `<div class="waves"><button id="pa">Mẫu</button><canvas></canvas><button id="pb">Bạn</button><canvas></canvas></div><p class="sub">So phần cuối của hai dải: nếu dải của bạn hụt ở cuối, có thể bạn đã bỏ âm cuối.</p><div class="tools"><button id="no">Chưa giống, để sau</button><button id="yes" class="primary">Giống rồi, từ tiếp</button></div>`
    const [ca, cb] = $$('canvas', box); wave(ca, a, css.getPropertyValue('--ink'), span); wave(cb, m, css.getPropertyValue('--red'), span)
    $('#pa').onclick = () => playBuf(model, a); $('#pb').onclick = () => playBuf(mine, m)
    const next = ok => { src?.stop(); hush(); onAnswer(ok); if (!ok && !missed.includes(w)) missed.push(w); queue.shift(); done++; show() }
    $('#yes').onclick = () => next(true); $('#no').onclick = () => next(false)
    box.scrollIntoView({ block: 'nearest' })
    await playBuf(model, a); if (!alive || !box.isConnected) return; await wait(250); if (box.isConnected && !rec && queue[0] === w && alive) playBuf(mine, m)
  }
  show()
  return () => { alive = false; removeEventListener('keydown', key); if (rec?.state === 'recording') rec.stop(); stopMic(); try { src?.stop() } catch {} hush() }
}
