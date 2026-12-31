import test from 'node:test'
import assert from 'node:assert/strict'
import { compare } from '../server/compare.mjs'
const wrong = (t, h) => compare(t, h).words.filter(w => !w.ok).map(w => w.w)
test('đọc đúng, bỏ qua dấu câu và chữ hoa', () => assert.equal(compare('My mother is a teacher.', 'my mother is a teacher').ok, true))
test('thiếu từ', () => assert.deepEqual(wrong('My mother is a teacher.', 'My mother is teacher.'), ['a']))
test('sai đuôi từ', () => { const r = compare('She has two cats.', 'She have two cat.'); assert.deepEqual(r.words.filter(w => !w.ok).map(w => w.w), ['has', 'cats.']); assert.deepEqual(r.extra, ['have', 'cat']) })
test('đọc thừa từ', () => { const r = compare('I like tea.', 'I like the tea.'); assert.equal(r.ok, false); assert.deepEqual(r.extra, ['the']); assert.ok(r.words.every(w => w.ok)) })
test('viết tắt, số, đồng âm, từ ghép', () => {
  for (const [t, h] of [["Don't run.", 'Do not run.'], ["I won't go.", 'I will not go.'], ["Let’s eat.", "Let's eat."], ['I have two cats.', 'I have 2 cats.'], ['I have two cats.', 'I have too cats.'], ['I like ice cream.', 'I like icecream.'], ['Check my backup.', 'Check my back up.'], ['A well-known song.', 'A well known song.']])
    assert.equal(compare(t, h).ok, true, `${t} / ${h}`)
})
test('im lặng', () => assert.equal(compare('I like tea.', '').words.every(w => !w.ok), true))
test('câu lặp từ vẫn đúng vị trí', () => assert.deepEqual(compare('The cat and the dog.', 'The cat and dog.').words.map(w => w.ok), [true, true, true, false, true]))
test('từ trùng tên hàm JavaScript', () => { for (const t of ['Look at the map.', 'Find and fill the box.', 'Sort the keys.', 'The constructor.']) assert.equal(compare(t, t).ok, true, t) })
