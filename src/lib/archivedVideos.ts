/**
 * Archived (inactive) videos live only in D1. Looking up an unknown city or
 * country slug used to read every archived row on every request, which burns
 * the daily D1 rows_read quota fast when bots probe made-up URLs.
 *
 * The archive is small and changes rarely, so it is read once per isolate and
 * reused for a while.
 */
const TTL_MS = 60 * 60 * 1000;

let cached: { loadedAt: number; videos: Promise<any[]> } | null = null;

export function getArchivedVideos(db: any): Promise<any[]> {
  const now = Date.now();

  if (cached && now - cached.loadedAt < TTL_MS) {
    return cached.videos;
  }

  const videos = (async () => {
    const result = (await db
      .prepare(`
        SELECT raw_json
        FROM videos
        WHERE active = 0
          AND raw_json IS NOT NULL
      `)
      .all()) as { results?: Array<{ raw_json: string | null }> };

    return (result.results || [])
      .map((row) => {
        if (!row.raw_json) return null;

        try {
          return JSON.parse(row.raw_json);
        } catch {
          return null;
        }
      })
      .filter((video) => video !== null);
  })();

  cached = { loadedAt: now, videos };

  // A failed load must not be remembered.
  videos.catch(() => {
    if (cached && cached.videos === videos) {
      cached = null;
    }
  });

  return videos;
}
