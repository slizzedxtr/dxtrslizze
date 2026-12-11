import { evidence, ghosts } from './ghosts.js';
import { items, itemKeys } from './items.js';
import { maps, itemLocation } from './maps.js';
import { equipment } from './equipment.js';
import { searchText } from './search.js';

const itemAliases = {
  mirror: ['зеркало', 'зеркала'], music: ['шкатулка', 'шкатулку', 'шкатулки'],
  ouija: ['уиджи', 'уиджа', 'ouija'], circle: ['круг призыва', 'summoning circle'],
  tarot: ['таро', 'tarot'], doll: ['вуду', 'voodoo'], paw: ['лапа', 'лапу', 'лапы'],
};
const mapAliases = {
  '6-tanglewood-drive': ['тенглвуд', 'танглвуд', 'tanglewood'],
  '10-ridgeview-court': ['ridgeview', 'риджвью'], '42-edgefield-road': ['edgefield', 'эджфилд', 'эджфилде'],
  '13-willow-street': ['willow', 'виллоу'], 'nells-diner': ['nells diner', 'неллс'],
  'point-hope': ['маяк'], 'sunny-meadows': ['sunny meadows', 'санни медоуз'],
};
const matchText = (value) => searchText(value.replace(/['’]/g, ''));
const contractBasics = 'Для первого контракта выбери небольшую карту, например 6 Tanglewood Drive, и сложность «Любитель». В лобби карту выбирают на доске контрактов. В фургоне проверь задачи, возьми ключ у клавиатуры и снаряжение. Найди комнату с активностью, отмечай улики в журнале, а перед отъездом отдельно выбери предполагаемый тип призрака.';
const contractTopic = /контракт|расследован|\bcontract\b|\binvestigation\b/i;
const isFirstContract = (question) => contractTopic.test(question) && /перв|нович|начат|старт|beginner|first|start/i.test(question);

const ghostEntries = ghosts.map((ghost) => ({
  names: [ghost.russian, ghost.name],
  text: `${ghost.russian} · ${ghost.name}\nУлики — ${ghost.clues.map((clue) => evidence[clue]).join(', ')}.${ghost.extra ? ` Дополнительно появляется ${evidence[ghost.extra].toLowerCase()}.` : ''}\nПорог охоты — ${ghost.hunt}. Скорость — ${ghost.speed}.\n${ghost.behavior} ${ghost.tell}`,
}));
const itemEntries = Object.entries(items).map(([key, item]) => ({
  key,
  names: [item.name, item.english, ...itemAliases[key]],
  text: `${item.name} · ${item.english}\n${item.brief} ${item.use}\n${item.risk}`,
  details: item.rows?.map((row) => row.filter(Boolean).join(' — ')).join('\n'),
}));
const mapEntries = maps.map((map) => ({
  map,
  names: [map.name, ...(mapAliases[map.id] || [])],
  text: `${map.name}\n${map.description}`,
}));
const gearEntries = equipment.map((gear) => ({
  names: [gear.name, gear.english],
  text: `${gear.name} · ${gear.english}\n${gear.purpose} ${gear.use}\n${gear.tiers.map((tier) => `${tier.label} — ${tier.text}`).join('\n')}`,
}));

function matchEntries(entries, question) {
  const query = ` ${matchText(question)} `;
  return entries.map((entry) => {
    const score = Math.max(0, ...entry.names.map(matchText).filter((name) => query.includes(` ${name} `)).map((name) => name.length));
    return { entry, score };
  }).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).map(({ entry }) => entry);
}

function describeLocation(map, key) {
  const locations = (map.variants ?? ['']).map((name, index) => [name, itemLocation(map, key, index)]);
  if (locations.every(([, location]) => location === locations[0][1])) return locations[0][1];
  return locations.map(([name, location]) => `${name} — ${location}`).join('\n');
}

export function answerFromGuide(question) {
  const map = matchEntries(mapEntries, question)[0]?.map;
  const item = matchEntries(itemEntries, question)[0];
  const wantsLocation = /\bwhere\b|где|найти|лежит|спавн|локаци/i.test(question) && !/вопрос|спрос|зада(й|ть)|кость|рассуд/i.test(question);
  if (map && item && wantsLocation) return `${items[item.key].name} · ${map.name}\n${describeLocation(map, item.key)}`;
  if (item && wantsLocation) return 'Укажи карту. Один и тот же проклятый предмет лежит в разных местах на разных локациях.';
  if (isFirstContract(question) && !map && !item) return contractBasics;
  const matchedGhosts = matchEntries(ghostEntries, question).slice(0, 2);
  if (matchedGhosts.length) return matchedGhosts.map(({ text }) => text).join('\n\n');
  if (item) {
    const detail = item.key === 'ouija' && /вопрос|кость|рассуд|question/i.test(question) ? item.details?.split('\n').slice(0, 4).join('\n') : '';
    return [item.text, detail].filter(Boolean).join('\n\n');
  }
  const gear = matchEntries(gearEntries, question)[0];
  if (gear) return gear.text;
  if (map) return `${map.name}\n${map.description}`;
  return '';
}

export function referenceFor(question) {
  const itemInfo = matchEntries(itemEntries, question).slice(0, 2)
    .map(({ text, details }) => [text, details].filter(Boolean).join('\n'));
  const mapInfo = matchEntries(mapEntries, question).slice(0, 2).map(({ map, text }) => [
    text, ...itemKeys.map((key) => `${items[key].name} — ${describeLocation(map, key)}`),
  ].join('\n'));
  const ghostInfo = matchEntries(ghostEntries, question).slice(0, 4).map(({ text }) => text);
  const gearInfo = matchEntries(gearEntries, question).slice(0, 2).map(({ text }) => text);
  const basics = contractTopic.test(question) ? [contractBasics] : [];
  return [...ghostInfo, ...itemInfo, ...mapInfo, ...gearInfo, ...basics].join('\n\n').slice(0, 6500);
}
