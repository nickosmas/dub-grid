-- 220: Saved shift, job and absence colors move onto the new presets
-- (owner, 2027-01-01).
--
-- Settings now offers 30 colors that are easy to tell apart, in place of 40 in
-- which several looked the same. Every saved color becomes its closest new one,
-- so old and new colors never sit side by side on a schedule.
--
-- Each organization is worked out on its own, and two colors it told apart
-- stay two colors: when one preset is the closest to both, the nearer one gets
-- it and the other takes its next closest. Shifts and jobs in use choose first,
-- then absences in use, then archived ones. Things that shared a color still
-- share one. An organization with more than 30 colors has to reuse some.
--
-- Closeness is the distance in OKLab, as colorDistance in
-- packages/design-tokens/src/pill-colors.ts measures it. The colors and their
-- text are PREDEFINED_COLORS in apps/web/src/lib/colors.ts
-- (colors.test.ts compares the two lists).
--
-- Left alone: scheduled jobs, which store a neutral color and draw their
-- shift's; schedule notes, which have colors of their own; and schedule areas,
-- whose color is never shown.
--
-- This is not an edit, so user triggers are off: no updated_at or updated_by
-- changes and nothing is broadcast. A second run changes nothing, since each
-- new color is its own closest.

CREATE OR REPLACE FUNCTION pg_temp.preset_hex(p_color TEXT)
RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN btrim(p_color) ~* '^#[0-9a-f]{6}$' THEN upper(btrim(p_color))
    WHEN btrim(p_color) ~* '^#[0-9a-f]{3}$'
      THEN upper(regexp_replace(btrim(p_color), '([0-9a-fA-F])', '\1\1', 'g'))
    -- The app draws anything else as Slate.
    ELSE '#E2E8F0'
  END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.linear_channel(p_hex TEXT, p_start INTEGER)
RETURNS DOUBLE PRECISION
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN c.v <= 0.04045 THEN c.v / 12.92 ELSE power((c.v + 0.055) / 1.055, 2.4) END
  FROM (
    SELECT ('x' || lpad(substr(p_hex, p_start, 2), 8, '0'))::BIT(32)::INTEGER / 255.0::DOUBLE PRECISION AS v
  ) c;
$$;

CREATE OR REPLACE FUNCTION pg_temp.oklab(p_hex TEXT)
RETURNS DOUBLE PRECISION[]
LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  ]
  FROM (
    SELECT
      cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) AS l,
      cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b) AS m,
      cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b) AS s
    FROM (
      SELECT
        pg_temp.linear_channel(p_hex, 2) AS r,
        pg_temp.linear_channel(p_hex, 4) AS g,
        pg_temp.linear_channel(p_hex, 6) AS b
    ) channels
  ) cone;
$$;

DROP TABLE IF EXISTS pg_temp.new_presets;
CREATE TEMP TABLE new_presets AS
SELECT preset.bg, preset.ink, pg_temp.oklab(preset.bg) AS lab
FROM (
  VALUES
    ('#E2E8F0', '#233143'),
    ('#C9CBCD', '#29333D'),
    ('#FFBEBF', '#660002'),
    ('#FFBD97', '#662500'),
    ('#F5D2B6', '#5A2F0C'),
    ('#FFDA90', '#664400'),
    ('#F9EE82', '#615905'),
    ('#CEEFA0', '#39570F'),
    ('#A0E19C', '#1B4E18'),
    ('#B7E7C2', '#1A4D25'),
    ('#8BE1CB', '#155142'),
    ('#9BEDF3', '#0B565B'),
    ('#8EDAFB', '#034663'),
    ('#B9DAFF', '#003066'),
    ('#DCDBFE', '#060363'),
    ('#ECCAFF', '#410066'),
    ('#FEB1EA', '#65014B'),
    ('#FECFE3', '#64022C'),
    ('#FFDFDE', '#660300'),
    ('#FFE2C9', '#662F00'),
    ('#FFF0D0', '#664500'),
    ('#F7F7C0', '#5B5B0B'),
    ('#E1EDCF', '#384A1C'),
    ('#CAFADF', '#095D2E'),
    ('#C2FEFF', '#006466'),
    ('#C9EFFF', '#004866'),
    ('#EFF4FF', '#002066'),
    ('#F3E2FF', '#3C0066'),
    ('#FFE9F4', '#660033'),
    ('#F4EFE6', '#47391F')
) AS preset(bg, ink);

DROP TABLE IF EXISTS pg_temp.saved_colors;
CREATE TEMP TABLE saved_colors AS
SELECT org_id, bg, min(turn) AS turn
FROM (
  SELECT org_id, pg_temp.preset_hex(color) AS bg,
    CASE WHEN archived_at IS NULL THEN 0 ELSE 2 END AS turn
  FROM public.shift_categories
  UNION ALL
  SELECT org_id, pg_temp.preset_hex(color),
    CASE WHEN archived_at IS NULL THEN 0 ELSE 2 END
  FROM public.jobs
  WHERE assignment_mode = 'shiftless'
  UNION ALL
  SELECT org_id, pg_temp.preset_hex(color), 0
  FROM public.job_shift_overrides
  WHERE color IS NOT NULL
  UNION ALL
  SELECT org_id, pg_temp.preset_hex(color),
    CASE WHEN archived_at IS NULL THEN 1 ELSE 2 END
  FROM public.absence_types
) saved
GROUP BY org_id, bg;

DROP TABLE IF EXISTS pg_temp.color_distances;
CREATE TEMP TABLE color_distances AS
WITH colors AS MATERIALIZED (
  SELECT bg, pg_temp.oklab(bg) AS lab
  FROM (SELECT DISTINCT bg FROM saved_colors) each_color
)
SELECT c.bg AS old_bg, p.bg AS new_bg,
  power(c.lab[1] - p.lab[1], 2) + power(c.lab[2] - p.lab[2], 2)
    + power(c.lab[3] - p.lab[3], 2) AS apart
FROM colors c
CROSS JOIN new_presets p;

DROP TABLE IF EXISTS pg_temp.color_moves;
CREATE TEMP TABLE color_moves (
  org_id UUID NOT NULL,
  old_bg TEXT NOT NULL,
  new_bg TEXT NOT NULL,
  PRIMARY KEY (org_id, old_bg)
);

DO $$
DECLARE
  v_pair RECORD;
BEGIN
  FOR v_pair IN
    SELECT s.org_id, d.old_bg, d.new_bg
    FROM saved_colors s
    JOIN color_distances d ON d.old_bg = s.bg
    ORDER BY s.org_id, s.turn, d.apart, d.old_bg, d.new_bg
  LOOP
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM color_moves m
      WHERE m.org_id = v_pair.org_id
        AND (m.old_bg = v_pair.old_bg OR m.new_bg = v_pair.new_bg)
    );
    INSERT INTO color_moves VALUES (v_pair.org_id, v_pair.old_bg, v_pair.new_bg);
  END LOOP;
END;
$$;

-- More than 30 colors: the ones left over share their closest.
INSERT INTO color_moves (org_id, old_bg, new_bg)
SELECT DISTINCT ON (s.org_id, s.bg) s.org_id, s.bg, d.new_bg
FROM saved_colors s
JOIN color_distances d ON d.old_bg = s.bg
ORDER BY s.org_id, s.bg, d.apart, d.new_bg
ON CONFLICT (org_id, old_bg) DO NOTHING;

ALTER TABLE public.shift_categories DISABLE TRIGGER USER;
ALTER TABLE public.jobs DISABLE TRIGGER USER;
ALTER TABLE public.job_shift_overrides DISABLE TRIGGER USER;
ALTER TABLE public.absence_types DISABLE TRIGGER USER;

UPDATE public.shift_categories s
SET color = m.new_bg
FROM color_moves m
WHERE m.org_id = s.org_id
  AND m.old_bg = pg_temp.preset_hex(s.color)
  AND s.color IS DISTINCT FROM m.new_bg;

UPDATE public.jobs j
SET color = m.new_bg, text_color = p.ink, border_color = 'transparent'
FROM color_moves m
JOIN new_presets p ON p.bg = m.new_bg
WHERE j.assignment_mode = 'shiftless'
  AND m.org_id = j.org_id
  AND m.old_bg = pg_temp.preset_hex(j.color)
  AND (j.color, j.text_color, j.border_color) IS DISTINCT FROM (m.new_bg, p.ink, 'transparent');

UPDATE public.job_shift_overrides o
SET color = m.new_bg
FROM color_moves m
WHERE o.color IS NOT NULL
  AND m.org_id = o.org_id
  AND m.old_bg = pg_temp.preset_hex(o.color)
  AND o.color IS DISTINCT FROM m.new_bg;

UPDATE public.absence_types a
SET color = m.new_bg, text_color = p.ink, border_color = 'transparent'
FROM color_moves m
JOIN new_presets p ON p.bg = m.new_bg
WHERE m.org_id = a.org_id
  AND m.old_bg = pg_temp.preset_hex(a.color)
  AND (a.color, a.text_color, a.border_color) IS DISTINCT FROM (m.new_bg, p.ink, 'transparent');

ALTER TABLE public.shift_categories ENABLE TRIGGER USER;
ALTER TABLE public.jobs ENABLE TRIGGER USER;
ALTER TABLE public.job_shift_overrides ENABLE TRIGGER USER;
ALTER TABLE public.absence_types ENABLE TRIGGER USER;

DROP TABLE color_moves;
DROP TABLE color_distances;
DROP TABLE saved_colors;
DROP TABLE new_presets;
