import { defineMiddleware } from 'astro:middleware';

/**
 * Edge cache for the server-rendered pages that read from D1.
 *
 * Workers output is not cached by Cloudflare's CDN automatically, so every
 * visit (and every bot crawl) of a walk/city/country/hotels page used to run
 * D1 queries. Here successful responses are stored with the Cache API and
 * reused, so D1 is read roughly once per URL per TTL instead of once per hit.
 *
 * Bump CACHE_VERSION after a deploy that changes page content and must show
 * immediately; otherwise entries expire on their own.
 */
const CACHE_VERSION = 'v2';

const CACHEABLE_PATH =
  /^\/[a-z]{2}\/(?:walks\/[^/]+|cities\/[^/]+|countries\/[^/]+|hotels)$/;

const TTL_OK_SECONDS = 6 * 60 * 60; // 6 hours
const TTL_NOT_FOUND_SECONDS = 60 * 60; // 1 hour

export const onRequest = defineMiddleware(async (context, next) => {
  const { request } = context;

  const url = new URL(request.url);

  // www is served by the same Worker; send it to the canonical apex domain.
  if (url.hostname === 'www.oldtownswalks.com') {
    return Response.redirect(
      `https://oldtownswalks.com${url.pathname}${url.search}`,
      301
    );
  }

  if (request.method !== 'GET') {
    return next();
  }

  if (!CACHEABLE_PATH.test(url.pathname)) {
    return next();
  }

  const cache: Cache | undefined = (globalThis as any).caches?.default;

  if (!cache) {
    return next();
  }

  const cacheKey = new Request(
    `https://edge-cache.internal/${CACHE_VERSION}/${encodeURIComponent(url.pathname + url.search)}`
  );

  const cached = await cache.match(cacheKey);

  if (cached) {
    const hit = new Response(cached.body, cached);
    hit.headers.set('X-Edge-Cache', 'HIT');
    return hit;
  }

  const response = await next();

  const ttl =
    response.status === 200
      ? TTL_OK_SECONDS
      : response.status === 404
        ? TTL_NOT_FOUND_SECONDS
        : 0;

  if (ttl === 0 || response.headers.has('Set-Cookie')) {
    return response;
  }

  const output = new Response(response.body, response);
  output.headers.set(
    'Cache-Control',
    `public, max-age=300, s-maxage=${ttl}`
  );
  output.headers.set('X-Edge-Cache', 'MISS');

  const waitUntil = (context.locals as any).cfContext?.waitUntil?.bind(
    (context.locals as any).cfContext
  );
  const store = cache.put(cacheKey, output.clone());

  if (waitUntil) {
    waitUntil(store);
  } else {
    await store;
  }

  return output;
});
