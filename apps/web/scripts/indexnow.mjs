// Tells Bing, Yandex and other IndexNow engines which pages exist or changed, so they crawl them sooner.
// Usage: node scripts/indexnow.mjs            sends every address in the live sitemap
//        node scripts/indexnow.mjs <url> ...  sends only those addresses
// The key file in public/ proves to the engines that the site's owner is the one asking.
const HOST = 'premierpredictz.app';
const KEY = 'ccdb419abead6c94db73b42356ed9e87';

let urls = process.argv.slice(2);
if (urls.length === 0) {
  const xml = await (await fetch(`https://${HOST}/sitemap.xml`)).text();
  urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
}
urls = urls.filter((u) => new URL(u).host === HOST);

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList: urls.slice(0, 10000) }),
});
console.log(`IndexNow: ${urls.length} addresses, answered ${res.status} ${res.statusText}`);
process.exit(res.ok || res.status === 202 ? 0 : 1);
