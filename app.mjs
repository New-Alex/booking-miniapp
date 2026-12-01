import { studio, daysToBook, slotsFor, serviceById, createBooking, updateBooking, BookingError } from './booking.mjs';
import { locales } from './i18n.mjs';

const app = document.querySelector('#app');
const announcement = document.querySelector('#announcement');
const key = 'northline-bookings-v1';
const languageKey = 'northline-language-v1';
const picker = document.querySelector('#language');
const bridge = window.Telegram?.WebApp;
const telegram = bridge?.platform && bridge.platform !== 'unknown' ? bridge : null;
const state = { view: 'book', step: 0, serviceId: studio.services[0].id, day: '', minute: null,
  name: '', contact: '', edit: null, notice: '', error: '', busy: false };
let t;
let currency;
let dateLabel;
let timeLabel;

function setLanguage(language) {
  const selected = Object.hasOwn(locales, language) ? language : 'en';
  t = locales[selected];
  picker.value = selected;
  document.documentElement.lang = selected;
  document.title = 'Northline Studio · ' + t.book;
  document.querySelector('#language-label').textContent = t.language;
  document.querySelector('#studio-type').textContent = t.studioType;
  document.querySelector('#demo-footer').textContent = t.footer;
  document.querySelector('nav').setAttribute('aria-label', t.views);
  for (const button of document.querySelectorAll('[data-view]')) button.textContent = t[button.dataset.view];
  currency = new Intl.NumberFormat(t.intl, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  dateLabel = new Intl.DateTimeFormat(t.intl, { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
  timeLabel = new Intl.DateTimeFormat(t.intl, {
    hour: 'numeric', minute: '2-digit', hour12: selected === 'en', timeZone: 'UTC',
  });
}

let savedLanguage;
try { savedLanguage = localStorage.getItem(languageKey); } catch { /* The picker still works this session. */ }
setLanguage(savedLanguage);
picker.addEventListener('change', () => {
  setLanguage(picker.value);
  try { localStorage.setItem(languageKey, picker.value); } catch { /* Keep the in-memory selection. */ }
  render();
});

function escape(value) {
  return String(value).replace(/[&<>"']/g, character =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function readBookings() {
  const saved = localStorage.getItem(key);
  return saved ? JSON.parse(saved) : [];
}

function dateText(day) {
  return dateLabel.format(new Date(`${day}T00:00:00Z`));
}

function timeText(minute) {
  return timeLabel.format(new Date(minute * 60_000));
}

function chooseDate(selected, id) {
  return `<label for="${id}">${t.date}</label><select id="${id}">
    ${daysToBook().map(day => `<option value="${day}" ${day === selected ? 'selected' : ''}>${dateText(day)}</option>`).join('')}
  </select>`;
}

function chooseTime(serviceId, day, chosen, bookings, action, ignoreId) {
  const slots = slotsFor(serviceId, day, bookings, new Date(), ignoreId);
  return `<p class="slot-label" id="slot-label">${t.time} <span>${t.zone}</span></p>
    ${slots.length ? `<div class="slot-grid" role="group" aria-labelledby="slot-label">
      ${slots.map(({ minute, reason }) => `<button type="button" class="slot" data-action="${action}" data-minute="${minute}"
        aria-pressed="${minute === chosen && !reason}" ${reason ? 'disabled' : ''}>${timeText(minute)}${reason ? `<small>${t.slot[reason]}</small>` : ''}</button>`).join('')}
    </div>` : `<p class="empty">${t.closedDay}</p>`}`;
}

function bookingFlow(bookings) {
  const service = serviceById(state.serviceId);
  const content = [
    () => `<div class="service-grid" role="group" aria-label="${t.serviceList}">
      ${studio.services.map(item => `<button type="button" class="service" data-action="service" data-id="${item.id}"
        aria-pressed="${item.id === state.serviceId}"><span class="service-name">${t.services[item.id][0]}</span>
        <span class="service-price">${currency.format(item.price)}</span><span class="service-detail">${t.services[item.id][1]}</span>
        <span class="service-time">${item.minutes} ${t.minutes}</span></button>`).join('')}
    </div>`,
    () => `${chooseDate(state.day, 'book-date')}${chooseTime(state.serviceId, state.day, state.minute, bookings, 'time')}`,
    () => `<form id="booking-form" novalidate>
      <label for="guest-name">${t.name}</label><input id="guest-name" name="name" maxlength="60" placeholder="${t.sampleName}" value="${escape(state.name)}" required>
      <label for="guest-contact">${t.contact}</label>
      <input id="guest-contact" name="contact" maxlength="100" placeholder="${t.sampleContact}" value="${escape(state.contact)}" required>
      <p class="field-note">${t.demoHint}</p>
    </form>`,
  ][state.step]();
  const nextLabel = state.step === 2 ? t.request : t.next;
  return `<div class="booking-layout">
    <section class="panel">
      <ol class="steps" aria-label="${t.progress}">${t.steps.map((label, index) =>
        `<li ${index === state.step ? 'aria-current="step"' : ''} class="${index <= state.step ? 'reached' : ''}"><span>${index + 1}</span>${label}</li>`).join('')}</ol>
      <h2 tabindex="-1" id="section-title">${t.titles[state.step]}</h2><p class="muted section-note">${t.notes[state.step]}</p>
      ${content}
      <div class="form-actions">
        ${state.step ? `<button type="button" class="quiet" data-action="back">${t.back}</button>` : ''}
        <button type="${state.step === 2 ? 'submit' : 'button'}" ${state.step === 2 ? 'form="booking-form"' : 'data-action="next"'}
          class="primary" ${state.busy || (state.step === 1 && state.minute === null) ? 'disabled' : ''}>${nextLabel}<span aria-hidden="true"> →</span></button>
      </div>
    </section>
    <aside class="summary" aria-label="${t.selection}">
      <p class="eyebrow">${t.selection}</p><h2>${t.services[service.id][0]}</h2>
      <p class="summary-meta">${service.minutes} ${t.minutes} <span>·</span> ${currency.format(service.price)}</p>
      <p class="summary-date">${state.minute !== null ? `${dateText(state.day)} · ${timeText(state.minute)}` : t.noTime}</p>
      <p class="summary-zone">${t.zone}</p>
    </aside>
  </div>`;
}

function bookingCard(row, owner, bookings) {
  const edit = state.edit?.id === row.id ? state.edit : null;
  const service = serviceById(row.serviceId);
  const status = row.rescheduled && row.status === 'confirmed' ? t.moved : t[row.status];
  return `<article class="request">
    <div class="request-top"><div><h3>${t.services[service.id][0]}</h3><p>${dateText(row.day)} · ${timeText(row.minute)} · ${row.minutes} ${t.minutes}</p></div>
      <span class="badge ${row.status}">${status}</span></div>
    ${owner ? `<p class="request-contact">${escape(row.name)} · ${escape(row.contact)}</p>` : ''}
    ${owner && row.status !== 'declined' ? `<div class="request-actions">
      ${row.status === 'pending' ? `<button type="button" class="primary" data-action="confirm" data-id="${row.id}" ${state.busy ? 'disabled' : ''}>${t.confirm}</button>` : ''}
      <button type="button" class="quiet" data-action="edit" data-id="${row.id}">${t.reschedule}</button>
      <button type="button" class="quiet danger" data-action="decline" data-id="${row.id}" ${state.busy ? 'disabled' : ''}>${t.decline}</button></div>` : ''}
    ${edit ? `<div class="edit-slot">${chooseDate(edit.day, 'edit-date')}
      ${chooseTime(row.serviceId, edit.day, edit.minute, bookings, 'edit-time', row.id)}
      <div class="request-actions">
        <button type="button" class="quiet" data-action="cancel-edit">${t.cancel}</button>
        <button type="button" class="primary" data-action="reschedule" data-id="${row.id}" ${edit.minute === null || state.busy ? 'disabled' : ''}>${t.confirmNew}</button>
      </div></div>` : ''}
  </article>`;
}

function bookingsView(bookings) {
  const owner = state.view === 'owner';
  return `<section class="panel list-panel">
    <h2 id="section-title" tabindex="-1">${owner ? t.bookingRequests : t.mine}</h2>
    <p class="muted section-note">${owner ? t.ownerNote : t.mineNote} ${t.zone}.</p>
    ${bookings.length ? bookings.slice().reverse().map(row => bookingCard(row, owner, bookings)).join('')
      : `<p class="empty">${owner ? t.ownerEmpty : t.mineEmpty}</p>`}
    <button type="button" class="quiet" data-action="book">${t.bookAgain} <span aria-hidden="true">→</span></button>
  </section>`;
}

function render(focusTitle = false) {
  let bookings = [];
  try {
    bookings = readBookings();
  } catch {
    state.error = 'read';
  }
  for (const button of document.querySelectorAll('[data-view]')) {
    if (button.dataset.view === state.view) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  const heading = state.view === 'book' ? t.pageBook : state.view === 'owner' ? t.pageOwner : t.pageMine;
  const intro = state.view === 'book' ? t.bookIntro : t.zone;
  const notice = state.notice === "requestSent" ? t.requestSent : t.notices[state.notice] ?? "";
  app.innerHTML = `<header class="hero"><p class="eyebrow">${t.breadcrumb}</p><h1>${heading}</h1><p>${intro}</p></header>
    ${state.notice ? `<p class="notice">${notice}</p>` : ''}
    ${state.error ? `<p class="error" role="alert">${t.errors[state.error]}</p>` : ''}
    ${state.view === 'book' ? bookingFlow(bookings) : bookingsView(bookings)}`;
  announcement.textContent = notice;
  if (focusTitle) document.querySelector('#section-title').focus({ preventScroll: true });
  updateTelegramButtons();
}

function navigate(view) {
  state.view = view;
  state.edit = null;
  state.error = '';
  state.notice = '';
  render(true);
}

function advance() {
  if (state.step === 1 && state.minute === null) return;
  state.step += 1;
  render(true);
}

function goBack() {
  if (state.edit) state.edit = null;
  else if (state.view !== 'book') return navigate('book');
  else if (state.step) state.step -= 1;
  render(true);
}

async function changeBookings(mutate, onSuccess) {
  if (state.busy) return;
  state.busy = true;
  state.error = '';
  state.notice = '';
  render();
  try {
    const write = () => localStorage.setItem(key, JSON.stringify(mutate(readBookings())));
    if (navigator.locks) await navigator.locks.request(key, write);
    else write();
    onSuccess();
  } catch (error) {
    state.error = error instanceof BookingError ? error.code : 'save';
    if (state.view === 'book' && state.error === 'unavailable') {
      state.step = 1;
      state.minute = null;
    }
    if (state.edit && state.error === 'unavailable') state.edit.minute = null;
  } finally {
    state.busy = false;
    render(true);
  }
}

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button || state.busy) return;
  const { view, action, id, minute } = button.dataset;
  if (view || action === 'book') return navigate(view || 'book');
  if (!action) return;
  state.error = '';
  state.notice = '';
  switch (action) {
    case 'service': state.serviceId = id; state.minute = null; break;
    case 'time': state.minute = Number(minute); break;
    case 'next': return advance();
    case 'back': return goBack();
    case 'edit': {
      const booking = readBookings().find(row => row.id === id);
      if (booking) state.edit = { id, day: daysToBook().includes(booking.day) ? booking.day : daysToBook()[0], minute: null };
      break;
    }
    case 'edit-time': state.edit.minute = Number(minute); break;
    case 'cancel-edit': state.edit = null; break;
    case 'confirm':
    case 'decline':
    case 'reschedule':
      return changeBookings(rows => updateBooking(rows, id, action, state.edit), () => {
        state.edit = null;
        state.notice = action;
      });
  }
  render();
  const selector = id ? `[data-action="${action}"][data-id="${id}"]`
    : minute ? `[data-action="${action}"][data-minute="${minute}"]` : '';
  if (selector) app.querySelector(selector)?.focus({ preventScroll: true });
});

app.addEventListener('change', event => {
  if (event.target.id === 'book-date') {
    state.day = event.target.value;
    state.minute = null;
  } else if (event.target.id === 'edit-date' && state.edit) {
    state.edit.day = event.target.value;
    state.edit.minute = null;
  } else return;
  const id = event.target.id;
  state.error = '';
  render();
  document.getElementById(id)?.focus({ preventScroll: true });
});

app.addEventListener('input', event => {
  if (event.target.id === 'guest-name') state.name = event.target.value;
  if (event.target.id === 'guest-contact') state.contact = event.target.value;
});

app.addEventListener('submit', event => {
  if (event.target.id !== 'booking-form') return;
  event.preventDefault();
  const request = { ...state };
  const id = crypto.randomUUID();
  changeBookings(rows => createBooking(rows, request, id), () => {
    state.view = 'mine';
    state.step = 0;
    state.minute = null;
    state.name = '';
    state.contact = '';
    state.notice = 'requestSent';
  });
});

function applyTelegramTheme() {
  const params = telegram.themeParams ?? {};
  document.documentElement.dataset.theme = telegram.colorScheme === 'dark' ? 'dark' : 'light';
  for (const [property, value] of Object.entries({
    '--page': params.bg_color, '--panel': params.secondary_bg_color, '--ink': params.text_color,
    '--muted': params.hint_color, '--action': params.button_color, '--action-text': params.button_text_color,
  })) {
    if (/^#[\da-f]{6}$/i.test(value ?? '')) document.documentElement.style.setProperty(property, value);
    else document.documentElement.style.removeProperty(property);
  }
}

function updateTelegramButtons() {
  if (!telegram) return;
  const main = telegram.MainButton;
  const back = telegram.BackButton;
  if (state.view === 'book') {
    main?.setText?.(state.step === 2 ? t.request : t.next);
    if (state.busy || (state.step === 1 && state.minute === null)) main?.disable?.();
    else main?.enable?.();
    main?.show?.();
  } else main?.hide?.();
  if (state.step > 0 || state.view !== 'book') back?.show?.();
  else back?.hide?.();
}

state.day = daysToBook().find(day => slotsFor(state.serviceId, day, []).some(slot => !slot.reason)) ?? daysToBook()[0];
window.addEventListener('storage', event => {
  if (event.key === key || event.key === null) render();
});
if (telegram) {
  applyTelegramTheme();
  telegram.onEvent?.('themeChanged', applyTelegramTheme);
  telegram.MainButton?.onClick?.(() => {
    if (state.busy || state.view !== 'book') return;
    if (state.step === 2) document.querySelector('#booking-form').requestSubmit();
    else advance();
  });
  telegram.BackButton?.onClick?.(goBack);
  telegram.ready?.();
  telegram.expand?.();
}
render();
