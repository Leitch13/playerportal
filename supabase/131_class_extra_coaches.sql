-- 131: more than one coach on a class (23 Academy, 18 Dec 2026).
-- coach_id stays the lead coach (every existing page and policy keeps working);
-- extra_coach_ids holds the other coaches on the class. They see the class on
-- their home screen like the lead coach does. Only admins and the lead coach can
-- edit the class, as before. Safe to run twice.
ALTER TABLE public.training_groups
  ADD COLUMN IF NOT EXISTS extra_coach_ids uuid[] NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS training_groups_extra_coach_ids_idx
  ON public.training_groups USING gin (extra_coach_ids);
