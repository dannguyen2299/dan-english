// Trình duyệt chỉ cho dùng micro trên localhost hoặc HTTPS, nên điện thoại cần thêm cổng HTTPS với chứng chỉ tự tạo.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
export function cert(dir, ips) {
  const key = path.join(dir, 'key.pem'), crt = path.join(dir, 'cert.pem')
  if (!fs.existsSync(crt) || !fs.existsSync(key)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '820', '-subj', '/CN=Vo Tu Vung', '-addext', `subjectAltName=${['DNS:localhost', 'IP:127.0.0.1', ...ips.map(i => 'IP:' + i)].join(',')}`, '-addext', 'extendedKeyUsage=serverAuth', '-keyout', key, '-out', crt], { stdio: 'pipe' })
    fs.chmodSync(key, 0o600)
  }
  return { key: fs.readFileSync(key), cert: fs.readFileSync(crt) }
}
