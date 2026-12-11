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
const firstContractQuestions = new Set(
  ['как начать первый контракт', 'как новичку начать первый контракт', 'how do i start my first contract'].map(matchText),
);
const locationPrefixes = ['где найти', 'где', 'where is'].map(matchText).join('|');
const locationQuestion = new RegExp(`^(?:${locationPrefixes}) (.+?) (?:на|в|on|in) (.+)$`);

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
  const query = matchText(question);
  if (firstContractQuestions.has(query)) return contractBasics;

  const location = locationQuestion.exec(query);
  if (location) {
    const [, itemName, mapName] = location;
    const item = itemEntries.find((entry) => matchesQuestion(entry, itemName));
    const map = mapEntries.find((entry) => matchesQuestion(entry, mapName))?.map;
    if (map && item) return `${items[item.key].name} · ${map.name}\n${describeLocation(map, item.key)}`;
  }

  const ghost = matchEntries(ghostEntries, question)[0];
  if (matchesQuestion(ghost, query, ['какие улики у', 'улики', 'what is the evidence for'])) return ghost.text;
  const item = matchEntries(itemEntries, question)[0];
  if (matchesQuestion(item, query, ['что такое', 'что делает', 'как работает'])) return item.text;
  const gear = matchEntries(gearEntries, question)[0];
  if (matchesQuestion(gear, query, ['что такое', 'что делает', 'как работает'])) return gear.text;
  const map = matchEntries(mapEntries, question)[0];
  if (matchesQuestion(map, query, ['расскажи про', 'что за карта'])) return map.text;
  return '';
}

function matchesQuestion(entry, query, prefixes = []) {
  return entry?.names.some((name) => {
    const label = matchText(name);
    return query === label || prefixes.some((prefix) => query === `${matchText(prefix)} ${label}`);
  });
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
