// 静的サイトを dist/ に書き出す。依存パッケージなし（Node 20+）。
//   SITE_URL   例: https://numpre.mconf.jp  未設定なら全ページ noindex（公開前・プレビュー用）
//   BUILD_DATE 例: 2026-12-20               未設定なら日本時間の今日
import { mkdirSync, writeFileSync, readFileSync, readdirSync, cpSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { daily, dailyLevel, generate, TECHNIQUES, LEVELS, LEVEL_NAMES, toStr } from './src/sudoku.js';

const SITE = (process.env.SITE_URL || '').replace(/\/$/, '');
const INDEX = !!SITE;
const jstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const TODAY = process.env.BUILD_DATE || jstToday();
const LAUNCH = '2026-12-20';
const OUT = 'dist';
const SITE_NAME = 'ナンプレ（広告なし）';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pages = []; // sitemap 用
function write(path, html, { sitemap = true, lastmod = TODAY } = {}) {
  const file = join(OUT, path.endsWith('/') ? path + 'index.html' : path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
  if (sitemap && path.endsWith('/')) pages.push({ path, lastmod });
}
const days = (() => { const out = []; for (let d = new Date(LAUNCH + 'T00:00:00Z'); d.toISOString().slice(0, 10) <= TODAY; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10)); return out; })();
const jpDate = d => { const [y, m, dd] = d.split('-').map(Number); const w = '日月火水木金土'[new Date(d + 'T00:00:00Z').getUTCDay()]; return `${y}年${m}月${dd}日（${w}）`; };

// ---- 記事 ----
const ref = s => { const m = /^r(\d)c(\d)$/.exec(s); if (!m) throw new Error('bad cell ref ' + s); return (m[1] - 1) * 9 + (m[2] - 1); };
function miniBoard(attrs, caption) {
  const a = {}; attrs.replace(/data-(\w+)="([^"]*)"/g, (_, k, v) => { a[k] = v; });
  // data-set="r1c3:7 r2c5:5" で数字を置く（data-cells で81文字を直接渡してもよい）
  const cells = [...(a.cells || '.'.repeat(81)).replace(/\s/g, '')];
  (a.set || '').split(/\s+/).filter(Boolean).forEach(p => { const [r, d] = p.split(':'); cells[ref(r)] = d; });
  if (cells.length !== 81) throw new Error('mini board needs 81 cells: ' + caption);
  const cls = {}; for (const k of ['k', 't', 'x']) (a[k] || '').split(/\s+/).filter(Boolean).forEach(r => { cls[ref(r)] = k; });
  const cand = {}; (a.cand || '').split(/\s+/).filter(Boolean).forEach(p => { const [r, d] = p.split(':'); cand[ref(r)] = d; });
  const spans = cells.map((ch, i) => {
    const inner = ch !== '.' && ch !== '0' ? ch : cand[i] ? `<small>${esc(cand[i])}</small>` : '';
    return `<span${cls[i] ? ` class="${cls[i]}"` : ''}>${inner}</span>`;
  }).join('');
  return `<figure class="mini"><div class="g" role="img" aria-label="${esc(caption)}">${spans}</div><figcaption>${caption}</figcaption></figure>`;
}
const articles = readdirSync('content/how-to-solve').filter(f => f.endsWith('.html')).map(f => {
  const src = readFileSync(join('content/how-to-solve', f), 'utf8');
  const m = /^<!--\s*(\{[\s\S]*?\})\s*-->/.exec(src);
  if (!m) throw new Error('front matter missing: ' + f);
  const meta = JSON.parse(m[1]);
  const body = src.slice(m[0].length).replace(/<figure class="mini"([^>]*)>([\s\S]*?)<\/figure>/g, (_, at, cap) => miniBoard(at, cap.trim()));
  return { slug: f.replace(/\.html$/, ''), ...meta, body };
}).sort((a, b) => a.order - b.order);

// ---- ひな形 ----
const NAV = [['/', 'あそぶ'], ['/daily/', '今日の1問'], ['/how-to-solve/', '解き方']];
function layout({ path, title, description, body, jsonld = [], noindex = false, ogType = 'website', canonical = path }) {
  const url = SITE + canonical;
  const robots = !INDEX || noindex ? '<meta name="robots" content="noindex">\n' : '';
  const canon = INDEX ? `<link rel="canonical" href="${esc(url)}">\n` : '';
  const og = INDEX ? `<meta property="og:url" content="${esc(url)}">\n<meta property="og:image" content="${SITE}/og.png">\n` : '';
  const ld = jsonld.length ? `<script type="application/ld+json">${JSON.stringify(jsonld.length === 1 ? jsonld[0] : { '@context': 'https://schema.org', '@graph': jsonld.map(({ '@context': _, ...x }) => x) }).replace(/</g, '\\u003c')}</script>\n` : '';
  const nav = NAV.map(([h, t]) => `<a href="${h}"${(h === '/' ? path === '/' || LEVELS.some(l => path === `/${l}/`) : path.startsWith(h)) ? ' aria-current="page"' : ''}>${t}</a>`).join('');
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${robots}${canon}<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:locale" content="ja_JP">
${og}<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#e2452b">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icon-192.png">
<link rel="stylesheet" href="/style.css">
${ld}</head>
<body>
<header class="top"><a class="logo" href="/">ナン<span>プレ</span></a><nav class="nav" aria-label="メニュー">${nav}</nav></header>
${body}
<footer><div><a href="/about/">このサイトについて</a><a href="/how-to-solve/">解き方</a><a href="/daily/">今日の1問</a><span>広告なし・記録は端末の中だけ</span></div></footer>
</body>
</html>
`;
}
const ICON = {
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  erase: '<path d="m7 21-4-4L14 6l6 6-8 9z"/><path d="M7 21h13"/>',
  memo: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  hint: '<path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V16h8v-1.3A7 7 0 0 0 12 2z"/>',
  new: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
};
const btn = (id, label, extra = '') => `<button id="${id}"${extra}><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[id]}</svg>${label}</button>`;
// 初回表示用の問題をビルド時に作って埋め込む（読み込み時に問題を作らない）
const firstPuzzle = l => { const p = generate(l, `first-${l}-${TODAY}`); return { first: toStr(p.givens), lv: p.level, tech: p.techniques }; };
function game({ h1, level = 'mid', puzzle = '', key, levelLinks = true, current = '', first = '', lv = '', tech = [] }) {
  const nav = levelLinks ? `<nav class="lv" aria-label="難易度">${LEVELS.map(l => `<a href="/${l}/"${current === l ? ' aria-current="page"' : ''}>${LEVEL_NAMES[l]}</a>`).join('')}</nav>` : '';
  const data = (puzzle ? ` data-puzzle="${puzzle}"` : '') + (first ? ` data-first="${first}"` : '') + (lv ? ` data-lv="${lv}" data-tech="${tech.join(',')}"` : '');
  return `<section id="game" data-level="${level}" data-key="${esc(key)}"${data}>
<div class="head"><h1>${h1}</h1><div class="stat"><span id="lvname"></span><span>⏱ <b id="time">0:00</b></span><span>ミス <b id="miss">0</b></span></div></div>
${nav}
<div id="board" role="group" aria-label="ナンプレの盤面"></div>
<p id="hintbox" aria-live="polite"></p>
<div class="tools">${btn('undo', '戻す')}${btn('erase', '消す')}${btn('memo', 'メモ', ' aria-pressed="false"')}${btn('hint', 'ヒント')}${btn('new', '新しく')}</div>
<div class="pad" id="pad"></div>
<p class="keys">マスを選んで数字をタップ。キーボードなら矢印と1〜9、0で消去、Mでメモ。</p>
</section>
<div id="win" role="dialog" aria-modal="true" aria-labelledby="wt" hidden><div><h2 id="wt">クリア！</h2><p id="wmsg"></p><p id="wrec"></p><div id="wtech"></div><div class="wbtn"><button id="share" class="sub">結果をコピー</button><button id="again">${puzzle ? '閉じる' : '次の問題へ'}</button></div></div></div>
<script type="module" src="/app.js"></script>`;
}
const techList = ids => ids.map(id => TECHNIQUES[id]).map(t => t.page ? `<a href="/how-to-solve/${t.page}/">${t.name}</a>` : t.name).join('、');
const LEVEL_INFO = {
  easy: { t: 'かんたん（初級）', d: '隠れシングルと裸のシングルだけで最後まで解ける問題。ナンプレが初めての人や、肩慣らしに。', tech: ['hidden-single', 'naked-single'] },
  mid: { t: 'ふつう（中級）', d: 'シングルに加えて「ロックされた候補」で候補を消す場面が出てくる問題。メモを使い始めると楽しくなる難しさ。', tech: ['hidden-single', 'naked-single', 'locked'] },
  hard: { t: 'むずい（上級）', d: '予約（ペア）や三つ組で候補を絞らないと進まない問題。メモを丁寧に書く人向け。', tech: ['hidden-single', 'locked', 'naked-pair', 'hidden-pair', 'naked-triple'] },
  oni: { t: '鬼（最上級）', d: 'Xウィングや、さらに上級の手筋が要る問題。ここまで来たら上級者。', tech: ['locked', 'naked-pair', 'x-wing', 'advanced'] },
};
const app = { '@context': 'https://schema.org', '@type': 'WebApplication', name: SITE_NAME, applicationCategory: 'GameApplication', operatingSystem: 'Any', inLanguage: 'ja', offers: { '@type': 'Offer', price: '0', priceCurrency: 'JPY' }, ...(INDEX ? { url: SITE + '/' } : {}) };
const crumbs = list => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: list.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, ...(INDEX ? { item: SITE + p } : {}) })) });
const cardList = items => `<ul class="cards">${items.map(([h, b, s]) => `<li><a href="${h}"><b>${b}</b><span>${s}</span></a></li>`).join('')}</ul>`;
const todayP = daily(TODAY);

// ---- ページを書き出す ----
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT);
cpSync('public', OUT, { recursive: true });
for (const f of ['sudoku.js', 'app.js', 'style.css']) cpSync(join('src', f), join(OUT, f));

write('/', layout({
  path: '/', title: 'ナンプレ（数独）無料｜広告なしで遊べる・オフライン対応',
  description: '広告なし・登録なしで遊べる無料のナンプレ（数独）。4段階の難易度、メモ入力、ヒント、今日の1問。問題は人の解き方で難易度を判定しています。',
  jsonld: [app, { '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, inLanguage: 'ja', ...(INDEX ? { url: SITE + '/' } : {}) }],
  body: game({ h1: 'ナンプレ', key: 'free-mid', current: 'mid', ...firstPuzzle('mid') }) + `
<section class="prose">
<h2>広告なしで、解くことだけに集中できるナンプレ</h2>
<p>このサイトには広告も解析タグもありません。盤面の上に何かがかぶさることも、クリアのたびに動画が流れることもありません。途中経過はあなたの端末の中だけに保存されます。</p>
<p>問題はその場で作っていて、どれも答えがひとつに決まります。難易度は空きマスの数ではなく、<strong>解くのに要るテクニック</strong>で判定しています。</p>
<h2>今日の1問</h2>
<p>${jpDate(TODAY)}は「${LEVEL_NAMES[todayP.level]}」の日。みんな同じ問題です。</p>
<p><a href="/daily/">今日の1問を解く</a></p>
<h2>難易度を選ぶ</h2>
${cardList(LEVELS.map(l => [`/${l}/`, LEVEL_INFO[l].t, LEVEL_INFO[l].d]))}
<h2>解き方を覚える</h2>
${cardList(articles.map(a => [`/how-to-solve/${a.slug}/`, a.title, a.description]))}
<p class="meta">ホーム画面に追加すると、アプリのように開けてオフラインでも遊べます。</p>
</section>`,
}));

for (const l of LEVELS) {
  const info = LEVEL_INFO[l];
  write(`/${l}/`, layout({
    path: `/${l}/`, title: `ナンプレ ${info.t}｜無料・広告なし`,
    description: `${info.d} 広告なし・登録なしで何問でも無料で遊べます。`,
    jsonld: [app, crumbs([['ナンプレ', '/'], [info.t, `/${l}/`]])],
    body: game({ h1: `ナンプレ ${LEVEL_NAMES[l]}`, level: l, key: 'free-' + l, current: l, ...firstPuzzle(l) }) + `
<section class="prose">
<h2>${info.t}の問題について</h2>
<p>${info.d}</p>
<p>この難易度で出てくるテクニック：${techList(info.tech)}</p>
<p>「新しく」を押すたびに別の問題になります。どれも答えはひとつだけです。</p>
</section>`,
  }));
}

// 今日の1問（日付ごとの固定ページ）
const dayBody = (d, p, isHub) => {
  const i = days.indexOf(d), prev = days[i - 1], next = days[i + 1];
  return game({ h1: isHub ? '今日の1問' : `${jpDate(d).replace(/（.）/, '')}の1問`, puzzle: toStr(p.givens), lv: p.level, tech: p.techniques, key: 'daily-' + d, levelLinks: false }) + `
<section class="prose">
<p><span class="tag">${LEVEL_NAMES[p.level]}</span> ${jpDate(d)}の問題。最初から入っている数字は ${p.givens.filter(Boolean).length}個。</p>
<p>この問題で要るテクニック：${techList(p.techniques)}</p>
<p class="meta">曜日で難易度が変わります（月火＝かんたん、水木＝ふつう、金土＝むずい、日＝鬼）。毎日0時に新しい問題になります。</p>
<nav class="pager" aria-label="前後の日">${prev ? `<a href="/daily/${prev}/">← ${jpDate(prev)}</a>` : '<span></span>'}${next ? `<a href="/daily/${next}/">${jpDate(next)} →</a>` : '<span></span>'}</nav>
${isHub ? `<h2>これまでの問題</h2>${cardList(days.slice(-30).reverse().map(x => [`/daily/${x}/`, jpDate(x), LEVEL_NAMES[dailyLevel(x)]]))}` : ''}
</section>`;
};
for (const d of days) {
  const p = d === TODAY ? todayP : daily(d);
  write(`/daily/${d}/`, layout({
    path: `/daily/${d}/`, title: `${jpDate(d)}のナンプレ（${LEVEL_NAMES[p.level]}）｜今日の1問`,
    description: `${jpDate(d)}の「今日の1問」。難易度は${LEVEL_NAMES[p.level]}、使うテクニックは${p.techniques.map(t => TECHNIQUES[t].name).join('・')}。広告なしで遊べます。`,
    jsonld: [crumbs([['ナンプレ', '/'], ['今日の1問', '/daily/'], [jpDate(d), `/daily/${d}/`]])],
    body: dayBody(d, p, false),
    canonical: d === TODAY ? '/daily/' : `/daily/${d}/`, // 今日の分は /daily/ と同じ中身なので一本化
  }), { lastmod: d, sitemap: d !== TODAY });
}
write('/daily/', layout({
  path: '/daily/', title: '今日の1問｜毎日更新のナンプレ（広告なし）',
  description: `毎日0時に新しくなる、みんな同じ問題のナンプレ。今日（${jpDate(TODAY)}）は${LEVEL_NAMES[todayP.level]}。広告なし・無料。`,
  jsonld: [crumbs([['ナンプレ', '/'], ['今日の1問', '/daily/']])],
  body: dayBody(TODAY, todayP, true),
}));

// 解き方
write('/how-to-solve/', layout({
  path: '/how-to-solve/', title: 'ナンプレの解き方｜初級から上級テクニックまで図解',
  description: 'ナンプレ（数独）の解き方を、基本のシングルからロックされた候補、予約（ペア）、Xウィングまで図で解説。各テクニックが要る問題もすぐ遊べます。',
  jsonld: [crumbs([['ナンプレ', '/'], ['解き方', '/how-to-solve/']])],
  body: `<main class="prose"><h1>ナンプレの解き方</h1>
<p class="lead">やさしい順に並べています。上から読めば、鬼レベルの入口まで行けます。</p>
${cardList(articles.map(a => [`/how-to-solve/${a.slug}/`, a.title, a.description]))}</main>`,
}));
articles.forEach((a, i) => {
  const prev = articles[i - 1], next = articles[i + 1];
  write(`/how-to-solve/${a.slug}/`, layout({
    path: `/how-to-solve/${a.slug}/`, title: `${a.title}｜ナンプレの解き方`, description: a.description, ogType: 'article',
    jsonld: [{ '@context': 'https://schema.org', '@type': 'Article', headline: a.title, description: a.description, datePublished: a.date, dateModified: a.updated || a.date, inLanguage: 'ja', author: { '@type': 'Person', name: 'mconfjp' } },
      crumbs([['ナンプレ', '/'], ['解き方', '/how-to-solve/'], [a.title, `/how-to-solve/${a.slug}/`]])],
    body: `<main class="prose"><p class="meta"><a href="/how-to-solve/">解き方</a> › ${esc(a.level ? LEVEL_NAMES[a.level] + '向け' : '')}</p>
<h1>${esc(a.title)}</h1>
${a.body}
<h2>練習する</h2>
<p>${a.level ? `<a href="/${a.level}/">${LEVEL_INFO[a.level].t}の問題</a>で、このテクニックが出てきます。` : ''}<a href="/daily/">今日の1問</a>もどうぞ。</p>
<nav class="pager" aria-label="前後の記事">${prev ? `<a href="/how-to-solve/${prev.slug}/">← ${esc(prev.title)}</a>` : '<span></span>'}${next ? `<a href="/how-to-solve/${next.slug}/">${esc(next.title)} →</a>` : '<span></span>'}</nav>
</main>`,
  }), { lastmod: a.updated || a.date });
});

write('/about/', layout({
  path: '/about/', title: 'このサイトについて｜ナンプレ（広告なし）',
  description: '広告なしのナンプレを作った理由と、データの扱い（記録は端末の中だけ、解析タグなし）について。',
  body: `<main class="prose"><h1>このサイトについて</h1>
<p>ナンプレのサイトは広告が多すぎて、盤面の上に広告がかぶさったり、1問ごとに動画を見せられたりします。解くことに集中できる場所がほしくて作りました。</p>
<h2>データの扱い</h2>
<ul><li>途中経過と記録は、あなたのブラウザの中（localStorage）にだけ保存されます。サーバーには送りません。</li>
<li>広告、アクセス解析、SNSボタンなど、外部のスクリプトは読み込んでいません。</li>
<li>配信にはCloudflareを使っています。配信の仕組みとして、Cloudflareにはアクセスの記録が残ります。</li></ul>
<h2>問題の作り方</h2>
<p>問題はブラウザの中で作っています。答えがひとつに決まることを確かめながら空きマスを増やし、人が使う解き方を順に当てはめて、要るテクニックで難易度を決めています。</p>
<p>ソースコードは <a href="https://github.com/mconfjp/numpre">GitHub</a> で公開しています。</p></main>`,
}));

write('/404.html', layout({ path: '/404.html', title: 'ページが見つかりません｜ナンプレ', description: 'お探しのページは見つかりませんでした。', noindex: true,
  body: `<main class="prose"><h1>ページが見つかりません</h1><p><a href="/">ナンプレのトップへ</a></p></main>` }), { sitemap: false });

// sitemap / robots
if (INDEX) {
  writeFileSync(join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map(p => `<url><loc>${SITE}${p.path}</loc><lastmod>${p.lastmod}</lastmod></url>`).join('\n')}\n</urlset>\n`);
  writeFileSync(join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
} else {
  writeFileSync(join(OUT, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
}
// サービスワーカーのキャッシュ名をビルドごとに変える
const sw = join(OUT, 'sw.js');
if (existsSync(sw)) writeFileSync(sw, readFileSync(sw, 'utf8').replace('__VERSION__', 'numpre-' + TODAY + '-' + Date.now().toString(36)));
writeFileSync(join(OUT, 'build.json'), JSON.stringify({ date: TODAY, site: SITE || null, pages: pages.length, articles: articles.length }, null, 2));
console.log(`built ${pages.length} pages (${articles.length} articles, ${days.length} daily) site=${SITE || '(noindex preview)'} date=${TODAY}`);
