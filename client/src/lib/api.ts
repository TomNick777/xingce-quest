export async function apiGet<T = any>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res.json();
}

export async function apiPost<T = any>(url: string, body?: any): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res.json();
}

export async function apiDelete<T = any>(url: string): Promise<T> {
  const res = await fetch(url, { method: 'DELETE' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res.json();
}

export async function streamSSE(
  url: string,
  body: any,
  callbacks: {
    onDelta: (delta: string) => void;
    onCached?: (data: any) => void;
    onDone?: (fullText: string, payload?: any) => void;
    onError: (err: string) => void;
    signal?: AbortSignal;
  }
) {
  const processLine = (line: string, state: { full: string }): boolean => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return false;
    try {
      const msg = JSON.parse(trimmed.slice(5).trim());
      if (msg.error) {
        callbacks.onError(msg.error);
        return true;
      }
      if (msg.delta) {
        state.full += msg.delta;
        callbacks.onDelta(msg.delta);
      }
      if (msg.done && callbacks.onDone) {
        callbacks.onDone(msg.fullText || state.full, msg);
      }
    } catch {
      // ignore malformed SSE JSON chunk
    }
    return false;
  };

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: callbacks.signal,
    });

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await res.json();
      if (!res.ok) {
        callbacks.onError(data.error || `HTTP ${res.status}`);
        return;
      }
      if (data.cached && callbacks.onCached) {
        callbacks.onCached(data);
        return;
      }
      if (data.error) {
        callbacks.onError(data.error);
        return;
      }
      callbacks.onDone?.(data.fullText || '', data);
      return;
    }

    if (!res.ok || !res.body) {
      callbacks.onError(`HTTP ${res.status}`);
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    const state = { full: '' };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (processLine(line, state)) return;
      }
    }
    if (buffer.trim()) {
      processLine(buffer, state);
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') return;
    callbacks.onError(err?.message || '网络请求失败');
  }
}
