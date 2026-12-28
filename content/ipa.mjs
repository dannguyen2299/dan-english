// Phiên âm Anh-Mỹ theo ký hiệu quen thuộc trong từ điển học sinh (/ʌ/, /ɜr/, /r/, /l/, /e/).
import fs from 'node:fs'
// Từ điển gốc sai nghĩa, thiếu âm hoặc dùng cách đọc ít gặp
const FIX = { wind: 'wɪnd', printer: 'ˈprɪntər', estimate: 'ˈestəmət', engineer: 'ˌendʒəˈnɪr', umbrella: 'ʌmˈbrelə', arrival: 'əˈraɪvəl', museum: 'mjuˈziəm', backup: 'ˈbækˌʌp', headache: 'ˈhedˌeɪk', government: 'ˈɡʌvərnmənt', whisper: 'ˈwɪspər', white: 'waɪt', database: 'ˈdeɪtəˌbeɪs', review: 'rɪˈvju', walk: 'wɔk', law: 'lɔ', coffee: 'ˈkɔfi', cough: 'kɔf', tomato: 'təˈmeɪˌtoʊ', interrupt: 'ˌɪntəˈrʌpt', new: 'nu', live: 'lɪv', read: 'rid', use: 'juz', close: 'kloʊz', present: 'ˈprezənt', lead: 'lid', record: 'ˈrekərd', increase: 'ɪnˈkris', because: 'bɪˈkɔz', wallet: 'ˈwɑlət', salary: 'ˈsæləri', postpone: 'poʊstˈpoʊn', temperature: 'ˈtemprətʃər', hospital: 'ˈhɑspɪtəl', explain: 'ɪkˈspleɪn' }
const V = 'aeiouɑɔəɛɪʊæɝʌɜ'
export function tidy(p) {
  p = p.replace(new RegExp(`([ˈˌ][^${V}ˈˌ]*)ə`, 'g'), '$1ʌ').replace(new RegExp(`([ˈˌ][^${V}ˈˌ]*)ɝ`, 'g'), '$1ɜr')
    .replace(/ɝ/g, 'ər').replace(/ɹ/g, 'r').replace(/ɫ/g, 'l').replace(/ɛ/g, 'e')
  const syl = p.replace(/aɪ|aʊ|eɪ|oʊ|ɔɪ/g, 'a').match(new RegExp(`[${V}]`, 'g'))?.length ?? 0
  return syl === 1 ? p.replace('ˈ', '') : p // từ một âm tiết không cần dấu trọng âm
}
const map = new Map(fs.readFileSync(import.meta.dirname + '/ipa_en_US.txt', 'utf8').split('\n').filter(Boolean)
  .map(l => { const [w, p] = l.split('\t'); return [w, p.split(',')[0].trim().replaceAll('/', '')] }))
/** Trả về "/.../", hoặc '' nếu có từ không tra được. */
export function ipaOf(en) {
  const p = en.toLowerCase().split(/[\s-]+/).map(w => FIX[w] ?? (map.has(w) ? tidy(map.get(w)) : null))
  return p.every(Boolean) ? `/${p.join(' ')}/` : ''
}
