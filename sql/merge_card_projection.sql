WITH
poka_pick AS (
  SELECT DISTINCT ON (
    NULLIF(trim(both from p.set_code), ''),
    NULLIF(trim(both from p.card_number), '')
  )
    p.*
  FROM public.poka_official_cards p
  WHERE
    NULLIF(trim(both from p.set_code), '') IS NOT NULL
    AND NULLIF(trim(both from p.card_number), '') IS NOT NULL
  ORDER BY
    NULLIF(trim(both from p.set_code), ''),
    NULLIF(trim(both from p.card_number), ''),
    p.updated_at DESC NULLS LAST,
    p.created_at DESC NULLS LAST
),
items_pick AS (
  SELECT DISTINCT ON (
    NULLIF(trim(both from i.set_code), ''),
    NULLIF(trim(both from i.card_number), '')
  )
    i.*
  FROM public.items2 i
  WHERE
    NULLIF(trim(both from i.set_code), '') IS NOT NULL
    AND NULLIF(trim(both from i.card_number), '') IS NOT NULL
  ORDER BY
    NULLIF(trim(both from i.set_code), ''),
    NULLIF(trim(both from i.card_number), ''),
    i.updated_at DESC NULLS LAST,
    i.created_at DESC NULLS LAST
)
INSERT INTO public.card_projection (
  id,
  tcg_player_id,
  set_tcg_player_id,
  set_code,
  card_number,
  name,
  series,
  type,
  rarity,
  tags,
  items2_id,
  image_url,
  created_at,
  updated_at,
  merged_at
)
SELECT
  c.id,
  c.tcg_player_id,
  c.set_tcg_player_id,
  NULLIF(trim(both from c.set_code), ''),
  NULLIF(trim(both from c.card_number), ''),
  COALESCE(
    NULLIF(trim(both from p.name), ''),
    NULLIF(trim(both from i.name), ''),
    NULLIF(trim(both from c.name), '')
  ),
  COALESCE(
    NULLIF(trim(both from p.set_name), ''),
    NULLIF(trim(both from c.set_name), '')
  ),
  COALESCE(
    NULLIF(trim(both from p.type), ''),
    NULLIF(trim(both from p.card_type), ''),
    NULLIF(trim(both from c.pokemon_type), ''),
    NULLIF(trim(both from c.card_type), '')
  ),
  COALESCE(
    NULLIF(trim(both from p.rarity), ''),
    NULLIF(trim(both from c.rarity), '')
  ),
  i.tags,
  i.id,
  COALESCE(
    NULLIF(trim(both from p.image_url), ''),
    NULLIF(trim(both from c.image_cdn_url_800), ''),
    NULLIF(trim(both from i.image_url), '')
  ),
  COALESCE(c.created_at, now()),
  now(),
  now()
FROM public.cards c
LEFT JOIN poka_pick p
  ON NULLIF(trim(both from p.set_code), '')
     = NULLIF(trim(both from c.set_code), '')
 AND NULLIF(trim(both from p.card_number), '')
     = NULLIF(trim(both from c.card_number), '')
LEFT JOIN items_pick i
  ON NULLIF(trim(both from i.set_code), '')
     = NULLIF(trim(both from c.set_code), '')
 AND NULLIF(trim(both from i.card_number), '')
     = NULLIF(trim(both from c.card_number), '')
WHERE TRUE
__LANGUAGE_FILTER__
  AND NOT EXISTS (
    SELECT 1 FROM public.card_projection cp WHERE cp.id = c.id
  )
