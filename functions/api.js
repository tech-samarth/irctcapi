
import { getFare, getRoute, getTrain } from '../lib/erail.js';

function json(data, status = 200, cacheSeconds = 0) {
  const headers = {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'cache-control': cacheSeconds > 0
      ? `public, max-age=0, s-maxage=${cacheSeconds}, stale-while-revalidate=${cacheSeconds * 2}`
      : 'no-store'
  };
  return new Response(JSON.stringify(data, null, 2), { status, headers });
}

function errorResponse(error) {
  const status = Number.isInteger(error?.status) ? error.status : 502;
  return json({ success: false, error: error?.message || 'Upstream request failed' }, status);
}

/**
 * Framework-neutral serverless handler.
 * Input: standard Web Request
 * Output: standard Web Response
 *
 * Can be adapted to Node serverless platforms, edge runtimes,
 * Cloudflare Workers, Deno Deploy, Netlify adapters, etc.
 */
export async function handler(request) {
  const url = new URL(request.url);
  if (request.method === 'OPTIONS') return json({}, 204);
  if (request.method !== 'GET') {
    return json({ success: false, error: 'Method not allowed' }, 405);
  }

  const parts = url.pathname.split('/').filter(Boolean);
  // Accept both /api/... and /...
  if (parts[0] === 'api') parts.shift();

  try {
    if (parts[0] === 'health') {
      return json({
        success: true,
        service: 'Indian Railway Static Data API',
        upstream: 'eRail.in',
        timestamp: new Date().toISOString()
      }, 200, 15);
    }

    if (parts[0] === 'train' && parts[1] && parts.length === 2) {
      return json(await getTrain(parts[1]), 200, 3600);
    }

    if (parts[0] === 'train' && parts[1] && parts[2] === 'route') {
      return json(
        await getRoute(parts[1], url.searchParams.get('from'), url.searchParams.get('to')),
        200,
        3600
      );
    }

    if (parts[0] === 'train' && parts[1] && parts[2] === 'fare') {
      return json(
        await getFare(parts[1], url.searchParams.get('from'), url.searchParams.get('to')),
        200,
        21600
      );
    }

    if (parts[0] === 'train-fare' && parts[1]) {
      return json(
        await getFare(parts[1], url.searchParams.get('from'), url.searchParams.get('to')),
        200,
        21600
      );
    }

    return json({
      success: false,
      error: 'Endpoint not found',
      endpoints: [
        'GET /api/health',
        'GET /api/train/:number',
        'GET /api/train/:number/route?from=HWH&to=NDLS',
        'GET /api/train/:number/fare?from=HWH&to=NDLS',
        'GET /api/train-fare/:number?from=HWH&to=NDLS'
      ]
    }, 404);
  } catch (error) {
    return errorResponse(error);
  }
}

export default handler;
