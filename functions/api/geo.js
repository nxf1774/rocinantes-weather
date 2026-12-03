/* Prompt-free approximate location from Cloudflare's edge.
   Available on Pages as /api/geo. No API key. */

function round4(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 10000) / 10000;
}

export function onRequestGet(context) {
  const cf = context.request.cf || {};
  const body = {
    latitude: round4(cf.latitude),
    longitude: round4(cf.longitude),
    city: cf.city || null,
    region: cf.region || null,
    regionCode: cf.regionCode || null,
    postalCode: cf.postalCode || null,
    country: cf.country || null,
  };
  return new Response(JSON.stringify(body), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
