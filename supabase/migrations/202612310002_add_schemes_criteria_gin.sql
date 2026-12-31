-- Add GIN index on criteria jsonb for fast state/criteria containment filtering
CREATE INDEX IF NOT EXISTS idx_schemes_criteria_gin
  ON public.schemes USING gin (criteria jsonb_path_ops);
