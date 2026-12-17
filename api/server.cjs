const cors = require('cors');
const express = require('express');
const https = require('node:https');
const { createHmac, randomUUID, randomBytes, scryptSync, timingSafeEqual } = require('node:crypto');
const { readFile, writeFile } = require('node:fs/promises');
const path = require('node:path');

const app = express();
const allowedWebOrigins = (process.env.API_CORS_ORIGINS || '').split(',').map((origin) => origin.trim()).filter(Boolean);
app.use(cors({
  origin(origin, callback) {
    // Native app requests normally have no Origin header. In production, web
    // origins must be explicitly allowlisted with API_CORS_ORIGINS.
    if (!origin || process.env.NODE_ENV !== 'production' || allowedWebOrigins.includes(origin)) {
      callback(null, true);
      return;
    }
    callback(new Error('Origin tidak diizinkan oleh konfigurasi API.'));
  },
}));
app.use(express.json());

const PORT = Number(process.env.API_PORT || 3001);
const HOST = process.env.API_HOST || '0.0.0.0';
const DATA_FILE = path.join(__dirname, 'data', 'schedules.json');
const TASKS_FILE = path.join(__dirname, 'data', 'tasks.json');
const USERS_FILE = path.join(__dirname, 'data', 'users.json');
const REVOKED_TOKENS_FILE = path.join(__dirname, 'data', 'revoked-tokens.json');
const PUSH_TOKENS_FILE = path.join(__dirname, 'data', 'push-tokens.json');
const DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
const TOKEN_TTL_MS = 8 * 60 * 60 * 1000;
const JWT_SECRET = process.env.JWT_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'local-development-only-change-before-deploy');
const TLS_KEY_PATH = process.env.API_TLS_KEY_PATH;
const TLS_CERT_PATH = process.env.API_TLS_CERT_PATH;
const revokedTokenIds = new Set();
let revocationsLoadPromise;

if (!JWT_SECRET) throw new Error('JWT_SECRET wajib diatur pada server produksi.');
if (process.env.NODE_ENV === 'production' && (!TLS_KEY_PATH || !TLS_CERT_PATH)) {
  throw new Error('API_TLS_KEY_PATH dan API_TLS_CERT_PATH wajib diatur pada server produksi.');
}
if (Boolean(TLS_KEY_PATH) !== Boolean(TLS_CERT_PATH)) {
  throw new Error('API_TLS_KEY_PATH dan API_TLS_CERT_PATH harus diatur berpasangan.');
}

const makePasswordHash = (password, salt = randomBytes(16).toString('hex')) => ({
  salt,
  hash: scryptSync(password, salt, 64).toString('hex'),
});

const DEMO_USERS = [
  { id: 'acc_pelajar_1', name: 'Budi Santoso', identifier: 'siswa@sekolah.id', role: 'Pelajar', ...makePasswordHash('password123') },
  { id: 'acc_mahasiswa_1', name: 'Ahmad Fikri', identifier: 'mahasiswa@kampus.ac.id', role: 'Mahasiswa', ...makePasswordHash('password123') },
];
const DEMO_USER_IDS = new Set(DEMO_USERS.map((user) => user.id));

async function readUsers() {
  try {
    const users = JSON.parse(await readFile(USERS_FILE, 'utf8'));
    if (process.env.NODE_ENV !== 'production') return users;
    const productionUsers = users.filter((user) => !DEMO_USER_IDS.has(user.id));
    if (productionUsers.length !== users.length) await writeUsers(productionUsers);
    return productionUsers;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const initialUsers = process.env.NODE_ENV === 'production' ? [] : DEMO_USERS;
    await writeUsers(initialUsers);
    return initialUsers;
  }
}

async function writeUsers(users) {
  await writeFile(USERS_FILE, `${JSON.stringify(users, null, 2)}\n`, 'utf8');
}

function encodeJwtPart(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function issueToken(user) {
  const now = Math.floor(Date.now() / 1000);
  const content = `${encodeJwtPart({ alg: 'HS256', typ: 'JWT' })}.${encodeJwtPart({
    sub: user.id,
    role: user.role,
    jti: randomUUID(),
    iat: now,
    exp: now + TOKEN_TTL_MS / 1000,
  })}`;
  const signature = createHmac('sha256', JWT_SECRET).update(content).digest('base64url');
  return `${content}.${signature}`;
}

function verifyToken(token) {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const content = `${parts[0]}.${parts[1]}`;
  const expectedSignature = createHmac('sha256', JWT_SECRET).update(content).digest();
  let actualSignature;
  let header;
  let payload;
  try {
    actualSignature = Buffer.from(parts[2], 'base64url');
    header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!header || typeof header !== 'object' || !payload || typeof payload !== 'object') return null;
  if (actualSignature.length !== expectedSignature.length || !timingSafeEqual(actualSignature, expectedSignature)) return null;
  if (header.alg !== 'HS256' || header.typ !== 'JWT' || typeof payload.sub !== 'string' || typeof payload.jti !== 'string') return null;
  if (!Number.isFinite(payload.exp) || payload.exp <= Math.floor(Date.now() / 1000)) return null;
  return payload;
}

async function loadRevocations() {
  if (!revocationsLoadPromise) {
    revocationsLoadPromise = readFile(REVOKED_TOKENS_FILE, 'utf8')
      .then((content) => JSON.parse(content))
      .catch((error) => {
        if (error.code === 'ENOENT') return [];
        throw error;
      })
      .then((ids) => {
        if (!Array.isArray(ids)) throw new Error('Format daftar token yang dicabut tidak valid.');
        ids.forEach((id) => revokedTokenIds.add(id));
      });
  }
  await revocationsLoadPromise;
}

async function requireAuth(request, response, next) {
  const authorization = request.get('Authorization') || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  const claims = match ? verifyToken(match[1]) : null;
  if (!claims) {
    return response.status(401).json({ message: 'Token tidak ada atau sudah tidak berlaku.' });
  }
  try {
    await loadRevocations();
    if (revokedTokenIds.has(claims.jti)) {
      return response.status(401).json({ message: 'Token sudah dicabut. Silakan masuk kembali.' });
    }
    request.authUserId = claims.sub;
    request.authTokenId = claims.jti;
    next();
  } catch (error) {
    next(error);
  }
}

function publicUser(user) {
  return { userId: user.id, name: user.name, identifier: user.identifier, role: user.role };
}

app.post('/api/auth/login', async (request, response, next) => {
  try {
    const { identifier, password, role } = request.body || {};
    if (typeof identifier !== 'string' || typeof password !== 'string' || !['Pelajar', 'Mahasiswa'].includes(role)) {
      return response.status(400).json({ message: 'Email, kata sandi, dan peran wajib diisi.' });
    }
    const user = (await readUsers()).find((item) => item.identifier.toLowerCase() === identifier.trim().toLowerCase() && item.role === role);
    if (!user) return response.status(401).json({ message: 'Email atau kata sandi tidak valid.' });
    const candidate = scryptSync(password, user.salt, 64);
    const stored = Buffer.from(user.hash, 'hex');
    if (candidate.length !== stored.length || !timingSafeEqual(candidate, stored)) {
      return response.status(401).json({ message: 'Email atau kata sandi tidak valid.' });
    }
    response.json({ access_token: issueToken(user), token_type: 'Bearer', expires_in: TOKEN_TTL_MS / 1000, user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

app.post('/api/auth/register', async (request, response, next) => {
  try {
    const { name, identifier, password, role } = request.body || {};
    if (typeof name !== 'string' || !name.trim() || typeof identifier !== 'string' || !identifier.trim() || typeof password !== 'string' || password.length < 6 || !['Pelajar', 'Mahasiswa'].includes(role)) {
      return response.status(400).json({ message: 'Nama, email, peran wajib diisi dan kata sandi minimal 6 karakter.' });
    }
    const users = await readUsers();
    const normalizedIdentifier = identifier.trim().toLowerCase();
    if (users.some((user) => user.identifier.toLowerCase() === normalizedIdentifier)) {
      return response.status(409).json({ message: 'Email atau username sudah terdaftar.' });
    }
    const user = {
      id: randomUUID(), name: name.trim(), identifier: identifier.trim(), role,
      ...makePasswordHash(password),
    };
    users.push(user);
    await writeUsers(users);
    response.status(201).json({ access_token: issueToken(user), token_type: 'Bearer', expires_in: TOKEN_TTL_MS / 1000, user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

app.post('/api/auth/logout', requireAuth, async (request, response, next) => {
  try {
    await loadRevocations();
    revokedTokenIds.add(request.authTokenId);
    await writeFile(REVOKED_TOKENS_FILE, `${JSON.stringify([...revokedTokenIds], null, 2)}\n`, 'utf8');
    response.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.get('/api/auth/session', requireAuth, async (request, response, next) => {
  try {
    const user = (await readUsers()).find((item) => item.id === request.authUserId);
    if (!user) return response.status(401).json({ message: 'Sesi pengguna tidak ditemukan.' });
    response.json({ user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

async function readSchedules() {
  try {
    return JSON.parse(await readFile(DATA_FILE, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    await writeSchedules([]);
    return [];
  }
}

async function writeSchedules(schedules) {
  await writeFile(DATA_FILE, `${JSON.stringify(schedules, null, 2)}\n`, 'utf8');
}

async function readTasks() {
  try { return JSON.parse(await readFile(TASKS_FILE, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; await writeFile(TASKS_FILE, '[]\n', 'utf8'); return []; }
}
async function writeTasks(tasks) { await writeFile(TASKS_FILE, `${JSON.stringify(tasks, null, 2)}\n`, 'utf8'); }

async function readPushTokens() {
  try {
    const tokens = JSON.parse(await readFile(PUSH_TOKENS_FILE, 'utf8'));
    return Array.isArray(tokens) ? tokens : [];
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    await writePushTokens([]);
    return [];
  }
}

async function writePushTokens(tokens) {
  await writeFile(PUSH_TOKENS_FILE, `${JSON.stringify(tokens, null, 2)}\n`, 'utf8');
}

function validSchedule(value) {
  return value &&
    typeof value.subject === 'string' && value.subject.trim() &&
    DAYS.includes(value.day) &&
    /^\d{2}:\d{2}$/.test(value.timeStart) &&
    /^\d{2}:\d{2}$/.test(value.timeEnd) &&
    typeof value.teacher === 'string' &&
    typeof value.room === 'string' &&
    Number.isFinite(Number(value.sks));
}

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok', service: 'calendar-schedule-api' });
});

app.get('/api/tasks', requireAuth, async (request, response, next) => {
  try { response.json((await readTasks()).filter((task) => task.userId === request.authUserId)); }
  catch (error) { next(error); }
});

app.post('/api/tasks', requireAuth, async (request, response, next) => {
  try {
    const { title, deadline, priority = 'Medium', category = 'Individu' } = request.body || {};
    if (typeof title !== 'string' || !title.trim() || typeof deadline !== 'string' || !Number.isFinite(Date.parse(deadline))) {
      return response.status(400).json({ message: 'Judul dan tenggat tugas harus diisi dengan benar.' });
    }
    const tasks = await readTasks();
    const task = { id: randomUUID(), userId: request.authUserId, title: title.trim(), deadline, priority: String(priority), category: String(category), completed: false };
    tasks.push(task); await writeTasks(tasks); response.status(201).json(task);
  } catch (error) { next(error); }
});

app.put('/api/tasks/:id', requireAuth, async (request, response, next) => {
  try {
    const { title, deadline, priority = 'Medium', category = 'Individu' } = request.body || {};
    if (typeof title !== 'string' || !title.trim() || typeof deadline !== 'string' || !Number.isFinite(Date.parse(deadline))) {
      return response.status(400).json({ message: 'Judul dan tenggat tugas harus diisi dengan benar.' });
    }
    const tasks = await readTasks();
    const index = tasks.findIndex((task) => task.id === request.params.id && task.userId === request.authUserId);
    if (index < 0) return response.status(404).json({ message: 'Tugas tidak ditemukan.' });
    tasks[index] = { ...tasks[index], title: title.trim(), deadline, priority: String(priority), category: String(category) };
    await writeTasks(tasks); response.json(tasks[index]);
  } catch (error) { next(error); }
});

app.patch('/api/tasks/:id', requireAuth, async (request, response, next) => {
  try {
    const tasks = await readTasks();
    const task = tasks.find((item) => item.id === request.params.id && item.userId === request.authUserId);
    if (!task) return response.status(404).json({ message: 'Tugas tidak ditemukan.' });
    if (typeof request.body?.completed !== 'boolean') return response.status(400).json({ message: 'Status selesai tidak valid.' });
    task.completed = request.body.completed; await writeTasks(tasks); response.json(task);
  } catch (error) { next(error); }
});

app.delete('/api/tasks/:id', requireAuth, async (request, response, next) => {
  try {
    const tasks = await readTasks();
    const remaining = tasks.filter((item) => !(item.id === request.params.id && item.userId === request.authUserId));
    if (remaining.length === tasks.length) return response.status(404).json({ message: 'Tugas tidak ditemukan.' });
    await writeTasks(remaining); response.status(204).end();
  } catch (error) { next(error); }
});

app.get('/api/schedules', requireAuth, async (request, response, next) => {
  try {
    let schedules = await readSchedules();
    // Jadwal lama tanpa role dianggap jadwal Mahasiswa agar data lama tetap tampil.
    const { day, role } = request.query;
    if (role === 'Pelajar' || role === 'Mahasiswa') schedules = schedules.filter((item) => (item.role || 'Mahasiswa') === role);
    if (typeof day === 'string') schedules = schedules.filter((item) => item.day === day);
    schedules.sort((first, second) => DAYS.indexOf(first.day) - DAYS.indexOf(second.day) || first.timeStart.localeCompare(second.timeStart));
    response.json(schedules);
  } catch (error) {
    next(error);
  }
});

app.post('/api/schedules', requireAuth, async (request, response, next) => {
  try {
    if (!validSchedule(request.body)) {
      return response.status(400).json({ message: 'Data jadwal tidak lengkap atau formatnya tidak valid.' });
    }
    const schedules = await readSchedules();
    const item = {
      id: randomUUID(),
      role: request.body.role === 'Pelajar' ? 'Pelajar' : 'Mahasiswa',
      subject: request.body.subject.trim(),
      day: request.body.day,
      timeStart: request.body.timeStart,
      timeEnd: request.body.timeEnd,
      teacher: request.body.teacher.trim(),
      room: request.body.room.trim(),
      sks: Number(request.body.sks) || 0,
    };
    schedules.push(item);
    await writeSchedules(schedules);
    response.status(201).json(item);
  } catch (error) {
    next(error);
  }
});

app.put('/api/schedules/:id', requireAuth, async (request, response, next) => {
  try {
    if (!validSchedule(request.body)) {
      return response.status(400).json({ message: 'Data jadwal tidak lengkap atau formatnya tidak valid.' });
    }
    const schedules = await readSchedules();
    const index = schedules.findIndex((item) => item.id === request.params.id);
    if (index < 0) return response.status(404).json({ message: 'Jadwal tidak ditemukan.' });
    const updated = {
      ...schedules[index],
      role: request.body.role === 'Pelajar' ? 'Pelajar' : 'Mahasiswa',
      subject: request.body.subject.trim(),
      day: request.body.day,
      timeStart: request.body.timeStart,
      timeEnd: request.body.timeEnd,
      teacher: request.body.teacher.trim(),
      room: request.body.room.trim(),
      sks: Number(request.body.sks) || 0,
    };
    schedules[index] = updated;
    await writeSchedules(schedules);
    response.json(updated);
  } catch (error) {
    next(error);
  }
});

app.delete('/api/schedules/:id', requireAuth, async (request, response, next) => {
  try {
    const schedules = await readSchedules();
    const remaining = schedules.filter((item) => item.id !== request.params.id);
    if (remaining.length === schedules.length) return response.status(404).json({ message: 'Jadwal tidak ditemukan.' });
    await writeSchedules(remaining);
    response.status(204).end();
  } catch (error) {
    next(error);
  }
});

// Week 11 — daftar token perangkat diikat ke akun yang sudah terautentikasi.
app.post('/api/notifications/devices', requireAuth, async (request, response, next) => {
  try {
    const { pushToken, platform } = request.body || {};
    if (typeof pushToken !== 'string' || !/^(?:ExpoPushToken|ExponentPushToken|ExpoToken)\[[^\]]+\]$/.test(pushToken) || !['android', 'ios'].includes(platform)) {
      return response.status(400).json({ message: 'Token Expo dan platform perangkat tidak valid.' });
    }
    const tokens = await readPushTokens();
    const remaining = tokens.filter((item) => item.pushToken !== pushToken);
    remaining.push({ userId: request.authUserId, pushToken, platform, updatedAt: new Date().toISOString() });
    await writePushTokens(remaining);
    response.status(200).json({ success: true });
  } catch (error) {
    next(error);
  }
});

app.delete('/api/notifications/devices', requireAuth, async (request, response, next) => {
  try {
    const tokens = await readPushTokens();
    await writePushTokens(tokens.filter((item) => item.userId !== request.authUserId));
    response.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.post('/api/notifications/send', requireAuth, async (request, response, next) => {
  try {
    const { title, body, data } = request.body || {};
    if (typeof title !== 'string' || !title.trim() || title.length > 100 || typeof body !== 'string' || !body.trim() || body.length > 500 || (data != null && (typeof data !== 'object' || Array.isArray(data)))) {
      return response.status(400).json({ message: 'Judul dan isi notifikasi wajib diisi dengan format yang valid.' });
    }

    const tokens = await readPushTokens();
    const ownDevices = tokens.filter((item) => item.userId === request.authUserId);
    if (!ownDevices.length) return response.status(409).json({ message: 'Belum ada perangkat terdaftar. Aktifkan izin notifikasi terlebih dahulu.' });

    const messages = ownDevices.map((device) => ({
      to: device.pushToken,
      sound: 'default',
      title: title.trim(),
      body: body.trim(),
      data: data || {},
      channelId: 'reminders',
    }));
    const providerResponse = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Accept-encoding': 'gzip, deflate', 'Content-Type': 'application/json' },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(15000),
    });
    const providerPayload = await providerResponse.json().catch(() => null);
    if (!providerResponse.ok || !providerPayload || !Array.isArray(providerPayload.data)) {
      return response.status(502).json({ message: 'Penyedia notifikasi tidak dapat memproses permintaan.' });
    }

    const errors = [];
    const invalidTokens = new Set();
    providerPayload.data.forEach((ticket, index) => {
      if (ticket.status !== 'ok') {
        errors.push(ticket.message || 'Notifikasi gagal dikirim ke salah satu perangkat.');
        if (ticket.details?.error === 'DeviceNotRegistered') invalidTokens.add(ownDevices[index].pushToken);
      }
    });
    if (invalidTokens.size) await writePushTokens(tokens.filter((item) => !invalidTokens.has(item.pushToken)));
    response.json({ success: errors.length === 0, sent: providerPayload.data.filter((ticket) => ticket.status === 'ok').length, ...(errors.length ? { errors } : {}) });
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      return response.status(504).json({ message: 'Penyedia notifikasi terlalu lama merespons.' });
    }
    next(error);
  }
});

app.use((error, _request, response, _next) => {
  console.error(error);
  response.status(500).json({ message: 'Terjadi kesalahan saat memproses API jadwal.' });
});

async function startServer() {
  if (TLS_KEY_PATH && TLS_CERT_PATH) {
    const key = await readFile(path.resolve(TLS_KEY_PATH));
    const cert = await readFile(path.resolve(TLS_CERT_PATH));
    https.createServer({ key, cert }, app).listen(PORT, HOST, () => {
      console.log(`Secure calendar schedule API ready at https://localhost:${PORT}`);
    });
    return;
  }

  app.listen(PORT, HOST, () => {
    console.log(`Calendar schedule API ready at http://localhost:${PORT} (development only)`);
  });
}

startServer().catch((error) => {
  console.error('API server failed to start:', error);
  process.exitCode = 1;
});
