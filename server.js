const http = require('http');
const fs = require('fs');
const path = require('path');
const webpush = require('web-push');

const PORT = Number(process.env.PORT) || 8765;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT_DIR = __dirname;
const DATA_DIR = path.join(ROOT_DIR, 'data');
const VAPID_FILE = path.join(DATA_DIR, 'vapid.json');
const SUBS_FILE = path.join(DATA_DIR, 'subscriptions.json');

fs.mkdirSync(DATA_DIR, { recursive: true });

/* =========================================================================
   1. PERSISTENT VAPID KEYS (Apple APNs + Google FCM Web Push)
========================================================================= */
function loadOrCreateVapidKeys() {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    return {
      publicKey: process.env.VAPID_PUBLIC_KEY,
      privateKey: process.env.VAPID_PRIVATE_KEY,
      subject: process.env.VAPID_SUBJECT || 'mailto:pure-hydration@example.com',
    };
  }
  if (fs.existsSync(VAPID_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(VAPID_FILE, 'utf8'));
      if (parsed.publicKey && parsed.privateKey) return parsed;
    } catch {}
  }
  const keys = webpush.generateVAPIDKeys();
  const payload = {
    publicKey: keys.publicKey,
    privateKey: keys.privateKey,
    subject: process.env.VAPID_SUBJECT || 'mailto:pure-hydration@example.com',
  };
  fs.writeFileSync(VAPID_FILE, JSON.stringify(payload, null, 2));
  return payload;
}

const vapid = loadOrCreateVapidKeys();
webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

/* =========================================================================
   2. PERSISTENT SUBSCRIPTION STORE
========================================================================= */
function loadSubscriptions() {
  if (!fs.existsSync(SUBS_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(SUBS_FILE, 'utf8')) || {};
  } catch {
    return {};
  }
}

let subscriptions = loadSubscriptions();

function saveSubscriptions() {
  try {
    fs.writeFileSync(SUBS_FILE, JSON.stringify(subscriptions, null, 2));
  } catch (err) {
    console.error('[Store] Failed saving subscriptions:', err.message);
  }
}

/* =========================================================================
   3. TIMEZONE-AWARE QUIET HOURS GUARD (DEFAULT: 13:00 – 23:00 ACTIVE!)
      - 23:00 and after -> SILENT (NO notifications!)
      - 00:00 to 12:59  -> SILENT (NO notifications!)
      - 13:00 to 22:59  -> ACTIVE (starts right at 13:00!)
========================================================================= */
function getLocalClock(timezone = 'Europe/Istanbul', date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
    return { hour, minute };
  } catch {
    const d = new Date(date);
    return { hour: d.getHours(), minute: d.getMinutes() };
  }
}

function isWithinActiveWindow(hour, startHour = 13, endHour = 23) {
  if (startHour === endHour) return true;
  if (startHour < endHour) {
    // Example: 13:00 -> 23:00 means hours 13, 14, ..., 22 are active; 23..12 are silent!
    return hour >= startHour && hour < endHour;
  }
  return hour >= startHour || hour < endHour;
}

/* =========================================================================
   4. SEND PUSH HELPER & 30-SECOND BACKGROUND SCHEDULER
========================================================================= */
async function sendPushToRecord(endpoint, record, customPayload = null) {
  const payload = JSON.stringify(
    customPayload || {
      title: 'PURE · Su İçme Zamanı 💧',
      body:
        typeof record.intakeMl === 'number'
          ? `Günlük ilerlemen: ${record.intakeMl} / ${record.goalMl || 2500} ml. Şimdi bir bardak saf su ile tazelen.`
          : 'Bir bardak saf su içerek odağını ve enerjini tazele.',
      tag: 'pure-hydration-reminder',
      url: '/#sec-tracker',
    }
  );

  try {
    await webpush.sendNotification(record.subscription, payload, {
      TTL: 1800,
      urgency: 'high',
    });
    return { ok: true };
  } catch (err) {
    const status = err.statusCode || 0;
    if (status === 404 || status === 410) {
      delete subscriptions[endpoint];
      saveSubscriptions();
      console.log('[Push] Removed expired subscription:', endpoint.slice(0, 48));
    } else {
      console.error('[Push] Send error:', status, err.message);
    }
    return { ok: false, status, error: err.message };
  }
}

async function runSchedulerTick() {
  const now = Date.now();
  const entries = Object.entries(subscriptions);
  if (entries.length === 0) return;

  let changed = false;

  for (const [endpoint, rec] of entries) {
    if (!rec.enabled) continue;

    const tz = rec.timezone || 'Europe/Istanbul';
    const startHour = typeof rec.startHour === 'number' ? rec.startHour : 13;
    const endHour = typeof rec.endHour === 'number' ? rec.endHour : 23;
    const intervalMs = Math.max(1, Number(rec.intervalMinutes) || 60) * 60 * 1000;

    const { hour, minute } = getLocalClock(tz, new Date(now));
    const activeNow = isWithinActiveWindow(hour, startHour, endHour);

    if (!activeNow) {
      if (!rec.wasInQuietHours) {
        rec.wasInQuietHours = true;
        changed = true;
      }
      continue;
    }

    // Just entered active window (e.g., 13:00!) after quiet hours -> send daily kickoff!
    const kickoffDue = rec.wasInQuietHours === true && hour === startHour && minute <= 15;
    const elapsedDue = !rec.lastSentAt || now - rec.lastSentAt >= intervalMs;

    if (kickoffDue || elapsedDue) {
      const custom = kickoffDue
        ? {
            title: `PURE · ${String(startHour).padStart(2, '0')}:00 Su Ritmin Başladı 💧`,
            body: `Aktif hidrasyon saatlerin (${String(startHour).padStart(2, '0')}:00–${String(endHour).padStart(2, '0')}:00) başladı. İlk bardak saf suyunla güne ferah başla!`,
            tag: 'pure-hydration-reminder',
            url: '/#sec-tracker',
          }
        : null;

      const res = await sendPushToRecord(endpoint, rec, custom);
      if (res.ok) {
        rec.lastSentAt = now;
        rec.wasInQuietHours = false;
        changed = true;
        console.log(`[Push] Sent reminder (${tz} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')})`);
      }
    }
  }

  if (changed) saveSubscriptions();
}

setInterval(runSchedulerTick, 30 * 1000);

/* =========================================================================
   5. HTTP SERVER (API + MIME/RANGE STATIC SERVER FOR PWA & 201 WEBP FRAMES)
========================================================================= */
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ico': 'image/x-icon',
};

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, obj) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(urlObj.pathname);

  // ---- PUSH API ROUTES ----
  if (pathname === '/api/push/public-key' && req.method === 'GET') {
    const tz = urlObj.searchParams.get('tz') || 'Europe/Istanbul';
    const clk = getLocalClock(tz);
    return sendJson(res, 200, {
      publicKey: vapid.publicKey,
      defaultWindow: { startHour: 13, endHour: 23 },
      localClock: clk,
      activeNow: isWithinActiveWindow(clk.hour, 13, 23),
    });
  }

  if (pathname === '/api/push/status' && req.method === 'GET') {
    const tz = urlObj.searchParams.get('tz') || 'Europe/Istanbul';
    const startHour = Number(urlObj.searchParams.get('startHour') ?? 13);
    const endHour = Number(urlObj.searchParams.get('endHour') ?? 23);
    const clk = getLocalClock(tz);
    return sendJson(res, 200, {
      subscribedDevices: Object.keys(subscriptions).length,
      timezone: tz,
      localTime: `${String(clk.hour).padStart(2, '0')}:${String(clk.minute).padStart(2, '0')}`,
      startHour,
      endHour,
      activeNow: isWithinActiveWindow(clk.hour, startHour, endHour),
    });
  }

  if (pathname === '/api/push/subscribe' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const sub = body.subscription;
      if (!sub || !sub.endpoint) {
        return sendJson(res, 400, { ok: false, error: 'Missing subscription.endpoint' });
      }
      const existing = subscriptions[sub.endpoint] || {};
      const startHour = typeof body.startHour === 'number' ? body.startHour : (existing.startHour ?? 13);
      const endHour = typeof body.endHour === 'number' ? body.endHour : (existing.endHour ?? 23);
      const tz = body.timezone || existing.timezone || 'Europe/Istanbul';
      const clk = getLocalClock(tz);

      subscriptions[sub.endpoint] = {
        subscription: sub,
        intervalMinutes: Math.max(1, Number(body.intervalMinutes) || existing.intervalMinutes || 60),
        startHour,
        endHour,
        timezone: tz,
        enabled: body.enabled !== false,
        intakeMl: typeof body.intakeMl === 'number' ? body.intakeMl : (existing.intakeMl ?? 1250),
        goalMl: Number(body.goalMl) || existing.goalMl || 2500,
        lastSentAt: existing.lastSentAt || Date.now(),
        wasInQuietHours: !isWithinActiveWindow(clk.hour, startHour, endHour),
        updatedAt: Date.now(),
      };
      saveSubscriptions();
      return sendJson(res, 200, {
        ok: true,
        activeNow: isWithinActiveWindow(clk.hour, startHour, endHour),
        startHour,
        endHour,
        timezone: tz,
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/push/update' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const endpoint = body.endpoint;
      if (!endpoint || !subscriptions[endpoint]) {
        return sendJson(res, 404, { ok: false, error: 'Subscription not found' });
      }
      const rec = subscriptions[endpoint];
      if (typeof body.intervalMinutes === 'number') rec.intervalMinutes = Math.max(1, body.intervalMinutes);
      if (typeof body.startHour === 'number') rec.startHour = body.startHour;
      if (typeof body.endHour === 'number') rec.endHour = body.endHour;
      if (typeof body.timezone === 'string' && body.timezone) rec.timezone = body.timezone;
      if (typeof body.enabled === 'boolean') rec.enabled = body.enabled;
      if (typeof body.intakeMl === 'number') rec.intakeMl = body.intakeMl;
      rec.updatedAt = Date.now();
      saveSubscriptions();
      const clk = getLocalClock(rec.timezone);
      return sendJson(res, 200, {
        ok: true,
        activeNow: isWithinActiveWindow(clk.hour, rec.startHour, rec.endHour),
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/push/unsubscribe' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      if (body.endpoint && subscriptions[body.endpoint]) {
        delete subscriptions[body.endpoint];
        saveSubscriptions();
      }
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/push/test' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const endpoint = body.endpoint;
      const rec = endpoint ? subscriptions[endpoint] : Object.values(subscriptions)[0];
      if (!rec) {
        return sendJson(res, 404, { ok: false, error: 'Henüz kayıtlı telefon/tarayıcı yok. Önce Bildirim Aç butonuna bas.' });
      }
      const clk = getLocalClock(rec.timezone || 'Europe/Istanbul');
      const activeNow = isWithinActiveWindow(clk.hour, rec.startHour ?? 13, rec.endHour ?? 23);

      if (body.respectQuietHours && !activeNow) {
        return sendJson(res, 200, {
          ok: true,
          suppressed: true,
          reason: `Sessiz saat (${String(rec.endHour).padStart(2, '0')}:00–${String(rec.startHour).padStart(2, '0')}:00) içinde olduğu için gönderilmedi.`,
        });
      }

      const result = await sendPushToRecord(rec.subscription.endpoint, rec, {
        title: 'PURE · Mobil Push Testi Başarılı 💧',
        body: `Aktif saat kuralın: ${String(rec.startHour).padStart(2, '0')}:00–${String(rec.endHour).padStart(2, '0')}:00 (${rec.timezone}). 23:00 sonrası sessiz mod aktif!`,
        tag: 'pure-hydration-test',
        url: '/#sec-tracker',
      });
      return sendJson(res, result.ok ? 200 : 500, result);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // ---- STATIC FILES (Block /data private keys!) ----
  if (pathname.startsWith('/data/') || pathname === '/server.js' || pathname === '/package.json') {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const fullPath = path.resolve(ROOT_DIR, relPath);
  if (!fullPath.startsWith(ROOT_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(fullPath, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const ext = path.extname(fullPath).toLowerCase();
    const ct = MIME_TYPES[ext] || 'application/octet-stream';
    const noCache = relPath === 'sw.js' || relPath === 'manifest.json' || relPath === 'index.html';
    const cacheHeader = noCache ? 'no-cache' : 'public, max-age=3600';

    if (req.method === 'HEAD') {
      res.writeHead(200, {
        'Content-Type': ct,
        'Content-Length': st.size,
        'Accept-Ranges': 'bytes',
        'Cache-Control': cacheHeader,
      });
      res.end();
      return;
    }

    if (req.headers.range) {
      const m = req.headers.range.match(/bytes=(\d+)-(\d*)/);
      const start = m ? parseInt(m[1], 10) : 0;
      const end = m && m[2] ? parseInt(m[2], 10) : st.size - 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${st.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        'Content-Type': ct,
        'Cache-Control': cacheHeader,
      });
      fs.createReadStream(fullPath, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, {
      'Content-Type': ct,
      'Content-Length': st.size,
      'Accept-Ranges': 'bytes',
      'Cache-Control': cacheHeader,
    });
    fs.createReadStream(fullPath).pipe(res);
  });
});

server.listen(PORT, HOST, () => {
  const clk = getLocalClock('Europe/Istanbul');
  console.log(`PURE PWA + Push Server listening on http://127.0.0.1:${PORT}`);
  console.log(`Active default schedule: 13:00 - 23:00 (Europe/Istanbul now: ${String(clk.hour).padStart(2, '0')}:${String(clk.minute).padStart(2, '0')})`);
});
