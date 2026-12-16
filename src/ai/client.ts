export interface AiConfig {
  enabled: boolean;
  proxyUrl: string;
}

export interface AiClient {
  parseOperations(prompt: string): Promise<unknown>;
  explainText(prompt: string): Promise<string>;
}

type EnvRecord = Record<string, string | boolean | undefined>;

function defaultEnv(): EnvRecord {
  return (import.meta as { env?: EnvRecord }).env ?? {};
}

export function readAiConfig(env: EnvRecord = defaultEnv()): AiConfig {
  const rawEnabled = env.VITE_AI_ENABLED;
  const enabled = rawEnabled === true || rawEnabled === 'true';
  const rawUrl = typeof env.VITE_AI_PROXY_URL === 'string' ? env.VITE_AI_PROXY_URL.trim() : '';
  const proxyUrl = (rawUrl || 'http://localhost:8787').replace(/\/+$/, '');
  return { enabled, proxyUrl };
}

export function isAiEnabled(env: EnvRecord = defaultEnv()): boolean {
  return readAiConfig(env).enabled;
}

async function postJson<T>(
  url: string,
  body: Record<string, unknown>,
  fetchFn: typeof fetch,
): Promise<T> {
  const res = await fetchFn(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const errMsg =
      typeof payload.error === 'string' ? payload.error : `AI proxy HTTP ${res.status}`;
    throw new Error(errMsg);
  }
  return payload as T;
}

export function createProxyAiClient(
  proxyUrl = readAiConfig().proxyUrl,
  fetchFn: typeof fetch = fetch,
): AiClient {
  const base = proxyUrl.replace(/\/+$/, '');
  return {
    async parseOperations(prompt: string): Promise<unknown> {
      return postJson<unknown>(`${base}/api/parse`, { prompt }, fetchFn);
    },
    async explainText(prompt: string): Promise<string> {
      const data = await postJson<{ explanation?: unknown }>(
        `${base}/api/explain`,
        { prompt },
        fetchFn,
      );
      if (typeof data.explanation !== 'string') {
        throw new Error('AI proxy returned invalid explanation payload');
      }
      return data.explanation;
    },
  };
}
