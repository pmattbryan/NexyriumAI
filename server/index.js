import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = normalize(join(__dirname, '..'));
const distDir = join(rootDir, 'dist');

const loadLocalEnv = async () => {
  const envPath = join(rootDir, '.env');
  if (!existsSync(envPath)) return;
  const content = await readFile(envPath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const separator = trimmed.indexOf('=');
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim().replace(/^['"]|['"]$/g, '');
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
};

await loadLocalEnv();

const responseCache = new Map();
const CACHE_TTL_MS = 2 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS || 18000);
const PORT = Number(process.env.PORT || 3000);

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

const clip = (text, max = 1200) => {
  if (!text) return '';
  return text.length > max ? `${text.slice(0, max)}...` : text;
};

const setCors = (res) => {
  res.setHeader('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
};

const sendJson = (res, statusCode, value) => {
  setCors(res);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(value));
};

const writeJsonLine = (res, value) => {
  res.write(`${JSON.stringify(value)}\n`);
};

const readJsonBody = async (req) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8') || '{}';
  return JSON.parse(raw);
};

const shouldRetry = (status) => status === 408 || status === 429 || status >= 500;

const fetchWithTimeout = async (url, options, timeoutMs = DEFAULT_TIMEOUT_MS, retries = 1) => {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timer);
      if (response.ok) return response;
      if (attempt < retries && shouldRetry(response.status)) {
        lastError = new Error(`Temporary upstream error (${response.status})`);
        continue;
      }
      return response;
    } catch (error) {
      clearTimeout(timer);
      lastError = error;
      if (attempt >= retries) throw error;
    }
  }
  throw lastError || new Error('Request failed');
};

const makeMessages = (payload) => {
  const source = Array.isArray(payload.messages) ? payload.messages : [];
  if (source.length > 0) {
    return source
      .filter((m) => m?.role && m?.content)
      .map((m) => ({ role: m.role, content: String(m.content) }));
  }
  if (payload.prompt) return [{ role: 'user', content: String(payload.prompt) }];
  return [{ role: 'user', content: 'Hello' }];
};

const stringifySchemaHint = (schema) => {
  if (!schema) return '';
  return `\n\nReturn ONLY valid JSON matching this schema:\n${JSON.stringify(schema)}`;
};

const complexityFromPayload = (payload, messages) => {
  const routing = payload.routing || {};
  if (routing.complexity) return routing.complexity;
  const userText = (messages[messages.length - 1]?.content || '').toLowerCase();
  const hardKeywords = /\b(debug|refactor|architecture|analyze|reason|optimize|algorithm|sql|typescript|react|file|document|explain why)\b/;
  if (routing.hasFiles || routing.hasImages) return 'high';
  if (userText.length > 220 || hardKeywords.test(userText)) return 'high';
  return 'low';
};

const pickGroqModel = (payload, messages) => {
  const complexity = complexityFromPayload(payload, messages);
  const defaultModel = process.env.GROQ_MODEL || 'llama-3.1-8b-instant';
  const reasoningModel = process.env.GROQ_REASONING_MODEL || 'llama-3.3-70b-versatile';
  return complexity === 'high' ? reasoningModel : defaultModel;
};

const maxTokensForRequest = (payload, messages) => {
  if (payload.max_output_tokens) return payload.max_output_tokens;
  const complexity = complexityFromPayload(payload, messages);
  return complexity === 'high' ? 900 : 320;
};

const cacheKeyFor = (payload, messages, model) => {
  const hasSchema = Boolean(payload.response_json_schema);
  const hasFiles = Boolean(payload.routing?.hasFiles || payload.routing?.hasImages);
  const useWeb = Boolean(payload.routing?.webSearch || payload.add_context_from_internet);
  if (hasSchema || hasFiles || useWeb) return null;
  return JSON.stringify({ model, messages, t: maxTokensForRequest(payload, messages) });
};

const readCache = (key) => {
  if (!key) return null;
  const hit = responseCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.ts > CACHE_TTL_MS) {
    responseCache.delete(key);
    return null;
  }
  return hit.text;
};

const writeCache = (key, text) => {
  if (!key || !text) return;
  responseCache.set(key, { text, ts: Date.now() });
};

const buildGroqBody = ({ model, messages, responseJsonSchema, maxOutputTokens, stream }) => {
  const schemaHint = stringifySchemaHint(responseJsonSchema);
  const normalized = [...messages];
  if (schemaHint) normalized.push({ role: 'system', content: schemaHint.trim() });

  return {
    model,
    stream,
    temperature: 0.5,
    max_tokens: maxOutputTokens,
    messages: normalized,
  };
};

const runGroq = async ({ model, messages, responseJsonSchema, maxOutputTokens }) => {
  const body = buildGroqBody({ model, messages, responseJsonSchema, maxOutputTokens, stream: false });
  const response = await fetchWithTimeout(
    'https://api.groq.com/openai/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    },
    DEFAULT_TIMEOUT_MS,
    1
  );

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Groq API failed (${response.status}): ${clip(text)}`);
  }

  const data = await response.json();
  return data?.choices?.[0]?.message?.content || '';
};

const runGroqStream = async ({ model, messages, responseJsonSchema, maxOutputTokens }) => {
  const body = buildGroqBody({ model, messages, responseJsonSchema, maxOutputTokens, stream: true });
  const response = await fetchWithTimeout(
    'https://api.groq.com/openai/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    },
    DEFAULT_TIMEOUT_MS,
    1
  );

  if (!response.ok || !response.body) {
    const text = await response.text();
    throw new Error(`Groq streaming failed (${response.status}): ${clip(text)}`);
  }

  return response.body;
};

const resolveWithFallback = async (payload, useStream = false) => {
  if (!process.env.GROQ_API_KEY) throw new Error('Missing GROQ_API_KEY on backend');

  const messages = makeMessages(payload);
  const primaryModel = pickGroqModel(payload, messages);
  const fallbackModel = process.env.GROQ_FALLBACK_MODEL || 'llama-3.1-8b-instant';
  const maxOutputTokens = maxTokensForRequest(payload, messages);

  if (!useStream) {
    const key = cacheKeyFor(payload, messages, primaryModel);
    const cached = readCache(key);
    if (cached) return { text: cached, model: primaryModel };

    try {
      const text = await runGroq({
        model: primaryModel,
        messages,
        responseJsonSchema: payload.response_json_schema,
        maxOutputTokens,
      });
      writeCache(key, text);
      return { text, model: primaryModel };
    } catch (error) {
      if (fallbackModel === primaryModel) throw error;
      const text = await runGroq({
        model: fallbackModel,
        messages,
        responseJsonSchema: payload.response_json_schema,
        maxOutputTokens,
      });
      return { text, model: fallbackModel };
    }
  }

  try {
    const stream = await runGroqStream({
      model: primaryModel,
      messages,
      responseJsonSchema: payload.response_json_schema,
      maxOutputTokens,
    });
    return { stream, model: primaryModel };
  } catch (error) {
    if (fallbackModel === primaryModel) throw error;
    const stream = await runGroqStream({
      model: fallbackModel,
      messages,
      responseJsonSchema: payload.response_json_schema,
      maxOutputTokens,
    });
    return { stream, model: fallbackModel };
  }
};

const proxyGroqSseToNdjson = async (sseBody, res) => {
  const decoder = new TextDecoder();
  const reader = sseBody.getReader();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() || '';

    for (const chunk of chunks) {
      const line = chunk.split('\n').find((l) => l.startsWith('data:'));
      if (!line) continue;

      const payload = line.replace(/^data:\s*/, '').trim();
      if (payload === '[DONE]') {
        writeJsonLine(res, { type: 'done' });
        continue;
      }

      try {
        const parsed = JSON.parse(payload);
        const token = parsed?.choices?.[0]?.delta?.content || '';
        if (token) writeJsonLine(res, { type: 'token', value: token });
      } catch {
        // Ignore malformed upstream stream chunks.
      }
    }
  }
};

const handleLlmRequest = async (req, res, stream = false) => {
  setCors(res);

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  try {
    const payload = await readJsonBody(req);

    if (!stream) {
      const { text } = await resolveWithFallback(payload, false);
      sendJson(res, 200, { text });
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    const { stream: sseBody } = await resolveWithFallback(payload, true);
    await proxyGroqSseToNdjson(sseBody, res);
    writeJsonLine(res, { type: 'done' });
    res.end();
  } catch (error) {
    console.error('[llm] request failed', { message: error?.message || String(error) });
    if (stream) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      writeJsonLine(res, { type: 'error', error: error.message || 'LLM request failed' });
      res.end();
      return;
    }
    sendJson(res, 500, { error: error.message || 'LLM request failed' });
  }
};

const handleImageProxyRequest = async (req, res, urlObj) => {
  setCors(res);

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  try {
    const prompt = (urlObj.searchParams.get('prompt') || '').trim();
    if (!prompt) {
      sendJson(res, 400, { error: 'Missing prompt query parameter' });
      return;
    }

    const targetUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}`;
    const upstream = await fetchWithTimeout(targetUrl, { method: 'GET' }, 30000, 0);

    if (!upstream.ok) {
      const text = await upstream.text();
      console.error('[image-proxy] Pollinations upstream failed', {
        status: upstream.status,
        statusText: upstream.statusText,
        body: clip(text),
      });
      sendJson(res, upstream.status, { error: `Pollinations fetch failed (${upstream.status})` });
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'image/png';
    const bytes = Buffer.from(await upstream.arrayBuffer());
    res.statusCode = 200;
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.end(bytes);
  } catch (error) {
    console.error('[image-proxy] request error', { message: error?.message || String(error) });
    sendJson(res, 500, { error: 'Image proxy failed' });
  }
};

const serveStatic = async (req, res, urlObj) => {
  if (!existsSync(distDir)) {
    sendJson(res, 404, { error: 'Frontend build not found. Run npm run build before starting the server.' });
    return;
  }

  const requestedPath = decodeURIComponent(urlObj.pathname === '/' ? '/index.html' : urlObj.pathname);
  const safePath = normalize(join(distDir, requestedPath));
  const filePath = safePath.startsWith(distDir) && existsSync(safePath) ? safePath : join(distDir, 'index.html');

  try {
    const bytes = await readFile(filePath);
    res.statusCode = 200;
    res.setHeader('Content-Type', mimeTypes[extname(filePath)] || 'application/octet-stream');
    res.end(bytes);
  } catch {
    sendJson(res, 404, { error: 'Not found' });
  }
};

const server = createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (urlObj.pathname === '/health') {
    sendJson(res, 200, { ok: true, groqConfigured: Boolean(process.env.GROQ_API_KEY) });
    return;
  }

  if (urlObj.pathname === '/api/llm') {
    await handleLlmRequest(req, res, false);
    return;
  }

  if (urlObj.pathname === '/api/llm/stream') {
    await handleLlmRequest(req, res, true);
    return;
  }

  if (urlObj.pathname === '/api/image/proxy') {
    await handleImageProxyRequest(req, res, urlObj);
    return;
  }

  await serveStatic(req, res, urlObj);
});

server.listen(PORT, () => {
  console.log(`[server] Nexyrium AI backend running on port ${PORT}`);
  console.log(`[server] GROQ_API_KEY configured: ${Boolean(process.env.GROQ_API_KEY)}`);
});
