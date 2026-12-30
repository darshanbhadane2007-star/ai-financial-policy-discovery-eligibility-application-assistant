-- Add validated preferred UPI ID (VPA) for YouPI payments
ALTER TABLE public.user_preferences
  ADD COLUMN IF NOT EXISTS preferred_upi_vpa text NOT NULL DEFAULT '';

ALTER TABLE public.user_preferences
  DROP CONSTRAINT IF EXISTS user_preferences_upi_vpa_chk;

ALTER TABLE public.user_preferences
  ADD CONSTRAINT user_preferences_upi_vpa_chk
  CHECK (preferred_upi_vpa = '' OR preferred_upi_vpa ~ '^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$');
