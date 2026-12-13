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

  const read = (path, code) => fetch(new URL(path, base), {
    headers: { Accept: 'application/json', ...(code ? { Authorization: 'Bearer ' + code } : {}) },
    redirect: 'error', signal: AbortSignal.timeout(25_000),
  });
  const catalogue = await read('api/branches');
  if (!catalogue.ok) throw new Error('Каталог вернул HTTP ' + catalogue.status + '.');
  const { branches } = await catalogue.json();
  const validIds = new Set(Array.isArray(branches) ? branches.filter((branch) =>
    Number.isSafeInteger(branch?.id) && branch.id > 0 && typeof branch.name === 'string' && branch.name.trim())
    .map(({ id }) => id) : []);
  if (validIds.size < 2) throw new Error('В каталоге должно быть два доступных филиала.');

  if (needsCabinet) {
    const cabinetPath = 'api/booking/test-visit';
    for (const suffix of ['', '/schedule', '/context', '/payments']) {
      const response = await read(cabinetPath + suffix);
      if (response.status !== 401 || !/\bno-store\b/.test(response.headers.get('cache-control') ?? '')) {
        throw new Error('Закрытый маршрут должен вернуть HTTP 401 без кэширования. Получен HTTP ' + response.status + '.');
      }
    }
    const codes = [process.env.MYDOC_TEST_VISIT_CODE, process.env.MYDOC_TEST_VISIT_DOCTOR_CODE];
    if (codes.some(Boolean)) {
      if (!codes.every((code) => /^[A-Za-z0-9_-]{43}$/.test(code ?? '')) || codes[0] === codes[1]) {
        throw new Error('Для проверки ролей нужны два разных тестовых кода в серверном окружении.');
      }
      const visits = [];
      for (const [index, role] of ['patient', 'doctor'].entries()) {
        const response = await read(cabinetPath, codes[index]);
        if (!response.ok || !/\bno-store\b/.test(response.headers.get('cache-control') ?? '')) {
          throw new Error('Не удалось безопасно прочитать кабинет для роли ' + role + '. HTTP ' + response.status + '.');
        }
        const visit = await response.json();
        if (visit?.status !== 'confirmed' || visit.role !== role || !validIds.has(visit.branchId) ||
            !Number.isSafeInteger(visit.appointmentId) || visit.appointmentId <= 0) {
          throw new Error('Сервер не подтвердил роль и разрешённый визит.');
        }
        visits.push(visit);
      }
      if (visits[0].branchId !== visits[1].branchId || visits[0].appointmentId !== visits[1].appointmentId) {
        throw new Error('Роли открыли разные визиты.');
      }
      console.log('Пациент и врач читают один подтверждённый тестовый визит.');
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
