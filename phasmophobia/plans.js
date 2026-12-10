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

const edgePlans = [
  { label: '1 этаж', file: 'first-floor', entrance: [63.1, 79.4], pins: { ouija: [50.9, 28.3], tarot: [45.2, 49.1] }, rooms: [['Кухня', 54, 43], ['Гостиная', 52, 68], ['Столовая', 71, 35], ['Гараж', 76, 68], ['Прихожая', 63, 63]] },
  { label: '2 этаж', file: 'second-floor', pins: { mirror: [45.7, 33.7], music: [66.4, 40.6], doll: [74.4, 21.2], paw: [44.6, 56.5] }, rooms: [['Космическая спальня', 48.3, 25], ['Детская', 70.5, 27.5], ['Кабинет', 72, 49.8], ['Спальня Ким', 49, 49.5], ['Комната подростка', 49, 70], ['Хозяйская спальня', 75, 70]] },
  { label: 'Подвал', file: 'basement', pins: { circle: [49.9, 61.5] }, rooms: [['Подвал', 55, 50], ['Запертый кабинет', 54, 79]] },
];
const pointGuide = 'https://www.destructoid.com/all-phasmophobia-point-hope-restricted-cursed-possession-locations/';
const pointPlans = {
  '1 этаж': { file: 'first', entrance: [41.8, 67], pins: { doll: [80.5, 35.6], tarot: [70.3, 62.1], paw: [74.6, 62.1] }, rooms: [['Прихожая', 39.7, 50], ['Санузел', 31.5, 43], ['Гостиная', 66, 37]] },
  '2 этаж': { file: 'second', pins: { circle: [75.4, 43] }, rooms: [['Кухня', 66.8, 52]] },
  '3 этаж': { file: 'third', pins: { mirror: [72, 20.5], ouija: [58.7, 22], music: [59.3, 39.9] }, rooms: [['Столовая', 68.4, 55]] },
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

async function fetchPlans(url) {
  const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`Floor plan request: ${response.status}`);
  const html = await response.text();
  const figures = html.match(/<figure\b[^>]*class="plano-piso"[^>]*>[\s\S]*?<\/figure>/g) ?? [];
  const source = new DOMParser().parseFromString(figures.join(''), 'text/html');
  const original = [...source.querySelectorAll('svg.plano-detallado')];
  if (!original.length) throw new Error('Floor plans missing');
  const variants = JSON.parse((html.match(/data-variantes="([^"]*)"/)?.[1] ?? '{}').replaceAll('&quot;', '"'));
  return { variants: Object.values(variants), floors: original.map((node) => {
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
}

export function loadPlans(map) {
  if (map.id === '42-edgefield-road') return Promise.resolve({ floors: edgePlans, variants: [] });
  const url = planUrl(map);
  if (!plans.has(url)) plans.set(url, fetchPlans(url).catch((error) => { plans.delete(url); throw error; }));
  return plans.get(url);
}

export function planCredit(map) {
  if (map.id === '42-edgefield-road') return [edgeGuide, 'Поэтажные изображения: Destructoid'];
  return [planUrl(map) + '#floor-plan', 'Поэтажные планы: Phasmopedia', map.base === 'point-hope' ? pointGuide : null];
}

function svgPin(key, x, y, radius, open) {
  const number = itemKeys.indexOf(key) + 1;
  const pin = svgNode('g', { class: 'map-pin', role: 'button', tabindex: '0', 'aria-label': items[key].name });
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

function restrictedMarkers(map, floor, variant) {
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
  if (!map.base) return plans.floors;
  const rooms = plans.variants[variant];
  if (!rooms) return plans.floors;
  const available = plans.floors.filter((floor) => [...floor.drawing.querySelectorAll('text[data-cuarto]')].some((room) => rooms.includes(room.dataset.cuarto)));
  return available.length ? available : plans.floors;
}

export function renderFloor({ map, floor, plans, variant, showItems, zoom, open }) {
  const point = map.base === 'point-hope' && showItems ? pointPlans[floor.label] : null;
  const annotated = floor.file ? floor : point;
  if (annotated) {
    const picture = document.createElement('div');
    picture.className = 'picture-map';
    picture.style.width = `${zoom * 100}%`;
    const image = document.createElement('img');
    image.src = point
      ? `https://www.destructoid.com/wp-content/uploads/2026/08/point-hope-restricted-cursed-possession-locations-${annotated.file}-floor-map-phasmophobia.jpg?w=840`
      : `https://www.destructoid.com/wp-content/uploads/2026/12/42-edgefield-road-${annotated.file}-cursed-object-map-locations-marked-phasmophobia.jpg?quality=75&resize=1280%2C720&w=840`;
    image.referrerPolicy = 'no-referrer';
    image.alt = `${map.name}, ${floor.label}`;
    picture.append(image);
    for (const [label, x, y] of annotated.rooms) {
      const text = document.createElement('span');
      text.className = 'picture-label';
      text.style.cssText = `left:${x}%;top:${y}%`;
      text.textContent = label;
      picture.append(text);
    }
    if (annotated.entrance) {
      const [x, y] = annotated.entrance;
      const icon = entranceIcon('Главный вход');
      icon.classList.add('picture-entrance');
      icon.style.cssText = `left:${x}%;top:${y}%`;
      picture.append(icon);
    }
    if (showItems) for (const [key, [x, y]] of Object.entries(annotated.pins)) {
      const pin = document.createElement('button');
      pin.type = 'button';
      pin.className = 'picture-pin';
      pin.style.cssText = `left:${x}%;top:${y}%`;
      pin.title = items[key].name;
      pin.setAttribute('aria-label', items[key].name);
      pin.textContent = itemKeys.indexOf(key) + 1;
      pin.onclick = () => open(key, pin);
      picture.append(pin);
    }
    image.addEventListener('error', () => {
      const message = document.createElement('p');
      message.className = 'plan-status';
      message.textContent = 'Изображение недоступно. План можно открыть по ссылке под картой.';
      picture.replaceChildren(message);
    });
    return picture;
  }

  const drawing = floor.drawing.cloneNode(true);
  drawing.setAttribute('class', 'floor-svg');
  drawing.setAttribute('role', showItems ? 'group' : 'img');
  drawing.setAttribute('aria-label', `${map.name}, ${floor.label}`);
  const [, , width, height] = drawing.getAttribute('viewBox').trim().split(/[\s,]+/).map(Number);
  const baseWidth = Math.min(680, Math.max(300, width * 27));
  drawing.style.setProperty('--map-min', `${Math.round(Math.min(550, baseWidth) * zoom)}px`);
  drawing.style.setProperty('--map-max', `${Math.round(baseWidth * zoom)}px`);
  drawing.style.aspectRatio = `${width} / ${height}`;
  renderEntrances(drawing, width);

  const rooms = map.base ? plans.variants[variant] : null;
  if (rooms) for (const room of drawing.querySelectorAll('[data-cuarto]')) {
    room.classList.toggle('pl-inactive', !rooms.includes(room.dataset.cuarto));
  }
  if (showItems) {
    const markerRadius = Math.max(.62, Math.min(1.25, width / 43));
    for (const [key, x, y] of restrictedMarkers(map, floor, variant)) {
      drawing.append(svgPin(key, x, y, markerRadius, open));
    }
  }
  return drawing;
}
