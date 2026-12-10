import { setTimeout as wait } from 'node:timers/promises';

export function createCatalog({ token, baseUrl, fetcher = fetch, pause = wait }) {
  const base = new URL(baseUrl);
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash || !token?.trim()) {
    throw new Error('Укажите HTTPS-адрес MyDoc и токен в серверном окружении.');
  }
  if (!base.pathname.endsWith('/')) base.pathname += '/';

  let queue = Promise.resolve();
  let lastRequest = 0;
  const cache = new Map();

  function request(path, params) {
    const task = queue.then(async () => {
      const delay = 2_000 - (Date.now() - lastRequest);
      if (delay > 0) await pause(delay);
      lastRequest = Date.now();
      const url = new URL(path, base);
      url.search = new URLSearchParams(params).toString();
      const response = await fetcher(url, {
        headers: { Authorization: token.trim(), Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error('MyDoc HTTP ' + response.status);
      const body = await response.json();
      if (body?.IsSuccess !== true || !Array.isArray(body.Data)) {
        throw new Error('MyDoc отклонил запрос или вернул неверный формат.');
      }
      return body;
    });
    queue = task.catch(() => {});
    return task;
  }

  async function list(path, params = {}) {
    const records = [];
    const ids = new Set();
    for (let page = 1; page <= 20; page++) {
      const body = await request(path, { ...params, page, limit: 100 });
      for (const row of body.Data) {
        if (!Number.isSafeInteger(row?.id) || row.id <= 0 || typeof row.name !== 'string' ||
            !row.name.trim() || ids.has(row.id)) {
          throw new Error('MyDoc вернул неверные строки каталога.');
        }
        ids.add(row.id);
        records.push(row);
      }
      const total = body.Pagination?.TotalPages;
      if (!Number.isInteger(total) || total < 0 || total > 20 ||
          (total === 0 && records.length !== 0) ||
          (page < total && body.Data.length === 0)) {
        throw new Error('MyDoc вернул неверную пагинацию каталога.');
      }
      if (page >= total) {
        if (body.Pagination.TotalCount !== records.length) {
          throw new Error('Количество строк каталога не совпало с ответом MyDoc.');
        }
        return records;
      }
    }
    throw new Error('Каталог превысил лимит страниц.');
  }

  function cached(key, load) {
    const previous = cache.get(key);
    if (previous && (previous.expires === undefined || previous.expires > Date.now())) return previous.result;
    const entry = { result: load().then((data) => {
      entry.expires = Date.now() + 30_000;
      return data;
    }).catch((error) => {
      cache.delete(key);
      throw error;
    }) };
    cache.set(key, entry);
    return entry.result;
  }

  const branches = () => cached('branches', async () =>
    (await list('branches')).map(({ id, name }) => ({ id, name })));

  return {
    branches,
    async services(branchId) {
      if (!(await branches()).some(({ id }) => id === branchId)) return null;
      return cached(branchId, async () => (await list('services', { branch_id: branchId })).map((row) => {
        if (row.branch_id !== branchId) throw new Error('MyDoc вернул услугу другого филиала.');
        return { id: row.id, name: row.name, branchId };
      }));
    },
  };
}
