import test from 'node:test'
import assert from 'node:assert/strict'
import { next, streak, dayKey, INTERVALS } from '../server/srs.mjs'
const at = (d, h = 10) => new Date(2026, 0, d, h).getTime()
const ok = { kind: 'recall', correct: true }, no = { kind: 'recall', correct: false }
test('đúng thì lên hộp và hẹn ngày ôn', () => { const a = next(null, ok, at(1)); assert.equal(a.box, 1); assert.equal(a.due, at(2, 0)) })
test('đúng nhiều lần cùng ngày không cộng dồn', () => { const a = next(next(null, ok, at(1)), ok, at(1, 11)); assert.equal(a.box, 1); assert.equal(a.right, 2) })
test('sai thì tụt hộp và phải ôn ngay', () => { const a = next({ box: 4, due: at(9), right: 4, wrong: 0 }, no, at(1)); assert.equal(a.box, 2); assert.ok(a.due <= at(1)) })
test('chỉ xem thì không lên hộp nhưng vào hàng ôn', () => { const a = next(null, { kind: 'seen', correct: true }, at(1)); assert.equal(a.box, 0); assert.ok(a.due <= at(1)) })
test('hộp có trần', () => { let p = null; for (let i = 0; i < 12; i++) p = next(p, ok, p ? p.due : at(1)); assert.equal(p.box, INTERVALS.length - 1) })
test('chuỗi ngày', () => { const d = [1, 2, 3].map(x => dayKey(at(x))); assert.equal(streak(d, at(3)), 3); assert.equal(streak(d, at(4)), 3); assert.equal(streak(d, at(5)), 0) })
