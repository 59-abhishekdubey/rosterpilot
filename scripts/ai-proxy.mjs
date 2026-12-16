import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';

function loadDotEnv() {
  try {
    const content = readFileSync(resolve(process.cwd(), '.env'), 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = line.slice(0, eqIdx).trim();
      const val = line
        .slice(eqIdx + 1)
        .trim()
        .replace(/^(['"])(.*)\1$/, '$2');
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  } catch {
    // Allow running purely from process.env when .env does not exist.
  }
}

loadDotEnv();

const PORT = Number(process.env.AI_PROXY_PORT || '8787');
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    const err = new Error('Invalid JSON request body');
    err.status = 400;
    throw err;
  }
}

async function callAnthropic(prompt, maxTokens = 600) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    const err = new Error('ANTHROPIC_API_KEY is not configured in .env');
    err.status = 503;
    throw err;
  }

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: maxTokens,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    const err = new Error(`Anthropic API error ${response.status}: ${detail}`);
    err.status = 502;
    throw err;
  }

  const data = await response.json();
  const textBlock = Array.isArray(data.content)
    ? data.content.find((b) => b && b.type === 'text' && typeof b.text === 'string')
    : null;
  return textBlock?.text ?? '';
}

const server = createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    sendJson(res, 204, {});
    return;
  }

  if (req.method === 'GET' && req.url === '/health') {
    sendJson(res, 200, { ok: true, model: MODEL, configured: Boolean(process.env.ANTHROPIC_API_KEY) });
    return;
  }

  if (req.method === 'POST' && (req.url === '/api/parse' || req.url === '/api/explain')) {
    try {
      const body = await readJsonBody(req);
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      if (!prompt) {
        sendJson(res, 400, { error: 'Missing prompt string' });
        return;
      }

      const text = await callAnthropic(prompt);
      if (req.url === '/api/parse') {
        const cleaned = text
          .trim()
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        sendJson(res, 200, JSON.parse(cleaned));
      } else {
        sendJson(res, 200, { explanation: text });
      }
    } catch (err) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      const msg = err instanceof Error ? err.message : 'Proxy request failed';
      sendJson(res, status, { error: msg });
    }
    return;
  }

  sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, '127.0.0.1', () => {
  process.stdout.write(`RosterPilot AI proxy listening on http://127.0.0.1:${PORT}\n`);
});
