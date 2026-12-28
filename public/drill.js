import { $, $$, esc, shuffle, wait, letters, say, hush, preload, toast, blip, music, IME_MSG } from './core.js'

const blankRe = w => new RegExp(`\\b${w.en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
export const MODES = {
  learn: { name: 'Học từ mới', desc: 'Xem hình, nghe đọc, chép lại từ', ok: () => true },
  choice: { name: 'Chọn nghĩa', desc: 'Nhìn từ, chọn nghĩa đúng', ok: () => true },
  type: { name: 'Nhìn nghĩa gõ từ', desc: 'Nhớ lại và viết đúng chính tả', ok: () => true },
  listen: { name: 'Nghe và gõ', desc: 'Chỉ nghe, không có hình', ok: () => true },
  fill: { name: 'Điền vào câu', desc: 'Tìm từ còn thiếu trong câu', ok: w => w.ex && blankRe(w).test(w.ex) },
  build: { name: 'Xếp câu', desc: 'Chọn từng từ theo đúng thứ tự', ok: w => w.ex && w.ex.split(' ').length > 2 },
}
const mixed = (w, box) => box < 1 ? 'choice' : box < 3 ? 'type' : box === 3 ? 'listen' : MODES.fill.ok(w) ? 'fill' : 'type'
const pic = (w, c = 'pic') => w.img ? `<img class="${c}" src="${w.img}" alt="">` : ''

/** Hàng ô ly: gõ mỗi chữ vào một ô. */
function cells(host, target, { ghost = false, onFull }) {
  const want = letters(target)
  let n = 0
  host.innerHTML = `<label class="oly${ghost ? ' ghost' : ''}" style="--n:${Math.max(...target.split(' ').map(s => s.length))}"><input aria-label="Gõ từ tiếng Anh" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="done">
    ${target.split(' ').map(part => `<span class="grp">${[...part].map(ch => /[a-z0-9]/i.test(ch) ? `<i data-i="${n++}" data-g="${esc(ch)}"></i>` : `<b>${esc(ch)}</b>`).join('')}</span>`).join('')}</label>`
  const input = $('input', host), box = $('.oly', host), els = $$('i', host)
  let locked = false, last = ''
  const draw = () => els.forEach((e, i) => { e.textContent = last[i] ?? ''; e.className = i === last.length && !locked ? 'cur' : '' })
  input.oninput = () => {
    if (locked) { input.value = last; return }
    if (/[^\x00-\x7f]/.test(input.value)) { toast(IME_MSG); input.value = last; return }
    const v = letters(input.value).slice(0, want.length)
    if (v.length > last.length) blip(520 + v.length * 30)
    last = v; draw()
    if (v.length === want.length) { locked = true; input.value = v; draw(); onFull(v === want, v) }
  }
  draw(); input.focus({ preventScroll: true })
  return {
    want, box, focus: () => input.focus({ preventScroll: true }),
    mark: typed => { box.classList.toggle('good', typed === want); els.forEach((e, i) => e.className = typed[i] === want[i] ? 'ok' : 'bad') },
    reset: () => { locked = false; last = input.value = ''; box.classList.remove('good'); draw(); input.focus({ preventScroll: true }) },
    hint: () => { if (locked) return; let k = 0; while (k < last.length && last[k] === want[k]) k++; input.value = want.slice(0, k + 1); last = want.slice(0, k); input.oninput() },
    ghost: () => box.classList.add('ghost'),
  }
}

/** Chạy một lượt luyện. Trả về hàm dọn dẹp. */
export function drill(root, { title, words, mode, progress, pool, answer, onExit, onEnd }) {
  const boxOf = w => progress.get(w.id)?.box ?? 0
  const usable = mode === 'mixed' ? words : words.filter(MODES[mode].ok)
  const queue = (mode === 'learn' ? [...usable] : shuffle(usable)).map(w => ({ w, m: mode === 'mixed' ? mixed(w, boxOf(w)) : mode }))
  const missed = new Map(), total = queue.length
  let done = 0, alive = true, go = null
  root.innerHTML = `<section class="drill"><div class="bar"><button class="quiet" id="exit">Thoát</button><div class="meter" role="progressbar" aria-label="Tiến độ lượt luyện" aria-valuemin="0" aria-valuemax="${total}"><span></span></div><span class="count"></span><button class="quiet" id="dmus"></button></div><div id="card" class="card"></div></section>`
  $('#exit').onclick = onExit; music.button($("#dmus"))
  const card = $('#card')
  const key = e => {
    if (e.key === 'Escape') return onExit()
    if (e.key === 'ArrowUp' && cur) { e.preventDefault(); replay() }
    if (e.key === 'Enter' && go && e.target.tagName !== 'BUTTON') { e.preventDefault(); go() }
    if (/^[1-4]$/.test(e.key)) $$('.opts button', card)[e.key - 1]?.click()
  }
  addEventListener('keydown', key)
  let cur = null
  const replay = () => say(cur.m === 'build' || cur.after && cur.w.ex && cur.m === 'fill' ? cur.w.ex : cur.w.en)
  const pause = () => new Promise(r => go = () => { go = null; r() })

  function reveal(w, ok) {
    const s = $('.after', card); if (!s) return
    s.className = 'after ' + (ok ? 'yes' : 'no')
    s.innerHTML = `<p class="ans"><strong>${esc(w.en)}</strong> <span class="ipa">${esc(w.ipa)}</span> <span>${esc(w.vi)}</span></p>${w.ex ? `<p class="ex">${esc(w.ex)}<small>${esc(w.exVi)}</small></p>` : ''}`
  }
  const shell = (prompt, body, tools = '') => card.innerHTML = `<div class="prompt">${prompt}</div>${body}<div class="after" aria-live="polite"></div><div class="tools"><button id="spk"><kbd>↑</kbd> Nghe lại</button>${tools}</div>`

  async function typing(item) {
    const { w, m } = item, sp = `<span class="ipa">${esc(w.ipa)}</span>`
    const prompt = {
      learn: `${pic(w)}<h1>${esc(w.en)}</h1><p>${sp}</p><p class="mean">${esc(w.vi)}</p>${w.ex ? `<p class="ex">${esc(w.ex)}<small>${esc(w.exVi)}</small></p>` : ''}`,
      type: `${pic(w)}<p class="mean big">${esc(w.vi)}</p>${w.amb ? `<p class="sub">Bắt đầu bằng chữ <b>${esc(w.en[0])}</b></p>` : ''}${w.pos ? `<p class="pos">${{ n: 'danh từ', v: 'động từ', adj: 'tính từ', adv: 'trạng từ', prep: 'giới từ', conj: 'liên từ', det: 'từ hạn định', pron: 'đại từ' }[w.pos]}</p>` : ''}`,
      listen: `<button class="ear" aria-label="Nghe lại"><img src="/ear.svg" alt=""></button><p class="mean">Nghe rồi gõ lại từ</p>`,
      fill: `<p class="sent">${esc(w.ex ?? '').replace(blankRe(w), '<u aria-label="chỗ trống">&nbsp;</u>')}</p><p class="mean">${esc(w.exVi)}</p>`,
    }[m]
    shell(prompt, '<div class="slot"></div>', m === 'learn' ? '' : '<button id="hint">Gợi ý một chữ</button>')
    let hinted = false, full
    const c = cells($('.slot', card), w.en, { ghost: m === 'learn', onFull: (ok, v) => full([ok, v]) })
    $('.ear', card)?.addEventListener('click', () => { say(w.en); c.focus() })
    $('#spk').onclick = () => { m === 'learn' || m === 'listen' || item.after ? replay() : toast('Gõ xong máy sẽ đọc từ này'); c.focus() }
    if ($('#hint')) $('#hint').onclick = () => { hinted = true; c.hint(); c.focus() }
    card.onclick = e => { if (e.target.closest('button') === null) c.focus() }
    if (m === 'learn' || m === 'listen') say(w.en)
    let [ok, v] = await new Promise(r => full = r)
    if (!alive) return
    const first = ok && !hinted
    c.mark(v); item.after = true
    if (m === 'learn') { while (!ok && alive) { blip(180, .15, 'square', .04); await wait(700); c.reset(); [ok, v] = await new Promise(r => full = r); c.mark(v) } }
    else { reveal(w, ok); $('#hint')?.remove() }
    if (ok) blip(880, .14)
    else {
      blip(180, .18, 'square', .04); await say(w.en); if (!alive) return
      await wait(500)
      // Sai thì chép lại một lần cho nhớ mặt chữ
      while (!ok && alive) { c.ghost(); c.reset(); [ok, v] = await new Promise(r => full = r); c.mark(v); if (!ok) await wait(600) }
    }
    if (!alive) return
    const skip = pause()
    await Promise.race([skip, say(m === 'fill' && first ? w.ex : w.en).then(() => wait(first && m !== 'learn' ? 900 : 600))])
    return m === 'learn' ? true : first
  }

  async function choosing({ w }) {
    const others = shuffle(pool.filter(x => x.id !== w.id && x.en !== w.en && !x.keys.some(k => w.keys.includes(k)))).sort((a, b) => (b.pos === w.pos) - (a.pos === w.pos)).slice(0, 3)
    const opts = shuffle([w, ...others])
    shell(`<h1>${esc(w.en)}</h1><p class="ipa">${esc(w.ipa)}</p>`, `<div class="opts">${opts.map((o, i) => `<button data-i="${i}"><kbd>${i + 1}</kbd>${esc(o.vi)}</button>`).join('')}</div>`)
    $('#spk').onclick = () => say(w.en)
    say(w.en)
    const i = await new Promise(r => $$('.opts button', card).forEach(b => b.onclick = () => r(+b.dataset.i)))
    if (!alive) return
    const ok = opts[i] === w
    $$('.opts button', card).forEach((b, k) => { b.disabled = true; b.className = opts[k] === w ? 'right' : k === i ? 'wrong' : '' })
    reveal(w, ok); if (w.img) $('.after', card).insertAdjacentHTML('afterbegin', pic(w, 'mini'))
    return nextStep(ok, w.en)
  }

  async function building({ w }) {
    const words = w.ex.split(' '), bag = shuffle(words.map((t, i) => ({ t, i }))), picked = []
    shell(`<p class="mean big">${esc(w.exVi || w.vi)}</p>`, '<div class="line" aria-label="Câu của bạn"></div><div class="bag"></div>')
    $('#spk').onclick = () => toast('Xếp xong máy sẽ đọc cả câu')
    const ok = await new Promise(r => {
      const draw = () => {
        $('.line', card).innerHTML = picked.map((b, k) => `<button data-k="${k}">${esc(b.t)}</button>`).join('')
        $('.bag', card).innerHTML = bag.map((b, k) => `<button data-k="${k}" ${picked.includes(b) ? 'disabled' : ''}>${esc(b.t)}</button>`).join('')
        $$('.line button', card).forEach(b => b.onclick = () => { picked.splice(b.dataset.k, 1); draw() })
        $$('.bag button', card).forEach(b => b.onclick = () => { picked.push(bag[b.dataset.k]); blip(480 + picked.length * 40); draw(); if (picked.length === words.length) r(picked.every((p, k) => p.t === words[k])) })
      }
      draw()
    })
    if (!alive) return
    $$('.line button, .bag button', card).forEach(b => b.disabled = true)
    $('.line', card).classList.add(ok ? 'right' : 'wrong'); $('.bag', card).remove()
    reveal(w, ok); $('#spk').onclick = () => say(w.ex)
    return nextStep(ok, w.ex)
  }
  async function nextStep(ok, text) {
    blip(ok ? 880 : 180, .15, ok ? 'triangle' : 'square', .05)
    const skip = pause()
    if (ok) await Promise.race([skip, say(text).then(() => wait(900))])
    else { $('.tools', card).insertAdjacentHTML('beforeend', '<button id="next" class="primary">Tiếp tục <kbd>Enter</kbd></button>'); $('#next').onclick = () => go?.(); $('#next').focus(); say(text); await skip }
    return ok
  }

  ;(async () => {
    while (queue.length && alive) {
      const item = cur = queue.shift(), { w, m } = item
      $('.meter span', root).style.transform = `scaleX(${done / total})`; $('.meter', root).setAttribute('aria-valuenow', done); $('.count', root).textContent = `${done}/${total}`
      card.onclick = null; go = null
      if (queue[0]) preload(queue[0].w.en)
      const ok = await (m === 'choice' ? choosing(item) : m === 'build' ? building(item) : typing(item))
      if (!alive) return
      // Xếp câu và chép từ không chứng tỏ đã nhớ từ, nên không tính vào lịch ôn
      if (!(m === 'learn' && item.retry)) answer(w, m === 'learn' ? 'seen' : m === 'build' ? 'copy' : 'recall', ok)
      if (ok) done++
      else { missed.set(w.id, w); queue.splice(Math.min(3, queue.length), 0, { w, m, retry: true }) }
    }
    if (alive) onEnd({ total, missed: [...missed.values()] })
  })()
  return () => { alive = false; hush(); removeEventListener('keydown', key) }
}
