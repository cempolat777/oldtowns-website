/**
 * Ordering of the homepage video feed, shared by the homepage (first batch)
 * and the lazily loaded chunk pages (the rest), so both always agree.
 *
 * The homepage used to render all ~8,000 cards (~18 MB of HTML). It now ships
 * only the first batch and loads the rest in chunks while the visitor scrolls,
 * searches or picks a category.
 */

export const HOME_FIRST_BATCH = 96;
export const HOME_CHUNK_SIZE = 400;

const POPULAR_CITIES_INITIAL = [
  'Tokyo', 'London', 'Paris', 'New York', 'Istanbul', 'Rome', 'Bangkok',
  'Barcelona', 'Amsterdam', 'Berlin', 'Vienna', 'Prague', 'Madrid',
  'Lisbon', 'Dubai', 'Singapore', 'Seoul', 'Kyoto', 'Osaka', 'Venice',
  'Florence'
];

// Deterministic (seeded) PRNG: the same seed always yields the same sequence.
function createSeededRandom(seed: number) {
  let s = seed >>> 0;
  return function () {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStringToSeed(str: string) {
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return hash;
}

function isDocumentary(video: any) {
  return String(video?.category || '').trim().toLowerCase() === 'documentaries';
}

function buildInitialMixedOrder(items: Array<any>, seededRandom: () => number) {
  const shuffle = (list: Array<any>) => {
    const result = [...list];
    for (let i = result.length - 1; i > 0; i -= 1) {
      const j = Math.floor(seededRandom() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  };

  const popular: Array<any> = [];
  const other: Array<any> = [];

  for (const video of items) {
    const city = String(video?.city || '').trim().toLowerCase();
    const isPopular = POPULAR_CITIES_INITIAL.some(
      (popularCity) => popularCity.toLowerCase() === city
    );
    (isPopular ? popular : other).push(video);
  }

  const popularPool = shuffle(popular);
  const otherPool = shuffle(other);
  const result: Array<any> = [];
  const recentCities: string[] = [];

  function takeBest(pool: Array<any>) {
    if (!pool.length) return null;
    let index = pool.findIndex((video) => {
      const city = String(video?.city || '').trim().toLowerCase();
      return !city || !recentCities.includes(city);
    });
    if (index < 0) index = 0;
    return pool.splice(index, 1)[0];
  }

  while (popularPool.length || otherPool.length) {
    const preferPopular =
      popularPool.length > 0 &&
      (otherPool.length === 0 || seededRandom() < 0.6);

    let video = preferPopular ? takeBest(popularPool) : takeBest(otherPool);

    if (!video) {
      video = takeBest(popularPool) || takeBest(otherPool);
    }

    if (!video) break;

    result.push(video);

    const city = String(video?.city || '').trim().toLowerCase();

    if (city) {
      recentCities.push(city);
      if (recentCities.length > 3) {
        recentCities.shift();
      }
    }
  }

  return result;
}

let memo: { source: Array<any>; feed: Array<any> } | null = null;

/** Full ordered feed: mixed non-documentaries first, documentaries last. */
export function getHomeFeed(videos: Array<any>): Array<any> {
  if (memo && memo.source === videos) {
    return memo.feed;
  }

  const seededRandom = createSeededRandom(
    hashStringToSeed(new Date().toISOString().slice(0, 10))
  );

  const mixed = buildInitialMixedOrder(
    videos.filter((video) => !isDocumentary(video)),
    seededRandom
  );

  const feed = [...mixed, ...videos.filter(isDocumentary)];

  memo = { source: videos, feed };

  return feed;
}

export function getHomeChunkCount(total: number) {
  return Math.max(0, Math.ceil((total - HOME_FIRST_BATCH) / HOME_CHUNK_SIZE));
}

/** chunk is 1-based; chunk 0 is the first batch rendered by the homepage. */
export function getHomeChunk(feed: Array<any>, chunk: number) {
  if (chunk <= 0) return feed.slice(0, HOME_FIRST_BATCH);

  const start = HOME_FIRST_BATCH + (chunk - 1) * HOME_CHUNK_SIZE;

  return feed.slice(start, start + HOME_CHUNK_SIZE);
}
