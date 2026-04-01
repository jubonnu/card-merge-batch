# card-merge-batch

取り込みバッチ完了後に実行する **マージ専用** バッチ。`cards` を主に `poka_official_cards` / `items2` を LEFT JOIN し、`public.card_projection` をトランザクション内で **TRUNCATE → INSERT** してフル再生成する。

## ビジネスルール（要約）

| 項目 | 内容 |
|------|------|
| 結合キー | `set_code` + `card_number`（`NULLIF(trim(col), '')` で正規化） |
| 行粒度 | `FROM cards c` がアンカー。投影の主キーは `c.id` |
| 重複行 | `poka` / `items2` は `DISTINCT ON (正規化 set_code, card_number)` + `ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST` で 1 行に集約 |
| 値の優先度 | `items2` → `poka_official_cards` → `cards`（該当列が無いソースは COALESCE でスキップ） |
| name | `COALESCE(poka.name, items2.name, cards.name)` |
| series | `COALESCE(poka.set_name, cards.set_name)`（items2 に set_name なし） |
| type | `COALESCE(poka.type, poka.card_type, cards.pokemon_type, cards.card_type)` |
| rarity | `COALESCE(poka.rarity, cards.rarity)` |
| tags / image_url | `tags` は items2。`image_url` は poka → cards（`image_cdn_url_800`）→ items2 |
| items2 | `items2_id` にマッチした `items2.id`（bigint）。未 join 時は NULL |
| tcg 系 ID | `tcg_player_id`, `set_tcg_player_id` は cards のみ |
| 日時 | `created_at`: ソースの `cards.created_at`（NULL 時は `now()`）。`updated_at` / `merged_at`: **マージ実行時刻**（`now()`） |

言語フィルタが必要な場合は環境変数 `CARDS_LANGUAGE_FILTER`（例: `japanese`）で `c.language` を絞る。

運用: 失敗時は **ROLLBACK** し、前回の `card_projection` をそのまま残す。代替としてテーブルスワップ方式を採る場合は別途 DDL・手順を追加すること。

## 使い方

```bash
npm install

# プロジェクト直下に .env を置く（起動時に自動読込）

# 環境変数: 他バッチと同じ SUPABASE_URL + DB パスワードでも可（内部で Direct 接続 URI に変換）
# export SUPABASE_URL='https://xxxx.supabase.co'
# export SUPABASE_DB_PASSWORD='...'

# 初回のみ: 投影テーブル作成
npm run migrate

# マージ実行（取り込み完了後）
npm run merge
```

接続の優先順位は `DATABASE_URL`（直指定）→ `SUPABASE_URL` + `SUPABASE_DB_PASSWORD`（または `POSTGRES_PASSWORD` / `DATABASE_PASSWORD`）。詳細は `.env.example`。

### `getaddrinfo ENOTFOUND db.*.supabase.co`

Direct 接続ホストは環境によっては名前解決できないことがあります。**Connect の Session pooler の URI を `DATABASE_URL` に貼る**か、`.env.example` の **`USE_SUPABASE_SESSION_POOLER=1` + `SUPABASE_POOLER_REGION`**（または `SUPABASE_DB_HOST` / `SUPABASE_DB_USER` 手動指定）を使ってください。

## レイアウト

- `migrations/001_card_projection.sql` … 投影テーブル + インデックス
- `migrations/002_card_projection_items2_id.sql` … `items2_id` 追加（既存 DB 向け。新規は 001 に含む）
- `migrations/003_card_projection_name.sql` … `name` 追加（既存 DB 向け。新規は 001 に含む）
- `sql/merge_card_projection.sql` … `WITH poka_pick / items_pick` + `INSERT … SELECT`
- `src/mergeCardProjection.js` … トランザクション・ログ・行数
- `src/runMigration.js` … DDL 適用の簡易ランナー

## メンテナンスメモ

- `set_code` / `card_number` が両方とも正規化後 NULL のカードは poka/items とマッチしないが、投影には載る（LEFT JOIN）。除外したい場合は SQL の `WHERE` を調整する。
- 他テーブルから FK が張っていると `TRUNCATE` は失敗する。投影は参照されない末端に置く。
- 代表行の `DISTINCT ON` の並び順（`updated_at` / `created_at`）は要件に応じて変更可。
