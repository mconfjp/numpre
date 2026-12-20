# numpre

広告なし・トラッキングなし・外部リクエストなしのナンプレ。

- 1ファイルのHTML（`public/index.html`）だけで動く。ビルド不要
- 問題はブラウザ内で生成（解がひとつだけになるように穴を開ける）
- PWA対応：ホーム画面に追加でき、オフラインでも遊べる
- 途中経過は localStorage に保存

## デプロイ（Cloudflare Workers Static Assets）

Cloudflare ダッシュボード → Workers & Pages → Create → Import a repository でこのリポジトリを選ぶと、
`wrangler.jsonc` を読んで push のたびに自動デプロイされる。

手元から出す場合:

```sh
npx wrangler deploy
```

ローカル確認: `npx wrangler dev` または `npx serve public`

## 更新するとき

`public/sw.js` の `VERSION` を上げると、オフラインキャッシュが入れ替わる。
