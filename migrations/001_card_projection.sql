-- =============================================================================
-- 投影テーブル: アプリは原則このテーブルを読む
-- （items2_id / name 含む一式。既存テーブルは 002, 003 または手動 ALTER で追補）
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.card_projection (
  id uuid PRIMARY KEY,
  tcg_player_id text NOT NULL,
  set_tcg_player_id text NULL,
  set_code text NULL,
  card_number text NULL,
  name text NULL,
  series text NULL,
  type text NULL,
  rarity text NULL,
  tags text[] NULL,
  items2_id bigint NULL,
  image_url text NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  merged_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.card_projection IS
  'cards/poka_official_cards/items2 からマージ専用バッチで再生成する読み取り用投影。';

COMMENT ON COLUMN public.card_projection.items2_id IS
  'items2.id。set_code/card_number でマッチした代表行の id。未マッチ時は NULL。';

COMMENT ON COLUMN public.card_projection.name IS
  'COALESCE(poka_official_cards.name, items2.name, cards.name)。';

CREATE INDEX IF NOT EXISTS idx_card_projection_set_code_card_number
  ON public.card_projection (set_code, card_number);

CREATE INDEX IF NOT EXISTS idx_card_projection_tcg_player_id
  ON public.card_projection (tcg_player_id);

CREATE INDEX IF NOT EXISTS idx_card_projection_series
  ON public.card_projection (series);

CREATE INDEX IF NOT EXISTS idx_card_projection_rarity
  ON public.card_projection (rarity);

CREATE INDEX IF NOT EXISTS idx_card_projection_items2_id
  ON public.card_projection (items2_id);

CREATE INDEX IF NOT EXISTS idx_card_projection_name
  ON public.card_projection (name);
