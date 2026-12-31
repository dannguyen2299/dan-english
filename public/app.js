import { $, $$, esc, api, say, toast, shuffle, hush, music } from './core.js'
import { drill, MODES } from './drill.js'
import { ear, speaking, trace } from './speak.js'
import { game, GAMES, LEVELS } from './game.js'

const app = $('#app'), top = $('#top')
let units = [], canListen = false, me = null, st = null, progress = new Map(), cleanup = null
const store = { get: k => { try { return localStorage.getItem(k) } catch { return null } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch {} } }
const go = h => { if (location.hash === h) route(); else location.hash = h }
const pool = () => units.flatMap(u => u.words)
const box = w => progress.get(w.id)
const learned = u => u.words.filter(w => (box(w)?.box ?? 0) >= 1).length
const due = () => { const n = Date.now(); return pool().filter(w => box(w) && box(w).due <= n).sort((a, b) => box(a).due - box(b).due) }
const COVERS = ['#2b2f86', '#b3323c', '#1f6f54', '#a85b12', '#6a3b86', '#1b6b8f']
const AVATARS = [['Bố', '1f468'], ['Mẹ', '1f469'], ['Con trai', '1f466'], ['Con gái', '1f467'], ['Ông', '1f474'], ['Bà', '1f475'], ['Mèo', '1f431'], ['Cáo', '1f98a']]
const ava = (p, c = 'ava') => `<img class="${c}" src="/emoji/${/^[0-9a-f_]+$/.test(p.avatar) ? p.avatar : '1f431'}.svg" alt="">`

async function load() { const [u, i] = await Promise.all([api('units'), api('info')]); units = u; canListen = i.listen
  // Từ cùng nghĩa (say/speak): cho biết chữ đầu để không bắt đoán mò, và không đưa vào làm đáp án nhiễu
  const by = new Map()
  for (const w of pool()) { w.keys = w.vi.replace(/\(.*?\)/g, '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean); for (const k of w.keys) by.set(k, (by.get(k) ?? 0) + 1) }
  for (const w of pool()) w.amb = w.keys.some(k => by.get(k) > 1)
  if (me) await refresh() }
async function refresh() { st = await api('state?profile=' + me.id); me = st.profile; progress = new Map(st.progress.map(p => [p.word, p])) }
const pending = new Set()
function answer(w, kind, correct) {
  const p = api('answer', { profile: me.id, word: w.id, kind, correct }).then(r => { progress.set(w.id, r); me.xpToday = r.xpToday; me.streak = r.streak }).catch(e => toast('Chưa lưu được kết quả: ' + e.message)).finally(() => pending.delete(p))
  pending.add(p)
}

function header(on) {
  document.body.classList.toggle('anon', !me)
  top.innerHTML = `<a class="logo" href="#/home"><img src="/icon.svg" alt="">Vở Từ Vựng</a>${me ? `<nav>${[['home', 'Hôm nay'], ['units', 'Bộ từ'], ['speak', 'Luyện nói'], ['progress', 'Tiến độ'], ['add', 'Thêm từ']].map(([h, t]) => `<a href="#/${h}" ${h === on ? 'aria-current="page"' : ''}>${t}</a>`).join('')}</nav><a class="who" href="#/who" title="Đổi người học" aria-label="Đổi người học, đang là ${esc(me.name)}">${ava(me)}<span>${esc(me.name)}</span></a>` : ''}<button class="quiet" id="mus"></button>`
  music.button($('#mus'))
}

// ---------- Chọn người học: mỗi người một quyển vở có nhãn
async function whoPage() {
  const ps = await api('profiles'); me = null; header()
  app.innerHTML = `<section class="shelf"><h1>Hôm nay ai học?</h1><div class="books">${ps.map((p, i) => `<button class="book" style="--c:${COVERS[i % 6]}" data-id="${p.id}"><span class="tag">${ava(p)}<b>${esc(p.name)}</b><small>${p.streak ? `${p.streak} ngày liền` : 'Chưa có chuỗi ngày'}</small><small>Hôm nay ${p.xpToday}/${p.goal} điểm</small></span></button>`).join('')}
    <form class="book new" id="new"><span class="tag"><label for="nm">Họ và tên</label><input id="nm" maxlength="24" required autocomplete="off" placeholder="Tên người học"><fieldset><legend>Chọn hình</legend>${AVATARS.map(([n, c], i) => `<label title="${n}"><input type="radio" name="av" value="${c}" ${i ? '' : 'checked'}><img src="/emoji/${c}.svg" alt="${n}"></label>`).join('')}</fieldset><button class="primary">Tạo vở mới</button></span></form></div></section>`
  $$('.book[data-id]').forEach(b => b.onclick = () => pick(ps.find(p => p.id === +b.dataset.id)))
  $('#new').onsubmit = async e => { e.preventDefault(); try { pick(await api('profiles', { name: $('#nm').value, avatar: $('[name=av]:checked').value })) } catch (x) { toast(x.message) } }
}
async function pick(p) { me = p; store.set('me', p.id); await refresh(); go('#/home') }

function nextUnit() {
  const last = units.findIndex(u => u.id === store.get('unit' + me.id)), open = u => u.words.some(w => !box(w))
  return (last >= 0 ? units.slice(last).find(open) : null) ?? units.find(open)
}
const COMMON = 'Từ nói thông dụng'
/** Lấy từ đã gặp, rải đều qua nhiều bài để các từ cùng chủ đề không dồn cạnh nhau. */
function mixWords(n = 20) {
  const lists = shuffle(units.map(u => shuffle(u.words.filter(w => box(w)))).filter(l => l.length)), out = []
  while (out.length < n && lists.some(l => l.length)) for (const l of lists) if (l.length && out.length < n) out.push(l.pop())
  return out
}
const bar = (n, t) => `<span class="mini-bar" aria-hidden="true"><i style="transform:scaleX(${t ? Math.min(1, n / t) : 0})"></i></span>`

async function homePage() {
  const [ps] = await Promise.all([api('profiles'), refresh()]); header('home')
  const d = due(), n = nextUnit(), cm = units.find(u => u.level === COMMON && u !== n && u.words.some(w => !box(w))), known = pool().filter(w => box(w)).length
  const more = (cm ? `<a class="btn" href="#/unit/${cm.id}">Từ nói thông dụng</a>` : '') + (known >= 8 ? '<a class="btn" href="#/play/mix/mixed">Ôn trộn nhiều bài</a>' : '')
  const main = d.length
    ? `<h1>Có ${d.length} từ cần ôn lại</h1><p>Ôn đúng lúc sắp quên là cách nhớ lâu nhất. Mỗi lượt tối đa 20 từ.</p><a class="btn primary" href="#/play/review/mixed">Ôn ngay</a>${n ? `<a class="btn" href="#/unit/${n.id}">Học bài mới: ${esc(n.title)}</a>` : ''}`
    : n ? `<h1>${known ? 'Bài tiếp theo' : 'Bắt đầu với bài đầu tiên'}: ${esc(n.title)}</h1><p>${n.words.length} từ, trình độ ${esc(n.level)}. ${known ? 'Hôm nay không còn từ nào phải ôn.' : 'Xem hình, nghe đọc rồi chép lại từng từ.'}</p><a class="btn primary" href="#/play/${n.id}/learn">Học ngay</a><a class="btn" href="#/units">Chọn bài khác</a>`
      : `<h1>Bạn đã học hết các bộ từ</h1><p>Thêm bộ từ của riêng nhà mình để học tiếp.</p><a class="btn primary" href="#/add">Thêm từ</a>`
  const pics = (n ?? units[0]).words.filter(w => w.img).slice(0, 6)
  app.innerHTML = `<section class="today"><div>${main}${more}</div><div class="pics" aria-hidden="true">${pics.map(w => `<figure><img src="${w.img}" alt=""><figcaption>${esc(w.en)}</figcaption></figure>`).join('')}</div></section>
  <section class="cols"><div><h2>Chơi mà học</h2><p class="sub">${known >= 8 ? 'Dùng những từ bạn đã gặp.' : `Dùng từ trong bài ${esc((n ?? units[0]).title)}.`} Gõ đúng từ nào, máy đọc từ đó.</p>${gameLinks(known >= 8 ? 'known' : (n ?? units[0]).id)}</div>
  <aside><h2>Cả nhà hôm nay</h2><ul class="fam">${[...ps].sort((a, b) => b.xpToday - a.xpToday).map(p => `<li>${ava(p)}<div><b>${esc(p.name)}</b>${bar(p.xpToday, p.goal)}<small>${p.xpToday}/${p.goal} điểm${p.streak ? `, ${p.streak} ngày liền` : ''}</small></div></li>`).join('')}</ul></aside></section>`
  bindLevels()
}
const gameLinks = set => `<div class="games">${Object.entries(GAMES).map(([k, g]) => `<a class="g-${k}" href="#/play/${set}/${k}"><b>${g.name}</b><span>${g.desc}</span></a>`).join('')}</div><fieldset class="lv"><legend>Độ khó</legend>${Object.entries(LEVELS).map(([k, v]) => `<label><input type="radio" name="lv" value="${k}" ${k === (store.get('lv') || 'easy') ? 'checked' : ''}><span>${v[0]}</span></label>`).join('')}</fieldset>`
const bindLevels = () => $$('[name=lv]').forEach(r => r.onchange = () => store.set('lv', r.value))

function unitsPage() {
  header('units'); const by = Map.groupBy(units, u => u.level)
  app.innerHTML = `<h1>Bộ từ</h1><p class="sub"><label for="find">Tìm từ tiếng Anh hoặc nghĩa tiếng Việt</label><input id="find" type="search" autocomplete="off"></p><div id="found"></div><div id="all">${[...by].map(([lv, us]) => `<section><h2>${esc(lv)}</h2><div class="units">${us.map(u => `<a href="#/unit/${u.id}">${u.words.find(w => w.img) ? `<img src="${u.words.find(w => w.img).img}" alt="" loading="lazy">` : '<span class="noimg"></span>'}<span><b>${esc(u.title)}</b><small>${learned(u)}/${u.words.length} từ đã nhớ</small>${bar(learned(u), u.words.length)}</span></a>`).join('')}</div></section>`).join('')}</div>`
  $('#find').oninput = e => {
    const s = e.target.value.trim().toLowerCase(), hit = s ? pool().filter(w => w.en.toLowerCase().includes(s) || w.vi.toLowerCase().includes(s)).slice(0, 40) : []
    $('#all').hidden = !!s; $('#found').innerHTML = s ? hit.length ? list(hit) : `<p>Không có từ nào khớp. Bạn có thể <a href="#/add">thêm từ này</a>.</p>` : ''; bindList()
  }
}
const LV = ['Mới gặp', 'Đang nhớ', 'Đang nhớ', 'Nhớ khá', 'Nhớ khá', 'Nhớ lâu', 'Nhớ lâu']
const list = ws => `<ul class="words">${ws.map(w => `<li><button class="hear" data-t="${esc(w.en)}" aria-label="Nghe ${esc(w.en)}">${w.img ? `<img src="${w.img}" alt="" loading="lazy">` : ''}</button><div><b>${esc(w.en)}</b> <span class="ipa">${esc(w.ipa)}</span><span class="vi">${esc(w.vi)}</span>${w.ex ? `<button class="exb" data-t="${esc(w.ex)}">${esc(w.ex)}</button>` : ''}${(w.more ?? []).map(([e]) => `<button class="exb" data-t="${esc(e)}">${esc(e)}</button>`).join('')}</div><small>${box(w) ? LV[box(w).box] : ''}</small></li>`).join('')}</ul>`
const bindList = () => $$('[data-t]').forEach(b => b.onclick = () => say(b.dataset.t))

function unitPage(id) {
  const u = units.find(u => u.id === id); if (!u) return go('#/units')
  header('units')
  app.innerHTML = `<p class="crumb"><a href="#/units">Bộ từ</a> / ${esc(u.level)}</p><h1>${esc(u.title)}</h1><p class="sub">${learned(u)}/${u.words.length} từ đã nhớ</p>
  <div class="modes">${Object.entries(MODES).filter(([, m]) => u.words.some(m.ok)).map(([k, m], i) => `<a class="${i ? '' : 'first'}" href="#/play/${u.id}/${k}"><b>${m.name}</b><span>${m.desc}</span></a>`).join('')}<a href="#/say/${u.id}"><b>Đọc theo mẫu</b><span>${canListen ? 'Đọc từng từ, máy tự chấm' : 'Ghi âm rồi so với giọng mẫu'}</span></a>${canListen && u.words.some(w => w.ex) ? `<a href="#/read/${u.id}"><b>Đọc cả câu</b><span>Đọc từng câu, máy tự chấm</span></a>` : ''}</div>
  <h2>Chơi với bài này</h2>${gameLinks(u.id)}<h2>Các từ trong bài</h2><p class="sub">Chạm vào hình hoặc câu để nghe.</p>${list(u.words)}${u.custom ? '<p><button class="danger" id="del">Xóa bộ từ này</button></p>' : ''}`
  bindList(); bindLevels()
  if (u.custom) $('#del').onclick = async () => { if (!confirm(`Xóa bộ "${u.title}" và tiến độ của cả nhà với bộ này?`)) return; try { await api('custom/delete', { id: u.id }); await load(); go('#/units') } catch (e) { toast(e.message) } }
}

let replayWords = null
function playPage(set, mode) {
  const u = units.find(u => u.id === set)
  let words = replayWords ?? (set === 'review' ? due().slice(0, 20) : set === 'mix' ? mixWords() : set === 'known' ? shuffle(pool().filter(w => box(w))).slice(0, 20) : u?.words)
  replayWords = null
  // Đổi luân phiên câu ví dụ để không học vẹt một câu
  if (mode !== 'learn') words = words?.map(w => w.more?.length && Math.random() < .5 ? { ...w, ex: w.more[0][0], exVi: w.more[0][1] } : w)
  const isGame = Object.hasOwn(GAMES, mode)
  if (!words?.length || !isGame && mode !== 'mixed' && !Object.hasOwn(MODES, mode)) return go('#/home')
  if (u) store.set('unit' + me.id, u.id)
  const back = u ? '#/unit/' + u.id : '#/home', title = u?.title ?? (set === 'review' ? 'Ôn tập' : set === 'mix' ? 'Ôn trộn' : 'Từ đã gặp')
  document.body.classList.add('playing'); header()
  if (!isGame) music.play('menu')
  const onExit = () => go(back)
  if (isGame) cleanup = game(app, { mode, words, title, level: LEVELS[store.get('lv')] ? store.get('lv') : 'easy', best: st.best.find(b => b.game === mode), answer, onExit, onEnd: async r => {
    await api('best', { profile: me.id, game: mode, score: r.score, wpm: r.wpm }).catch(() => {})
    result({ set, mode, back, u, missed: r.missed, head: r.won ? 'Qua màn rồi!' : 'Hết mạng rồi', line: `${r.cleared} trên ${r.total} từ, ${r.score} điểm, tốc độ ${r.wpm} từ/phút.`, stamp: r.won && !r.missed.length ? 'Giỏi' : r.won ? 'Khá' : '' })
  } })
  else cleanup = drill(app, { title, words, mode, progress, pool: pool(), answer, onExit, onEnd: r => {
    const good = r.total - r.missed.length
    result({ set, mode, back, u, missed: r.missed, head: mode === 'learn' ? 'Học xong bài mới' : r.missed.length ? 'Xong một lượt' : 'Đúng hết, không sai từ nào', line: mode === 'learn' ? `Bạn vừa gặp ${r.total} từ. Làm thêm một lượt chọn nghĩa để bắt đầu nhớ.` : `Đúng ngay lần đầu ${good} trên ${r.total} từ.`, stamp: mode === 'learn' ? '' : good === r.total ? 'Giỏi' : good / r.total >= .7 ? 'Khá' : '' })
  } })
}
async function result({ set, mode, back, u, missed, head, line, stamp }) {
  const here = location.hash; await Promise.allSettled([...pending]); if (location.hash !== here) return
  cleanup?.(); cleanup = null; document.body.classList.remove('playing'); header()
  music.play('menu')
  const order = Object.keys(MODES).filter(k => !u || u.words.some(MODES[k].ok)), nx = u && order[order.indexOf(mode) + 1]
  const next = nx && MODES[mode] ? ['#/play/' + set + '/' + nx, 'Tiếp: ' + MODES[nx].name] : set === 'review' && due().length ? ['#/play/review/mixed', 'Ôn tiếp'] : null
  app.innerHTML = `<section class="result">${stamp ? `<div class="stamp" aria-label="Lời phê: ${stamp}">${stamp}</div>` : ''}<h1>${head}</h1><p>${line}</p><p class="sub">Hôm nay: ${me.xpToday}/${me.goal} điểm${me.xpToday >= me.goal ? ', đã đạt mục tiêu ngày' : ''}</p>${bar(me.xpToday, me.goal)}
    <div class="row">${next ? `<a class="btn primary" href="${next[0]}">${next[1]}</a>` : ''}${missed.length ? '<button id="again">Luyện lại từ sai</button>' : ''}<button id="redo" class="${next ? '' : 'primary'}">Làm lại lượt này</button><a class="btn" href="${back}">${u ? 'Về bài học' : 'Về trang chính'}</a></div>${missed.length ? `<h2>Từ cần xem lại</h2>${list(missed)}` : ''}</section>`
  bindList()
  $('#redo').onclick = () => { if (set === 'review' && !due().length) return go('#/home'); route() }
  if (missed.length) $('#again').onclick = () => { replayWords = missed; const h = `#/play/${set}/${GAMES[mode] || mode === 'mixed' ? 'type' : mode}`; go(h) }
}

// ---------- Luyện nói
async function speakPage() {
  header('speak'); const [gs, info] = await Promise.all([api('pairs'), api('info')])
  const known = pool().filter(w => box(w)), set = known.length >= 5 ? 'known' : (nextUnit() ?? units[0]).id, from = known.length >= 5 ? known : units.find(u => u.id === set).words
  const w = shuffle(from.filter(w => w.ex && w.img))[0] ?? units[0].words[0]
  app.innerHTML = `<section class="today talk"><div><h1>Đọc to lên nào!</h1>${!window.isSecureContext ? needTls(info)
    : canListen ? `<p>Bạn đọc, máy nghe rồi chấm ngay như thầy cô chấm vở.</p><a class="btn primary" href="#/read/${set}">Đọc cả câu</a><a class="btn" href="#/say/${set}">Đọc từng từ</a><p class="sub">Bản ghi chỉ gửi tới máy đang chạy web trong nhà và bị xóa ngay sau khi chấm.</p>`
      : `<p>Nghe mẫu, đọc lại, rồi so hai giọng cạnh nhau.</p><a class="btn primary" href="#/say/${set}">Đọc từng từ</a>`}</div>
    <button class="try" id="try" aria-label="Nghe câu mẫu: ${esc(w.ex)}">${w.img ? `<img src="${w.img}" alt="">` : ''}<span class="said" lang="en">${esc(w.ex)}</span><canvas></canvas><small>Chạm để nghe</small></button></section>
    <h2>Tai ai thính?</h2><p class="sub">Nghe rồi chọn đúng từ trong cặp dễ nhầm. Phân biệt được bằng tai thì đọc mới đúng được.</p><div class="duels">${gs.map(g => { const [a, b] = g.pairs[0]; return `<a href="#/ear/${g.id}"><b lang="en">${esc(a.en)} <i>hay</i> ${esc(b.en)}?</b><span>${esc(g.title)}</span></a>` }).join('')}</div>`
  $('#try').onclick = () => say(w.ex); trace($('#try canvas'), w.ex)
}
const needTls = info => info.tls ? `<p>Trình duyệt chỉ cho dùng micro qua địa chỉ bảo mật. Lần đầu máy sẽ cảnh báo vì chứng chỉ do nhà mình tự tạo: chọn Nâng cao rồi Tiếp tục.</p><a class="btn primary" href="https://${location.hostname}:${info.tls}/#/speak">Mở bản dùng được micro</a>` : '<p>Phần ghi âm chỉ dùng được trên chính máy đang chạy web, tại địa chỉ localhost.</p>'
const practice = correct => { const p = api('practice', { profile: me.id, correct }).then(r => { me = r }).catch(e => toast(e.message)).finally(() => pending.delete(p)); pending.add(p) }
async function earPage(id) {
  const g = (await api('pairs')).find(g => g.id === +id); if (!g) return go('#/speak')
  document.body.classList.add('playing'); header(); music.stop()
  cleanup = ear(app, { group: g, onExit: () => go('#/speak'), onAnswer: practice, onEnd: r => done(r.missed.length ? 'Xong một lượt' : 'Tai bạn thính lắm', `Nghe đúng ngay ${r.total - r.missed.length} trên ${r.total} lượt.${r.missed.length ? ' Cặp hay nhầm: ' + r.missed.map(p => p.map(w => w.en).join(' / ')).join(', ') + '. ' + g.tip : ''}`, g.id % 8 + 1, praise(r)) })
  const done = (h, line, nx, stamp) => finishSpeak(h, line, `#/ear/${nx}`, 'Nhóm tiếp theo', [], stamp)
}
async function sayPage(set) {
  if (!window.isSecureContext) return go('#/speak')
  const u = units.find(u => u.id === set), words = u ? u.words : shuffle(pool().filter(w => box(w))).slice(0, 12)
  if (!words.length) return go('#/speak')
  document.body.classList.add('playing'); header(); music.stop()
  if (canListen) api('listen/warm', {}).catch(() => {})
  cleanup = speaking(app, { words, grade: canListen, onExit: () => go(u ? '#/unit/' + u.id : '#/speak'), onAnswer: practice, onEnd: r => finishSpeak('Đọc xong một lượt', `Đọc đúng ngay lần đầu ${r.total - r.missed.length} trên ${r.total} từ.`, u ? '#/unit/' + u.id : '#/speak', u ? 'Về bài học' : 'Về luyện nói', r.missed, praise(r)) })
}
async function readPage(set) {
  if (!window.isSecureContext || !canListen) return go('#/speak')
  const u = units.find(u => u.id === set), words = (u ? u.words : shuffle(pool().filter(w => box(w)))).filter(w => w.ex).slice(0, u ? 200 : 10)
  if (!words.length) return go('#/speak')
  api('listen/warm', {}).catch(() => {})
  document.body.classList.add('playing'); header(); music.stop()
  cleanup = speaking(app, { words, whole: true, grade: true, onExit: () => go(u ? '#/unit/' + u.id : '#/speak'), onAnswer: practice, onEnd: r => finishSpeak('Đọc xong một lượt', `Đọc đúng ngay lần đầu ${r.total - r.missed.length} trên ${r.total} câu.`, u ? '#/unit/' + u.id : '#/speak', u ? 'Về bài học' : 'Về luyện nói', r.missed, praise(r)) })
}
const praise = r => { const k = 1 - r.missed.length / r.total; return k === 1 ? 'Giỏi' : k >= .7 ? 'Khá' : '' }
async function finishSpeak(h, line, href, label, missed = [], stamp = '') {
  await Promise.allSettled([...pending]); cleanup?.(); cleanup = null; document.body.classList.remove('playing'); header('speak'); music.play('menu')
  app.innerHTML = `<section class="result">${stamp ? `<div class="stamp" aria-label="Lời phê: ${stamp}">${stamp}</div>` : ''}<h1>${h}</h1><p>${esc(line)}</p><p class="sub">Hôm nay: ${me.xpToday}/${me.goal} điểm</p>${bar(me.xpToday, me.goal)}<div class="row"><a class="btn primary" href="${href}">${label}</a><button id="redo">Làm lại</button></div>${missed.length ? `<h2>Từ cần đọc lại</h2>${list(missed)}` : ''}</section>`
  bindList(); $('#redo').onclick = route
}

async function progressPage() {
  const [info] = await Promise.all([api('info'), refresh()]); header('progress')
  const all = pool(), seen = all.filter(w => box(w)), groups = [['Mới gặp', 0, 0], ['Đang nhớ', 1, 2], ['Nhớ khá', 3, 4], ['Nhớ lâu', 5, 6]].map(([n, a, b]) => [n, seen.filter(w => box(w).box >= a && box(w).box <= b).length])
  const hard = seen.filter(w => box(w).wrong > 0).sort((a, b) => box(b).wrong - box(a).wrong).slice(0, 10)
  const days = new Map(st.days.map(d => [d.day, d])), cal = [], [y, m, d] = st.today.split('-').map(Number), dow = (new Date(y, m - 1, d).getDay() + 6) % 7
  for (let i = 27 + dow; i >= 0; i--) { const t = new Date(y, m - 1, d - i), k = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`, xp = days.get(k)?.xp ?? 0; cal.push(`<li class="${xp >= me.goal ? 'full' : xp ? 'some' : ''}" title="${t.getDate()}/${t.getMonth() + 1}: ${xp} điểm">${t.getDate()}</li>`) }
  app.innerHTML = `<h1>${me.streak ? `${me.streak} ngày học liền` : 'Học hôm nay để mở chuỗi ngày'}</h1><section class="cols"><div><h2>Bốn tuần gần đây</h2><ol class="cal"><li class="h">T2</li><li class="h">T3</li><li class="h">T4</li><li class="h">T5</li><li class="h">T6</li><li class="h">T7</li><li class="h">CN</li>${cal.join('')}</ol><p class="sub">Ô tô kín là ngày đạt mục tiêu, ô gạch là ngày có học.</p></div>
  <div><h2>${seen.length} trên ${all.length} từ đã gặp</h2><dl class="boxes">${groups.map(([n, c]) => `<dt>${n}</dt><dd>${bar(c, seen.length)}<b>${c}</b></dd>`).join('')}</dl><h2>Mục tiêu mỗi ngày</h2><form id="goal"><label for="gl">Điểm mỗi ngày</label><input id="gl" type="number" min="5" max="500" value="${me.goal}"><button>Lưu</button></form><p class="sub">Tự nhớ đúng một từ được 2 điểm, chép lại được 1 điểm.</p></div></section>
  ${hard.length ? `<h2>Hay sai nhất</h2>${list(hard)}` : ''}<h2>Sao lưu</h2><p class="sub">Máy tự lưu một bản mỗi ngày${info.backup ? `, gần nhất là ${info.backup.split('-').reverse().join('/')}` : ''}. Thỉnh thoảng hãy tải một bản cất ở chỗ khác, phòng khi hỏng ổ cứng. File chứa tiến độ của cả nhà.</p><a class="btn" href="/api/backup" download>Tải bản sao lưu</a><p><button class="danger" id="del">Xóa vở của ${esc(me.name)}</button></p>`
  bindList()
  $('#goal').onsubmit = async e => { e.preventDefault(); try { me = await api('profiles/goal', { profile: me.id, goal: +$('#gl').value }); toast('Đã lưu mục tiêu') } catch (x) { toast(x.message) } }
  $('#del').onclick = async () => { if (!confirm(`Xóa vĩnh viễn toàn bộ tiến độ của ${me.name}?`)) return; try { await api('profiles/delete', { profile: me.id }); store.set('me', null); go('#/who') } catch (x) { toast(x.message) } }
}

function addPage() {
  header('add')
  app.innerHTML = `<h1>Thêm bộ từ của nhà mình</h1><form id="add"><label for="tt">Tên bộ từ</label><input id="tt" maxlength="60" required placeholder="Ví dụ: Bài 5 sách của con"><label for="ls">Mỗi dòng một từ, các phần cách nhau bằng dấu |</label><textarea id="ls" rows="10" required spellcheck="false" placeholder="kettle | ấm đun nước | The kettle is boiling. | Ấm nước đang sôi.\nfan | cái quạt"></textarea><p class="sub">Bắt buộc có từ và nghĩa. Câu ví dụ và bản dịch có thể bỏ trống. Dán từ Excel cũng được. Phiên âm và giọng đọc được tạo tự động.</p><p id="err" role="alert"></p><button class="primary">Lưu bộ từ</button></form>`
  $('#add').onsubmit = async e => {
    e.preventDefault(); $('#err').textContent = ''
    const words = $('#ls').value.split('\n').filter(l => l.trim()).map(l => { const [en, vi, ex, exVi] = l.split(l.includes('\t') ? '\t' : '|').map(s => s.trim()); return { en, vi, ex, exVi } })
    try { const r = await api('custom', { title: $('#tt').value, words }); await load(); go('#/unit/' + r.id) } catch (x) { $('#err').textContent = x.message }
  }
}

// Chạy lần lượt: bấm chuyển trang nhanh thì trang cũ tải xong muộn không ghi đè trang mới
let routing = Promise.resolve()
const route = () => routing = routing.then(render)
async function render() {
  cleanup?.(); cleanup = null; hush(); document.body.classList.remove('playing'); scrollTo(0, 0)
  const [, page, a, b] = location.hash.split('/')
  if (!['play', 'ear', 'say', 'read'].includes(page)) music.play('menu')
  try {
    if (!me && page !== 'who') { const id = +store.get('me'), p = id && (await api('profiles')).find(p => p.id === id); if (!p) return go('#/who'); me = p; await refresh() }
    await ({ who: whoPage, units: unitsPage, unit: () => unitPage(a), play: () => playPage(a, b), speak: speakPage, ear: () => earPage(a), say: () => sayPage(a), read: () => readPage(a), progress: progressPage, add: addPage }[page] ?? homePage)()
  } catch (e) { app.innerHTML = `<h1>Chưa tải được trang</h1><p>${esc(e.message)}</p><button class="primary" onclick="location.reload()">Thử lại</button>` }
}
addEventListener('hashchange', route)
const kb = () => document.body.classList.toggle('kb', (visualViewport?.height ?? innerHeight) < 540)
visualViewport?.addEventListener('resize', kb); kb()
load().then(route, e => { app.innerHTML = `<h1>Chưa tải được trang</h1><p>${esc(e.message)}</p>` })
