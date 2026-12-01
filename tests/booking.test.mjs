import test from 'node:test';
import assert from 'node:assert/strict';
import { createBooking, localClock, slotsFor, updateBooking } from '../booking.mjs';

const now = new Date('2026-12-01T15:00:00Z');
const request = { serviceId: 'cut', day: '2026-12-01', minute: 630, name: 'Taylor Morgan', contact: 'taylor@example.com' };
const sample = (overrides = {}) => createBooking([], { ...request, ...overrides }, 'first', now);
const reason = (rows, minute, serviceId = 'cut') => slotsFor(serviceId, request.day, rows, now)
  .find(slot => slot.minute === minute)?.reason;

test('New York time handles winter, summer and midnight rollover', () => {
  assert.deepEqual(localClock(now), { day: '2026-12-01', minute: 600 });
  assert.deepEqual(localClock(new Date('2026-07-01T03:00:00Z')), { day: '2026-06-30', minute: 1380 });
});

test('past starts are unavailable while future starts can be booked', () => {
  assert.equal(reason([], 600), 'Past');
  assert.throws(() => sample({ minute: 600 }), /no longer available/);
  assert.equal(sample()[0].status, 'pending');
});

test('appointment duration respects breaks, studio closing and closed days', () => {
  assert.equal(reason([], 690, 'trim'), '');
  assert.equal(reason([], 690), 'Break');
  assert.equal(reason([], 960, 'color'), undefined);
  assert.deepEqual(slotsFor('cut', '2026-12-06', [], now), []);
});

test('a pending request blocks overlapping services and allows adjacent starts', () => {
  const rows = sample();
  assert.equal(reason(rows, 660, 'trim'), 'Taken');
  assert.equal(reason(rows, 690, 'trim'), '');
  assert.throws(() => createBooking(rows, { ...request, serviceId: 'trim', minute: 660 }, 'second', now), /no longer available/);
});

test('owner confirms once and decline releases the time', () => {
  const confirmed = updateBooking(sample(), 'first', 'confirm', null, now);
  assert.equal(confirmed[0].status, 'confirmed');
  assert.throws(() => updateBooking(confirmed, 'first', 'confirm', null, now), /already been confirmed/);
  const declined = updateBooking(confirmed, 'first', 'decline', null, now);
  assert.equal(declined[0].status, 'declined');
  assert.equal(reason(declined, 630), '');
  assert.throws(() => updateBooking(declined, 'first', 'confirm', null, now), /closed/);
});

test('reschedule checks conflicts, moves the reservation and keeps the request ID', () => {
  const rows = createBooking(sample(), { ...request, day: '2026-12-02' }, 'second', now);
  assert.throws(() => updateBooking(rows, 'first', 'reschedule', { day: '2026-12-02', minute: 630 }, now), /no longer available/);
  assert.throws(() => updateBooking(rows, 'first', 'reschedule', { day: request.day, minute: 630 }, now), /different/);
  const moved = updateBooking(rows, 'first', 'reschedule', { day: '2026-12-02', minute: 540 }, now);
  assert.deepEqual({ id: moved[0].id, day: moved[0].day, minute: moved[0].minute, status: moved[0].status, rescheduled: moved[0].rescheduled },
    { id: 'first', day: '2026-12-02', minute: 540, status: 'confirmed', rescheduled: true });
  assert.equal(reason(moved, 630), '');
  assert.throws(() => updateBooking(rows, 'first', 'confirm', null, new Date('2026-12-01T16:00:00Z')), /no longer available/);
});

test('name and a usable contact are required', () => {
  for (const contact of ['invalid', '-------', '@a', 'a@b']) {
    assert.throws(() => sample({ contact }), /valid email/);
  }
  assert.throws(() => sample({ name: ' ' }), /Enter a name/);
  assert.equal(sample({ contact: '@demo_account' })[0].contact, '@demo_account');
});
