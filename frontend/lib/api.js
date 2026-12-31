async function request(url, options = {}, onResponse) {
  if (process.env.NEXT_PUBLIC_PRACTICE === 'true') {
    const { practiceRequest } = await import('./practice.mjs');
    return practiceRequest(url, options);
  }
  const headers = { ...options.headers };
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;

  if (!isFormData && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch('/api' + url, {
    ...options,
    headers,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({
      error: res.status >= 500
        ? 'The dashboard could not reach the LinuxForge API. Check the backend on port 3001.'
        : res.statusText,
    }));
    throw new Error(body.error || `HTTP ${res.status}`);
  }
  onResponse?.(res);
  if (res.headers.get('content-type')?.includes('application/x-ndjson')) return res.body;
  return res.json();
}

async function streamTask(path, body, key, onStatus, signal) {
  const stream = await request(path, { method: 'POST', body: JSON.stringify(body), signal });
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  let result;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const lines = (pending + value).split('\n');
      pending = lines.pop();
      for (const line of lines) {
        const event = JSON.parse(line);
        if (event.error) throw new Error(event.error);
        if (event.status) onStatus(event.status);
        if (event[key]) result = event[key];
      }
    }
  } finally {
    reader.releaseLock();
  }
  if (!result) throw new Error('Docker operation was interrupted.');
  return result;
}

const api = {
  get: (url) => request(url),
  post: (url, body) => request(url, { method: 'POST', body: JSON.stringify(body) }),
  postForm: (url, body) => request(url, { method: 'POST', body }),
  delete: (url) => request(url, { method: 'DELETE' }),
};

/* C-only operations, live monitors and the dashboard need different inventories. */
export const containersApi = {
  list: async () => (await api.get('/containers')).filter((c) => c.runtime !== 'docker'),
  live: () => api.get('/containers'),
  inventory: async () => {
    let unavailable = null;
    const rows = await request('/containers?all=1', {}, response => {
      unavailable = response.headers.get('X-LinuxForge-Unavailable');
    });
    return { rows, unavailable };
  },
  runtime: () => api.get('/containers/runtime'),
  pull: (image, progress, signal) => streamTask('/containers/pull', { image }, 'image', progress, signal),
  deploy: (body, progress, signal) => streamTask('/containers/deploy', body, 'container', progress, signal),
  share: (id, progress, signal) => streamTask('/containers/' + encodeURIComponent(id) + '/share', { public: true }, 'url', progress, signal),
  control: (id, action, body = {}) => api.post(`/containers/${encodeURIComponent(id)}/${action}`, body),
  remove: (id) => api.delete(`/containers/${encodeURIComponent(id)}`),
  run: (payload) => api.post('/containers/run', payload),
};

export const terminalApi = {
  open: (id, size) => containersApi.control(id, 'terminal', size),
  exchange: (id, session, data, signal) => request(`/containers/${id}/terminal/${session}`, {
    method: 'POST', body: JSON.stringify(data), signal,
  }),
  close: (id, session) => request(`/containers/${id}/terminal/${session}`, {
    method: 'DELETE', keepalive: true,
  }),
};

/* ── logs ── */
export const logsApi = {
  get: (id, tail = 100) => api.get(`/logs/${id}?tail=${tail}`),
  clear: (id) => api.delete(`/logs/${id}`),
};

/* ── stats ── */
export const statsApi = {
  current: (id) => api.get(`/stats/${id}`),
  history: (id, mins = 60) => api.get(`/stats/${id}?history=${mins}`),
  all: () => api.get('/stats'),
};

/* ── health ── */
export const healthApi = {
  get: (id) => api.get(`/health/${id}`),
  all: () => api.get('/health'),
  check: (id) => api.post(`/health/${id}/run`, {}),
};

/* ── volumes ── */
export const volumesApi = {
  list: () => api.get('/volumes'),
  getForContainer: (id) => api.get(`/volumes/${id}`),
};

/* ── stacks ── */
export const stacksApi = {
  list: () => api.get('/stacks'),
  get: (name) => api.get(`/stacks/${name}`),
  up: (file) => api.post('/stacks/up', { file }),
  down: (name) => api.post('/stacks/down', { name }),
};

/* ── security ── */
export const securityApi = {
  list: () => api.get('/security'),
  inspect: (profile) => api.get(`/security/${profile}`),
};

/* ── dns ── */
export const dnsApi = {
  list: () => api.get('/dns'),
  update: () => api.post('/dns/update', {}),
};

/* ── checkpoints ── */
export const checkpointsApi = {
  list: () => api.get('/checkpoints'),
  create: (id, checkpointDir) => api.post(`/checkpoints/${id}`, { checkpointDir }),
  restore: (checkpointDir, name) => api.post('/checkpoints/restore', { checkpointDir, name }),
};

/* ── registry ── */
export const registryApi = {
  list: () => api.get('/registry'),
  build: (payload) => api.post('/registry/build', payload),
  upload: (archive, image) => {
    const form = new FormData();
    form.append('archive', archive);
    form.append('image', image);
    return api.postForm('/registry/import-upload', form);
  },
};

/* ── network ── */
export const networkApi = {
  topology: () => api.get('/network'),
};

/* ── commit ── */
export const commitApi = {
  list: () => api.get('/commit'),
  create: (payload) => api.post('/commit', payload),
};
