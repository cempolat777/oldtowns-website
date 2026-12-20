-- Optional D1 indexes to cut rows_read. Safe to re-run (IF NOT EXISTS).
-- Apply once, after `npx wrangler login`:
--   npx wrangler d1 execute oldtowns-db --remote --file=d1-indexes.sql

-- Per-video hotel lookups (walk pages, hotels directory EXISTS check)
CREATE INDEX IF NOT EXISTS idx_video_hotels_video
  ON video_hotels (video_id, active, verified, distance_meters);

-- Reverse lookup used by the "hotels near route" fallback
CREATE INDEX IF NOT EXISTS idx_video_hotels_hotel
  ON video_hotels (hotel_id, active, verified);

-- Bounding-box search for hotels near a route
CREATE INDEX IF NOT EXISTS idx_hotels_active_lat_lon
  ON hotels (active, latitude, longitude);

-- Hotel source join
CREATE INDEX IF NOT EXISTS idx_hotel_sources_hotel_active
  ON hotel_sources (hotel_id, active);

-- Archive lookups
CREATE INDEX IF NOT EXISTS idx_videos_active_id
  ON videos (active, id);
