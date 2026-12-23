import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';
import { BlobServiceClient } from '@azure/storage-blob';
import { randomUUID, createHash } from 'node:crypto';
import { findFeedbackIndex, newFeedbackId, withFeedbackRef } from './feedbackRef.mjs';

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
const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
const GEMINI_TEXT_MODEL =
  process.env.GEMINI_TEXT_MODEL || 'gemini-2.5-flash';
const GEMINI_IMAGE_MODEL =
  process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image-preview';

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
    } else if (
      domain.includes('zoho') ||
      domain.includes('deliverypilot.net') ||
      domain.includes('cambridgeaiacademy')
    ) {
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
      const shortHash = createHash('sha1').update(blob.name).digest('hex').slice(0, 8);
      items.push({
        id: `img-${shortHash}`,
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

async function handleClearAnswers(req, res) {
  try {
    const container = await getAzureAnswersContainerClient();
    if (!container) {
      return sendJson(res, 503, {
        ok: false,
        configured: false,
        error:
          'AZURE_STORAGE_CONNECTION_STRING is not configured, so audience answers cannot be deleted.',
      });
    }

    const body = await readJsonBody(req, 100_000);
    const deckId = String(body.deckId || '').trim();
    const slideId = String(body.slideId || '').trim();

    if (!deckId) {
      return sendJson(res, 400, {
        ok: false,
        error: 'deckId is required to clear answers.',
      });
    }

    const prefix = slideId
      ? `${ANSWERS_PREFIX}${sanitizeSegment(deckId, 'deck')}/${sanitizeSegment(slideId, 'slide')}/`
      : `${ANSWERS_PREFIX}${sanitizeSegment(deckId, 'deck')}/`;

    let deletedCount = 0;
    for await (const blob of container.listBlobsFlat({ prefix })) {
      try {
        await container.deleteBlob(blob.name);
        deletedCount += 1;
      } catch {
        // Continue clearing
      }
    }

    return sendJson(res, 200, {
      ok: true,
      deletedCount,
      message: `Cleared ${deletedCount} answer(s).`,
    });
  } catch (err) {
    return sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapText(value, maxChars) {
  const words = String(value).split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    if ((current + ' ' + word).trim().length > maxChars && current) {
      lines.push(current.trim());
      current = word;
    } else {
      current = `${current} ${word}`;
    }
  }
  if (current.trim()) lines.push(current.trim());
  return lines;
}

function buildFallbackAnswer(question, context, answers) {
  const highlights = answers
    .slice(0, 4)
    .map((entry) => `${entry.name}: "${entry.answer}"`)
    .join(' · ');

  const contextLine = context ? `${context}. ` : '';
  const roomLine = highlights
    ? `The room is pointing at: ${highlights}.`
    : 'No audience responses were attached, so this is a contextual answer from the live slide.';

  return `${contextLine}For "${question}", ${roomLine} The common thread: start with one narrow, measurable workflow, keep a human approval gate, and scale only after the outcome is proven.`;
}

function buildFallbackInfographic(question, answer, answers) {
  const width = 1200;
  const height = 675;
  const questionLines = wrapText(question, 52).slice(0, 2);
  const answerLines = wrapText(answer, 74).slice(0, 4);
  const cards = answers.slice(0, 3).map((entry, index) => {
    const x = 80 + index * 350;
    const label = escapeXml(entry.name.slice(0, 22));
    const body = wrapText(entry.answer, 30)
      .slice(0, 3)
      .map(
        (line, lineIndex) =>
          `<text x="${x + 24}" y="${470 + lineIndex * 26}" fill="#cbd5e1" font-size="18" font-family="Inter, Arial, sans-serif">${escapeXml(line)}</text>`,
      )
      .join('');
    return `
      <g>
        <rect x="${x}" y="360" width="320" height="220" rx="20" fill="#141b2d" stroke="rgba(148,163,184,0.22)" />
        <rect x="${x}" y="360" width="320" height="6" rx="3" fill="${['#34d399', '#22d3ee', '#a78bfa'][index]}" />
        <text x="${x + 24}" y="405" fill="${['#34d399', '#22d3ee', '#a78bfa'][index]}" font-size="17" font-weight="700" font-family="Inter, Arial, sans-serif">${label}</text>
        ${body}
      </g>`;
  });

  const answerMarkup = answerLines
    .map(
      (line, index) =>
        `<text x="80" y="${225 + index * 32}" fill="#f8fafc" font-size="25" font-family="Inter, Arial, sans-serif">${escapeXml(line)}</text>`,
    )
    .join('');

  const questionMarkup = questionLines
    .map(
      (line, index) =>
        `<text x="80" y="${100 + index * 34}" fill="#94a3b8" font-size="23" font-family="Inter, Arial, sans-serif">${escapeXml(line)}</text>`,
    )
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#07090f" />
        <stop offset="100%" stop-color="#0e1320" />
      </linearGradient>
      <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#34d399" />
        <stop offset="100%" stop-color="#22d3ee" />
      </linearGradient>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#bg)" />
    <rect x="0" y="0" width="${width}" height="6" fill="url(#accent)" />
    <text x="80" y="52" fill="#34d399" font-size="16" font-weight="700" letter-spacing="3" font-family="Inter, Arial, sans-serif">AI ANSWER · KINETICDECK</text>
    ${questionMarkup}
    ${answerMarkup}
    ${cards.join('')}
    <text x="80" y="632" fill="#64748b" font-size="15" font-family="Inter, Arial, sans-serif">Generated live · Gemini text + infographic</text>
  </svg>`;

  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf-8').toString('base64')}`;
}

async function callGeminiModel(model, parts, generationConfig) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    throw new Error('GEMINI_API_KEY is not configured.');
  }

  const response = await fetch(
    `${GEMINI_BASE_URL}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig,
      }),
      signal: AbortSignal.timeout(45_000),
    },
  );

  if (!response.ok) {
    const text = await response.text();
    throw new Error(
      `Gemini ${model} failed (HTTP ${response.status}): ${text.slice(0, 300)}`,
    );
  }

  return response.json();
}

function extractGeminiText(payload) {
  const parts = payload?.candidates?.[0]?.content?.parts || [];
  return parts
    .map((part) => part.text || '')
    .filter(Boolean)
    .join('\n')
    .trim();
}

function extractGeminiImage(payload) {
  const parts = payload?.candidates?.[0]?.content?.parts || [];
  for (const part of parts) {
    const inline = part.inlineData || part.inline_data;
    if (inline?.data) {
      const mime = inline.mimeType || inline.mime_type || 'image/png';
      return `data:${mime};base64,${inline.data}`;
    }
  }
  return null;
}

async function handleAsk(req, res) {
  try {
    const body = await readJsonBody(req, 200_000);
    const question = String(body.question || '').trim();
    const context = String(body.context || '').trim();
    const answers = Array.isArray(body.answers)
      ? body.answers
          .filter((entry) => entry && entry.name && entry.answer)
          .slice(0, 20)
          .map((entry) => ({
            name: String(entry.name).slice(0, 80),
            answer: String(entry.answer).slice(0, 800),
          }))
      : [];

    if (!question) {
      return sendJson(res, 400, {
        ok: false,
        error: 'A question is required.',
      });
    }

    const answerContext = answers.length
      ? `Audience responses:\n${answers
          .map((entry) => `- ${entry.name}: ${entry.answer}`)
          .join('\n')}`
      : 'No audience responses yet.';

    const textPrompt = [
      'You are the live AI co-host for Cambridge AI Academy.',
      'Answer in under 140 words, practical and confident, no markdown headings.',
      context ? `Slide context: ${context}` : '',
      `Question: ${question}`,
      answerContext,
      'Finish with one concrete next step.',
    ]
      .filter(Boolean)
      .join('\n');

    let answer = '';
    let textProvider = 'local';
    let textError = null;
    try {
      const textPayload = await callGeminiModel(
        GEMINI_TEXT_MODEL,
        [{ text: textPrompt }],
        { temperature: 0.6, maxOutputTokens: 700 },
      );
      answer = extractGeminiText(textPayload);
      if (answer) {
        textProvider = 'gemini';
      }
    } catch (err) {
      textError = err instanceof Error ? err.message : String(err);
    }

    if (!answer) {
      answer = buildFallbackAnswer(question, context, answers);
    }

    let infographicDataUrl = null;
    let imageProvider = 'local-svg';
    let imageError = null;
    try {
      const imagePrompt = [
        'Create a clean 16:9 presentation infographic.',
        'Dark navy background, cyan and emerald accents, minimal text, 3 visual blocks.',
        `Question: ${question}`,
        `Answer to visualise: ${answer.slice(0, 600)}`,
      ].join('\n');
      const imagePayload = await callGeminiModel(
        GEMINI_IMAGE_MODEL,
        [{ text: imagePrompt }],
        { responseModalities: ['TEXT', 'IMAGE'] },
      );
      infographicDataUrl = extractGeminiImage(imagePayload);
      if (infographicDataUrl) {
        imageProvider = 'gemini';
      }
    } catch (err) {
      imageError = err instanceof Error ? err.message : String(err);
    }

    if (!infographicDataUrl) {
      infographicDataUrl = buildFallbackInfographic(
        question,
        answer,
        answers,
      );
    }

    return sendJson(res, 200, {
      ok: true,
      answer,
      infographicDataUrl,
      provider: `${textProvider}+${imageProvider}`,
      textModel: GEMINI_TEXT_MODEL,
      imageModel: GEMINI_IMAGE_MODEL,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      warnings: [textError, imageError].filter(Boolean),
    });
  } catch (err) {
    return sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

const PAGE_FEEDBACK_BLOB = 'page-feedback/items.json';
const PAGE_FEEDBACK_LOCAL_FILE = path.join(ROOT_DIR, 'data', 'page-feedback.json');
const PAGE_FEEDBACK_MAX_ITEMS = 500;
const PAGE_FEEDBACK_STATUSES = new Set(['open', 'done', 'wont']);
const PAGE_FEEDBACK_PRIORITIES = new Set(['', 'P0', 'P1', 'P2']);

let cachedPageFeedback = null;

async function fbStreamToString(readable) {
  if (!readable) return '';
  const chunks = [];
  for await (const chunk of readable) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf-8');
}

async function readPageFeedbackStore() {
  if (cachedPageFeedback !== null) {
    return cachedPageFeedback;
  }

  try {
    const container = await getAzureAnswersContainerClient();
    if (container) {
      const blobClient = container.getBlockBlobClient(PAGE_FEEDBACK_BLOB);
      if (await blobClient.exists()) {
        const downloaded = await blobClient.download();
        const raw = await fbStreamToString(downloaded.readableStreamBody);
        const parsed = JSON.parse(raw || '[]');
        cachedPageFeedback = Array.isArray(parsed) ? parsed : [];
        return cachedPageFeedback;
      }
      cachedPageFeedback = [];
      return cachedPageFeedback;
    }
  } catch (err) {
    console.warn('[page-feedback] Azure read failed, falling back to local file:', err?.message || err);
  }

  try {
    if (fs.existsSync(PAGE_FEEDBACK_LOCAL_FILE)) {
      const raw = fs.readFileSync(PAGE_FEEDBACK_LOCAL_FILE, 'utf-8');
      const parsed = JSON.parse(raw || '[]');
      cachedPageFeedback = Array.isArray(parsed) ? parsed : [];
      return cachedPageFeedback;
    }
  } catch (err) {
    console.warn('[page-feedback] Local read failed:', err?.message || err);
  }

  cachedPageFeedback = [];
  return cachedPageFeedback;
}

async function writePageFeedbackStore(items) {
  cachedPageFeedback = items;
  const serialized = JSON.stringify(items, null, 2);

  try {
    const container = await getAzureAnswersContainerClient();
    if (container) {
      const blobClient = container.getBlockBlobClient(PAGE_FEEDBACK_BLOB);
      const buf = Buffer.from(serialized, 'utf-8');
      await blobClient.uploadData(buf, {
        blobHTTPHeaders: { blobContentType: 'application/json; charset=utf-8' },
      });
      return;
    }
  } catch (err) {
    console.warn('[page-feedback] Azure write failed, falling back to local file:', err?.message || err);
  }

  try {
    fs.mkdirSync(path.dirname(PAGE_FEEDBACK_LOCAL_FILE), { recursive: true });
    fs.writeFileSync(PAGE_FEEDBACK_LOCAL_FILE, serialized, 'utf-8');
  } catch (err) {
    console.warn('[page-feedback] Local write failed:', err?.message || err);
  }
}

async function handleGetPageFeedback(res) {
  try {
    const items = await readPageFeedbackStore();
    return sendJson(res, 200, { items: items.map(withFeedbackRef) });
  } catch (err) {
    return sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      items: [],
    });
  }
}

async function handlePostPageFeedback(req, res) {
  try {
    const body = await readJsonBody(req, 500_000);
    const items = await readPageFeedbackStore();

    // Update existing item if id is provided (full UUID or short FB- ID)
    if (body && typeof body.id === 'string' && body.id.trim()) {
      const targetId = body.id.trim();
      const idx = findFeedbackIndex(items, targetId);
      if (idx === -1) {
        return sendJson(res, 404, { ok: false, error: 'Feedback item not found.' });
      }
      const existing = items[idx];
      const next = { ...existing };

      if (body.note !== undefined) {
        next.note = String(body.note).slice(0, 2000).trim();
      }
      if (body.status !== undefined) {
        const st = String(body.status).trim().toLowerCase();
        if (!PAGE_FEEDBACK_STATUSES.has(st)) {
          return sendJson(res, 400, { ok: false, error: 'Invalid status. Use open, done, or wont.' });
        }
        next.status = st;
      }
      if (body.priority !== undefined) {
        const pr = String(body.priority).trim().toUpperCase();
        if (!PAGE_FEEDBACK_PRIORITIES.has(pr)) {
          return sendJson(res, 400, { ok: false, error: 'Invalid priority. Use P0, P1, P2, or empty string.' });
        }
        next.priority = pr;
      }
      next.updatedAt = new Date().toISOString();

      items[idx] = next;
      await writePageFeedbackStore(items);
      return sendJson(res, 200, { ok: true, item: withFeedbackRef(next) });
    }

    // Create new item
    const page = String(body?.page || '').trim();
    const quote = String(body?.quote || '').slice(0, 600).trim();
    const note = String(body?.note || '').slice(0, 2000).trim();
    const section = String(body?.section || '').slice(0, 200).trim();
    const pageLabel = String(body?.pageLabel || page).slice(0, 200).trim();
    const rawPriority = String(body?.priority || '').trim().toUpperCase();
    const priority = PAGE_FEEDBACK_PRIORITIES.has(rawPriority) ? rawPriority : '';

    if (!page.startsWith('/') || page.length > 160) {
      return sendJson(res, 400, {
        ok: false,
        error: 'Field "page" must start with "/" and be at most 160 characters.',
      });
    }
    if (!quote && !note) {
      return sendJson(res, 400, {
        ok: false,
        error: 'Provide at least a "quote" (≤600 chars) or a "note" (≤2000 chars).',
      });
    }
    if (items.length >= PAGE_FEEDBACK_MAX_ITEMS) {
      return sendJson(res, 429, {
        ok: false,
        error: `Feedback cap reached (${PAGE_FEEDBACK_MAX_ITEMS} items). Delete resolved items first.`,
      });
    }

    const now = new Date().toISOString();
    const item = {
      id: newFeedbackId(items),
      page,
      pageLabel: pageLabel || page,
      section: section || 'Whole page',
      quote,
      note,
      priority,
      status: 'open',
      createdAt: now,
      updatedAt: now,
    };

    items.unshift(item);
    await writePageFeedbackStore(items);
    return sendJson(res, 201, { ok: true, item: withFeedbackRef(item) });
  } catch (err) {
    return sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

async function handleDeletePageFeedback(req, res) {
  try {
    const reqUrl = new URL(req.url || '/', 'http://localhost');
    const id = (reqUrl.searchParams.get('id') || '').trim();
    if (!id) {
      return sendJson(res, 400, { ok: false, error: 'Missing required query param: id.' });
    }
    const items = await readPageFeedbackStore();
    const idx = findFeedbackIndex(items, id);
    if (idx === -1) {
      return sendJson(res, 404, { ok: false, error: 'Feedback item not found.' });
    }
    const [removed] = items.splice(idx, 1);
    await writePageFeedbackStore(items);
    return sendJson(res, 200, { ok: true, removed: removed.id });
  } catch (err) {
    return sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

const SLIDE_ORDER_BLOB = 'slide-order/orders.json';
const SLIDE_ORDER_LOCAL_FILE = path.join(ROOT_DIR, 'data', 'slide-orders.json');
let cachedSlideOrders = null;

async function readSlideOrdersStore() {
  if (cachedSlideOrders !== null) return cachedSlideOrders;
  try {
    const container = await getAzureAnswersContainerClient();
    if (container) {
      const blobClient = container.getBlockBlobClient(SLIDE_ORDER_BLOB);
      if (await blobClient.exists()) {
        const downloaded = await blobClient.download();
        const raw = await fbStreamToString(downloaded.readableStreamBody);
        const parsed = JSON.parse(raw || '{}');
        cachedSlideOrders = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        return cachedSlideOrders;
      }
      cachedSlideOrders = {};
      return cachedSlideOrders;
    }
  } catch (err) {
    console.warn('[slide-order] Azure read failed, falling back to local file:', err?.message || err);
  }
  try {
    if (fs.existsSync(SLIDE_ORDER_LOCAL_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SLIDE_ORDER_LOCAL_FILE, 'utf-8') || '{}');
      cachedSlideOrders = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
      return cachedSlideOrders;
    }
  } catch {
    // ignore corrupt local file
  }
  cachedSlideOrders = {};
  return cachedSlideOrders;
}

async function writeSlideOrdersStore(orders) {
  cachedSlideOrders = orders;
  const serialized = JSON.stringify(orders, null, 2);
  try {
    const container = await getAzureAnswersContainerClient();
    if (container) {
      const blobClient = container.getBlockBlobClient(SLIDE_ORDER_BLOB);
      await blobClient.uploadData(Buffer.from(serialized, 'utf-8'), {
        blobHTTPHeaders: { blobContentType: 'application/json; charset=utf-8' },
      });
      return 'azure';
    }
  } catch (err) {
    console.warn('[slide-order] Azure write failed, falling back to local file:', err?.message || err);
  }
  fs.mkdirSync(path.dirname(SLIDE_ORDER_LOCAL_FILE), { recursive: true });
  fs.writeFileSync(SLIDE_ORDER_LOCAL_FILE, serialized, 'utf-8');
  return 'local';
}

async function handleGetSlideOrder(req, res) {
  try {
    const reqUrl = new URL(req.url || '/', 'http://localhost');
    const deckId = (reqUrl.searchParams.get('deckId') || '').trim();
    const orders = await readSlideOrdersStore();
    return sendJson(res, 200, {
      ok: true,
      deckId: deckId || null,
      order: deckId && Array.isArray(orders[deckId]) ? orders[deckId] : null,
      orders,
    });
  } catch (err) {
    return sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

async function handlePostSlideOrder(req, res) {
  try {
    const body = await readJsonBody(req, 100_000);
    const deckId = String(body?.deckId || '').trim();
    if (!deckId) {
      return sendJson(res, 400, { ok: false, error: 'Missing required field: deckId.' });
    }
    const orders = await readSlideOrdersStore();
    if (body.order === null || (Array.isArray(body.order) && body.order.length === 0)) {
      delete orders[deckId];
      const storage = await writeSlideOrdersStore(orders);
      return sendJson(res, 200, { ok: true, deckId, order: null, storage });
    }
    if (!Array.isArray(body.order)) {
      return sendJson(res, 400, { ok: false, error: 'Field "order" must be an array of slide IDs.' });
    }
    const cleanOrder = body.order
      .map((id) => String(id || '').trim())
      .filter(Boolean)
      .slice(0, 200);
    orders[deckId] = cleanOrder;
    const storage = await writeSlideOrdersStore(orders);
    return sendJson(res, 200, { ok: true, deckId, order: cleanOrder, storage });
  } catch (err) {
    return sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

function serveStatic(req, res) {
  const urlPath = (req.url || '/').split('?')[0];
  const safePath = path.normalize(urlPath);
  const relativePath = safePath.replace(/^[/\\]+/, '');
  const distRoot = path.resolve(DIST_DIR);
  let filePath = path.resolve(
    distRoot,
    relativePath === '' ? 'index.html' : relativePath,
  );

  // Prevent path traversal outside DIST_DIR.
  if (filePath !== distRoot && !filePath.startsWith(distRoot + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  let isFallbackEntryAsset = false;

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    const requestedExt = path.extname(safePath).toLowerCase();
    // Stale cached HTML may reference a previous entry hash after a deploy.
    // Serve the current entry asset under the old URL instead of HTML/404.
    const entryMatch = relativePath.match(
      /^assets\/index-[^/]+\.(js|css)$/,
    );
    let servedFallback = false;

    if (entryMatch) {
      try {
        const indexHtml = fs.readFileSync(
          path.join(distRoot, 'index.html'),
          'utf-8',
        );
        const entry = indexHtml.match(
          new RegExp(`assets/index-[A-Za-z0-9_-]+\\.${entryMatch[1]}`),
        );
        if (entry) {
          filePath = path.join(distRoot, entry[0]);
          isFallbackEntryAsset = true;
          servedFallback = true;
        }
      } catch {
        // index.html missing — fall through to 404/index handling
      }
    }

    if (!servedFallback) {
      // Only SPA routes (no file extension) fall back to index.html.
      if (requestedExt) {
        res.writeHead(404, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end('Not found');
        return;
      }
      filePath = path.join(distRoot, 'index.html');
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const isHashedAsset =
    relativePath.startsWith('assets/') || relativePath.startsWith('/assets/');
  const isIndexHtml = path.basename(filePath) === 'index.html';
  const cacheControl = isFallbackEntryAsset
    ? 'no-store'
    : isHashedAsset
      ? 'public, max-age=31536000, immutable'
      : isIndexHtml
        ? 'no-store, no-cache, must-revalidate'
        : 'public, max-age=3600';

  const headers = {
    'Content-Type': contentType,
    'Cache-Control': cacheControl,
  };
  if (isIndexHtml) {
    headers.Pragma = 'no-cache';
    headers.Expires = '0';
    // Recover browsers that cached an asset URL with the wrong MIME type
    // during a bad deploy; the HTML is always fetched fresh.
    headers['Clear-Site-Data'] = '"cache"';
  }

  res.writeHead(200, headers);
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  const pathname = (req.url || '/').split('?')[0];

  if (pathname === '/api/health' && req.method === 'GET') {
    const smtp = inferSmtpConfig();
    let gitSha = process.env.GIT_SHA || null;
    if (!gitSha) {
      try {
        const infoPath = path.join(DIST_DIR, 'build-info.json');
        if (fs.existsSync(infoPath)) {
          const parsed = JSON.parse(fs.readFileSync(infoPath, 'utf-8'));
          gitSha = parsed.gitSha || null;
        }
      } catch {
        // ignore missing build-info
      }
    }
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(
      JSON.stringify({
        ok: true,
        service: 'kineticdeck-gsap',
        gitSha,
        smtpConfigured: Boolean(smtp.user && smtp.pass),
        smtpHost: smtp.host || null,
        azureStorageConfigured: Boolean(process.env.AZURE_STORAGE_CONNECTION_STRING),
        azureContainer: AZURE_CONTAINER,
        azureAnswersContainer: ANSWERS_CONTAINER,
        audienceAnswersPrefix: ANSWERS_PREFIX,
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
        geminiTextModel: GEMINI_TEXT_MODEL,
        geminiImageModel: GEMINI_IMAGE_MODEL,
      }),
    );
    return;
  }

  if (pathname === '/api/ask' && req.method === 'POST') {
    void handleAsk(req, res);
    return;
  }

  if (pathname === '/api/answers' && req.method === 'POST') {
    void handleSubmitAnswer(req, res);
    return;
  }

  if (pathname === '/api/answers' && req.method === 'GET') {
    void handleListAnswers(req, res);
    return;
  }

  if (pathname === '/api/answers/clear' && req.method === 'POST') {
    void handleClearAnswers(req, res);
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

  if (pathname === '/api/page-feedback' && req.method === 'GET') {
    void handleGetPageFeedback(res);
    return;
  }

  if (pathname === '/api/page-feedback' && req.method === 'POST') {
    void handlePostPageFeedback(req, res);
    return;
  }

  if (pathname === '/api/page-feedback' && req.method === 'DELETE') {
    void handleDeletePageFeedback(req, res);
    return;
  }

  if (pathname === '/api/slide-order' && req.method === 'GET') {
    void handleGetSlideOrder(req, res);
    return;
  }

  if (pathname === '/api/slide-order' && req.method === 'POST') {
    void handlePostSlideOrder(req, res);
    return;
  }

  if (pathname === '/feedback' || pathname === '/feedback/') {
    req.url = '/feedback.html';
    serveStatic(req, res);
    return;
  }

  if (pathname === '/ux' || pathname === '/ux/') {
    req.url = '/ux-improvements.html';
    serveStatic(req, res);
    return;
  }

  if (pathname === '/gallery' || pathname === '/gallery/') {
    req.url = '/gallery.html';
    serveStatic(req, res);
    return;
  }

  serveStatic(req, res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 KineticDeck server listening on http://0.0.0.0:${PORT}`);
});
