import { answerFromGuide } from './chat-data.js';

const chat = document.getElementById('guide-chat');
const launch = chat.querySelector('.chat-launch');
const panel = chat.querySelector('.chat-panel');
const head = chat.querySelector('.chat-head');
const grip = chat.querySelector('.chat-grip');
const minimize = chat.querySelector('.chat-minimize');
const transcript = chat.querySelector('.chat-transcript');
const examples = chat.querySelector('.chat-examples');
const form = chat.querySelector('form');
const input = form.querySelector('input');
const send = form.querySelector('button');
const status = chat.querySelector('.chat-status');
const mode = chat.querySelector('.chat-mode');
const endpoint = document.querySelector('meta[name="phasmo-chat-endpoint"]').content.trim();
const healthURL = endpoint ? new URL('/health', endpoint) : null;
const questions = [];
const sourceURL = /^https:\/\/(?:phasmophobia\.wattle\.wiki\/wiki\/|(?:www\.)?phasmopedia\.com\/|(?:www\.)?kineticgames\.co\.uk\/news\/|store\.steampowered\.com\/news\/app\/739630(?:\/|$))/i;
const viewport = window.visualViewport;
const gap = 12;
let position;
let drag;
let suppressLaunch = false;
let busy = false;
let readyUntil = 0;
let warmRequest;

function keepOnScreen(left, top) {
  const width = viewport?.width ?? window.innerWidth;
  const height = viewport?.height ?? window.innerHeight;
  const x = viewport?.offsetLeft ?? 0;
  const y = viewport?.offsetTop ?? 0;
  const rect = chat.getBoundingClientRect();
  left = Math.min(x + Math.max(gap, width - rect.width - gap), Math.max(x + gap, left));
  top = Math.min(y + Math.max(gap, height - rect.height - gap), Math.max(y + gap, top));
  position = { left, top };
  Object.assign(chat.style, { left: `${left}px`, top: `${top}px`, right: 'auto', bottom: 'auto' });
}

function syncViewport() {
  const height = viewport?.height ?? window.innerHeight;
  chat.style.setProperty('--chat-view-height', `${height}px`);
  chat.style.setProperty('--chat-keyboard', `${Math.max(0, window.innerHeight - height - (viewport?.offsetTop ?? 0))}px`);
  if (position) keepOnScreen(position.left, position.top);
}

function scrollToLatest() {
  transcript.scrollTop = transcript.scrollHeight;
}

async function waitForServer() {
  const deadline = Date.now() + 85000;
  while (Date.now() < deadline) {
    try {
      const health = await fetch(healthURL, {
        credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(Math.max(1, Math.min(15000, deadline - Date.now()))),
      });
      if (health.ok && (await health.json()).status === 'ok') {
        readyUntil = Date.now() + 8 * 60_000;
        return true;
      }
    } catch {
      // Render may return its loading page until the sleeping instance starts.
    }
    if (Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 3500));
  }
  return false;
}

function warmServer() {
  if (Date.now() < readyUntil) return Promise.resolve(true);
  warmRequest ??= waitForServer().finally(() => { warmRequest = null; });
  return warmRequest;
}

function toggle(open) {
  const previous = chat.getBoundingClientRect();
  launch.hidden = open;
  panel.hidden = !open;
  chat.classList.toggle('is-open', open);
  launch.setAttribute('aria-expanded', String(open));
  if (position) {
    const current = chat.getBoundingClientRect();
    keepOnScreen(previous.right - current.width, previous.bottom - current.height);
  }
  if (open) {
    scrollToLatest();
    if (healthURL) void warmServer();
  }
  (open ? minimize : launch).focus({ preventScroll: true });
}

function startDrag(event) {
  if (event.button !== 0 || drag || minimize.contains(event.target)) return;
  suppressLaunch = false;
  const { left, top } = chat.getBoundingClientRect();
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left, top, moved: false };
  if (event.currentTarget === head) event.preventDefault();
}

function moveDrag(event) {
  if (drag?.id !== event.pointerId) return;
  if (event.pointerType === 'mouse' && !event.buttons) {
    stopDrag(event);
    return;
  }
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 6) return;
  drag.moved = true;
  suppressLaunch = true;
  chat.classList.add('is-dragging');
  keepOnScreen(drag.left + dx, drag.top + dy);
}

function stopDrag(event) {
  if (drag?.id !== event.pointerId) return;
  drag = null;
  chat.classList.remove('is-dragging');
}

head.addEventListener('pointerdown', startDrag);
launch.addEventListener('pointerdown', startDrag);
window.addEventListener('pointermove', moveDrag);
window.addEventListener('pointerup', stopDrag);
window.addEventListener('pointercancel', stopDrag);
launch.addEventListener('click', (event) => {
  if (!suppressLaunch || event.detail === 0) toggle(true);
  suppressLaunch = false;
});
minimize.addEventListener('click', () => toggle(false));
grip.addEventListener('keydown', (event) => {
  const directions = { ArrowUp: [0, -24], ArrowDown: [0, 24], ArrowLeft: [-24, 0], ArrowRight: [24, 0] };
  if (!Object.hasOwn(directions, event.key)) return;
  event.preventDefault();
  const [dx, dy] = directions[event.key];
  const { left, top } = chat.getBoundingClientRect();
  keepOnScreen(left + dx, top + dy);
});
chat.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !panel.hidden) {
    event.preventDefault();
    toggle(false);
  }
});
window.addEventListener('resize', syncViewport);
viewport?.addEventListener('resize', syncViewport);
viewport?.addEventListener('scroll', syncViewport);

function appendMessage(text, own, sources = []) {
  const message = document.createElement('p');
  message.className = own ? 'chat-message chat-user' : 'chat-message';
  const author = document.createElement('span');
  author.className = 'visually-hidden';
  author.textContent = own ? 'Ты: ' : 'Помощник: ';
  message.append(author, text);
  if (Array.isArray(sources) && sources.length) {
    const links = document.createElement('span');
    links.className = 'chat-sources';
    links.setAttribute('role', 'group');
    links.setAttribute('aria-label', 'Источники');
    for (const source of sources) {
      if (typeof source?.url !== 'string' || !sourceURL.test(source.url)) continue;
      const link = document.createElement('a');
      link.href = source.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = source.title || 'Phasmophobia Wiki';
      links.append(link);
    }
    if (links.childElementCount) message.append(links);
  }
  transcript.append(message);
  scrollToLatest();
}

async function ask(value) {
  const question = value.trim();
  if (busy || !question || question.length > 600) return;
  const previousQuestions = questions.slice(-3);
  questions.push(question);
  if (questions.length > 3) questions.shift();
  examples.hidden = true;
  input.value = '';
  appendMessage(question, true);
  const guideAnswer = answerFromGuide(question);
  if (!endpoint) {
    appendMessage(guideAnswer || 'Сейчас доступны только ответы из справочника. Спроси про улики призрака или где найти проклятый предмет на карте.');
    return;
  }
  busy = true;
  send.disabled = true;
  status.textContent = Date.now() < readyUntil ? 'Проверяю источники…' : 'Запускаю чат…';
  status.hidden = false;
  try {
    if (!(await warmServer())) throw new Error('Chat is unavailable');
    status.textContent = 'Проверяю источники…';
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      body: JSON.stringify({ question, previousQuestions }),
      signal: AbortSignal.timeout(45000),
    });
    readyUntil = Date.now() + 8 * 60_000;
    if (!response.ok) {
      const message = response.status === 429 ? 'Бесплатная квота ИИ исчерпана.' : 'Онлайн-поиск временно недоступен.';
      appendMessage(guideAnswer ? `${message}\n\nИз справочника сайта\n${guideAnswer}` : message);
      return;
    }
    const { answer, sources } = await response.json();
    if (typeof answer !== 'string' || !answer.trim()) throw new Error('Missing answer');
    appendMessage(answer, false, sources);
  } catch {
    appendMessage(guideAnswer ? `Из справочника сайта\n${guideAnswer}` : 'Не получилось проверить источники. Попробуй повторить вопрос позже.');
  } finally {
    send.disabled = false;
    status.hidden = true;
    busy = false;
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  ask(input.value);
});
examples.addEventListener('click', (event) => {
  const example = event.target.closest('button');
  if (example) {
    input.focus({ preventScroll: true });
    ask(example.textContent);
  }
});
if (endpoint) mode.textContent = 'Геймплей Phasmophobia · ответы с источниками';
chat.hidden = false;
syncViewport();
