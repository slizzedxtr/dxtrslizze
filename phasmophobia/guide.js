import { evidence, ghosts, matchingGhosts } from './ghosts.js';
import { items, itemKeys } from './items.js';
import { maps, itemLocation } from './maps.js';
import { availableFloors, loadPlans, planCredit, renderFloor } from './plans.js';

const get = (id) => document.getElementById(id);
const mapSearch = get('map-search');
const mapList = get('map-list');
const mapDetail = get('map-detail');
const dialog = get('item-dialog');
const mapState = { map: maps[0], plan: null, floor: 0, variant: 0, zoom: 1, showItems: true };
let dialogTrigger;

function textElement(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

function itemInfo(item, inDialog = false) {
  const heading = inDialog ? 'h3' : 'h4';
  const rows = item.rows?.map(([name, response, cost]) => `
    <div><dt>${name}</dt><dd>${response}${cost ? ` <span>${cost}</span>` : ''}</dd></div>`).join('');
  return `<span class="cost">${item.cost}</span>
    <p>${item.use}</p><p class="risk">${item.risk}</p>
    ${rows ? `<${heading}>${item.rowsTitle}</${heading}><dl class="effects">${rows}</dl>` : ''}
    <a href="https://phasmophobia.wattle.wiki/wiki/${item.wiki}" target="_blank" rel="noopener">${item.english} в Phasmophobia Wiki ↗</a>`;
}

function showItem(key, trigger) {
  const item = items[key];
  const { map, variant } = mapState;
  dialogTrigger = trigger;
  get('dialog-icon').textContent = item.symbol;
  get('dialog-title').textContent = item.name;
  get('dialog-english').textContent = item.english;
  get('dialog-content').innerHTML = `<p class="dialog-location"><strong>${map.name}</strong><br>${itemLocation(map, key, variant)}</p>
    <p>${item.brief}</p>${itemInfo(item, true)}`;
  dialog.showModal();
  dialog.scrollTop = 0;
}

dialog.addEventListener('close', () => dialogTrigger?.focus({ preventScroll: true }));
dialog.addEventListener('click', (event) => {
  if (event.target !== dialog) return;
  const bounds = dialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
});

function renderMapList() {
  const query = mapSearch.value.trim().toLowerCase().replaceAll('’', "'");
  const filtered = maps.filter((map) => map.name.toLowerCase().replaceAll('’', "'").includes(query));
  mapList.replaceChildren(...filtered.map((map) => {
    const choice = textElement('button', map.name, 'map-choice');
    choice.type = 'button';
    choice.dataset.map = map.id;
    choice.setAttribute('aria-pressed', String(map === mapState.map));
    return choice;
  }));
  if (filtered.length === 0) mapList.append(textElement('p', 'Карта не найдена.', 'notice'));
}

function renderSpots() {
  const { map, showItems, variant } = mapState;
  const container = get('plan-spots');
  container.hidden = !showItems;
  const list = container.querySelector('.spots');
  list.replaceChildren(...itemKeys.map((key, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'spot';
    const marker = textElement('b', index + 1);
    marker.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.append(textElement('strong', items[key].name), textElement('small', itemLocation(map, key, variant)));
    button.append(marker, label);
    button.onclick = () => showItem(key, button);
    return button;
  }));
}

function drawMap() {
  const { map, plan, showItems, variant, zoom } = mapState;
  const stage = get('plan-stage');
  if (!plan) return;
  const floors = availableFloors(map, plan, variant);
  const active = floors[mapState.floor] ?? floors[0];
  stage.replaceChildren(renderFloor({ map, floor: active, plans: plan, variant, showItems, zoom, open: showItem }));
  const floorBar = get('floor-switch');
  floorBar.querySelectorAll('button').forEach((button, index) => button.setAttribute('aria-pressed', String(index === mapState.floor)));
  get('zoom-out').disabled = zoom <= 1;
  get('zoom-in').disabled = zoom >= 2.5;
}

function syncFloors() {
  const { map, plan, variant } = mapState;
  const floors = availableFloors(map, plan, variant);
  const container = get('floor-switch');
  container.replaceChildren(...floors.map((floor, index) => {
    const button = textElement('button', floor.label, 'pill');
    button.type = 'button';
    button.onclick = () => {
      mapState.floor = index;
      mapState.zoom = 1;
      drawMap();
    };
    return button;
  }));
  drawMap();
}

async function setMap(map) {
  Object.assign(mapState, { map, plan: null, floor: 0, zoom: 1, variant: 0 });
  mapList.querySelectorAll('.map-choice').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.map === map.id)));

  const [creditUrl, creditLabel, photoSource] = planCredit(map);
  const x = (map.art % 4) * 100 / 3;
  const y = Math.floor(map.art / 4) * 100 / 3;
  mapDetail.innerHTML = `
    <div class="map-cover">
      <div class="location-art" aria-hidden="true" style="--art-x:${x}%;--art-y:${y}%"></div>
      <div><p class="eyebrow">${map.size} карта</p><h2>${map.name}</h2><p>${map.description}</p></div>
    </div>
    <div class="plan-heading"><h3>Интерактивный план</h3></div>
    <div class="plan-tabs" aria-label="Слои карты">
      <button type="button" class="pill" id="show-rooms">План комнат</button>
      <button type="button" class="pill" id="show-items">Проклятые предметы</button>
    </div>
    ${map.variants?.length ? `<label class="variant-switch">Открытая зона <select id="open-zone">${map.variants.map((name, i) => `<option value="${i}">${name}</option>`).join('')}</select></label>` : ''}
    <div class="plan-box">
      <div class="plan-tools" id="plan-tools" hidden>
        <div class="floor-switch" id="floor-switch" aria-label="Этажи"></div>
        <div class="zoom-controls" aria-label="Масштаб">
          <button id="zoom-out" type="button" class="pill" aria-label="Уменьшить">−</button>
          <button id="zoom-in" type="button" class="pill" aria-label="Увеличить">+</button>
        </div>
      </div>
      <div class="plan-scroll" id="plan-stage" tabindex="0" aria-label="Область плана"><p class="plan-status" role="status">Загружаем план…</p></div>
    </div>
    <p class="plan-credit"><a href="${creditUrl}" target="_blank" rel="noopener">${creditLabel} ↗</a>${photoSource ? ` · <a href="${photoSource}" target="_blank" rel="noopener">Метки: Destructoid ↗</a>` : ''} · Обложка локации — иллюстрация.</p>
    <div id="plan-spots"><h3 class="spot-heading">Где искать предметы</h3><div class="spots"></div></div>`;

  function updateLayer() {
    get('show-rooms').setAttribute('aria-pressed', String(!mapState.showItems));
    get('show-items').setAttribute('aria-pressed', String(mapState.showItems));
    renderSpots();
    drawMap();
  }

  get('show-rooms').onclick = () => { mapState.showItems = false; updateLayer(); };
  get('show-items').onclick = () => { mapState.showItems = true; updateLayer(); };
  get('open-zone')?.addEventListener('change', (event) => {
    Object.assign(mapState, { variant: Number(event.target.value), floor: 0, zoom: 1 });
    if (mapState.plan) syncFloors();
    renderSpots();
  });
  get('zoom-out').onclick = () => { mapState.zoom = Math.max(1, mapState.zoom - .5); drawMap(); };
  get('zoom-in').onclick = () => { mapState.zoom = Math.min(2.5, mapState.zoom + .5); drawMap(); };
  updateLayer();

  const stage = get('plan-stage');
  try {
    const plan = await loadPlans(map);
    if (!stage.isConnected) return;
    mapState.plan = plan;
    get('plan-tools').hidden = false;
    syncFloors();
  } catch {
    if (stage.isConnected) stage.replaceChildren(textElement('p', 'План временно недоступен. Откройте источник по ссылке ниже. Места появления по-прежнему можно искать в списке предметов.', 'plan-status'));
  }
}

mapSearch.addEventListener('input', renderMapList);
mapList.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-map]');
  if (!button || button.dataset.map === mapState.map.id) return;
  setMap(maps.find((map) => map.id === button.dataset.map));
  if (matchMedia('(max-width: 760px)').matches) mapDetail.scrollIntoView({ block: 'start' });
});

get('items-list').innerHTML = Object.values(items).map((item) => `
  <details class="item-entry"><summary><span class="item-icon" aria-hidden="true">${item.symbol}</span>
    <span><span class="entry-title">${item.name}</span><span class="entry-subtitle">${item.brief}</span></span><span class="chevron" aria-hidden="true"></span></summary>
    <div class="item-info">${itemInfo(item)}</div>
  </details>`).join('');

const filters = get('evidence-filter');
const clear = get('clear-evidence');
filters.innerHTML = Object.entries(evidence).map(([key, name]) => `<label><input type="checkbox" value="${key}"> ${name}</label>`).join('');

function renderGhosts() {
  const selected = [...filters.querySelectorAll(':checked')].map((input) => input.value);
  const matching = matchingGhosts(selected);
  get('match-count').textContent = `Найдено ${matching.length} из ${ghosts.length}`;
  clear.disabled = !selected.length;
  get('ghost-list').innerHTML = matching.map((ghost) => `
    <details class="ghost-card"><summary>
      <span><span class="entry-title">${ghost.russian}</span><span class="entry-subtitle">${ghost.name}</span></span><span class="chevron" aria-hidden="true"></span>
    </summary><div class="ghost-info">
      <div class="clues">${ghost.clues.map((clue) => `<span class="clue">${evidence[clue]}</span>`).join('')}
      ${ghost.extra ? `<span class="clue extra">Дополнительно · ${evidence[ghost.extra]}</span>` : ''}</div>
      <p><strong>Порог охоты</strong> · ${ghost.hunt}</p>
      <p><strong>Скорость на охоте</strong> · ${ghost.speed} <span class="entry-subtitle">Базовая или особая скорость без обычного разгона от прямой видимости.</span></p>
      <p>${ghost.behavior}</p><p>${ghost.tell}</p>
      ${ghost.forced ? `<p><strong>Гарантированная улика</strong> · ${evidence[ghost.forced]}, если контракт оставляет хотя бы одну улику.</p>` : ''}
      <a href="https://phasmopedia.com/en/ghosts/${ghost.slug}/" target="_blank" rel="noopener">Подробнее о призраке ↗</a>
    </div></details>`).join('');
  if (!matching.length) get('ghost-list').append(textElement('p', 'Нет совпадений. Проверьте отмеченные улики или сбросьте фильтр.', 'notice'));
}

filters.addEventListener('change', renderGhosts);
clear.addEventListener('click', () => {
  filters.querySelectorAll(':checked').forEach((input) => { input.checked = false; });
  renderGhosts();
});

get('map-count').textContent = maps.length;
get('item-count').textContent = itemKeys.length;
get('ghost-count').textContent = ghosts.length;
renderMapList();
setMap(mapState.map);
renderGhosts();

function openSection(hash) {
  const section = get(hash.slice(1));
  if (section?.matches('details.section')) section.open = true;
}

document.querySelector('.guide-nav').addEventListener('click', (event) => {
  const link = event.target.closest('a');
  if (link) openSection(link.hash);
});
window.addEventListener('hashchange', () => openSection(location.hash));
openSection(location.hash);
