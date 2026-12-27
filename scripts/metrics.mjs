// 週1回、Search Console の数字を metrics/ に保存する（GitHub Actions の metrics.yml から実行）。
// 必要な環境変数（認証はどちらか一方）:
//   GSC_SITE           例: sc-domain:mconf.jp  または https://numpre.mconf.jp/
//   A. OAuth（推奨。Search Console がサービスアカウントの追加を受け付けないことがあるため）
//     GSC_CLIENT_ID / GSC_CLIENT_SECRET  OAuth クライアント（ウェブアプリ）
//     GSC_REFRESH_TOKEN  プロパティのオーナーが webmasters.readonly で許可して得たリフレッシュトークン
//   B. サービスアカウント
//     GSC_SA_JSON  鍵JSON（Search Console のプロパティにユーザーとして追加しておく）
// 未設定なら「未設定」と記録して正常終了する。
import { createSign } from 'node:crypto';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';

const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const day = (base, n) => { const d = new Date(base + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
mkdirSync('metrics/gsc', { recursive: true });
const build = existsSync('dist/build.json') ? JSON.parse(readFileSync('dist/build.json', 'utf8')) : null;

const { GSC_SA_JSON, GSC_SITE, GSC_CLIENT_ID, GSC_CLIENT_SECRET, GSC_REFRESH_TOKEN } = process.env;
const useOAuth = !!(GSC_CLIENT_ID && GSC_CLIENT_SECRET && GSC_REFRESH_TOKEN);
if (!GSC_SITE || (!useOAuth && !GSC_SA_JSON)) {
  writeFileSync('metrics/latest.json', JSON.stringify({ date: today, status: 'not_configured', note: 'GSC_SITE と認証情報（GSC_REFRESH_TOKEN 一式 または GSC_SA_JSON）が未設定', build }, null, 2) + '\n');
  console.log('metrics: Search Console 未設定のためスキップ');
  process.exit(0);
}

async function token() {
  if (useOAuth) {
    return (await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', client_id: GSC_CLIENT_ID, client_secret: GSC_CLIENT_SECRET, refresh_token: GSC_REFRESH_TOKEN }) })).json();
  }
  const sa = JSON.parse(GSC_SA_JSON);
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const unsigned = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/webmasters.readonly', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const jwt = unsigned + '.' + createSign('RSA-SHA256').update(unsigned).sign(sa.private_key, 'base64url');
  return (await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }) })).json();
}
const tok = await token();
if (!tok.access_token) { console.error('token error', tok); process.exit(1); }

async function q(body) {
  const r = await fetch(`https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(GSC_SITE)}/searchAnalytics/query`, {
    method: 'POST', headers: { authorization: 'Bearer ' + tok.access_token, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(JSON.stringify(j));
  return (j.rows || []).map(x => ({ keys: x.keys, clicks: x.clicks, impressions: x.impressions, ctr: +x.ctr.toFixed(4), position: +x.position.toFixed(1) }));
}
// Search Console の数字は2〜3日遅れて確定するので、3日前までを見る
const end = day(today, -3), start28 = day(end, -27), start90 = day(end, -89);
const pageFilter = GSC_SITE.startsWith('sc-domain:') ? [{ filters: [{ dimension: 'page', operator: 'contains', expression: 'numpre.' }] }] : undefined;
const base = { dimensionFilterGroups: pageFilter, dataState: 'final' };
const [daily, queries, pages, queryPage] = await Promise.all([
  q({ ...base, startDate: start90, endDate: end, dimensions: ['date'], rowLimit: 100 }),
  q({ ...base, startDate: start28, endDate: end, dimensions: ['query'], rowLimit: 250 }),
  q({ ...base, startDate: start28, endDate: end, dimensions: ['page'], rowLimit: 250 }),
  q({ ...base, startDate: start28, endDate: end, dimensions: ['query', 'page'], rowLimit: 500 }),
]);
const sum = (rows, from, to) => rows.filter(r => r.keys[0] >= from && r.keys[0] <= to).reduce((a, r) => ({ clicks: a.clicks + r.clicks, impressions: a.impressions + r.impressions }), { clicks: 0, impressions: 0 });
const week = sum(daily, day(end, -6), end), prevWeek = sum(daily, day(end, -13), day(end, -7));
const out = { date: today, range: { start28, end }, week, prevWeek, daily, queries, pages, queryPage };
writeFileSync(`metrics/gsc/${today}.json`, JSON.stringify(out, null, 1) + '\n');
writeFileSync('metrics/latest.json', JSON.stringify({ date: today, status: 'ok', file: `metrics/gsc/${today}.json`, week, prevWeek,
  topQueries: queries.slice(0, 20), topPages: pages.slice(0, 20), build }, null, 2) + '\n');
console.log(`metrics: 直近7日 クリック ${week.clicks} / 表示 ${week.impressions}（前週 ${prevWeek.clicks} / ${prevWeek.impressions}）`);
