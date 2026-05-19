import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { fileURLToPath, URL } from 'node:url'

const responseCache = new Map();
const CACHE_TTL_MS = 2 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 18000;

const readJsonBody = async (req) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8') || '{}';
  return JSON.parse(raw);
};

const writeJsonLine = (res, value) => {
  res.write(`${JSON.stringify(value)}\n`);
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

const pickGroqModel = (env, payload, messages) => {
  const complexity = complexityFromPayload(payload, messages);
  const defaultModel = env.GROQ_MODEL || process.env.GROQ_MODEL || 'llama-3.1-8b-instant';
  const reasoningModel = env.GROQ_REASONING_MODEL || process.env.GROQ_REASONING_MODEL || 'llama-3.3-70b-versatile';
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
  if (schemaHint) {
    normalized.push({ role: 'system', content: schemaHint.trim() });
  }

  return {
    model,
    stream,
    temperature: 0.5,
    max_tokens: maxOutputTokens,
    messages: normalized,
  };
};

const runGroq = async ({ apiKey, model, messages, responseJsonSchema, maxOutputTokens }) => {
  const body = buildGroqBody({ model, messages, responseJsonSchema, maxOutputTokens, stream: false });
  const response = await fetchWithTimeout(
    'https://api.groq.com/openai/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    },
    DEFAULT_TIMEOUT_MS,
    1
  );

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Groq API failed (${response.status}): ${text}`);
  }

  const data = await response.json();
  return data?.choices?.[0]?.message?.content || '';
};

const runGroqStream = async ({ apiKey, model, messages, responseJsonSchema, maxOutputTokens }) => {
  const body = buildGroqBody({ model, messages, responseJsonSchema, maxOutputTokens, stream: true });
  const response = await fetchWithTimeout(
    'https://api.groq.com/openai/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    },
    DEFAULT_TIMEOUT_MS,
    1
  );

  if (!response.ok || !response.body) {
    const text = await response.text();
    throw new Error(`Groq streaming failed (${response.status}): ${text}`);
  }

  return response.body;
};

const resolveWithFallback = async (env, payload, useStream = false) => {
  const messages = makeMessages(payload);
  const groqKey = env.GROQ_API_KEY || process.env.GROQ_API_KEY;
  if (!groqKey) throw new Error('Missing GROQ_API_KEY on backend');

  const primaryModel = pickGroqModel(env, payload, messages);
  const fallbackModel = env.GROQ_FALLBACK_MODEL || process.env.GROQ_FALLBACK_MODEL || 'llama-3.1-8b-instant';
  const maxOutputTokens = maxTokensForRequest(payload, messages);

  if (!useStream) {
    const key = cacheKeyFor(payload, messages, primaryModel);
    const cached = readCache(key);
    if (cached) return { text: cached, model: primaryModel };

    try {
      const text = await runGroq({
        apiKey: groqKey,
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
        apiKey: groqKey,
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
      apiKey: groqKey,
      model: primaryModel,
      messages,
      responseJsonSchema: payload.response_json_schema,
      maxOutputTokens,
    });
    return { stream, model: primaryModel };
  } catch (error) {
    if (fallbackModel === primaryModel) throw error;
    const stream = await runGroqStream({
      apiKey: groqKey,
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
      const line = chunk
        .split('\n')
        .find((l) => l.startsWith('data:'));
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
        // ignore malformed upstream chunks
      }
    }
  }
};

const handleLlmRequest = async (req, res, env, stream = false) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  try {
    const payload = await readJsonBody(req);

    if (!stream) {
      const { text } = await resolveWithFallback(env, payload, false);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ text }));
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    const { stream: sseBody } = await resolveWithFallback(env, payload, true);
    await proxyGroqSseToNdjson(sseBody, res);
    writeJsonLine(res, { type: 'done' });
    res.end();
  } catch (error) {
    if (stream) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      writeJsonLine(res, { type: 'error', error: error.message || 'LLM request failed' });
      res.end();
      return;
    }
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: error.message || 'LLM request failed' }));
  }
};

const clip = (text, max = 1200) => {
  if (!text) return '';
  return text.length > max ? `${text.slice(0, max)}...` : text;
};

const handleImageProxyRequest = async (req, res) => {
  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  try {
    const urlObj = new URL(req.url, 'http://localhost');
    const prompt = (urlObj.searchParams.get('prompt') || '').trim();
    if (!prompt) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Missing prompt query parameter' }));
      return;
    }

    const targetUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}`;
    const upstream = await fetchWithTimeout(
      targetUrl,
      { method: 'GET' },
      30000,
      0
    );

    if (!upstream.ok) {
      const text = await upstream.text();
      console.error('[image-proxy] Pollinations upstream failed', {
        status: upstream.status,
        statusText: upstream.statusText,
        body: clip(text),
      });
      res.statusCode = upstream.status;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: `Pollinations fetch failed (${upstream.status})` }));
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'image/png';
    const bytes = Buffer.from(await upstream.arrayBuffer());
    res.statusCode = 200;
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.end(bytes);
  } catch (error) {
    console.error('[image-proxy] request error', {
      message: error?.message || String(error),
    });
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Image proxy failed' }));
  }
};

const llmApiPlugin = (env) => ({
  name: 'llm-api-endpoint',
  configurePreviewServer(server) {
    server.middlewares.use('/api/image/proxy', (req, res) => handleImageProxyRequest(req, res));
    server.middlewares.use('/api/llm/stream', (req, res) => handleLlmRequest(req, res, env, true));
    server.middlewares.use('/api/llm', (req, res) => handleLlmRequest(req, res, env, false));
  },
  configureServer(server) {
    server.middlewares.use('/api/image/proxy', (req, res) => handleImageProxyRequest(req, res));
    server.middlewares.use('/api/llm/stream', (req, res) => handleLlmRequest(req, res, env, true));
    server.middlewares.use('/api/llm', (req, res) => handleLlmRequest(req, res, env, false));
  },
});

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    plugins: [react(), llmApiPlugin(env)],
  };
});
