import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT || 8080);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.yaml': 'text/yaml; charset=utf-8',
  '.yml': 'text/yaml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function inferSmtpConfig() {
  const user = process.env.SMTP_USER || '';
  const pass = process.env.SMTP_PASS || '';
  let host = process.env.SMTP_HOST || '';
  let port = Number(process.env.SMTP_PORT || 587);

  if (!host && user.includes('@')) {
    const domain = user.split('@')[1].toLowerCase();
    if (domain.includes('gmail.com') || domain.includes('googlemail.com')) {
      host = 'smtp.gmail.com';
      port = 587;
    } else if (domain.includes('zoho')) {
      host = 'smtp.zoho.eu';
      port = 465;
    } else if (domain.includes('outlook') || domain.includes('hotmail') || domain.includes('office365')) {
      host = 'smtp.office365.com';
      port = 587;
    } else {
      // Default to Google Workspace / Gmail SMTP (common for custom domain Workspace accounts)
      host = 'smtp.gmail.com';
      port = 587;
    }
  }

  return { host, port, user, pass, secure: port === 465 };
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

async function handleSendEmail(req, res) {
  try {
    const body = await readJsonBody(req);
    const to = Array.isArray(body.to) ? body.to : [body.to].filter(Boolean);
    const subject = String(body.subject || '').trim();
    const text = String(body.text || '').trim();

    if (to.length === 0 || !subject || !text) {
      return sendJson(res, 400, {
        ok: false,
        error: 'Missing required fields: to[], subject, text.',
      });
    }

    const smtp = inferSmtpConfig();
    if (!smtp.user || !smtp.pass) {
      return sendJson(res, 503, {
        ok: false,
        error:
          'SMTP credentials (SMTP_USER / SMTP_PASS) are not configured on this server.',
      });
    }

    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: {
        user: smtp.user,
        pass: smtp.pass,
      },
    });

    const fromAddress =
      process.env.SMTP_FROM || `Cambridge AI Academy <${smtp.user}>`;

    const info = await transporter.sendMail({
      from: fromAddress,
      to: to.join(', '),
      subject,
      text,
    });

    return sendJson(res, 200, {
      ok: true,
      provider: `smtp:${smtp.host}`,
      id: info.messageId,
      accepted: info.accepted,
    });
  } catch (err) {
    return sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

function serveStatic(req, res) {
  const urlPath = (req.url || '/').split('?')[0];
  const safePath = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(DIST_DIR, safePath === '/' ? 'index.html' : safePath);

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  res.writeHead(200, { 'Content-Type': contentType });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  const pathname = (req.url || '/').split('?')[0];

  if (pathname === '/api/health' && req.method === 'GET') {
    const smtp = inferSmtpConfig();
    return sendJson(res, 200, {
      ok: true,
      service: 'kineticdeck-gsap',
      smtpConfigured: Boolean(smtp.user && smtp.pass),
      smtpHost: smtp.host || null,
    });
  }

  if (pathname === '/api/send-email' && req.method === 'POST') {
    void handleSendEmail(req, res);
    return;
  }

  serveStatic(req, res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 KineticDeck server listening on http://0.0.0.0:${PORT}`);
});
