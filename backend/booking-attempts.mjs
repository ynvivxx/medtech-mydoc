import { isAbsolute } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// Every instance for one MyDoc subscriber on this host must use the same protected file.
export function createSqliteBookingAttempts(file) {
  if (typeof file !== 'string' || !isAbsolute(file)) {
    throw new Error('Укажите абсолютный путь к хранилищу попыток записи.');
  }
  const db = new DatabaseSync(file);
  try {
    db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS booking_attempts (
        attempt_key TEXT PRIMARY KEY,
        selection_key TEXT NOT NULL,
        scope_key TEXT NOT NULL,
        starts_at INTEGER NOT NULL,
        ends_at INTEGER NOT NULL,
        receipt_id INTEGER,
        receipt_matches INTEGER NOT NULL DEFAULT 0,
        confirmed INTEGER NOT NULL DEFAULT 0,
        cancelled INTEGER NOT NULL DEFAULT 0
      ) STRICT;
      CREATE INDEX IF NOT EXISTS booking_active_selection
        ON booking_attempts (selection_key) WHERE cancelled = 0;
      CREATE INDEX IF NOT EXISTS booking_pending_scope
        ON booking_attempts (scope_key, starts_at, ends_at)
        WHERE confirmed = 0 AND cancelled = 0;
      CREATE TABLE IF NOT EXISTS test_booking_dispatch (
        quota INTEGER PRIMARY KEY CHECK (quota = 1)
      ) STRICT;
    `);
  } catch (error) {
    db.close();
    throw error;
  }
  const select = db.prepare(`
    SELECT attempt_key AS attemptKey, selection_key AS selectionKey,
      ends_at - starts_at AS duration, receipt_id AS receiptId,
      receipt_matches AS receiptMatches, cancelled
    FROM booking_attempts
    WHERE attempt_key = ? OR (selection_key = ? AND cancelled = 0)
    ORDER BY attempt_key = ? DESC LIMIT 1
  `);
  const pending = db.prepare(`
    SELECT 1 FROM booking_attempts
    WHERE scope_key = ? AND starts_at < ? AND ends_at > ?
      AND confirmed = 0 AND cancelled = 0 LIMIT 1
  `);
  const pendingInDay = db.prepare(`
    SELECT 1 FROM booking_attempts
    WHERE scope_key = ? AND confirmed = 0 AND cancelled = 0 LIMIT 1
  `);
  const insert = db.prepare(`
    INSERT INTO booking_attempts (attempt_key, selection_key, scope_key, starts_at, ends_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  const remove = db.prepare('DELETE FROM booking_attempts WHERE attempt_key = ? AND receipt_id IS NULL');
  const saveReceipt = db.prepare('UPDATE booking_attempts SET receipt_id = ?, receipt_matches = ? WHERE attempt_key = ?');
  const confirm = db.prepare('UPDATE booking_attempts SET confirmed = 1 WHERE attempt_key = ? AND cancelled = 0');
  const cancel = db.prepare('UPDATE booking_attempts SET cancelled = 1 WHERE attempt_key = ?');
  const find = ({ attemptKey, selectionKey }) => select.get(attemptKey, selectionKey, attemptKey);
  const claimDispatch = db.prepare('INSERT OR IGNORE INTO test_booking_dispatch VALUES (1)');
  const hasDispatched = db.prepare('SELECT quota FROM test_booking_dispatch WHERE quota = 1');

  return {
    find,
    claimDispatch: () => claimDispatch.run().changes === 1,
    hasDispatched: () => !!hasDispatched.get(),
    hasPendingInDay: (scopeKey) => Boolean(pendingInDay.get(scopeKey)),
    reserve(selection) {
      const { attemptKey, selectionKey, scopeKey, start, end } = selection;
      db.exec('BEGIN IMMEDIATE');
      try {
        const existing = find(selection);
        const blocked = !existing && pending.get(scopeKey, end, start);
        if (!existing && !blocked) insert.run(attemptKey, selectionKey, scopeKey, start, end);
        db.exec('COMMIT');
        if (existing) return { existing };
        return { reserved: !blocked };
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    release(attemptKey) {
      remove.run(attemptKey);
    },
    saveReceipt(attemptKey, receiptId, matches) {
      saveReceipt.run(receiptId, Number(matches), attemptKey);
    },
    markConfirmed(attemptKey) {
      return confirm.run(attemptKey).changes === 1;
    },
    markCancelled(attemptKey) {
      cancel.run(attemptKey);
    },
    close() {
      db.close();
    },
  };
}
