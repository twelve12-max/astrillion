// Astrillion LAN multiplayer server — Node.js standard library only (no npm install).
// Serves this folder (index.html + questions CSV), announces rooms over UDP
// broadcast every 1 second, and relays lobby/game/results messages between
// players on the same Wi-Fi over a WebSocket (/mp).
//
// Run on the host device:   node server.js
// Then open the printed http://<lan-ip>:8787 address on every device.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const dgram = require('dgram');
const os = require('os');

const ROOT = __dirname;
const PORT = parseInt(process.env.PORT || '8787', 10);
const UDP_PORT = parseInt(process.env.UDP_PORT || '48710', 10);

function lanIp() {
  const ifs = os.networkInterfaces();
  for (const name of Object.keys(ifs)) {
    for (const a of ifs[name] || []) {
      if (a.family === 'IPv4' && !a.internal) return a.address;
    }
  }
  return '127.0.0.1';
}

// ---------------- Rooms ----------------
const rooms = new Map(); // code -> room
const conns = new Set();

function playersList(room) {
  return [...room.members.values()]
    .filter(m => !m.left)
    .map(m => ({ id: m.id, name: m.name, host: !!m.host }));
}
function rankedResults(room) {
  const all = [...room.members.values()];
  all.sort((a, b) =>
    (b.finished - a.finished) ||
    (b.score - a.score) ||
    ((a.timeMs || Infinity) - (b.timeMs || Infinity)));
  return all.map((m, i) => ({
    rank: i + 1, id: m.id, name: m.name, host: !!m.host,
    score: m.score || 0, feet: m.feet || 0, timeMs: m.timeMs || 0,
    finished: !!m.finished, left: !!m.left,
  }));
}
function checkComplete(room) {
  if (!room || room.deleted || room.phase !== 'playing') return;
  const active = [...room.members.values()].filter(m => !m.left);
  if (active.length && active.every(m => m.finished)) {
    room.phase = 'results';
    broadcast(room, { t: 'results', results: rankedResults(room) });
  }
}

// ---------------- WebSocket (minimal RFC 6455, server side) ----------------
function wsAccept(key) {
  return crypto.createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
}
function encodeFrame(payload, opcode = 1) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload));
  let head;
  if (data.length < 126) { head = Buffer.from([0x80 | opcode, data.length]); }
  else if (data.length < 65536) {
    head = Buffer.alloc(4); head[0] = 0x80 | opcode; head[1] = 126; head.writeUInt16BE(data.length, 2);
  } else {
    head = Buffer.alloc(10); head[0] = 0x80 | opcode; head[1] = 127; head.writeBigUInt64BE(BigInt(data.length), 2);
  }
  return Buffer.concat([head, data]);
}
function send(conn, obj) {
  if (conn.socket.writable) conn.socket.write(encodeFrame(JSON.stringify(obj)));
}
function broadcast(room, obj, exceptId) {
  for (const m of room.members.values()) {
    if (m.left || !m.conn || m.id === exceptId) continue;
    send(m.conn, obj);
  }
}
function feedFrames(conn, chunk) {
  conn.buf = Buffer.concat([conn.buf, chunk]);
  for (;;) {
    const buf = conn.buf;
    if (buf.length < 2) return;
    const fin = (buf[0] & 0x80) !== 0;
    const op = buf[0] & 0x0f;
    const masked = (buf[1] & 0x80) !== 0;
    let len = buf[1] & 0x7f;
    let off = 2;
    if (len === 126) { if (buf.length < off + 2) return; len = buf.readUInt16BE(off); off += 2; }
    else if (len === 127) {
      if (buf.length < off + 8) return;
      const big = buf.readBigUInt64BE(off); off += 8;
      if (big > 10 * 1024 * 1024) { conn.socket.destroy(); return; }
      len = Number(big);
    }
    let mask = null;
    if (masked) { if (buf.length < off + 4) return; mask = buf.slice(off, off + 4); off += 4; }
    if (buf.length < off + len) return;
    let payload = buf.slice(off, off + len);
    conn.buf = buf.slice(off + len);
    if (mask) { payload = Buffer.from(payload); for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4]; }

    if (op === 9) { conn.socket.write(encodeFrame(payload, 10)); continue; } // ping -> pong
    if (op === 8) { try { conn.socket.write(encodeFrame(payload, 8)); } catch (e) {} conn.socket.end(); cleanup(conn); return; }
    if (op === 0 || op === 1 || op === 2) { // text / continuation
      conn.frag.push(payload);
      if (!fin) continue;
      const full = Buffer.concat(conn.frag).toString('utf8');
      conn.frag = [];
      if (op === 2) continue;
      let msg;
      try { msg = JSON.parse(full); } catch (e) { continue; }
      handleMessage(conn, msg);
    }
  }
}

// ---------------- Room logic ----------------
function cleanup(conn) {
  if (conn.cleaned) return;
  conn.cleaned = true;
  conns.delete(conn);
  const room = conn.room;
  if (!room || room.deleted) return;
  const member = room.members.get(conn.id);
  if (!member) return;
  if (member.host) {
    room.deleted = true;
    rooms.delete(room.code); // stops UDP announcements for this room
    broadcast(room, { t: 'host-left' });
    for (const m of room.members.values()) {
      if (m.conn && m.conn !== conn && m.conn.socket.writable) m.conn.socket.end();
    }
    room.members.clear();
  } else {
    member.left = true;
    member.conn = null;
    if (room.phase === 'lobby') broadcast(room, { t: 'lobby', players: playersList(room) });
    else if (room.phase === 'playing') {
      broadcast(room, { t: 'player-left', id: conn.id, players: playersList(room) });
      checkComplete(room); // remaining players are not stuck waiting
    } else if (room.phase === 'results') {
      broadcast(room, { t: 'lobby', players: playersList(room) });
    }
  }
}

function handleMessage(conn, msg) {
  if (!msg || typeof msg.t !== 'string') return;
  const name = String(msg.name || 'Player').slice(0, 18) || 'Player';

  if (msg.t === 'host') {
    let code = String(msg.code || '');
    if (!code) {
      do { code = String(crypto.randomInt(0, 1000000)).padStart(6, '0'); } while (rooms.has(code));
    }
    if (!/^\d{6}$/.test(code)) return send(conn, { t: 'error', msg: 'Invalid room code.' });
    if (rooms.has(code)) return send(conn, { t: 'error', msg: 'That room code is already in use.' });
    const room = { code, hostId: conn.id, phase: 'lobby', seed: null, members: new Map(), deleted: false };
    const member = { id: conn.id, name, host: true, conn, finished: false, score: 0, feet: 0, timeMs: 0, left: false };
    room.members.set(conn.id, member);
    conn.room = room; conn.member = member;
    rooms.set(code, room);
    send(conn, { t: 'hosted', id: conn.id, code, players: playersList(room) });
    return;
  }

  const room = conn.room;
  if (!room || room.deleted) {
    if (msg.t === 'join') send(conn, { t: 'error', msg: 'Room not found on this Wi-Fi network' });
    return;
  }
  const member = room.members.get(conn.id);
  if (!member) return;

  switch (msg.t) {
    case 'join': {
      // handled below (join arrives before conn.room is set)
      break;
    }
    case 'start': {
      if (!member.host) return send(conn, { t: 'error', msg: 'Only the host can start the game.' });
      if (playersList(room).length < 2) return send(conn, { t: 'error', msg: 'At least 2 players are needed to start.' });
      room.phase = 'playing';
      room.seed = (typeof msg.seed === 'number' ? msg.seed : 0) >>> 0;
      room.questionSubmissions = new Map();
      for (const m of room.members.values()) { m.finished = false; m.score = 0; m.feet = 0; m.timeMs = 0; }
      broadcast(room, { t: 'start', seed: room.seed, players: playersList(room) });
      break;
    }
    case 'status': {
      if (room.phase !== 'playing') break;
      member.feet = msg.feet | 0; member.score = msg.score | 0; member.qIndex = msg.qIndex | 0;
      broadcast(room, { t: 'progress', id: conn.id, name: member.name, feet: member.feet, score: member.score, qIndex: member.qIndex, finished: false }, conn.id);
      break;
    }
    case 'finish': {
      if (room.phase !== 'playing') break;
      member.finished = true;
      member.score = msg.score | 0; member.feet = msg.feet | 0; member.timeMs = msg.timeMs | 0;
      broadcast(room, { t: 'finished', id: conn.id, name: member.name, score: member.score, feet: member.feet, finished: true, players: playersList(room) });
      checkComplete(room);
      break;
    }
    case 'q-submit': {
      if (room.phase !== 'playing') break;
      if (!room.questionSubmissions) room.questionSubmissions = new Map();
      if (room.questionSubmissions.has(conn.id)) break;
      room.questionSubmissions.set(conn.id, {
        id: conn.id, name: member.name, input: String(msg.input || ''),
        gained: msg.gained | 0, tier: String(msg.tier || 'No signal'),
        score: msg.score | 0, qIndex: msg.qIndex | 0,
      });
      const active = [...room.members.values()].filter(m => !m.left);
      broadcast(room, { t: 'question-progress', submitted: room.questionSubmissions.size, total: active.length });
      if (active.length && active.every(m => room.questionSubmissions.has(m.id))) {
        const results = active.map(m => room.questionSubmissions.get(m.id));
        room.questionSubmissions.clear();
        broadcast(room, { t: 'question-results', results });
      }
      break;
    }
    case 'again': {
      if (!member.host) return send(conn, { t: 'error', msg: 'Only the host can restart the room.' });
      room.phase = 'lobby';
      for (const m of room.members.values()) { m.finished = false; m.score = 0; m.feet = 0; m.timeMs = 0; m.qIndex = 0; }
      broadcast(room, { t: 'lobby-reset', players: playersList(room) });
      break;
    }
    case 'again-request': {
      const host = room.members.get(room.hostId);
      if (host && host.conn) send(host.conn, { t: 'again-request', id: conn.id });
      break;
    }
    case 'leave': {
      cleanup(conn);
      conn.socket.end();
      break;
    }
  }
}

// join is handled before conn.room exists; intercept at feed level via wrapper:
const _handleMessage = handleMessage;
handleMessage = function (conn, msg) {
  if (msg && msg.t === 'join' && !conn.room) {
    const code = String(msg.code || '');
    const room = rooms.get(code);
    if (!room || room.deleted) return send(conn, { t: 'error', msg: 'Room not found on this Wi-Fi network' });
    if (room.phase !== 'lobby') return send(conn, { t: 'error', msg: 'That room has already started.' });
    const name = String(msg.name || 'Player').slice(0, 18) || 'Player';
    const member = { id: conn.id, name, host: false, conn, finished: false, score: 0, feet: 0, timeMs: 0, left: false };
    room.members.set(conn.id, member);
    conn.room = room; conn.member = member;
    send(conn, { t: 'joined', id: conn.id, code, players: playersList(room) });
    broadcast(room, { t: 'lobby', players: playersList(room) }, conn.id);
    return;
  }
  return _handleMessage(conn, msg);
};

// ---------------- HTTP static + WebSocket upgrade ----------------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const httpServer = http.createServer((req, res) => {
  let urlPath;
  try { urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { urlPath = '/'; }
  if (urlPath === '/') urlPath = '/index.html';
  const file = path.normalize(path.join(ROOT, urlPath));
  if (!file.startsWith(ROOT)) { res.writeHead(403).end('Forbidden'); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});
httpServer.on('upgrade', (req, socket) => {
  let urlPath = '';
  try { urlPath = new URL(req.url, 'http://x').pathname; } catch (e) {}
  const key = req.headers['sec-websocket-key'];
  if (urlPath !== '/mp' || !key) { console.log(`Rejected non-multiplayer upgrade from ${socket.remoteAddress} (${urlPath || '/'})`); socket.destroy(); return; }
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${wsAccept(key)}\r\n\r\n`);
  const conn = { id: crypto.randomUUID(), socket, buf: Buffer.alloc(0), frag: [], room: null, member: null, cleaned: false };
  conns.add(conn);
  console.log(`Player connected from ${socket.remoteAddress} (${conns.size} online)`);
  socket.on('data', chunk => { try { feedFrames(conn, chunk); } catch (e) { socket.destroy(); } });
  socket.on('close', () => cleanup(conn));
  socket.on('error', () => cleanup(conn));
});
httpServer.on('error', err => {
  console.error(`HTTP server error: ${err.message}`);
  if (err.code === 'EADDRINUSE') console.error(`Port ${PORT} is already in use — set PORT to a free port.`);
});

// ---------------- UDP broadcast announcement (every 1 second) ----------------
const udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
udp.on('error', err => console.error(`UDP socket error (broadcast disabled): ${err.message}`));
udp.on('message', (data, rinfo) => {
  // Native/external listeners may ping for discovery; answer with active rooms.
  try {
    const ping = JSON.parse(data.toString());
    if (ping && ping.type === 'astrillion-discover') announce(rinfo.address, rinfo.port);
  } catch (e) { /* ignore non-JSON */ }
});
udp.bind(UDP_PORT, '0.0.0.0', () => {
  try { udp.setBroadcast(true); } catch (e) {}
  console.log(`UDP announcements on 255.255.255.255:${UDP_PORT} every 1s (for native listeners; browsers discover rooms by code via this server)`);
});
function announce(addr, port) {
  const payloads = [];
  for (const room of rooms.values()) {
    if (room.deleted) continue;
    payloads.push(Buffer.from(JSON.stringify({
      type: 'astrillion-room', code: room.code,
      hostIp: lanIp(), host: lanIp(), port: PORT, wsPort: PORT, udpPort: UDP_PORT,
      players: playersList(room).length, phase: room.phase, ts: Date.now(),
    })));
  }
  for (const p of payloads) {
    if (addr && port) udp.send(p, port, addr, () => {});
    else udp.send(p, UDP_PORT, '255.255.255.255', () => {});
  }
}
const announceTimer = setInterval(() => { if (rooms.size) announce(); }, 1000);

// ---------------- Start / shutdown ----------------
httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`Astrillion LAN server ready.`);
  console.log(`  On this device:  http://localhost:${PORT}`);
  console.log(`  On this Wi-Fi:   http://${lanIp()}:${PORT}   <- open this on phones/other computers, then Multiplayer -> Host/Join`);
});
let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n${signal} received — closing room(s) and all ports…`);
  clearInterval(announceTimer);
  for (const room of rooms.values()) {
    room.deleted = true;
    broadcast(room, { t: 'host-left' });
  }
  rooms.clear();
  for (const c of conns) { try { c.socket.destroy(); } catch (e) {} }
  try { udp.close(); } catch (e) {}
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
