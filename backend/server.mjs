import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { createCatalog } from './catalog.mjs';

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

    const path = req.url?.split('?', 1)[0];
    const branch = /^\/api\/branches\/([1-9]\d*)\/services$/.exec(path ?? '');
    if (path !== '/api/branches' && !branch) return json(404, { code: 'NOT_FOUND' });
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return json(405, { code: 'METHOD_NOT_ALLOWED' });
    }

    try {
      if (!branch) return json(200, { branches: await catalog.branches() });
      const branchId = Number(branch[1]);
      if (!Number.isSafeInteger(branchId)) return json(404, { code: 'BRANCH_NOT_FOUND' });
      const services = await catalog.services(branchId);
      if (services === null) return json(404, { code: 'BRANCH_NOT_FOUND' });
      return json(200, { services });
    } catch {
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
