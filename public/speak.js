import { $, $$, api, esc, shuffle, wait, say, hush, preload, blip, audioCtx } from './core.js'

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

/** Tự dừng ghi khi người học đã đọc xong. Chờ lâu hơn khi chưa đọc đủ dài so với giọng mẫu (enough, ms), hoặc khi người đọc đã ngừng giữa câu, vì trẻ hay đọc từng từ một. Trả về hàm hủy. */
function onSilence(stream, stop, { hold, enough, onLevel }) {
  const c = audioCtx(), node = c.createMediaStreamSource(stream), an = c.createAnalyser(), d = new Float32Array(an.fftSize = 2048)
  node.connect(an)
  let floor = Infinity, spoke = 0, last = 0, slow = false, begin = performance.now()
  const end = () => { clearInterval(t); node.disconnect() }
  const t = setInterval(() => {
    an.getFloatTimeDomainData(d); let s = 0; for (const v of d) s += v * v
    const lv = Math.sqrt(s / d.length), now = performance.now(); onLevel(lv); floor = Math.min(floor, Math.max(lv, .002))
    if (lv > Math.max(.012, floor * 3)) { if (spoke >= 2 && now - last > 500) slow = true; spoke++; last = now }
    else if (spoke >= 2 ? now - last > (enough && (slow || spoke * 60 < enough) ? 2800 : hold) : now - begin > 7000) { end(); stop() }
  }, 60)
  return end
}

// ---------- Luyện đọc: ghi âm, máy chấm có nghe ra đúng từ không, rồi nghe so sánh. Bản ghi chỉ gửi tới máy chủ trong nhà và bị xóa ngay.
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
/** Số mili giây thật sự có tiếng, không tính khoảng lặng. */
const voiced = t => t.lv.filter(v => v > t.max * .07).length * 10
const ink = n => getComputedStyle(document.documentElement).getPropertyValue(n)
const sound = async t => { const r = await fetch('/api/tts?t=' + encodeURIComponent(t)); if (!r.ok) throw new Error('Chưa có giọng mẫu'); return audioCtx().decodeAudioData(await r.arrayBuffer()) }
/** Vẽ đường mực của giọng mẫu, dùng ở trang chính của mục Luyện nói. */
export async function trace(cv, text) { try { const t = trim(await sound(text)); if (cv.isConnected) wave(cv, t, ink('--ink'), Math.max(.3, t.to - t.from)) } catch { cv.remove() } }

/** Đọc từng từ, hoặc cả câu khi whole = true. */
export function speaking(root, { words, whole, grade, onExit, onAnswer, onEnd }) {
  const queue = [...words], total = queue.length, missed = [], later = new Set(), said = w => whole ? w.ex : w.en, unit = whole ? 'câu' : 'từ'
  let done = 0, alive = true, rec = null, stream = null, src = null, busy = false, tries = 0, model = null, mine = null
  root.innerHTML = `<section class="drill"><div class="bar"><button class="quiet" id="exit">Thoát</button><div class="meter"><span></span></div><span class="count"></span></div><div class="card talking" id="card"></div></section>`
  $('#exit').onclick = onExit
  const card = $('#card'), cap = t => { const m = $('#cap'); if (m) m.textContent = t }
  const key = e => {
    if (e.key === 'Escape') onExit()
    if (e.key === 'ArrowUp') { e.preventDefault(); $('#model')?.click() }
    if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); $('#rec')?.click() }
  }
  addEventListener('keydown', key)
  const stopMic = () => { stream?.getTracks().forEach(t => t.stop()); stream = null }
  const quiet = () => { hush(); try { src?.stop() } catch {} src = null }
  const play = ({ buf, t }) => new Promise(r => { quiet(); const s = src = audioCtx().createBufferSource(); s.buffer = buf; s.connect(audioCtx().destination); s.onended = r; s.start(0, t.from, Math.max(.05, t.to - t.from)) })
  const long = ({ t }) => t.to - t.from
  function draw() {
    const span = Math.max(model ? long(model) : 0, mine ? long(mine) : 0, .3)
    if (model) wave($('#wa'), model.t, ink('--ink'), span)
    if (mine) wave($('#wb'), mine.t, ink('--red'), span)
  }
  const mic = (state, text) => { const b = $('#rec'); b.className = 'mic ' + state; b.setAttribute('aria-label', text); b.disabled = state === 'think'; cap(text) }

  function show() {
    const w = queue[0]; if (!w) return onEnd({ total, missed })
    if (queue[1]) preload(said(queue[1]))
    tries = 0; model = mine = null; card.classList.remove('marked')
    $('.meter span', root).style.transform = `scaleX(${done / total})`; $('.count', root).textContent = `${done}/${total}`
    const tip = whole ? '' : finalTip(w.ipa)
    card.innerHTML = `<div class="prompt">${w.img ? `<img class="pic" src="${w.img}" alt="">` : ''}${whole ? `<p class="said" id="line" lang="en">${esc(w.ex)}</p>` : `<h1 id="line" lang="en">${esc(w.en)}</h1><p class="ipa">${esc(w.ipa)}</p>`}<p class="mean">${esc(whole ? w.exVi : w.vi)}</p></div>
      <div id="verdict" role="status">${tip ? `<p class="tip">${esc(tip)}</p>` : ''}</div>
      <div class="traces"><span>Mẫu</span><canvas id="wa" aria-hidden="true"></canvas><span>Bạn</span><canvas id="wb" aria-hidden="true"></canvas></div>
      <div class="dock"><button id="model" class="side"><i style="--i:url(/ear.svg)"></i>Nghe mẫu</button><button id="rec" class="mic"><i style="--i:url(/mic.svg)"></i></button><button id="mine" class="side" disabled><i style="--i:url(/play.svg)"></i>Nghe mình</button></div>
      <p id="cap" role="status"></p><div class="tools" id="after"></div>`
    mic('', 'Bấm micro rồi đọc')
    $('#model').onclick = () => { if (!rec) { quiet(); say(said(w)) } }
    $('#mine').onclick = () => { if (!rec && mine) play(mine) }
    $('#rec').onclick = () => { if (rec) rec.stop(); else if (!busy) record(w) }
    say(said(w))
    sound(said(w)).then(buf => { if (alive && queue[0] === w) { model = { buf, t: trim(buf) }; if (!rec) draw() } }).catch(() => {})
  }
  async function record(w) {
    quiet(); busy = true
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }) }
    catch (e) { return cap(e.name === 'NotAllowedError' ? 'Trình duyệt đang chặn micro. Hãy cho phép micro ở biểu tượng cạnh thanh địa chỉ rồi thử lại.' : 'Không tìm thấy micro trên máy này.') }
    finally { busy = false }
    if (!alive || queue[0] !== w) return stopMic()
    // Đường mực đỏ chạy theo giọng đang đọc
    const lv = [], cv = $('#wb'), red = ink('--red'), base = model ? long(model) : 1
    const live = v => { if (lv.length || v > .012) lv.push(...Array(6).fill(v)); wave(cv, { lv, from: 0, to: Infinity, max: Math.max(.04, ...lv) }, red, Math.max(base, lv.length / 100)) }
    const parts = []; rec = new MediaRecorder(stream)
    const stop = () => { if (rec?.state === 'recording') rec.stop() }, limit = setTimeout(stop, whole ? 25000 : 9000), unwatch = onSilence(stream, stop, { hold: whole ? 1300 : 700, enough: whole && model ? voiced(model.t) * .85 : 0, onLevel: live })
    rec.ondataavailable = e => e.data.size && parts.push(e.data)
    rec.onstop = async () => {
      clearTimeout(limit); unwatch(); const blob = new Blob(parts, { type: rec.mimeType || 'audio/webm' }); rec = null; stopMic(); if (!alive) return
      busy = true; mic('think', grade ? 'Đang chấm bài…' : 'Đang mở bản ghi…')
      try {
        const buf = await audioCtx().decodeAudioData(await blob.arrayBuffer()), t = trim(buf); if (!alive) return
        if (t.max < .01) return mic('', 'Chưa nghe thấy tiếng. Đọc to hơn hoặc lại gần micro nhé')
        mine = { buf, t }; $('#mine').disabled = false; draw()
        const r = grade ? await api('listen?t=' + encodeURIComponent(said(w)), blob) : null
        if (!alive) return
        mic('', 'Bấm micro để đọc lại'); mark(w, r)
      } catch (e) { if (alive) mic('', e.name === 'EncodingError' ? 'Không đọc được đoạn ghi âm. Hãy thử lại' : e.message) }
      finally { busy = false }
    }
    card.classList.remove('marked'); $('.stamp', card)?.remove(); $('#after').innerHTML = $('#verdict').innerHTML = ''; $('#verdict').className = ''; $('#line').textContent = said(w); $('#mine').disabled = true; mine = null
    rec.start(); mic('on', 'Đang nghe, đọc đi nào')
  }
  const next = (w, ok, clean) => { if (rec || busy) return; quiet(); onAnswer(ok); if (!clean && !missed.includes(w)) missed.push(w); queue.shift(); done++; show() }
  /** Lần đầu thì dời xuống cuối lượt để gặp lại, lần sau mới bỏ qua hẳn. */
  const skip = w => {
    if (rec || busy) return
    if (later.has(w)) return next(w, false, false)
    quiet(); later.add(w); missed.push(w); queue.push(queue.shift()); show()
  }
  const skipText = w => later.has(w) ? 'Bỏ qua' : 'Để sau'
  /** Chấm như thầy cô chấm vở: đúng thì đóng dấu, sai thì gạch chân bằng bút đỏ. */
  function mark(w, r) {
    const v = $('#verdict'), after = $('#after'), pair = async () => { if (model) await play(model); await wait(250); if (alive && !rec && !busy && queue[0] === w && mine && after.firstChild) play(mine) }
    tries++; card.classList.add('marked')
    if (!r) {
      v.innerHTML = '<p>Hai giọng đã giống nhau chưa?</p>'
      after.innerHTML = `<button id="no">${skipText(w)}</button><button id="nx" class="primary">Giống rồi, ${unit} tiếp</button>`
      $('#no').onclick = () => skip(w); $('#nx').onclick = () => next(w, true, true)
      return pair()
    }
    const bad = r.words.filter(x => !x.ok).length, heard = whole ? r.heard : r.heard.replace(/[.,!?]+$/, '').toLowerCase(), first = tries === 1 && !later.has(w)
    v.className = r.ok ? 'good' : 'bad'; blip(r.ok ? 880 : 300, .15, 'triangle', .05)
    if (whole) { let n = 0; $('#line').innerHTML = r.words.map(x => x.ok ? `<span class="ok">${esc(x.w)}</span>` : `<mark style="--n:${n++}">${esc(x.w)}</mark>`).join(' ') }
    if (r.ok) {
      const word = first ? 'Giỏi' : 'Đúng'
      card.insertAdjacentHTML('beforeend', `<div class="stamp" aria-hidden="true">${word}</div>`)
      v.innerHTML = `<b>${whole ? 'Đúng cả câu' : 'Đọc đúng rồi'}</b>`
      after.innerHTML = `<button id="nx" class="primary">${whole ? 'Câu' : 'Từ'} tiếp <kbd>Enter</kbd></button>`
      $('#nx').onclick = () => next(w, true, first); $('#nx').focus({ preventScroll: true })
    } else {
      v.innerHTML = `<b>${!heard ? 'Máy chưa nghe ra lời' : !whole ? 'Chưa đúng, đọc lại nhé' : bad ? `Đúng ${r.words.length - bad} trên ${r.words.length} từ` : 'Đủ từ nhưng đọc thừa'}</b>${heard ? `<p>Máy nghe thành: <span lang="en">${esc(heard)}</span></p>` : ''}`
      after.innerHTML = `<button id="no">${skipText(w)}</button><button id="nx">Tôi đọc đúng rồi</button>`
      $('#no').onclick = () => skip(w); $('#nx').onclick = () => next(w, true, true)
      if (!whole) pair()
    }
    after.scrollIntoView({ block: 'nearest' })
  }
  show(); addEventListener('resize', draw)
  return () => { alive = false; removeEventListener('keydown', key); removeEventListener('resize', draw); if (rec?.state === 'recording') rec.stop(); stopMic(); quiet() }
}
