-- Update MahaDBT 2.0 portal verification notice for January 1, 2027.
-- Fresh and renewal AY 2026-27 applications route to MahaDBT 2.0.
-- Legacy MahaDBT 1.0 stated 2025-26 submission deadline was December 31, 2026.

UPDATE public.government_portals
SET
  last_verified = '2027-01-01',
  description = 'Official Government of Maharashtra portal for fresh and renewal scholarship applications for Academic Year 2026-27 across multiple departments. As of January 1, 2027, legacy MahaDBT 1.0''s stated 2025-26 submission deadline was December 31, 2026 — verify any extensions directly on the official portal.'
WHERE portal_id = 'mahadbt-2';
