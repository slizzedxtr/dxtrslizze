import { evidence, ghosts, matchingGhosts } from './ghosts.js';
import { items, itemKeys } from './items.js';
import { maps, itemLocation } from './maps.js';
import { availableFloors, availableMapTargets, edgefieldNeedsOverlay, entranceIcon, loadPlans, planCredit, renderFloor } from './plans.js';
import { createMapViewport } from './map-viewport.js';
import { equipment, renderEquipment } from './equipment.js';
import { createMapSearch, findSearchMatches, searchText } from './search.js';

const get = (id) => document.getElementById(id);
const mapSearch = get('map-search');
const mapList = get('map-list');
const mapDetail = get('map-detail');
const dialog = get('item-dialog');
const mapState = { map: maps[0], plan: null, floor: 0, variant: 0, showItems: true, selection: null, targets: [] };
let mapViewport;
let planSearch;
let dialogTrigger;
let dialogPageTop = 0;

function textElement(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

function itemInfo(item, inDialog = false) {
  const heading = inDialog ? 'h3' : 'h4';
  const resultLabel = item.resultLabel ?? 'Эффект';
  const consequenceLabel = item.consequenceLabel ?? 'Последствие';
  const rows = item.rows?.map(([name, result, consequence, mode]) => `
    <div><dt>${name}</dt>
      ${result ? `<dd class="effect-result"><strong>${resultLabel}</strong> · ${result}</dd>` : ''}
      ${consequence ? `<dd class="effect-risk"><strong>${consequenceLabel}</strong>${consequence}</dd>` : ''}
      ${mode ? `<dd class="effect-mode">${mode}</dd>` : ''}
    </div>`).join('');
  return `<span class="cost">${item.cost}</span>
    <${heading} class="item-step">Как использовать</${heading}><p>${item.use}</p>
    <div class="risk"><strong>Последствия</strong><p>${item.risk}</p></div>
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
  dialogPageTop = window.scrollY;
  document.body.style.setProperty('--dialog-page-top', `${-dialogPageTop}px`);
  document.documentElement.classList.add('dialog-open');
  dialog.showModal();
  dialog.scrollTop = 0;
}

dialog.addEventListener('close', () => {
  document.documentElement.classList.remove('dialog-open');
  document.body.style.removeProperty('--dialog-page-top');
  window.scrollTo(0, dialogPageTop);
  dialogTrigger?.focus({ preventScroll: true });
});
dialog.addEventListener('click', (event) => {
  if (event.target !== dialog) return;
  const bounds = dialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
});

function renderMapList() {
  const query = searchText(mapSearch.value);
  const filtered = maps.filter((map) => searchText(map.name).includes(query));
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

function drawMap(resetPosition = false) {
  const { map, plan, showItems, variant, selection, floor } = mapState;
  if (!plan) return;
  const floors = availableFloors(map, plan, variant);
  const active = floors[floor] ?? floors[0];
  const drawing = renderFloor({ map, floor: active, plans: plan, variant, showItems, open: showItem, selection });
  mapViewport.show(drawing, resetPosition);
  get('floor-switch').querySelectorAll('button').forEach((button, index) => button.setAttribute('aria-pressed', String(index === floor)));
}

function updateLayer(resetPosition = false) {
  get('show-rooms').setAttribute('aria-pressed', String(!mapState.showItems));
  get('show-items').setAttribute('aria-pressed', String(mapState.showItems));
  get('item-legend').hidden = !mapState.showItems;
  renderSpots();
  drawMap(resetPosition);
}

function syncMapSearch() {
  const { map, plan, variant } = mapState;
  mapState.targets = availableMapTargets(map, plan, variant)
    .map((target) => ({ ...target, names: [target.title, target.alias].filter(Boolean).map(searchText) }));
  get('plan-search').hidden = !mapState.targets.length;
  planSearch.setTargets(mapState.targets);
  planSearch.showSelection(null);
  if (document.activeElement === searchInput) renderSearch();
}

function showMapTarget(target) {
  if (!mapState.targets.includes(target)) return;
  const isItem = target.kind === 'item';
  Object.assign(mapState, { selection: target, floor: target.floorIndex, showItems: isItem });
  planSearch.showSelection(target);
  updateLayer(true);
  const stage = get('plan-stage');
  if (isItem) mapViewport.focusTarget(stage.querySelector('.is-item-highlight circle'), 42);
  else mapViewport.focusTarget(stage.querySelector('.pl-cuarto.is-room-highlight'));
  stage.focus({ preventScroll: true });
  get('plan-box').scrollIntoView({ block: 'nearest' });
}

function clearMapSelection() {
  mapState.selection = null;
  planSearch.showSelection(null);
}

function syncFloors() {
  const { map, plan, variant } = mapState;
  const floors = availableFloors(map, plan, variant);
  const container = get('floor-switch');
  container.replaceChildren(...floors.map((floor, index) => {
    const button = textElement('button', floor.label, 'pill');
    button.type = 'button';
    button.onclick = () => {
      if (index === mapState.floor) return;
      mapState.floor = index;
      clearMapSelection();
      drawMap(true);
    };
    return button;
  }));
  drawMap(true);
}

async function setMap(map) {
  mapViewport?.disconnect();
  Object.assign(mapState, { map, plan: null, floor: 0, variant: 0, selection: null, targets: [] });
  mapList.querySelectorAll('.map-choice').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.map === map.id)));

  const [creditUrl, creditLabel, markerSource] = planCredit(map);
  const x = (map.art % 4) * 100 / 3;
  const y = Math.floor(map.art / 4) * 100 / 3;
  mapDetail.innerHTML = `
    <div class="map-cover">
      <div class="location-art" aria-hidden="true" style="--art-x:${x}%;--art-y:${y}%"></div>
      <div><p class="eyebrow">${map.size} карта</p><h2 tabindex="-1">${map.name}</h2><p>${map.description}</p></div>
    </div>
    <div class="plan-heading"><h3>Интерактивный план</h3></div>
    <div class="plan-tabs" aria-label="Слои карты">
      <button type="button" class="pill" id="show-rooms">План комнат</button>
      <button type="button" class="pill" id="show-items">Проклятые предметы</button>
    </div>
    ${map.variants?.length ? `<label class="variant-switch">Открытая зона <select id="open-zone">${map.variants.map((name, i) => `<option value="${i}">${name}</option>`).join('')}</select></label>` : ''}
    <div class="plan-box" id="plan-box">
      <form class="plan-search" id="plan-search" role="search" aria-label="Поиск по выбранной карте" hidden>
        <div class="plan-search-field">
          <label class="visually-hidden" for="plan-query">Найти комнату или проклятый предмет</label>
          <span class="search-icon" aria-hidden="true"></span>
          <input class="search" id="plan-query" type="search" placeholder="Комната или предмет" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="plan-results">
          <ul class="guide-results plan-results" id="plan-results" role="listbox" aria-label="Найденные комнаты и предметы" hidden></ul>
          <p class="guide-results plan-search-empty" hidden>${map.base ? 'В открытой зоне совпадений нет.' : 'На этой карте совпадений нет.'}</p>
        </div>
        <p class="visually-hidden" role="status"></p>
        <div class="plan-selection" hidden>
          <span><strong></strong><small></small></span>
          <button class="pill plan-selection-info" type="button" hidden>О предмете</button>
          <button class="pill plan-selection-clear" type="button" aria-label="Снять подсветку" title="Снять подсветку">×</button>
        </div>
      </form>
      <div class="plan-tools" id="plan-tools" hidden>
        <div class="floor-switch" id="floor-switch" aria-label="Этажи"></div>
        <div class="zoom-controls" aria-label="Масштаб">
          <button id="zoom-out" type="button" class="pill" aria-label="Уменьшить">−</button>
          <button id="zoom-reset" type="button" class="pill" aria-label="Сбросить масштаб и положение" title="Сбросить масштаб и положение">100%</button>
          <button id="zoom-in" type="button" class="pill" aria-label="Увеличить">+</button>
        </div>
      </div>
      <div class="plan-viewport" id="plan-stage" tabindex="0" aria-label="Область плана. Стрелки перемещают карту, плюс и минус меняют масштаб." aria-describedby="plan-help"><p class="plan-status" role="status">Загружаем план…</p></div>
      <div class="plan-legend" id="plan-legend" aria-label="Условные обозначения" hidden>
        <span id="entrance-legend">Вход / выход</span>
        <span id="item-legend"><b aria-hidden="true">1</b> Проклятый предмет</span>
        <span class="plan-help" id="plan-help"><span class="mouse-help">Перетаскивайте карту. Колёсико меняет масштаб.</span><span class="touch-help">Перетаскивайте карту. Два пальца меняют масштаб.</span></span>
      </div>
    </div>
    <p class="plan-credit"><a href="${creditUrl}" target="_blank" rel="noopener">${creditLabel} ↗</a>${markerSource ? ` · <a href="${markerSource}" target="_blank" rel="noopener">Метки: Destructoid ↗</a>` : ''}<span id="edgefield-overlay-note" hidden> · Обновлённые места предметов нанесены на схематичный план.</span></p>
    <div id="plan-spots"><h3 class="spot-heading">Где искать предметы</h3><div class="spots"></div></div>`;

  get('entrance-legend').prepend(entranceIcon());

  planSearch = createMapSearch(get('plan-search'), showMapTarget, () => {
    clearMapSelection();
    drawMap();
  });
  const selectionInfo = get('plan-search').querySelector('.plan-selection-info');
  selectionInfo.onclick = () => {
    if (mapState.selection?.kind === 'item') showItem(mapState.selection.id, selectionInfo);
  };

  get('show-rooms').onclick = () => {
    if (mapState.selection?.kind === 'item') clearMapSelection();
    mapState.showItems = false;
    updateLayer();
  };
  get('show-items').onclick = () => { mapState.showItems = true; updateLayer(); };
  get('open-zone')?.addEventListener('change', (event) => {
    Object.assign(mapState, { variant: Number(event.target.value), floor: 0, selection: null });
    if (mapState.plan) {
      syncMapSearch();
      syncFloors();
    }
    renderSpots();
  });
  updateLayer();

  const stage = get('plan-stage');
  mapViewport = createMapViewport(stage, { out: get('zoom-out'), in: get('zoom-in'), reset: get('zoom-reset') });
  try {
    const plan = await loadPlans(map);
    if (!stage.isConnected) return;
    mapState.plan = plan;
    get('plan-tools').hidden = false;
    get('plan-legend').hidden = false;
    get('edgefield-overlay-note').hidden = !edgefieldNeedsOverlay(map, plan);
    syncMapSearch();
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

get('items-list').innerHTML = Object.entries(items).map(([key, item]) => `
  <details class="item-entry" id="item-${key}"><summary><span class="item-icon" aria-hidden="true">${item.symbol}</span>
    <span><span class="entry-title">${item.name}</span><span class="entry-subtitle">${item.brief}</span></span><span class="chevron" aria-hidden="true"></span></summary>
    <div class="item-info">${itemInfo(item)}</div>
  </details>`).join('');

const filters = get('evidence-filter');
const clear = get('clear-evidence');
filters.innerHTML = Object.entries(evidence).map(([key, name]) => `<label><input type="checkbox" value="${key}"> ${name}</label>`).join('');

function renderGhosts(featured) {
  const selected = [...filters.querySelectorAll(':checked')].map((input) => input.value);
  const matching = matchingGhosts(selected);
  const extra = featured && !matching.includes(featured) ? featured : null;
  const shown = extra ? [extra, ...matching] : matching;
  get('match-count').textContent = `Найдено ${matching.length} из ${ghosts.length}`;
  clear.disabled = !selected.length;
  get('ghost-list').innerHTML = shown.map((ghost) => `
    <details class="ghost-card" id="ghost-${ghost.slug}"><summary>
      <span><span class="entry-title">${ghost.russian}</span><span class="entry-subtitle">${ghost.name}</span></span><span class="chevron" aria-hidden="true"></span>
    </summary><div class="ghost-info">
      <div class="clues">${ghost.clues.map((clue) => `<span class="clue">${evidence[clue]}</span>`).join('')}
      ${ghost.extra ? `<span class="clue extra">Дополнительно · ${evidence[ghost.extra]}</span>` : ''}</div>
      ${ghost === extra ? '<p class="entry-subtitle">Найден в поиске. Отмеченные улики к нему не подходят.</p>' : ''}
      <p><strong>Порог охоты</strong> · ${ghost.hunt}</p>
      <p><strong>Скорость на охоте</strong> · ${ghost.speed} <span class="entry-subtitle">Базовая или особая скорость без обычного разгона от прямой видимости.</span></p>
      <p>${ghost.behavior}</p><p>${ghost.tell}</p>
      ${ghost.forced ? `<p><strong>Гарантированная улика</strong> · ${evidence[ghost.forced]}, если контракт оставляет хотя бы одну улику.</p>` : ''}
      <a href="https://phasmopedia.com/en/ghosts/${ghost.slug}/" target="_blank" rel="noopener">Подробнее о призраке ↗</a>
    </div></details>`).join('');
  if (!matching.length) get('ghost-list').append(textElement('p', 'Нет совпадений. Проверьте отмеченные улики или сбросьте фильтр.', 'notice'));
}

filters.addEventListener('change', () => renderGhosts());
clear.addEventListener('click', () => {
  filters.querySelectorAll(':checked').forEach((input) => { input.checked = false; });
  renderGhosts();
});

get('map-count').textContent = maps.length;
get('item-count').textContent = itemKeys.length;
get('ghost-count').textContent = ghosts.length;
get('gear-count').textContent = equipment.length;
renderMapList();
setMap(mapState.map);
renderGhosts();
renderEquipment(get('gear-list'));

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

const searchForm = get('global-search');
const searchInput = get('guide-search');
const searchResults = get('guide-results');
const searchStatus = get('guide-search-status');
const searchIndex = [
  ...maps.map((map) => ({ section: 'maps', category: 'Карта', title: map.name, map })),
  ...Object.entries(items).map(([key, item]) => ({ section: 'items', category: 'Предмет', title: item.name, alias: item.english, target: `item-${key}` })),
  ...ghosts.map((ghost) => ({ section: 'ghosts', category: 'Призрак', title: ghost.russian, alias: ghost.name, target: `ghost-${ghost.slug}`, ghost })),
  ...equipment.map((gear) => ({ section: 'equipment', category: 'Снаряжение', title: gear.name, alias: gear.english, target: `gear-${gear.id}` })),
].map((entry) => ({ ...entry, names: [entry.title, entry.alias || ''].map(searchText) }));
let searchMatches = [];

function renderSearch() {
  const query = searchText(searchInput.value);
  searchResults.replaceChildren();
  searchResults.hidden = !query;
  searchStatus.textContent = '';
  if (!query) {
    searchMatches = [];
    return;
  }

  const roomEntries = mapState.targets.filter((target) => target.kind === 'room')
    .map((room) => ({ section: 'maps', category: `Комната · ${room.floorLabel}`, title: room.title, names: room.names, room }));
  const matches = findSearchMatches([...searchIndex, ...roomEntries], query);
  searchMatches = matches.slice(0, 8);
  if (searchMatches.length === 0) {
    searchResults.append(textElement('p', 'Ничего не найдено.', 'notice'));
    searchStatus.textContent = 'Ничего не найдено.';
    return;
  }
  for (const [index, entry] of searchMatches.entries()) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.guideResult = index;
    const title = entry.alias && entry.ghost ? `${entry.title} · ${entry.alias}` : entry.title;
    button.append(textElement('span', title), textElement('small', entry.category));
    searchResults.append(button);
  }
  searchStatus.textContent = `Найдено ${matches.length}. Показано ${searchMatches.length}.`;
}

function openSearchResult(entry) {
  if (!entry) return;
  searchResults.hidden = true;
  openSection(`#${entry.section}`);
  if (entry.room) {
    showMapTarget(entry.room);
    return;
  }
  if (entry.map) {
    if (mapSearch.value) {
      mapSearch.value = '';
      renderMapList();
    }
    if (mapState.map !== entry.map) setMap(entry.map);
    mapDetail.querySelector('h2').focus({ preventScroll: true });
    mapDetail.scrollIntoView({ block: 'start' });
    return;
  }

  if (entry.ghost) renderGhosts(entry.ghost);
  const card = get(entry.target);
  card.open = true;
  card.querySelector('summary').focus({ preventScroll: true });
  card.scrollIntoView({ block: 'start' });
}

searchInput.addEventListener('input', renderSearch);
searchInput.addEventListener('focus', renderSearch);
searchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  openSearchResult(searchMatches[0]);
});
searchResults.addEventListener('click', (event) => {
  const result = event.target.closest('button[data-guide-result]');
  if (result) openSearchResult(searchMatches[Number(result.dataset.guideResult)]);
});
searchForm.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !searchResults.hidden) {
    event.preventDefault();
    if (event.target !== searchInput) searchInput.focus();
    searchResults.hidden = true;
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (searchResults.hidden) renderSearch();
    const results = [searchInput, ...searchResults.querySelectorAll('button')];
    if (results.length === 1) return;
    event.preventDefault();
    const step = event.key === 'ArrowDown' ? 1 : -1;
    results[(results.indexOf(event.target) + step + results.length) % results.length].focus();
  }
});
document.addEventListener('pointerdown', (event) => {
  if (!searchForm.contains(event.target)) searchResults.hidden = true;
});

get('close-sections').addEventListener('click', () => {
  const openDetails = document.querySelectorAll('#guide details[open]');
  for (const details of openDetails) details.open = false;
  searchResults.hidden = true;
  get('section-status').textContent = openDetails.length ? 'Все вкладки закрыты.' : 'Все вкладки уже закрыты.';
});
