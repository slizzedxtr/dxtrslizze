import { items, itemKeys, sourceItemKeys } from './items.js';
import { edgeGuide, planUrl } from './maps.js';

const svgNS = 'http://www.w3.org/2000/svg';
const shapeTags = new Set('svg g defs pattern mask path rect circle line polyline polygon ellipse text tspan title'.split(' '));
const shapeAttributes = new Set(('viewBox class id x y x1 x2 y1 y2 width height cx cy rx ry r d points transform ' +
  'fill fill-rule fill-opacity stroke stroke-width stroke-dasharray stroke-linecap stroke-linejoin ' +
  'font-size text-anchor dominant-baseline dx dy opacity mask maskUnits patternUnits ' +
  'patternTransform preserveAspectRatio data-cuarto').split(' '));
const plans = new Map();

const floorLabels = {
  'First floor': '1 этаж', 'Second floor': '2 этаж', Basement: 'Подвал', Attic: 'Чердак',
  Campsite: 'Лагерь', 'Cabin: first floor': 'Домик · 1 этаж', 'Cabin: second floor': 'Домик · 2 этаж',
};

const pointGuide = 'https://www.destructoid.com/all-phasmophobia-point-hope-restricted-cursed-possession-locations/';
const pointRestrictedPins = {
  '1 этаж': [['doll', 16.7, 4.2], ['tarot', 13.95, 9.92], ['paw', 15.3, 9.92]],
  '2 этаж': [['circle', 8.4, 6.7]],
  '3 этаж': [['mirror', 6.99, 1.53], ['ouija', 3.25, 1.75], ['music', 2.1, 4.65]],
};
const edgePins = {
  '1 этаж': [['ouija', 3.15, 4.45], ['tarot', 1.25, 9.3]],
  '2 этаж': [['mirror', 1.2, 6.35], ['music', 13.35, 6.31], ['doll', 12.92, 3.35], ['paw', 1.2, 10.48]],
  'Подвал': [['circle', 2.15, 8.55]],
};

function svgNode(tag, attrs = {}) {
  const node = document.createElementNS(svgNS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

export function entranceIcon(label) {
  const icon = svgNode('svg', { class: 'entrance-icon', viewBox: '0 0 24 24' });
  if (label) {
    const title = svgNode('title');
    title.textContent = label;
    icon.append(title);
    icon.setAttribute('role', 'img');
    icon.setAttribute('aria-label', label);
  } else {
    icon.setAttribute('aria-hidden', 'true');
  }
  icon.append(
    svgNode('rect', { x: 1, y: 1, width: 22, height: 22, rx: 5 }),
    svgNode('path', { d: 'M11.5 5H6v14h5.5M10 12h8.5m-3-3 3 3-3 3' }),
  );
  return icon;
}

function renderEntrances(drawing, width) {
  const size = Math.max(1.1, Math.min(2.5, width / 31));
  for (const marker of drawing.querySelectorAll('.pl-marca.pl-salida')) {
    const center = marker.querySelector('circle[cx][cy]');
    if (!center) continue;
    const icon = entranceIcon('Вход / выход');
    icon.setAttribute('x', Number(center.getAttribute('cx')) - size / 2);
    icon.setAttribute('y', Number(center.getAttribute('cy')) - size / 2);
    icon.setAttribute('width', size);
    icon.setAttribute('height', size);
    marker.replaceWith(icon);
  }
}

// Keep source geometry, text and local references only. Remote scripts, events,
// stylesheets, links and media are excluded from the embedded floor plan.
function copyDrawing(input) {
  const output = svgNode(input.localName);
  for (const { name, value } of input.attributes) {
    if (!shapeAttributes.has(name)) continue;
    if (['fill', 'stroke', 'mask'].includes(name) && !/^(?:[\w#.-]+|url\(#[\w-]+\))$/.test(value)) continue;
    output.setAttribute(name, value);
  }
  for (const child of input.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) output.append(document.createTextNode(child.textContent));
    if (child.nodeType === Node.ELEMENT_NODE && child.namespaceURI === svgNS && shapeTags.has(child.localName)) {
      output.append(copyDrawing(child));
    }
  }
  return output;
}

function setRoomLabel(drawing, room, name) {
  const text = drawing.querySelector(`text[data-cuarto="${room}"]`);
  if (text) {
    const parts = name.split('|');
    const x = text.getAttribute('x');
    text.replaceChildren(...parts.map((part, i) => {
      const line = svgNode('tspan', { x, dy: i === 0 ? `${-(parts.length - 1) * .48}em` : '1em' });
      line.textContent = part;
      return line;
    }));
  }
  const title = drawing.querySelector(`.pl-cuarto[data-cuarto="${room}"] title`);
  if (title) title.textContent = name.replaceAll('|', ' ');
}

function updateEdgefield(drawing, floor) {
  if (floor === '2 этаж') {
    const rooms = {
      purple: 'Space|Bedroom', orange: 'Nursery', green: 'Princess|Bedroom',
      'small-blue': 'Office', 'large-blue': 'Gamer|Bedroom',
    };
    for (const [room, label] of Object.entries(rooms)) setRoomLabel(drawing, room, label);
  } else if (floor === 'Подвал') {
    // The December rework adds a locked office to the published basement outline.
    const officeRoom = svgNode('g', { class: 'pl-cuarto', 'data-cuarto': 'basement-office' });
    const title = svgNode('title');
    title.textContent = 'Basement Office';
    officeRoom.append(title, svgNode('rect', { x: 0, y: 6.15, width: 4.55, height: 3.35 }));
    drawing.querySelector('.pl-cuartos').append(officeRoom);
    drawing.append(svgNode('path', { class: 'pl-paredes', d: 'M0 6.15h2.7m.9 0h.95V9.5' }));
    const office = svgNode('text', { class: 'pl-nombre', 'data-cuarto': 'basement-office', x: 2.28, y: 7.33, 'font-size': .53 });
    drawing.append(office);
    setRoomLabel(drawing, 'basement-office', 'Basement|Office');
  }
}

async function fetchPlans(url, map) {
  const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`Floor plan request: ${response.status}`);
  const html = await response.text();
  const figures = html.match(/<figure\b[^>]*class="plano-piso"[^>]*>[\s\S]*?<\/figure>/g) ?? [];
  const source = new DOMParser().parseFromString(figures.join(''), 'text/html');
  const original = [...source.querySelectorAll('svg.plano-detallado')];
  if (!original.length) throw new Error('Floor plans missing');
  const variants = JSON.parse((html.match(/data-variantes="([^"]*)"/)?.[1] ?? '{}').replaceAll('&quot;', '"'));
  const plans = { variants: Object.values(variants), floors: original.map((node) => {
    const label = node.getAttribute('aria-label');
    const title = floorLabels[label] ?? (label?.startsWith('Floor ') ? `${label.slice(6)} этаж` : (label || 'План'));
    const floor = copyDrawing(node);
    const markers = [...node.querySelectorAll('g[data-objeto]')].flatMap((mark) => {
      const key = sourceItemKeys[mark.dataset.objeto];
      const dot = mark.querySelector('circle[cx][cy]');
      return key && dot ? [[key, Number(dot.getAttribute('cx')), Number(dot.getAttribute('cy'))]] : [];
    });
    floor.querySelectorAll('.pl-objeto').forEach((mark) => mark.remove());
    return { label: title, drawing: floor, markers };
  }) };
  const useEdgefieldOverlay = edgefieldNeedsOverlay(map, plans);
  for (const floor of plans.floors) {
    if (useEdgefieldOverlay) updateEdgefield(floor.drawing, floor.label);
    if (map.id === '6-tanglewood-drive' && floor.label === 'Подвал') setRoomLabel(floor.drawing, 'basement', 'Подвал');
    floor.rooms = [...floor.drawing.querySelectorAll('.pl-cuarto[data-cuarto]')].flatMap((room) => {
      const title = room.querySelector('title')?.textContent.trim();
      return title ? [{ id: room.dataset.cuarto, title, alias: title === 'Подвал' ? 'Basement' : '' }] : [];
    });
  }
  return plans;
}

export function loadPlans(map) {
  const url = planUrl(map);
  if (!plans.has(url)) plans.set(url, fetchPlans(url, map).catch((error) => { plans.delete(url); throw error; }));
  return plans.get(url);
}

export function planCredit(map) {
  const itemSource = map.id === '42-edgefield-road' ? edgeGuide : map.base === 'point-hope' ? pointGuide : null;
  return [planUrl(map) + '#floor-plan', 'Поэтажные планы: Phasmopedia', itemSource];
}

function svgPin(key, x, y, radius, open, highlighted) {
  const number = itemKeys.indexOf(key) + 1;
  const pin = svgNode('g', { class: 'map-pin', role: 'button', tabindex: '0', 'aria-label': items[key].name });
  if (highlighted) pin.classList.add('is-item-highlight');
  const title = svgNode('title');
  title.textContent = items[key].name;
  const label = svgNode('text', { x, y });
  label.textContent = number;
  pin.style.setProperty('--pin-font', `${radius * 1.38}px`);
  pin.append(title, svgNode('circle', { cx: x, cy: y, r: radius }), label);
  pin.onclick = () => open(key, pin);
  pin.onkeydown = (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      open(key, pin);
    }
  };
  return pin;
}

export function edgefieldNeedsOverlay(map, plans) {
  return map.id === '42-edgefield-road'
    && new Set(plans.floors.flatMap((floor) => floor.markers.map(([key]) => key))).size !== itemKeys.length;
}

function floorMarkers(map, floor, variant, useEdgefieldOverlay) {
  if (useEdgefieldOverlay) return edgePins[floor.label] ?? floor.markers;
  if (map.base === 'point-hope') return pointRestrictedPins[floor.label] ?? [];
  if (map.base === 'brownstone-high-school' && variant >= 2) {
    if (floor.label === '2 этаж') return [['circle', variant === 2 ? 22.8 : 57.3, 36.4]];
    // These six markers share one bench. Offset the buttons around the bench
    // so each item can be opened independently.
    const bench = variant === 2 ? 17.4 : 66.5;
    return itemKeys.filter((key) => key !== 'circle').map((key, i) => [key, bench + ((i % 3) - 1) * 2.8, 34.8 + Math.floor(i / 3) * 2.8]);
  }
  return floor.markers;
}

export function availableFloors(map, plans, variant) {
  if (map.id === '42-edgefield-road') return ['1 этаж', '2 этаж', 'Подвал'].map(label => plans.floors.find(floor => floor.label === label)).filter(Boolean);
  if (!map.base) return plans.floors;
  const rooms = plans.variants[variant];
  if (!rooms) return plans.floors;
  const available = plans.floors.filter((floor) => [...floor.drawing.querySelectorAll('text[data-cuarto]')].some((room) => rooms.includes(room.dataset.cuarto)));
  return available.length ? available : plans.floors;
}

export function availableMapTargets(map, plans, variant) {
  const allowed = map.base ? plans.variants[variant] : null;
  const useEdgefieldOverlay = edgefieldNeedsOverlay(map, plans);
  return availableFloors(map, plans, variant).flatMap((floor, floorIndex) => {
    const location = { floorIndex, floorLabel: floor.label };
    const rooms = floor.rooms.filter((room) => !allowed || allowed.includes(room.id))
      .map((room) => ({ ...room, ...location, kind: 'room' }));
    const keys = new Set(floorMarkers(map, floor, variant, useEdgefieldOverlay).map(([key]) => key));
    const markers = [...keys].map((key) => ({
      id: key, title: items[key].name, alias: items[key].english, kind: 'item', number: itemKeys.indexOf(key) + 1, ...location,
    }));
    return [...rooms, ...markers];
  });
}

export function renderFloor({ map, floor, plans, variant, showItems, open, selection }) {
  const drawing = floor.drawing.cloneNode(true);
  drawing.setAttribute('class', 'floor-svg');
  drawing.setAttribute('role', showItems ? 'group' : 'img');
  drawing.setAttribute('aria-label', `${map.name}, ${floor.label}`);
  const { width } = drawing.viewBox.baseVal;
  const useEdgefieldOverlay = edgefieldNeedsOverlay(map, plans);
  renderEntrances(drawing, width);

  const roomId = selection?.kind === 'room' ? selection.id : null;
  const rooms = map.base ? plans.variants[variant] : null;
  if (rooms || roomId) for (const node of drawing.querySelectorAll('[data-cuarto]')) {
    node.classList.toggle('pl-inactive', !!rooms && !rooms.includes(node.dataset.cuarto));
    node.classList.toggle('is-room-highlight', node.dataset.cuarto === roomId);
  }
  if (showItems) {
    const markerRadius = Math.max(.62, Math.min(1.25, width / 43));
    let selectedPin;
    for (const [key, x, y] of floorMarkers(map, floor, variant, useEdgefieldOverlay)) {
      const highlighted = selection?.kind === 'item' && key === selection.id;
      const pin = svgPin(key, x, y, markerRadius, open, highlighted);
      if (highlighted && !selectedPin) selectedPin = pin;
      drawing.append(pin);
    }
    if (selectedPin) drawing.append(selectedPin);
  }
  return drawing;
}
