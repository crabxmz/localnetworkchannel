const express = require('express');
const { Server } = require('socket.io');
const http = require('http');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { pipeline } = require('stream/promises');
const { randomUUID } = require('crypto');

const PORT = process.env.PORT || 3000;
const MAX_FILE_SIZE = 10 * 1024 ** 3; // 10 GB
const MAX_MESSAGES = 100;
// Not os.tmpdir(): on many Linux systems that is RAM, too small for 10 GB files.
const FILE_DIR = path.resolve(process.env.UPLOAD_DIR || __dirname, `lan-chat-files-${PORT}`);

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 50e6 });
server.requestTimeout = 0; // Node's default aborts any upload that takes over 5 minutes

const files = new Map(); // id -> { id, name, size, type }
const history = [];
let lastId = Date.now(); // keeps ids increasing across restarts

app.use(express.static(path.join(__dirname, 'public')));

// The request body is the file itself, streamed straight to disk.
app.put('/upload', async (req, res) => {
  const fail = (status, error) => res.status(status).set('Connection', 'close').json({ error });
  const size = Number(req.headers['content-length']); // Node rejects bodies that don't match this
  if (Number.isNaN(size)) return fail(411, 'Missing file size');
  if (size > MAX_FILE_SIZE) return fail(413, 'File is larger than 10 GB');

  const id = randomUUID();
  const target = path.join(FILE_DIR, id);
  try {
    const disk = await fs.promises.statfs(FILE_DIR);
    if (size > disk.bavail * disk.bsize) return fail(507, 'Server disk is full');
    await pipeline(req, fs.createWriteStream(target));
  } catch (error) {
    fs.rm(target, { force: true }, () => {});
    if (!res.destroyed) fail(500, 'Upload failed');
    return;
  }
  const type = /^[\w.+-]+\/[\w.+-]+/.exec(req.headers['content-type'])?.[0] || 'application/octet-stream';
  files.set(id, { id, name: String(req.query.name || 'file'), size, type });
  res.json({ id });
});

// Always sent as an attachment, so an uploaded HTML file can't run as a page of this app.
app.get('/files/:id', (req, res) => {
  const file = files.get(req.params.id);
  if (!file) return res.status(404).send('This file is no longer available');
  res.type(file.type).set('X-Content-Type-Options', 'nosniff');
  res.download(file.id, file.name, { root: FILE_DIR });
});

function post(message) {
  message = { ...message, id: ++lastId, time: Date.now() };
  io.emit('message', message);
  history.push(message);
  if (history.length > MAX_MESSAGES) {
    const { file } = history.shift();
    if (file && files.delete(file.id)) fs.rm(path.join(FILE_DIR, file.id), { force: true }, () => {});
  }
}

io.on('connection', (socket) => {
  const { id: from, name } = socket.handshake.auth;
  const user = `${String(name || 'Guest').slice(0, 40)} (${socket.handshake.address.replace('::ffff:', '')})`;
  const announce = (action) => io.emit('system', { text: `${user} ${action}`, online: io.sockets.sockets.size });

  socket.emit('init', { history, maxFileSize: MAX_FILE_SIZE });
  announce('joined');

  socket.on('text', (text) => {
    if (typeof text === 'string' && text.trim()) post({ from, user, text });
  });
  socket.on('file', (id) => {
    if (files.has(id)) post({ from, user, file: files.get(id) });
  });
  socket.on('typing', (on) => socket.broadcast.emit('typing', { user, on }));
  socket.on('disconnect', () => {
    io.emit('typing', { user, on: false });
    announce('left');
  });
});

server.listen(PORT, '0.0.0.0', () => {
  // History doesn't survive a restart, so files from the last run are unreachable.
  fs.rmSync(FILE_DIR, { recursive: true, force: true });
  fs.mkdirSync(FILE_DIR, { recursive: true });

  console.log(`Local:   http://localhost:${PORT}`);
  for (const { family, internal, address } of Object.values(os.networkInterfaces()).flat()) {
    if (family === 'IPv4' && !internal) console.log(`Network: http://${address}:${PORT}`);
  }
  console.log(`Files:   ${FILE_DIR}`);
});
