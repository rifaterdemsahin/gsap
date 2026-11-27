import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';
import { BlobServiceClient } from '@azure/storage-blob';
import { randomUUID } from 'node:crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');

// Load local .env.local if present (gitignored) so local & cloud share exact Azure Storage & SMTP config
for (const envFile of ['.env.local', '.env']) {
  const fullPath = path.join(ROOT_DIR, envFile);
  if (fs.existsSync(fullPath)) {
    const content = fs.readFileSync(fullPath, 'utf-8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

const PORT = Number(process.env.PORT || 8080);
const AZURE_CONTAINER = process.env.AZURE_STORAGE_CONTAINER || 'kineticdeck-media';
const ANSWERS_CONTAINER =
  process.env.AZURE_ANSWERS_CONTAINER || 'kineticdeck-answers';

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
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const ALLOWED_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
]);

let cachedContainerClient = null;
let cachedAnswersContainerClient = null;

async function getAzureContainerClient() {
  const connStr = process.env.AZURE_STORAGE_CONNECTION_STRING || '';
  if (!connStr) return null;
  if (!cachedContainerClient) {
    const serviceClient = BlobServiceClient.fromConnectionString(connStr);
    const containerClient = serviceClient.getContainerClient(AZURE_CONTAINER);
    await containerClient.createIfNotExists({ access: 'blob' });
    cachedContainerClient = containerClient;
  }
  return cachedContainerClient;
}

/**
 * Audience answers live in a separate PRIVATE container so names and
 * free-text responses are never exposed through public blob URLs.
 */
async function getAzureAnswersContainerClient() {
  const connStr = process.env.AZURE_STORAGE_CONNECTION_STRING || '';
  if (!connStr) return null;
  if (!cachedAnswersContainerClient) {
    const serviceClient = BlobServiceClient.fromConnectionString(connStr);
    const containerClient = serviceClient.getContainerClient(ANSWERS_CONTAINER);
    await containerClient.createIfNotExists();
    cachedAnswersContainerClient = containerClient;
  }
  return cachedAnswersContainerClient;
}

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

async function readJsonBody(req, maxBytes = 15_000_000) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > maxBytes) {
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
    const body = await readJsonBody(req, 1_000_000);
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

async function handleListMedia(res) {
  try {
    const container = await getAzureContainerClient();
    if (!container) {
      return sendJson(res, 503, {
        ok: false,
        configured: false,
        error: 'AZURE_STORAGE_CONNECTION_STRING is not configured on this server.',
        items: [],
      });
    }

    const items = [];
    for await (const blob of container.listBlobsFlat()) {
      const azureUrl = container.getBlockBlobClient(blob.name).url;
      items.push({
        name: blob.name,
        url: azureUrl,
        contentType: blob.properties.contentType || 'application/octet-stream',
        size: blob.properties.contentLength || 0,
        createdOn: blob.properties.createdOn
          ? blob.properties.createdOn.toISOString()
          : null,
      });
    }

    items.sort((a, b) => (b.createdOn || '').localeCompare(a.createdOn || ''));

    return sendJson(res, 200, {
      ok: true,
      configured: true,
      container: AZURE_CONTAINER,
      items,
    });
  } catch (err) {
    return sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

async function handleUploadMedia(req, res) {
  try {
    const container = await getAzureContainerClient();
    if (!container) {
      return sendJson(res, 503, {
        ok: false,
        error: 'AZURE_STORAGE_CONNECTION_STRING is not configured on this server.',
      });
    }

    const body = await readJsonBody(req, 15_000_000);
    const rawName = String(body.filename || 'image.png');
    const contentType = String(body.contentType || 'image/png').toLowerCase();
    const dataBase64 = String(body.dataBase64 || '');

    if (!ALLOWED_IMAGE_TYPES.has(contentType)) {
      return sendJson(res, 400, {
        ok: false,
        error: `Unsupported image type "${contentType}". Allowed: PNG, JPEG, WEBP, GIF, SVG.`,
      });
    }

    if (!dataBase64) {
      return sendJson(res, 400, {
        ok: false,
        error: 'Missing image dataBase64 payload.',
      });
    }

    const buffer = Buffer.from(dataBase64, 'base64');
    if (buffer.length > 10 * 1024 * 1024) {
      return sendJson(res, 413, {
        ok: false,
        error: 'Image exceeds 10MB limit.',
      });
    }

    const safeBase = rawName
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'upload.png';

    const blobName = `${Date.now()}-${safeBase}`;
    const blockBlob = container.getBlockBlobClient(blobName);
    await blockBlob.uploadData(buffer, {
      blobHTTPHeaders: {
        blobContentType: contentType,
        blobCacheControl: 'public, max-age=31536000, immutable',
      },
    });

    return sendJson(res, 201, {
      ok: true,
      item: {
        name: blobName,
        url: blockBlob.url,
        contentType,
        size: buffer.length,
        createdOn: new Date().toISOString(),
      },
    });
  } catch (err) {
    return sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

async function handleServeMediaFile(blobName, res) {
  try {
    const container = await getAzureContainerClient();
    if (!container) {
      return sendJson(res, 503, { ok: false, error: 'Azure Storage not configured.' });
    }
    const blockBlob = container.getBlockBlobClient(blobName);
    const download = await blockBlob.download(0);
    const contentType = download.contentType || 'application/octet-stream';

    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
    });

    if (download.readableStreamBody) {
      download.readableStreamBody.pipe(res);
    } else {
      res.end();
    }
  } catch {
    sendJson(res, 404, { ok: false, error: 'Image not found in Azure Storage.' });
  }
}

async function handleDeleteMediaFile(blobName, res) {
  try {
    const container = await getAzureContainerClient();
    if (!container) {
      return sendJson(res, 503, { ok: false, error: 'Azure Storage not configured.' });
    }
    const blockBlob = container.getBlockBlobClient(blobName);
    await blockBlob.deleteIfExists();
    return sendJson(res, 200, { ok: true, deleted: blobName });
  } catch (err) {
    return sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

async function handleRenameMediaFile(req, res) {
  try {
    const container = await getAzureContainerClient();
    if (!container) {
      return sendJson(res, 503, { ok: false, error: 'Azure Storage not configured.' });
    }

    const body = await readJsonBody(req, 100_000);
    const oldName = String(body.oldName || '').trim();
    const rawNewName = String(body.newName || '').trim();

    if (!oldName || !rawNewName) {
      return sendJson(res, 400, {
        ok: false,
        error: 'Both oldName and newName are required.',
      });
    }

    const oldExt = path.extname(oldName).toLowerCase();
    let safeNew = rawNewName
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80);

    if (!safeNew) {
      return sendJson(res, 400, { ok: false, error: 'Invalid new filename.' });
    }

    if (oldExt && !path.extname(safeNew)) {
      safeNew += oldExt;
    }

    if (safeNew === oldName) {
      const existingBlob = container.getBlockBlobClient(oldName);
      const existingProps = await existingBlob.getProperties();
      return sendJson(res, 200, {
        ok: true,
        item: {
          name: oldName,
          url: existingBlob.url,
          contentType: existingProps.contentType || 'application/octet-stream',
          size: existingProps.contentLength || 0,
          createdOn: existingProps.createdOn
            ? existingProps.createdOn.toISOString()
            : new Date().toISOString(),
        },
      });
    }

    const sourceBlob = container.getBlockBlobClient(oldName);
    const sourceExists = await sourceBlob.exists();
    if (!sourceExists) {
      return sendJson(res, 404, { ok: false, error: 'Source image not found.' });
    }

    const sourceProps = await sourceBlob.getProperties();
    const contentType = sourceProps.contentType || 'application/octet-stream';
    const downloadedBuffer = await sourceBlob.downloadToBuffer();

    const destBlob = container.getBlockBlobClient(safeNew);
    await destBlob.uploadData(downloadedBuffer, {
      blobHTTPHeaders: {
        blobContentType: contentType,
        blobCacheControl: 'public, max-age=31536000, immutable',
      },
    });

    await sourceBlob.deleteIfExists();

    return sendJson(res, 200, {
      ok: true,
      item: {
        name: safeNew,
        url: destBlob.url,
        contentType,
        size: downloadedBuffer.length,
        createdOn: new Date().toISOString(),
      },
    });
  } catch (err) {
    return sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

const ANSWERS_PREFIX = 'answers/';
const ANSWER_RATE_LIMIT_MS = 3000;
const answerRateLimit = new Map();

function getClientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '');
  return (
    forwarded.split(',')[0].trim() ||
    req.socket?.remoteAddress ||
    'unknown'
  );
}

function isAnswerRateLimited(req) {
  const ip = getClientIp(req);
  const now = Date.now();
  const last = answerRateLimit.get(ip) || 0;
  if (now - last < ANSWER_RATE_LIMIT_MS) return true;

  answerRateLimit.set(ip, now);
  if (answerRateLimit.size > 2000) {
    for (const [key, timestamp] of answerRateLimit) {
      if (now - timestamp > 60_000) answerRateLimit.delete(key);
    }
  }
  return false;
}

function sanitizeSegment(value, fallback) {
  const safe = String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return safe || fallback;
}

async function handleSubmitAnswer(req, res) {
  try {
    const body = await readJsonBody(req, 100_000);
    const deckId = String(body.deckId || '').trim();
    const deckTitle = String(body.deckTitle || '').trim();
    const slideId = String(body.slideId || '').trim();
    const slideTitle = String(body.slideTitle || '').trim();
    const questionId = String(body.questionId || '').trim();
    const question = String(body.question || '').trim();
    const name = String(body.name || '')
      .replace(/\s+/g, ' ')
      .trim();
    const answer = String(body.answer || '').trim();

    if (!deckId || !slideId || !questionId || !question || !name || !answer) {
      return sendJson(res, 400, {
        ok: false,
        error:
          'Missing required fields: deckId, slideId, questionId, question, name, answer.',
      });
    }
    if (name.length > 80) {
      return sendJson(res, 400, {
        ok: false,
        error: 'Name must be 80 characters or fewer.',
      });
    }
    if (answer.length > 2000) {
      return sendJson(res, 400, {
        ok: false,
        error: 'Answer must be 2000 characters or fewer.',
      });
    }

    if (isAnswerRateLimited(req)) {
      return sendJson(res, 429, {
        ok: false,
        error: 'Please wait a few seconds before sending another answer.',
      });
    }

    const container = await getAzureAnswersContainerClient();
    if (!container) {
      return sendJson(res, 503, {
        ok: false,
        configured: false,
        error:
          'AZURE_STORAGE_CONNECTION_STRING is not configured, so audience answers cannot be saved.',
      });
    }

    const now = new Date();
    const record = {
      id: randomUUID(),
      deckId,
      deckTitle: deckTitle.slice(0, 200),
      slideId,
      slideTitle: slideTitle.slice(0, 200),
      questionId,
      question: question.slice(0, 600),
      name,
      answer,
      createdAtIso: now.toISOString(),
      userAgent: String(req.headers['user-agent'] || '').slice(0, 200),
    };

    const blobName = `${ANSWERS_PREFIX}${sanitizeSegment(deckId, 'deck')}/${sanitizeSegment(slideId, 'slide')}/${now.getTime()}-${record.id.slice(0, 8)}.json`;
    const blockBlob = container.getBlockBlobClient(blobName);
    await blockBlob.uploadData(Buffer.from(JSON.stringify(record), 'utf-8'), {
      blobHTTPHeaders: {
        blobContentType: 'application/json; charset=utf-8',
        blobCacheControl: 'no-store',
      },
    });

    return sendJson(res, 201, { ok: true, answer: record });
  } catch (err) {
    return sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

async function handleListAnswers(req, res) {
  try {
    const container = await getAzureAnswersContainerClient();
    if (!container) {
      return sendJson(res, 503, {
        ok: false,
        configured: false,
        error:
          'AZURE_STORAGE_CONNECTION_STRING is not configured, so audience answers cannot be read.',
        answers: [],
      });
    }

    const url = new URL(req.url || '/', 'http://localhost');
    const deckId = String(url.searchParams.get('deckId') || '').trim();
    const slideId = String(url.searchParams.get('slideId') || '').trim();

    if (!deckId) {
      return sendJson(res, 400, {
        ok: false,
        error: 'deckId query parameter is required.',
        answers: [],
      });
    }

    const prefix = slideId
      ? `${ANSWERS_PREFIX}${sanitizeSegment(deckId, 'deck')}/${sanitizeSegment(slideId, 'slide')}/`
      : `${ANSWERS_PREFIX}${sanitizeSegment(deckId, 'deck')}/`;

    const answers = [];
    for await (const blob of container.listBlobsFlat({ prefix })) {
      if (!blob.name.endsWith('.json')) continue;
      try {
        const buffer = await container
          .getBlockBlobClient(blob.name)
          .downloadToBuffer();
        const record = JSON.parse(buffer.toString('utf-8'));
        if (record && record.name && record.answer) {
          answers.push(record);
        }
      } catch {
        // Skip malformed answer blobs rather than failing the whole panel.
      }
      if (answers.length >= 500) break;
    }

    answers.sort((a, b) =>
      String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || '')),
    );

    return sendJson(res, 200, {
      ok: true,
      configured: true,
      prefix,
      answers,
    });
  } catch (err) {
    return sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      answers: [],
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
      azureStorageConfigured: Boolean(process.env.AZURE_STORAGE_CONNECTION_STRING),
      azureContainer: AZURE_CONTAINER,
      azureAnswersContainer: ANSWERS_CONTAINER,
      audienceAnswersPrefix: ANSWERS_PREFIX,
    });
  }

  if (pathname === '/api/answers' && req.method === 'POST') {
    void handleSubmitAnswer(req, res);
    return;
  }

  if (pathname === '/api/answers' && req.method === 'GET') {
    void handleListAnswers(req, res);
    return;
  }

  if (pathname === '/api/send-email' && req.method === 'POST') {
    void handleSendEmail(req, res);
    return;
  }

  if (pathname === '/api/media' && req.method === 'GET') {
    void handleListMedia(res);
    return;
  }

  if (pathname === '/api/media/upload' && req.method === 'POST') {
    void handleUploadMedia(req, res);
    return;
  }

  if (pathname === '/api/media/rename' && req.method === 'POST') {
    void handleRenameMediaFile(req, res);
    return;
  }

  if (pathname.startsWith('/api/media/file/')) {
    const blobName = decodeURIComponent(pathname.slice('/api/media/file/'.length));
    if (req.method === 'GET') {
      void handleServeMediaFile(blobName, res);
      return;
    }
    if (req.method === 'DELETE') {
      void handleDeleteMediaFile(blobName, res);
      return;
    }
  }

  serveStatic(req, res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 KineticDeck server listening on http://0.0.0.0:${PORT}`);
});
