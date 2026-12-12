// Word Ladder — multiplayer server (Node 18+). Run: npm install && npm start
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const TURN_MS = +(process.env.TURN_MS || 60000);
const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'gamedata.json'), 'utf8'));
const DICT = { 4: new Set(DATA.dict['4']), 5: new Set(DATA.dict['5']) };
const MID = { 4: new Set(DATA.mid['4']), 5: new Set(DATA.mid['5']) };
const PAIRS = { 4: DATA.pairs['4'], 5: DATA.pairs['5'] };
const AZ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

// ---------- static files ----------
const PUB = fs.existsSync(path.join(__dirname, 'public')) ? path.join(__dirname, 'public') : __dirname;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/' || !path.extname(p)) p = '/index.html';
  const file = path.normalize(path.join(PUB, p));
  if (!file.startsWith(PUB)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
});

// ---------- word helpers ----------
function neighbours(w, set) {
  const out = [];
  for (let i = 0; i < w.length; i++) for (const ch of AZ) {
    if (ch === w[i]) continue;
    const x = w.slice(0, i) + ch + w.slice(i + 1);
    if (set.has(x)) out.push(x);
  }
  return out;
}
function shortestPath(a, b) {
  for (const base of [MID[a.length], DICT[a.length]]) {
    const set = new Set(base); set.add(a); set.add(b);
    const prev = new Map([[a, null]]), q = [a];
    for (let k = 0; k < q.length; k++) {
      const w = q[k];
      if (w === b) { const p = []; let x = b; while (x) { p.unshift(x); x = prev.get(x); } return p; }
      for (const x of neighbours(w, set)) if (!prev.has(x)) { prev.set(x, w); q.push(x); }
    }
  }
  return null;
}
function dealPair(len) {
  const list = PAIRS[len].filter(p => p[2] <= 8);
  const [from, to, best] = list[Math.floor(Math.random() * list.length)];
  return { from, to, best };
}

// ---------- rooms ----------
const rooms = new Map();
function code() {
  const L = 'ABCDEFGHJKMNPQRSTUVWXYZ';
  let c; do { c = Array.from({ length: 4 }, () => L[Math.floor(Math.random() * L.length)]).join(''); } while (rooms.has(c));
  return c;
}
function newGame(room, len) {
  const g = dealPair(len);
  const prevTurn = room.game ? room.game.firstTurn + 1 : 0;
  const first = room.players.length ? prevTurn % room.players.length : 0;
  room.len = len;
  room.game = { from: g.from, to: g.to, best: g.best, round: (room.game ? room.game.round : 0) + 1,
    steps: [{ w: g.from, start: true }], turn: first, firstTurn: first, win: null, turnEnds: 0 };
  startTurn(room);
}
const cur = room => room.game.steps[room.game.steps.length - 1].w;
const done = room => cur(room) === room.game.to;
function anyoneOnline(room) { return room.players.some(p => p.sockets.size > 0); }
function startTurn(room) {
  clearTimeout(room.timer);
  const g = room.game;
  if (!g || done(room) || !room.players.length || !anyoneOnline(room)) { if (g) g.turnEnds = 0; return; }
  g.turnEnds = Date.now() + TURN_MS;
  room.timer = setTimeout(() => { if (room.game === g && !done(room)) { addSkip(room, 'time'); broadcast(room); } }, TURN_MS + 150);
}
function advance(room) { const g = room.game; g.turn = room.players.length ? (g.turn + 1) % room.players.length : 0; }
function turnPlayer(room) { return room.players[room.game.turn % room.players.length]; }
function addSkip(room, why, tryWord, pos) {
  const p = turnPlayer(room); if (!p) return;
  room.game.steps.push({ w: cur(room), pid: p.id, p: p.name, skip: why, try: tryWord || null, pos: pos ?? -1, turn: room.game.turn });
  advance(room); startTurn(room);
}
function addMove(room, word, pos, pl) {
  const g = room.game;
  g.steps.push({ w: word, pid: pl.id, p: pl.name, c: pos, turn: g.turn });
  if (word === g.to) finish(room); else { advance(room); startTurn(room); }
}
function finish(room) {
  const g = room.game;
  clearTimeout(room.timer); g.turnEnds = 0;
  const owner = [...g.to].map((_, i) => { for (let k = g.steps.length - 1; k > 0; k--) if (g.steps[k].c === i) return g.steps[k].pid; return null; });
  const counts = {}; room.players.forEach(p => counts[p.id] = 0);
  owner.forEach(o => { if (o) counts[o] = (counts[o] || 0) + 1; });
  const top = Math.max(0, ...Object.values(counts));
  const winners = Object.keys(counts).filter(id => counts[id] === top && top > 0);
  winners.forEach(id => { const p = room.players.find(x => x.id === id); if (p) p.score++; });
  const name = id => (room.players.find(x => x.id === id) || {}).name || 'Someone';
  g.win = { round: g.round, winners, names: winners.map(name), counts, owner, ownerNames: owner.map(o => o ? name(o) : null),
    total: g.steps.filter((s, k) => k && !s.skip).length, key: Date.now() + ':' + g.round };
}
function undo(room) {
  const g = room.game;
  if (g.steps.length < 2) return;
  if (g.win) { g.win.winners.forEach(id => { const p = room.players.find(x => x.id === id); if (p) p.score = Math.max(0, p.score - 1); }); g.win = null; }
  const last = g.steps.pop();
  g.turn = Math.min(last.turn ?? g.turn, Math.max(0, room.players.length - 1));
  startTurn(room);
}

function view(room, me) {
  const g = room.game;
  return { t: 'state', room: room.code, me, len: room.len, now: Date.now(), turnMs: TURN_MS,
    remaining: g && g.turnEnds ? Math.max(0, g.turnEnds - Date.now()) : null,
    players: room.players.map(p => ({ id: p.id, name: p.name, score: p.score, online: p.sockets.size > 0 })),
    game: g ? { from: g.from, to: g.to, best: g.best, round: g.round, steps: g.steps, turn: g.turn, win: g.win } : null };
}
function send(ws, obj) { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); }
function broadcast(room) { room.players.forEach(p => p.sockets.forEach(ws => send(ws, view(room, p.id)))); }

// ---------- sockets ----------
const wss = new WebSocketServer({ server });
wss.on('connection', ws => {
  ws.isAlive = true;
  ws.on('pong', () => ws.isAlive = true);
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'ping') return send(ws, { t: 'pong' });
    const clean = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 20);

    if (m.t === 'create' || m.t === 'join') {
      const id = String(m.id || '').slice(0, 40), name = clean(m.name) || 'Player';
      if (!id) return;
      let room;
      if (m.t === 'create') {
        room = { code: code(), players: [], game: null, len: m.len === 5 ? 5 : 4, timer: null, touched: Date.now() };
        rooms.set(room.code, room);
      } else {
        room = rooms.get(String(m.room || '').toUpperCase());
        if (!room) return send(ws, { t: 'error', code: 'noroom', msg: 'That game code was not found. It may have ended — start a new game.' });
      }
      if (ws.room && ws.room !== room) leave(ws);
      let p = room.players.find(x => x.id === id);
      const wasOnline = anyoneOnline(room);
      if (!p) { if (room.players.length >= 8) return send(ws, { t: 'error', msg: 'This game is full (8 players).' }); p = { id, name, score: 0, sockets: new Set() }; room.players.push(p); }
      else if (m.name) p.name = name;
      p.sockets.add(ws); ws.room = room; ws.pid = id; room.touched = Date.now();
      if (!room.game) newGame(room, room.len);
      else if (!wasOnline) startTurn(room);
      return broadcast(room);
    }

    const room = ws.room; if (!room) return;
    const me = room.players.find(p => p.id === ws.pid); if (!me) return;
    const g = room.game; room.touched = Date.now();

    switch (m.t) {
      case 'move': {
        if (done(room) || turnPlayer(room) !== me) return;
        const pos = m.pos | 0, ch = String(m.letter || '').toUpperCase(), w = cur(room);
        if (pos < 0 || pos >= w.length || !/^[A-Z]$/.test(ch) || w[pos] === ch) return;
        const nw = w.slice(0, pos) + ch + w.slice(pos + 1);
        if (DICT[nw.length].has(nw) || nw === g.to) addMove(room, nw, pos, me); else addSkip(room, 'word', nw, pos);
        break;
      }
      case 'accept': { // a real word that the list rejected
        const last = g.steps[g.steps.length - 1];
        if (done(room) || !last.skip || !last.try) return;
        const pl = room.players.find(p => p.id === last.pid); if (!pl) return;
        g.steps.pop(); g.turn = last.turn;
        DICT[last.try.length].add(last.try);
        addMove(room, last.try, last.pos, pl);
        break;
      }
      case 'undo': undo(room); break;
      case 'new': newGame(room, m.len === 5 ? 5 : 4); break;
      case 'rename': { const n = clean(m.name); if (n) me.name = n; break; }
      case 'resetScores': room.players.forEach(p => p.score = 0); break;
      case 'remove': {
        const i = room.players.findIndex(p => p.id === m.pid);
        if (i < 0 || room.players[i].sockets.size) return;
        room.players.splice(i, 1);
        if (g.turn > i) g.turn--;
        if (g.turn >= room.players.length) g.turn = 0;
        startTurn(room); break;
      }
      case 'hint': case 'solution': {
        const p = shortestPath(cur(room), g.to);
        return send(ws, { t: 'path', kind: m.t, path: p });
      }
      default: return;
    }
    broadcast(room);
  });
  ws.on('close', () => leave(ws));
});
function leave(ws) {
  const room = ws.room; if (!room) return;
  const p = room.players.find(x => x.id === ws.pid);
  if (p) p.sockets.delete(ws);
  ws.room = null;
  if (!anyoneOnline(room)) { clearTimeout(room.timer); if (room.game) room.game.turnEnds = 0; }
  broadcast(room);
}
setInterval(() => {
  wss.clients.forEach(ws => { if (!ws.isAlive) return ws.terminate(); ws.isAlive = false; ws.ping(); });
  const now = Date.now();
  for (const [c, r] of rooms) if (!anyoneOnline(r) && now - r.touched > 12 * 3600e3) { clearTimeout(r.timer); rooms.delete(c); }
}, 25000);

server.listen(PORT, () => console.log(`Word Ladder running on http://localhost:${PORT}`));
