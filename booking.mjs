import { locales } from './i18n.mjs';

export class BookingError extends Error {
  constructor(code) {
    super(locales.en.errors[code]);
    this.code = code;
  }
}

export const studio = {
  timeZone: 'America/New_York',
  bookingDays: 21,
  interval: 30,
  hours: { 1: [540, 1020], 2: [540, 1020], 3: [540, 1020],
    4: [540, 1020], 5: [540, 1020], 6: [600, 900] },
  breaks: [[720, 780]],
  services: [
    { id: 'cut', minutes: 60, price: 65 },
    { id: 'trim', minutes: 30, price: 35 },
    { id: 'color', minutes: 90, price: 110 },
    { id: 'style', minutes: 45, price: 48 },
  ],
};

const studioClock = new Intl.DateTimeFormat('en-CA', {
  timeZone: studio.timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function localClock(now = new Date()) {
  const parts = Object.fromEntries(studioClock.formatToParts(now).map(({ type, value }) => [type, value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, minute: +parts.hour * 60 + +parts.minute };
}

function utcDay(day) {
  return new Date(`${day}T00:00:00Z`);
}

export function addDays(day, offset) {
  const date = utcDay(day);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function daysToBook(now = new Date()) {
  const today = localClock(now).day;
  return Array.from({ length: studio.bookingDays }, (_, index) => addDays(today, index));
}

export function serviceById(id) {
  return studio.services.find(service => service.id === id);
}

function overlaps(start, end, otherStart, otherEnd) {
  return start < otherEnd && end > otherStart;
}

export function slotsFor(serviceId, day, bookings, now = new Date(), ignoreId) {
  const service = serviceById(serviceId);
  if (!service || !daysToBook(now).includes(day)) return [];
  const hours = studio.hours[utcDay(day).getUTCDay()];
  if (!hours) return [];
  const clock = localClock(now);
  const slots = [];
  for (let minute = hours[0]; minute + service.minutes <= hours[1]; minute += studio.interval) {
    const end = minute + service.minutes;
    const reason = day === clock.day && minute <= clock.minute ? 'Past'
      : studio.breaks.some(([start, stop]) => overlaps(minute, end, start, stop)) ? 'Break'
      : bookings.some(row => row.id !== ignoreId && row.day === day && row.status !== 'declined'
        && overlaps(minute, end, row.minute, row.minute + row.minutes)) ? 'Taken'
      : '';
    slots.push({ minute, reason });
  }
  return slots;
}

function ensureOpen(serviceId, day, minute, bookings, now, ignoreId) {
  if (!slotsFor(serviceId, day, bookings, now, ignoreId).some(slot => slot.minute === minute && !slot.reason)) {
    throw new BookingError('unavailable');
  }
}

export function createBooking(bookings, request, id, now = new Date()) {
  const { serviceId, day, minute } = request;
  const name = request.name.trim();
  const contact = request.contact.trim();
  const validContact = /^(?:@[a-z0-9_]{4,32}|[^\s@]+@[^\s@]+\.[^\s@]+|\+?[\d ()-]{7,24})$/i.test(contact)
    && (!/^[\d+ ()-]+$/.test(contact) || contact.replace(/\D/g, '').length >= 7);
  if (name.length < 2 || name.length > 60 || !validContact || contact.length > 100) {
    throw new BookingError('invalidContact');
  }
  ensureOpen(serviceId, day, minute, bookings, now);
  return [...bookings, { id, serviceId, day, minute, minutes: serviceById(serviceId).minutes,
    name, contact, status: 'pending' }];
}

export function updateBooking(bookings, id, action, next, now = new Date()) {
  const row = bookings.find(booking => booking.id === id);
  if (!row || row.status === 'declined') throw new BookingError('closed');
  if (action === 'confirm' && row.status !== 'pending') throw new BookingError('confirmed');
  if (!['confirm', 'decline', 'reschedule'].includes(action)) throw new BookingError('unknownAction');
  if (action === 'reschedule') {
    if (next.day === row.day && next.minute === row.minute) throw new BookingError('sameTime');
    ensureOpen(row.serviceId, next.day, next.minute, bookings, now, id);
  }
  if (action === 'confirm') ensureOpen(row.serviceId, row.day, row.minute, bookings, now, id);
  const replacement = action === 'reschedule'
    ? { ...row, day: next.day, minute: next.minute, status: 'confirmed', rescheduled: true }
    : { ...row, status: action === 'confirm' ? 'confirmed' : 'declined' };
  return bookings.map(booking => booking.id === id ? replacement : booking);
}
