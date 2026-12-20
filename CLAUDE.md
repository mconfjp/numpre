# numpre

広告なしのナンプレ静的サイト。Cloudflare Workers Static Assets で配信。

- 改善のルールと毎週の手順は `pdca/PDCA.md`。作業の前に必ず読む。
- やることの候補は `pdca/backlog.md`、数字は `metrics/latest.json`。
- 確認：`node --test && node build.mjs && node scripts/guard.mjs`
- 広告・解析タグ・外部スクリプトは入れない（guard が落とす）。
