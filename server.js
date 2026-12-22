// Blocky Royale – máy chủ chơi mạng (không cần thư viện ngoài).
// Chạy: node server.js   (đổi cổng: PORT=4000 node server.js)
// Máy chủ chỉ phục vụ index.html và chuyển tiếp tin nhắn giữa chủ phòng và người chơi.
// Toàn bộ luật chơi (bot, vòng bo, sát thương, loot) chạy trong trình duyệt của chủ phòng.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const PORT = +process.env.PORT || 3000;
// Địa chỉ công khai: Render tự đặt RENDER_EXTERNAL_URL; nơi khác có thể đặt PUBLIC_URL.
const PUBLIC_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');
const MAX_PEERS = 15;           // tối đa 16 người thật mỗi phòng (1 chủ + 15)
const MAX_FRAME = 1 << 20;      // 1 MiB mỗi tin nhắn
const MAX_BUFFERED = 8 << 20;   // ngắt người chơi nếu mạng quá chậm
const MAX_ROOMS = 300;          // giới hạn số phòng cùng lúc trên server công khai
const MAX_CONN_PER_IP = 24;     // chống một máy mở quá nhiều kết nối
const MAX_MSG_PER_SEC = 240;    // chống spam tin nhắn
const PING_EVERY = 20000;       // giữ kết nối sống qua proxy của Render
const DEAD_AFTER = 65000;       // không thấy phản hồi thì ngắt
const rooms = new Map();
const clients = new Set();
const perIp = new Map();
let nextId = 0;

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok ' + rooms.size + ' rooms, ' + clients.size + ' players'); return; }
  if (url === '/' || url === '/index.html') {
    fs.readFile(path.join(__dirname, 'index.html'), (err, buf) => {
      if (err) { res.writeHead(500); res.end('Không tìm thấy index.html'); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(buf);
    });
    return;
  }
  res.writeHead(404); res.end('Not found');
});

server.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key'];
  if (req.url.split('?')[0] !== '/ws' || !key) { sock.destroy(); return; }
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  if ((perIp.get(ip) || 0) >= MAX_CONN_PER_IP) { sock.end('HTTP/1.1 429 Too Many Requests\r\n\r\n'); return; }
  perIp.set(ip, (perIp.get(ip) || 0) + 1);
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  sock.setNoDelay(true);
  const cl = { sock, ip, id: ++nextId, room: null, buf: Buffer.alloc(0), frag: [], alive: true, name: '', seen: Date.now(), msgs: 0, msgT: Date.now() };
  clients.add(cl);
  sock.on('data', d => { cl.seen = Date.now(); cl.buf = cl.buf.length ? Buffer.concat([cl.buf, d]) : d; parse(cl); });
  sock.on('close', () => drop(cl));
  sock.on('error', () => drop(cl));
});

function parse(cl) {
  while (cl.alive) {
    const b = cl.buf;
    if (b.length < 2) return;
    const fin = b[0] & 0x80, op = b[0] & 0x0f, masked = b[1] & 0x80;
    let len = b[1] & 0x7f, off = 2;
    if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (b.length < 10) return; if (b.readUInt32BE(2)) { drop(cl); return; } len = b.readUInt32BE(6); off = 10; }
    if (len > MAX_FRAME || !masked) { drop(cl); return; }
    const maskAt = off; off += 4;
    if (b.length < off + len) return;
    const data = Buffer.from(b.subarray(off, off + len));
    for (let i = 0; i < data.length; i++) data[i] ^= b[maskAt + (i & 3)];
    cl.buf = b.subarray(off + len);
    if (op === 8) { drop(cl); return; }
    if (op === 9) { frame(cl, data, 10); continue; }
    if (op === 10) continue;
    if (op === 0 || op === 1) {
      cl.frag.push(data);
      if (fin) { const msg = Buffer.concat(cl.frag).toString('utf8'); cl.frag = []; onMsg(cl, msg); }
    }
  }
}

function frame(cl, data, op = 1) {
  if (!cl.alive) return;
  if (cl.sock.writableLength > MAX_BUFFERED) { drop(cl); return; }
  const p = Buffer.isBuffer(data) ? data : Buffer.from(data);
  let h;
  if (p.length < 126) h = Buffer.from([0x80 | op, p.length]);
  else if (p.length < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(p.length, 2); }
  else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeUInt32BE(0, 2); h.writeUInt32BE(p.length, 6); }
  cl.sock.write(Buffer.concat([h, p]));
}
const send = (cl, obj) => frame(cl, JSON.stringify(obj));

function roomCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c;
  do { c = ''; for (let i = 0; i < 4; i++) c += A[Math.random() * A.length | 0]; } while (rooms.has(c));
  return c;
}

function onMsg(cl, raw) {
  const now = Date.now();
  if (now - cl.msgT > 1000) { cl.msgT = now; cl.msgs = 0; }
  if (++cl.msgs > MAX_MSG_PER_SEC) return;
  let m;
  try { m = JSON.parse(raw); } catch (e) { return; }
  if (!m || typeof m !== 'object') return;
  const r = cl.room;
  if (!r) {
    const name = String(m.name || 'Noob').replace(/[\u0000-\u001f]/g, '').slice(0, 16) || 'Noob';
    const skin = String(m.skin || 'noob').slice(0, 12);
    if (m.t === 'create') {
      if (rooms.size >= MAX_ROOMS) { send(cl, { t: 'error', s: 'Máy chủ đang quá tải, thử lại sau.' }); return; }
      const room = { code: roomCode(), host: cl, peers: new Map() };
      rooms.set(room.code, room); cl.room = room; cl.name = name;
      send(cl, { t: 'created', code: room.code, cid: cl.id, ips: PUBLIC_URL ? [] : lanIPs(), port: PORT, url: PUBLIC_URL });
      console.log(`[${room.code}] ${name} tạo phòng`);
    } else if (m.t === 'join') {
      const room = rooms.get(String(m.code || '').toUpperCase());
      if (!room) { send(cl, { t: 'error', s: 'Không tìm thấy phòng ' + String(m.code || '').slice(0, 4).toUpperCase() }); return; }
      if (room.peers.size >= MAX_PEERS) { send(cl, { t: 'error', s: 'Phòng đã đầy' }); return; }
      room.peers.set(cl.id, cl); cl.room = room; cl.name = name;
      send(cl, { t: 'joined', code: room.code, cid: cl.id });
      send(room.host, { t: 'peer', cid: cl.id, name, skin });
      console.log(`[${room.code}] ${name} vào phòng (${room.peers.size + 1} người)`);
    }
    return;
  }
  if (m.d === undefined) return;
  if (cl === r.host) {
    const s = JSON.stringify(m.d);
    if (m.to != null) { const p = r.peers.get(m.to); if (p) frame(p, s); }
    else for (const p of r.peers.values()) frame(p, s);
  } else {
    frame(r.host, JSON.stringify({ from: cl.id, d: m.d }));
  }
}

function drop(cl) {
  if (!cl.alive) return;
  cl.alive = false;
  clients.delete(cl);
  const n = (perIp.get(cl.ip) || 1) - 1;
  if (n > 0) perIp.set(cl.ip, n); else perIp.delete(cl.ip);
  try { cl.sock.destroy(); } catch (e) {}
  const r = cl.room;
  if (!r) return;
  if (r.host === cl) {
    for (const p of r.peers.values()) { send(p, { t: 'hostLeft' }); p.room = null; }
    rooms.delete(r.code);
    console.log(`[${r.code}] chủ phòng rời, đóng phòng`);
  } else {
    r.peers.delete(cl.id);
    send(r.host, { t: 'peerLeft', cid: cl.id });
    console.log(`[${r.code}] ${cl.name} rời phòng`);
  }
}

function lanIPs() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces()))
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  return out;
}

// Gửi ping định kỳ: giữ kết nối qua proxy, và dọn kết nối đã chết.
setInterval(() => {
  const now = Date.now();
  for (const cl of clients) {
    if (now - cl.seen > DEAD_AFTER) drop(cl);
    else frame(cl, Buffer.alloc(0), 9);
  }
}, PING_EVERY).unref();

server.keepAliveTimeout = 120000;
server.headersTimeout = 125000;
server.listen(PORT, '0.0.0.0', () => {
  console.log('Blocky Royale đang chạy:');
  if (PUBLIC_URL) console.log(`  Công khai:     ${PUBLIC_URL}`);
  console.log(`  Máy này:      http://localhost:${PORT}`);
  if (!PUBLIC_URL) for (const ip of lanIPs()) console.log(`  Cùng mạng LAN: http://${ip}:${PORT}`);
});
process.on('SIGTERM', () => { for (const cl of clients) drop(cl); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); });
