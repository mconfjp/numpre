# numpre

広告なし・解析タグなし・外部通信なしのナンプレ（数独）。https://numpre.mconf.jp/

- 問題はブラウザの中で作る。答えがひとつだけになるように空きマスを増やし、人の解き方（シングル → ロックされた候補 → ペア → Xウィング）を当てはめて、要るテクニックで難易度を決める
- 今日の1問：日付から同じ問題を作る。曜日で難易度が変わる
- 解き方の記事（`content/how-to-solve/`）
- PWA：ホーム画面に追加でき、オフラインでも遊べる。記録は localStorage だけ

## 構成

```
src/sudoku.js      生成・解法・採点（ブラウザとNodeで共用）
src/app.js         盤面のUI
src/style.css
content/how-to-solve/   解き方の記事（HTML断片＋先頭コメントにJSONのメタ）
public/            そのままコピーする静的ファイル（_headers, sw.js, アイコン）
build.mjs          dist/ を生成（依存パッケージなし）
scripts/guard.mjs  広告・外部リソース・SEOの最低限をチェック
scripts/metrics.mjs Search Console の数字を metrics/ に保存
pdca/              自動PDCAのルール・backlog・週次レポート
```

```sh
node --test                 # テスト
node build.mjs              # dist/ を作る（SITE_URL 未設定なら noindex）
node scripts/guard.mjs      # 安全チェック
npx serve dist              # ローカルで見る
```

## 自動PDCA

| いつ | 何が | すること |
|---|---|---|
| push / PR | Actions `ci` | テスト・ビルド・guard。`pdca:auto` ラベルの PR は保護パスに触れていなければ自動マージ |
| main に入ったとき・毎日0:01 | Actions `deploy` | ビルドして Cloudflare にデプロイ（今日の1問の更新を兼ねる） |
| 毎週金曜 21:00 | Actions `metrics` | Search Console の数字を `metrics/` に保存 |
| 毎週土曜の朝 | Claude（スケジュールタスク） | `pdca/PDCA.md` に沿って Check → Act → Plan → Do、PR とレポートを出す |

## セットアップ（最初に1回）

1. **Cloudflare**：API トークン（テンプレート「Edit Cloudflare Workers」）を作り、リポジトリの Secrets に
   `CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID` を入れる。次の push でデプロイされる。
2. **公開URL**：Variables に `SITE_URL`（例 `https://numpre.mconf.jp`）。未設定の間は全ページ noindex。
   カスタムドメインは Cloudflare のダッシュボードで Worker `numpre` の Domains & Routes から足す。
3. **Search Console**：プロパティを作って sitemap（`/sitemap.xml`）を送信。
   プロパティ名を Variables の `GSC_SITE`（例 `sc-domain:mconf.jp`）に。認証は次のどちらか（両方あれば OAuth を使う）。
   - **OAuth（推奨）**：Google Cloud で Search Console API を有効化し、OAuth 同意画面を「外部」で作って**本番に公開**（テストのままだとトークンが7日で切れる）。
     ウェブアプリの OAuth クライアントを作り、リダイレクト URI に `https://developers.google.com/oauthplayground` を足す。
     OAuth Playground で自分のクライアントを使い、スコープ `https://www.googleapis.com/auth/webmasters.readonly` でプロパティのオーナーが許可してリフレッシュトークンを得る。
     Secrets に `GSC_CLIENT_ID` `GSC_CLIENT_SECRET` `GSC_REFRESH_TOKEN`。
   - **サービスアカウント**：鍵JSONを Secrets の `GSC_SA_JSON` に入れ、サービスアカウントのメールを Search Console のユーザー（制限付き）に追加。
     Search Console が「メールアドレスが見つかりません」で追加を拒むことがある（2026-12 に確認）。その場合は OAuth を使う。

ラベル（`pdca:auto` / `needs-review`）は最初の push で Actions `setup` が作る。各ワークフローは必要な権限を自分で宣言しているので、リポジトリの Actions 権限設定を変える必要はない。
