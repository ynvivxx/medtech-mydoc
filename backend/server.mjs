import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { CatalogPageChangedError, MyDocHttpError, createCatalog, isDate } from './catalog.mjs';

const accessErrors = new Map([[401, 'MYDOC_UNAUTHORIZED'], [403, 'MYDOC_FORBIDDEN'], [404, 'MYDOC_NOT_FOUND']]);

export function createCatalogServer(catalog, { webOrigin } = {}) {
  return createServer(async (req, res) => {
    if (webOrigin && req.headers.origin === webOrigin) {
      res.setHeader('Access-Control-Allow-Origin', webOrigin);
      res.setHeader('Vary', 'Origin');
    }
    const json = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    };

    const [path, query] = req.url?.split('?', 2) ?? [];
    const branch = /^\/api\/branches\/([1-9]\d*)\/(services|online-services)$/.exec(path ?? '');
    const staff = /^\/api\/branches\/([1-9]\d*)\/online-services\/([1-9]\d*)\/staff(?:\/([1-9]\d*)\/windows)?$/.exec(path ?? '');
    if (path !== '/api/branches' && !branch && !staff) return json(404, { code: 'NOT_FOUND' });
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return json(405, { code: 'METHOD_NOT_ALLOWED' });
    }

    const params = new URLSearchParams(query);
    try {
      if (staff) {
        const ids = staff.slice(1).filter((part) => part !== undefined).map(Number);
        if (!ids.every(Number.isSafeInteger)) return json(404, { code: 'SELECTION_NOT_FOUND' });
        const date = params.get('date') ?? undefined;
        if (date !== undefined && !isDate(date)) return json(400, { code: 'INVALID_DATE' });
        const result = ids.length === 3
          ? await catalog.windows(...ids, date)
          : await catalog.onlineStaff(...ids);
        if (result === null) return json(404, { code: 'SELECTION_NOT_FOUND' });
        return json(200, ids.length === 3 ? { availability: result } : { staff: result });
      }
      if (!branch) return json(200, { branches: await catalog.branches() });
      const branchId = Number(branch[1]);
      if (!Number.isSafeInteger(branchId)) return json(404, { code: 'BRANCH_NOT_FOUND' });
      if (branch[2] === 'services' && params.has('page')) {
        const values = params.getAll('page');
        const page = Number(values[0]);
        if (values.length !== 1 || !/^[1-9]\d*$/.test(values[0]) ||
            !Number.isSafeInteger(page) || page > Math.floor(Number.MAX_SAFE_INTEGER / 100)) {
          return json(400, { code: 'INVALID_PAGE' });
        }
        const result = await catalog.servicePage(branchId, page);
        return result === null ? json(404, { code: 'BRANCH_NOT_FOUND' }) : json(200, result);
      }
      const services = branch[2] === 'online-services'
        ? await catalog.onlineServices(branchId)
        : await catalog.services(branchId);
      if (services === null) return json(404, { code: 'BRANCH_NOT_FOUND' });
      return json(200, { services });
    } catch (error) {
      if (error instanceof MyDocHttpError && accessErrors.has(error.status)) {
        return json(error.status, { code: accessErrors.get(error.status) });
      }
      if (error instanceof CatalogPageChangedError) return json(409, { code: 'CATALOG_PAGE_CHANGED' });
      return json(502, { code: 'MYDOC_UNAVAILABLE' });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { MYDOC_API_TOKEN, MYDOC_API_BASE_URL, MYDOC_HOST, MYDOC_PORT, MYDOC_WEB_ORIGIN } = process.env;
  try {
    const catalog = createCatalog({
      token: MYDOC_API_TOKEN,
      baseUrl: MYDOC_API_BASE_URL ?? 'https://api.my-doc.kz/api/',
    });
    const host = MYDOC_HOST ?? '127.0.0.1';
    const port = Number(MYDOC_PORT ?? 8090);
    createCatalogServer(catalog, { webOrigin: MYDOC_WEB_ORIGIN }).listen(port, host, () => {
      console.log('MyDoc catalog: http://' + host + ':' + port);
    });
  } catch {
    console.error('Не удалось настроить сервер. Проверьте MYDOC_API_TOKEN и MYDOC_API_BASE_URL.');
    process.exitCode = 1;
  }
}
