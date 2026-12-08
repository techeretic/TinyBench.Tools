// IndexNow (TOOL-151): after a deploy, tell search engines that take IndexNow (Bing, Yandex and
// others) which pages changed. Changed = sitemap last-changed date after --since (the previous
// commit's date). Never fails the deploy: problems are logged only.
// Usage: node scripts/indexnow.mjs --since 2026-12-08T00:00:00Z
const HOST = 'tinybench.tools';
const KEY = 'b9671ac69d756afd56301cc2379c697c'; // served at https://tinybench.tools/b9671ac69d756afd56301cc2379c697c.txt (public/)
const i = process.argv.indexOf('--since');
const since = Date.parse(i > 0 ? process.argv[i + 1] : '') || Date.now() - 24 * 3600 * 1000;

try {
  const xml = await (await fetch(`https://${HOST}/sitemap-0.xml`, { cache: 'no-store' })).text();
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod>/g)]
    .filter(([, , mod]) => Date.parse(mod) > since)
    .map(([, loc]) => loc);
  if (!urls.length) {
    console.log(`IndexNow: nothing changed since ${new Date(since).toISOString()}`);
  } else {
    const res = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList: urls }),
    });
    console.log(`IndexNow: sent ${urls.length} URL(s), HTTP ${res.status}`);
    urls.forEach((u) => console.log('  ' + u));
  }
} catch (e) {
  console.log('IndexNow: skipped:', e.message);
}
