import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { CatalogPageChangedError, MyDocHttpError, createCatalog, createMyDocRequest, isDate } from './catalog.mjs';

const accessErrors = new Map([[401, 'MYDOC_UNAUTHORIZED'], [403, 'MYDOC_FORBIDDEN'], [404, 'MYDOC_NOT_FOUND']]);

export function createCatalogServer(catalog, { webOrigin, workspaces, booking, testVisit } = {}) {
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
    if (path === '/healthz') {
      if (req.method === 'GET') return json(200, { status: 'ok' });
      res.setHeader('Allow', 'GET');
      return json(405, { code: 'METHOD_NOT_ALLOWED' });
    }
    const handler = testVisit?.matches(path) ? testVisit :
      booking?.matches(path) ? booking : workspaces?.matches(path) ? workspaces : null;
    if (handler) {
      if (req.method === 'OPTIONS' && webOrigin && req.headers.origin === webOrigin) {
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
        return json(200, {});
      }
      try {
        return await handler.handle(req, path, json);
      } catch {
        return handler === workspaces
          ? json(503, { code: 'DEMO_UNAVAILABLE' })
          : json(503, { status: 'unknown' });
      }
    }
    const branch = /^\/api\/branches\/([1-9]\d*)\/(services|online-services)$/.exec(path ?? '');
    const staff = /^\/api\/branches\/([1-9]\d*)\/online-services\/([1-9]\d*)\/staff(?:\/([1-9]\d*)\/windows)?$/.exec(path ?? '');
    if (path !== '/api/branches' && !branch && !staff) return json(404, { code: 'NOT_FOUND' });
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return json(405, { code: 'METHOD_NOT_ALLOWED' });
    }
    if (!catalog) return json(503, { code: 'MYDOC_NOT_CONFIGURED' });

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
  const { MYDOC_API_TOKEN, MYDOC_API_BASE_URL, MYDOC_HOST, MYDOC_PORT, MYDOC_WEB_ORIGIN, MYDOC_DEMO_DB } = process.env;
  try {
    const demo = MYDOC_DEMO_DB ? await import('./demo-workspaces.mjs') : null;
    if (!MYDOC_API_TOKEN && !demo) throw new Error('Missing configuration');
    const request = MYDOC_API_TOKEN ? createMyDocRequest({
      token: MYDOC_API_TOKEN,
      baseUrl: MYDOC_API_BASE_URL ?? 'https://api.my-doc.kz/api/',
    }) : null;
    const catalog = request ? createCatalog({ request }) : null;
    let testRoutes;
    if (process.env.MYDOC_TEST_VISIT || process.env.MYDOC_TEST_BOOKING) {
      const { configureTestVisit } = await import('./test-visit.mjs');
      testRoutes = configureTestVisit(request, process.env);
    }
    const host = MYDOC_HOST ?? '127.0.0.1';
    const port = Number(MYDOC_PORT ?? process.env.PORT ?? 8090);
    const server = createCatalogServer(catalog, {
      webOrigin: MYDOC_WEB_ORIGIN, workspaces: demo?.openDemoWorkspaces(MYDOC_DEMO_DB), ...testRoutes,
    });
    if (testRoutes) server.once('close', testRoutes.close);
    server.listen(port, host, () => {
      console.log('MyDoc server: http://' + host + ':' + port);
    });
  } catch {
    console.error('Не удалось настроить сервер. Проверьте параметры MyDoc, учебной базы и тестового визита.');
    process.exitCode = 1;
  }
}
