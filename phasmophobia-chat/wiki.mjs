const wiki = 'https://phasmophobia.wattle.wiki';
const wikiAPI = `${wiki}/api.php`;

function selectPassages(extract, keywords) {
  const paragraphs = extract.split(/\n\s*\n/).map((paragraph) => paragraph.trim()).filter(Boolean);
  const matches = paragraphs.map((paragraph, index) => {
    const text = paragraph.toLowerCase();
    const score = keywords.filter((keyword) => text.includes(keyword)).length;
    return { index, score };
  }).sort((a, b) => b.score - a.score).slice(0, 6);
  const selected = [...new Set([0, ...matches.map(({ index }) => index)])].sort((a, b) => a - b);
  return selected.map((index) => paragraphs[index]?.slice(0, 850)).filter(Boolean).join('\n\n').slice(0, 4300);
}

export async function findWikiSources(queries, signal) {
  const lookups = [...new Set((Array.isArray(queries) ? queries : [])
    .filter((query) => typeof query === 'string')
    .map((query) => query.trim())
    .filter((query) => /^[a-z0-9][a-z0-9 '’-]{1,75}$/i.test(query)))].slice(0, 2);
  const keywords = lookups.join(' ').toLowerCase().split(/[^a-z0-9]+/).filter((term) => term.length > 2);
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(6500)]);
  const results = await Promise.allSettled(lookups.map(async (lookup) => {
    const url = new URL(wikiAPI);
    url.search = new URLSearchParams({
      action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrsearch: lookup,
      gsrnamespace: '0', gsrlimit: '1', prop: 'extracts|info', explaintext: '1', inprop: 'url',
    });
    const response = await fetch(url, { signal: timeout, redirect: 'error', headers: { 'User-Agent': 'WhuberalPhasmophobiaGuide/1.0 (+https://whuberal.com/phasmophobia/)' } });
    if (!response.ok) throw new Error(`Wiki returned ${response.status}`);
    const page = (await response.json()).query?.pages?.[0];
    if (!page?.fullurl?.startsWith(`${wiki}/wiki/`) || !page.extract?.trim()) return;
    return {
      title: page.title,
      url: page.fullurl,
      text: selectPassages(page.extract, keywords),
    };
  }));
  const sources = new Map();
  for (const result of results) {
    if (result.status === 'fulfilled' && result.value) sources.set(result.value.url, result.value);
  }
  return [...sources.values()];
}
