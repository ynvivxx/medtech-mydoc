const routes = new Map([
  ['/api/booking/confirm', 'confirm'],
  ['/api/booking/reconcile', 'reconcile'],
]);
const statusCodes = new Map([['invalid', 400], ['forbidden', 403], ['unavailable', 503]]);
const visibleStatuses = new Set([
  'invalid', 'forbidden', 'unavailable', 'confirmed', 'unknown', 'cancelled',
  'pending_review', 'duration_unavailable', 'rejected', 'conflict', 'price_changed', 'no_attempt', 'write_limit',
]);

// An application must pass createBooking configured with a verified session resolver.
export function createBookingHttp(booking) {
  return {
    matches: (path) => routes.has(path),
    async handle(req, path, json) {
      if (req.method !== 'POST') return json(405, { status: 'invalid' });
      const session = /^Bearer ([^\s,]{1,2048})$/i.exec(req.headers.authorization ?? '')?.[1];
      if (!session) return json(401, { status: 'forbidden' });
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
        return json(415, { status: 'invalid' });
      }
      let selection;
      try {
        const chunks = [];
        let size = 0;
        for await (const chunk of req.iterator({ destroyOnReturn: false })) {
          size += chunk.length;
          if (size > 2048) {
            req.resume();
            return json(413, { status: 'invalid' });
          }
          chunks.push(chunk);
        }
        selection = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        return json(400, { status: 'invalid' });
      }
      try {
        const outcome = await booking[routes.get(path)](session, selection);
        if (!visibleStatuses.has(outcome?.status)) return json(502, { status: 'unknown' });
        const { status, appointmentId } = outcome;
        if (status === 'confirmed' && (!Number.isSafeInteger(appointmentId) || appointmentId <= 0)) {
          return json(502, { status: 'unknown' });
        }
        return json(statusCodes.get(status) ?? 200, status === 'confirmed' ? { status, appointmentId } : { status });
      } catch {
        return json(503, { status: 'unknown' });
      }
    },
  };
}
