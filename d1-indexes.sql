-- Extra D1 indexes to cut rows_read. Safe to re-run (IF NOT EXISTS).
-- Checked against the production schema: the other indexes these queries
-- need (video_hotels by hotel/rank, hotel_sources, videos.active) already exist.
--   npx wrangler d1 execute oldtowns-db --remote --file=d1-indexes.sql

-- Hotels directory: EXISTS(...) filters on video_id + distance_meters
CREATE INDEX IF NOT EXISTS idx_video_hotels_distance
  ON video_hotels (video_id, active, verified, distance_meters);

-- Bounding-box search for hotels near a route (walk page fallback)
CREATE INDEX IF NOT EXISTS idx_hotels_active_lat_lon
  ON hotels (active, latitude, longitude);
