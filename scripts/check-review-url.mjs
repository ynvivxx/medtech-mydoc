const address = process.argv[2] ?? process.env.EXPO_PUBLIC_CATALOG_URL;
const needsCabinet = process.env.EXPO_PUBLIC_MYDOC_TEST_VISIT !== '0';

async function preflight() {
  let base;
  try {
    base = new URL(address);
  } catch {
    throw new Error('Укажите публичный HTTPS-адрес сервера MyDoc.');
  }
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash ||
      ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) {
    throw new Error('Нужен публичный HTTPS-адрес без учётных данных, query и fragment.');
  }
  if (!base.pathname.endsWith('/')) base.pathname += '/';

  const read = (path) => fetch(new URL(path, base), {
    headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(20_000),
  });
  const catalogue = await read('api/branches');
  if (!catalogue.ok) throw new Error('Каталог вернул HTTP ' + catalogue.status + '.');
  const { branches } = await catalogue.json();
  const validIds = new Set(Array.isArray(branches) ? branches.filter((branch) =>
    Number.isSafeInteger(branch?.id) && branch.id > 0 && typeof branch.name === 'string' && branch.name.trim())
    .map(({ id }) => id) : []);
  if (validIds.size < 2) throw new Error('В каталоге должно быть два доступных филиала.');

  if (needsCabinet) {
    const cabinet = await read('api/booking/test-visit');
    if (cabinet.status !== 401) {
      throw new Error('Кабинет без кода должен вернуть HTTP 401. Получен HTTP ' + cabinet.status + '.');
    }
  }
  console.log('Каталог доступен, филиалов: ' + validIds.size + (needsCabinet ? '. Кабинет требует код.' : '.'));
}

try {
  await preflight();
} catch (error) {
  console.error('Проверка адреса не прошла. ' + (error.cause?.code ?? error.message));
  process.exitCode = 1;
}
