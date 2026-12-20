// 公開前の安全チェック。ビルド後の dist/ を見て、守るべき約束が破られていたら失敗する。
// このファイルと public/_headers は「保護パス」。自動マージでは変更できない（ci.yml 参照）。
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const DIST = 'dist';
const errors = [];
const fail = (f, m) => errors.push(`${f}: ${m}`);

// 1) CSP は固定。変えたいときは人間がこの値ごと更新する。
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'";
const headers = readFileSync(join(DIST, '_headers'), 'utf8');
if (!headers.includes('Content-Security-Policy: ' + CSP)) fail('_headers', 'CSP が固定値と違う');

// 2) 広告・解析・トラッカーの痕跡
const BANNED = ['adsbygoogle', 'googlesyndication', 'doubleclick', 'googletagmanager', 'google-analytics', 'gtag(', 'fbq(', 'connect.facebook', 'clarity.ms', 'hotjar', 'cloudflareinsights', 'plausible', 'umami', 'mixpanel', 'segment.com'];

const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(DIST);
let jsBytes = 0;
for (const f of files) {
  const ext = extname(f);
  if (!['.html', '.js', '.css', '.json', '.webmanifest', '.xml', '.txt'].includes(ext) && !f.endsWith('_headers')) continue;
  const s = readFileSync(f, 'utf8');
  for (const b of BANNED) if (s.toLowerCase().includes(b)) fail(f, `禁止文字列 "${b}"`);
  if (ext === '.js') jsBytes += s.length;
  if (ext === '.css' && /@import|url\(\s*['"]?https?:/i.test(s)) fail(f, 'CSS から外部を読んでいる');
  if (ext !== '.html') continue;

  // 3) 外部リソースの読み込み禁止（<a href> の外部リンクはOK）
  for (const m of s.matchAll(/<(script|link|img|iframe|source|video|audio|embed|object)\b[^>]*>/gi)) {
    const tag = m[0];
    const url = /(?:src|href|data)=["']([^"']+)["']/i.exec(tag)?.[1];
    if (m[1].toLowerCase() === 'link' && !/rel=["'](stylesheet|preload|modulepreload|icon|manifest|apple-touch-icon|prefetch|preconnect)/i.test(tag)) continue;
    if (url && /^(https?:)?\/\//i.test(url)) fail(f, `外部リソース ${url}`);
    if (/^<iframe|^<embed|^<object/i.test(tag)) fail(f, `${m[1]} は使わない`);
  }
  // 4) インラインスクリプト禁止（JSON-LD のみ可）
  for (const m of s.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (m[2].trim() && !/type=["']application\/ld\+json["']/i.test(m[1])) fail(f, 'インラインスクリプト');
  }
  if (/\son[a-z]+=["']/i.test(s)) fail(f, 'インラインのイベント属性');
  if (/\sstyle=["']/i.test(s)) fail(f, 'style 属性（CSP で効かない）');
  // 5) SEO の最低限
  if (f.endsWith('404.html')) continue;
  if (s.length > 80_000) fail(f, `HTML が重い (${s.length} bytes)`);
  if (!/<title>[^<]{8,60}<\/title>/.test(s)) fail(f, 'title が無いか長さが変（8〜60文字）');
  const desc = /<meta name="description" content="([^"]*)"/.exec(s)?.[1] || '';
  if (desc.length < 40 || desc.length > 160) fail(f, `description の長さ ${desc.length}（40〜160）`);
  if ((s.match(/<h1[\s>]/g) || []).length !== 1) fail(f, 'h1 はページに1つ');
  for (const m of s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) { try { JSON.parse(m[1]); } catch { fail(f, 'JSON-LD が壊れている'); } }
}
if (jsBytes > 80_000) fail('dist/*.js', `JS 合計が重い (${jsBytes} bytes)`);

// 6) タイトルの重複
const titles = {};
for (const f of files.filter(f => f.endsWith('.html') && !f.endsWith('404.html'))) {
  const t = /<title>([^<]*)<\/title>/.exec(readFileSync(f, 'utf8'))?.[1];
  if (t) (titles[t] ||= []).push(f);
}
for (const [t, fs] of Object.entries(titles)) if (fs.length > 1) fail(fs.join(', '), `title 重複「${t}」`);

if (errors.length) { console.error('guard: NG\n' + errors.map(e => ' - ' + e).join('\n')); process.exit(1); }
console.log(`guard: OK (${files.length} files, js ${jsBytes} bytes)`);
