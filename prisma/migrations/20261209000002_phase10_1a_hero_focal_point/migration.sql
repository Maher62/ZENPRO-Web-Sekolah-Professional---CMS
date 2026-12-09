-- Phase 10.1A — Refined Wide-Angle Hero Carousel
-- Additive backward-compatible migration adding focal_point per hero slide.
-- Existing slides automatically inherit DEFAULT 'center'.

ALTER TABLE hero_slides
  ADD COLUMN IF NOT EXISTS focal_point VARCHAR(24) NOT NULL DEFAULT 'center';
