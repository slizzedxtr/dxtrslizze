const wiki = 'https://phasmophobia.wattle.wiki';
const wikiAPI = `${wiki}/api.php`;
const googleAPI = 'https://serpapi.com/search.json';
const serperAPI = 'https://google.serper.dev/search';
const searchDomains = ['phasmophobia.wattle.wiki', 'phasmopedia.com', 'kineticgames.co.uk', 'store.steampowered.com'];
const articleURL = /^https:\/\/(?:phasmophobia\.wattle\.wiki\/wiki\/|(?:www\.)?phasmopedia\.com\/|(?:www\.)?kineticgames\.co\.uk\/news\/|store\.steampowered\.com\/news\/app\/739630(?:\/|$))/i;

function safeLookups(queries) {
  return [...new Set((Array.isArray(queries) ? queries : [])
    .filter((query) => typeof query === 'string')
    .map((query) => query.trim())
    .filter((query) => /^[a-z0-9][a-z0-9 '’-]{1,75}$/i.test(query)))].slice(0, 2);
}

function tableRows(markup) {
  if (typeof markup !== 'string') return '';
  const tables = markup.match(/^\{\|[\s\S]*?^\|\}/gm) ?? [];
  return tables.flatMap((table) => table.split(/^\|[-}][^\n]*$/m).map((row) => {
    const cells = row.split('\n').filter((line) => /^[!|][^+\n-]/.test(line));
    return cells.map((cell) => cell.slice(1).trim().replace(/^[\w-]+\s*=\s*[^|]*\|\s*/, ''))
      .join(' | ').replace(/\[\[(?:[^\[\]|]+\|)?([^\[\]]+)\]\]/g, '$1')
      .replace(/<[^>]+>|'{2,5}/g, '').trim();
  })).filter(Boolean).join('\n');
}

function selectPassages(extract, lookups) {
  const phrases = lookups.map((lookup) => lookup.toLowerCase());
  const keywords = [...new Set(phrases.join(' ').split(/[^a-z0-9]+/).filter((term) => term.length > 2))];
  const lines = extract.split(/\n+/).flatMap((line) => line.trim().match(/.{1,520}(?:\s+|$)|.{1,520}/gu) ?? [])
    .map((line) => line.trim()).filter(Boolean);
  const matches = lines.map((line, index) => {
    const text = line.toLowerCase();
    const score = phrases.filter((phrase) => text.includes(phrase)).length * 5
      + keywords.filter((keyword) => text.includes(keyword)).length;
    return { index, score };
  }).sort((a, b) => b.score - a.score).slice(0, 8);
  const selected = new Set();
  let size = 0;
  const candidates = [0, ...matches.flatMap(({ index }) => [index, index + 1, index - 1])];
  for (const index of candidates) {
    const line = lines[index];
    if (!line || selected.has(index) || size + line.length + 1 > 4300) continue;
    selected.add(index);
    size += line.length + 1;
  }
  const ordered = [...selected].sort((a, b) => a - b);
  return ordered.map((index) => lines[index]).join('\n');
}

export async function findWikiSources(queries, signal) {
  const lookups = safeLookups(queries);
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(6500)]);
  const results = await Promise.allSettled(lookups.map(async (lookup) => {
    const url = new URL(wikiAPI);
    url.search = new URLSearchParams({
      action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrsearch: lookup,
      gsrnamespace: '0', gsrlimit: '1', prop: 'extracts|info|revisions', explaintext: '1', inprop: 'url',
      rvprop: 'content', rvslots: 'main',
    });
    const response = await fetch(url, { signal: timeout, redirect: 'error', headers: { 'User-Agent': 'WhuberalPhasmophobiaGuide/1.0 (+https://whuberal.com/phasmophobia/)' } });
    if (!response.ok) throw new Error(`Wiki returned ${response.status}`);
    const page = (await response.json()).query?.pages?.[0];
    if (!page?.fullurl?.startsWith(`${wiki}/wiki/`) || !page.extract?.trim()) return;
    return {
      title: page.title,
      url: page.fullurl,
      text: selectPassages([page.extract, tableRows(page.revisions?.[0]?.slots?.main?.content)].join('\n'), lookups),
    };
  }));
  const sources = new Map();
  for (const result of results) {
    if (result.status === 'fulfilled' && result.value) sources.set(result.value.url, result.value);
  }
  return [...sources.values()];
}

export async function findGoogleSources(queries, { serpApiKey, serperKey }, signal) {
  const lookups = safeLookups(queries);
  if ((!serpApiKey && !serperKey) || !lookups.length) return [];
  const domains = searchDomains.map((domain) => `site:${domain}`).join(' OR ');
  const q = `Phasmophobia ${lookups.join(' ')} (${domains})`;
  const url = new URL(serperKey ? serperAPI : googleAPI);
  const options = { signal: AbortSignal.any([signal, AbortSignal.timeout(6500)]), redirect: 'error' };
  if (serperKey) {
    options.method = 'POST';
    options.headers = { 'X-API-KEY': serperKey, 'Content-Type': 'application/json' };
    options.body = JSON.stringify({ q, hl: 'en' });
  } else {
    url.search = new URLSearchParams({ engine: 'google', q, api_key: serpApiKey, hl: 'en' });
  }
  try {
    const response = await fetch(url, options);
    if (!response.ok) return [];
    const data = await response.json();
    const results = serperKey ? data.organic : data.organic_results;
    if (!Array.isArray(results)) return [];
    return results.filter(({ link, snippet }) => typeof link === 'string' && articleURL.test(link) && typeof snippet === 'string' && snippet.trim())
      .slice(0, 3).map(({ title, link, snippet }) => ({ title, url: link, text: snippet }));
  } catch {
    return [];
  }
}
