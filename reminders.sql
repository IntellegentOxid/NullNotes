ALTER TABLE public.notes
  ADD COLUMN IF NOT EXISTS reminder_at timestamptz,
  ADD COLUMN IF NOT EXISTS reminder_fired_at timestamptz;
