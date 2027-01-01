// 인터넷으로 나가려는 시도를 모두 적는다 — 본 스레드와 일꾼 스레드에 함께 걸린다 (node -r 로 먼저 읽힘)
const fs = require('fs')
const note = (what) => fs.appendFileSync(process.env.NETGUARD_LOG, what + '\n')
const net = require('net')
const connect = net.Socket.prototype.connect
net.Socket.prototype.connect = function (...a) { note('connect ' + JSON.stringify(a[0])); return connect.apply(this, a) }
const dns = require('dns')
for (const k of ['lookup', 'resolve', 'resolve4']) { const f = dns[k]; dns[k] = function (...a) { note('dns ' + a[0]); return f.apply(this, a) } }
const fetch0 = globalThis.fetch
globalThis.fetch = function (...a) { note('fetch ' + String(a[0])); return fetch0.apply(this, a) }
note('guard ' + (require('worker_threads').isMainThread ? 'main' : 'worker'))
