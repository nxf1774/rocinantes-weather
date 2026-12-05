/* Copyright (c) 2026 Neil Fluhr. All rights reserved. */
const HOUSES = {
  home: { id: "home", name: "Home", zip: "21122", lat: 39.1206, lon: -76.495 },
  beach: { id: "beach", name: "Away", zip: "94102", lat: 37.7793, lon: -122.4193 },
};
const TABS = ["now", "extended", "radar", "almanac"];
const CHROME = {
  slate: { light: "#f3f6fa", dark: "#151c25" },
  amber: { light: "#f7f1e8", dark: "#1b1814" },
  teal: { light: "#f2f7f8", dark: "#0c1a22" },
};

let houseId = "home";
let bundle = null;
let radarMap = null;
let radarMarker = null;
let radarBase = null;
let radarFrames = [];
let radarIndex = 10;
let radarTimer = null;
let radarValid = null;
let radarCache = "";
const RADAR_AGES = [50, 45, 40, 35, 30, 25, 20, 15, 10, 5, 0];

function storageGet(key) {
  try {
    return localStorage.getItem(key);
  } catch (error) {
    return null;
  }
}

function storageSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    /* private mode */
  }
}

const AWAY_KEY = "weather-away-fix";
const AWAY_MODE_KEY = "weather-away-mode";

function round4(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 10000) / 10000;
}

function readAwayFix() {
  try {
    const fix = JSON.parse(storageGet(AWAY_KEY) || "null");
    if (!fix || round4(fix.lat) == null || round4(fix.lon) == null) return null;
    return { ...fix, lat: round4(fix.lat), lon: round4(fix.lon) };
  } catch (error) {
    return null;
  }
}

function writeAwayFix(fix) {
  storageSet(
    AWAY_KEY,
    JSON.stringify({
      lat: round4(fix.lat),
      lon: round4(fix.lon),
      name: fix.name || "",
      zip: fix.zip || "",
      source: fix.source || "",
      savedAt: Date.now(),
    })
  );
}

function readAwayMode() {
  const stored = storageGet(AWAY_MODE_KEY);
  if (stored === "manual" || stored === "auto") return stored;
  const fix = readAwayFix();
  const inferred = fix && (fix.source === "manual" || fix.source === "zip" || fix.source === "search") ? "manual" : "auto";
  storageSet(AWAY_MODE_KEY, inferred);
  return inferred;
}

function writeAwayMode(mode) {
  storageSet(AWAY_MODE_KEY, mode === "manual" ? "manual" : "auto");
}

function syncPin() {
  const pin = document.getElementById("loc-pin");
  if (pin) pin.hidden = !(houseId === "beach" && readAwayMode() === "manual");
}

function paintPlace(title) {
  const place = document.getElementById("place");
  if (place && title != null) place.textContent = title;
  syncPin();
}

function house() {
  if (houseId !== "beach") {
    return { ...HOUSES.home, id: "home", slot: "Home", lat: round4(HOUSES.home.lat), lon: round4(HOUSES.home.lon) };
  }
  const fix = readAwayFix();
  if (!fix) return { id: "beach", slot: "Away", name: "", zip: "", lat: null, lon: null };
  return { id: "beach", slot: "Away", name: fix.name || "", zip: fix.zip || "", lat: fix.lat, lon: fix.lon };
}

async function placeTitle() {
  if (houseId !== "beach") return "Pasadena, MD";
  const here = house();
  if (/,\s*[A-Z]{2}$/.test(here.name || "")) return here.name;
  if (here.zip && here.zip.length === 5) {
    try {
      const found = await geocodeZip(here.zip);
      if (found?.name) return found.name;
    } catch (error) {
      /* fall through */
    }
  }
  return here.name || "Nearby town";
}

function setUpdated(date = new Date()) {
  const stamp = date.toLocaleString("en-US", { timeZone: zone(), hour: "numeric", minute: "2-digit" });
  const loc = document.getElementById("loc-updated");
  const foot = document.getElementById("updated");
  if (loc) loc.textContent = stamp;
  if (foot) foot.textContent = `Updated ${stamp}`;
}

function readLocations() {
  try {
    return JSON.parse(storageGet("weather-locations") || "{}") || {};
  } catch (error) {
    return {};
  }
}

function zoneForLon(lon) {
  if (lon <= -162.5) return "Pacific/Honolulu";
  if (lon <= -129) return "America/Anchorage";
  if (lon <= -115) return "America/Los_Angeles";
  if (lon <= -102) return "America/Denver";
  if (lon <= -87) return "America/Chicago";
  return "America/New_York";
}

function zone() {
  return zoneForLon(Number(house().lon));
}

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, { cache: "no-store", ...options });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

function weatherFromCode(code, isDay) {
  if (code === 0) return isDay ? "Sunny" : "Clear";
  if (code === 1) return isDay ? "Mostly Sunny" : "Mostly Clear";
  if (code === 2) return "Partly Cloudy";
  if (code === 3) return "Mostly Cloudy";
  if (code === 45 || code === 48) return "Foggy";
  if ([51, 53, 55, 56, 57].includes(code)) return "Drizzle";
  if ([61, 63, 65, 80, 81, 82].includes(code)) return "Rain";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "Snow";
  if ([95, 96, 99].includes(code)) return "Thunderstorms";
  return "Cloudy";
}

function iconFor(label) {
  const name = String(label || "").toLowerCase();
  const rain = /rain|drizzle|thunder|snow/.test(name);
  const clear = /sun|clear/.test(name);
  if (rain) {
    return `<svg viewBox="0 0 64 52" fill="none"><path d="M16 28c0-6 5-10 11-10 4.6 0 8 2.4 9.5 6 1-.3 2-.5 3-.5 5 0 8.5 3.4 8.5 8S44 40 39 40H19.5C14 40 11 36 11 31.5c0-4 2.8-7.4 5-8.4" stroke="currentColor" stroke-width="2"/><path d="M24 44l-2 6M32 44l-2 6M40 44l-2 6" stroke="var(--blue)" stroke-width="2" stroke-linecap="round"/></svg>`;
  }
  if (clear) {
    return `<svg viewBox="0 0 64 52" fill="none"><circle cx="32" cy="26" r="10" stroke="var(--orange)" stroke-width="2"/><path d="M32 8v5M32 39v5M14 26h5M45 26h5M19 13l3.5 3.5M41.5 35.5 45 39M45 13l-3.5 3.5M22.5 35.5 19 39" stroke="var(--orange)" stroke-width="2" stroke-linecap="round"/></svg>`;
  }
  return `<svg viewBox="0 0 64 52" fill="none"><path d="M16 30c0-7 5.4-11.5 12-11.5 5 0 8.8 2.6 10.6 6.6 1-.3 2.1-.5 3.2-.5 5.4 0 9.2 3.6 9.2 8.6S47 42 41.6 42H20.4C14.4 42 11 38 11 33.2c0-4.4 3-8 5-9.2" stroke="currentColor" stroke-width="2"/></svg>`;
}

function compass(deg) {
  if (deg == null) return "—";
  const dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  return dirs[Math.round(deg / 22.5) % 16];
}

function clock(date) {
  return date.toLocaleString("en-US", { timeZone: zone(), hour: "numeric", minute: "2-digit" });
}

function weekday(date) {
  return date.toLocaleString("en-US", { timeZone: zone(), weekday: "long" });
}

function hourInZone(date) {
  const raw = new Intl.DateTimeFormat("en-US", { timeZone: zone(), hour: "numeric", hourCycle: "h23" })
    .formatToParts(date)
    .find((part) => part.type === "hour")?.value;
  return Number(raw);
}

function sunTimes(lat, lon, date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone(),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type) => Number(parts.find((part) => part.type === type)?.value);
  const year = get("year");
  const month = get("month");
  const day = get("day");
  const doy = Math.floor((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 0)) / 86400000);
  const gamma = ((2 * Math.PI) / 365) * (doy - 1);
  const eqtime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);
  const latr = (lat * Math.PI) / 180;
  const cosHa =
    Math.cos((90.833 * Math.PI) / 180) / (Math.cos(latr) * Math.cos(decl)) - Math.tan(latr) * Math.tan(decl);
  if (cosHa < -1 || cosHa > 1) return { sunrise: null, sunset: null };
  const ha = (Math.acos(Math.min(1, Math.max(-1, cosHa))) * 180) / Math.PI;
  const utc0 = Date.UTC(year, month - 1, day);
  return {
    sunrise: new Date(utc0 + (720 - 4 * (lon + ha) - eqtime) * 60000),
    sunset: new Date(utc0 + (720 - 4 * (lon - ha) - eqtime) * 60000),
  };
}

function moonPhase(date = new Date()) {
  const synodic = 29.530588853;
  const known = Date.UTC(2000, 0, 6, 18, 14);
  const age = ((((date.getTime() - known) / 86400000) % synodic) + synodic) % synodic;
  const cycle = age / synodic;
  const names = [
    [0.03, "New Moon"],
    [0.22, "Waxing Crescent"],
    [0.28, "First Quarter"],
    [0.47, "Waxing Gibbous"],
    [0.53, "Full Moon"],
    [0.72, "Waning Gibbous"],
    [0.78, "Last Quarter"],
    [1, "Waning Crescent"],
  ];
  const name = (cycle < 0.03 ? "New Moon" : names.find(([end]) => cycle < end)?.[1]) || "Waning Crescent";
  return { name, lit: Math.round(((1 - Math.cos(2 * Math.PI * cycle)) / 2) * 100) };
}

function dayLength(sunrise, sunset) {
  if (!sunrise || !sunset) return "—";
  const mins = Math.round((sunset - sunrise) / 60000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

async function geocodeZip(zip) {
  const data = await fetchJson(`https://api.zippopotam.us/us/${zip}`);
  const place = data.places?.[0];
  if (!place) throw new Error("not-found");
  return {
    zip,
    name: `${place["place name"]}, ${place["state abbreviation"]}`,
    lat: round4(place.latitude),
    lon: round4(place.longitude),
    source: "zip",
  };
}

async function nameFromCoords(lat, lon) {
  const data = await fetchJson(`https://api.weather.gov/points/${lat},${lon}`, {
    headers: { Accept: "application/geo+json" },
  });
  const rel = data.properties?.relativeLocation?.properties || {};
  const city = rel.city;
  const state = rel.state;
  return {
    lat,
    lon,
    name: city && state ? `${city}, ${state}` : "Current location",
    zip: "",
    source: "gps",
  };
}

function showLocError(message) {
  const node = document.getElementById("loc-error");
  if (!node) return;
  node.textContent = message || "";
  node.hidden = !message;
}

function gpsMessage(error) {
  const code = error?.code;
  if (code === 1 && navigator.brave) {
    return "Location is off for this site in Brave: tap the lion icon → Site settings.";
  }
  if (code === 1) {
    return "Location is off for this site in Safari. Use the aA menu → Website Settings → Location.";
  }
  if (code === 2) return "The phone couldn’t get a position. Try again near a window, or search for a ZIP or town.";
  if (code === 3) return "Location timed out. Try again, or search for a ZIP or town.";
  if (error?.message === "unsupported") return "This browser can’t share location. Search for a ZIP or town.";
  if (error?.message === "us-only") return "That spot is outside the US. Search for a US ZIP or town.";
  if (error?.message === "not-found") return "Couldn’t find that ZIP or town.";
  if (error?.message === "ip-miss") return "Couldn’t estimate a nearby town from this network. Enter a ZIP or town.";
  return "Couldn’t use that location. Search for a ZIP or town.";
}

function getDevicePosition(highAccuracy) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(Object.assign(new Error("unsupported"), { code: 0 }));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: highAccuracy,
      timeout: highAccuracy ? 15000 : 12000,
      maximumAge: 10 * 60 * 1000,
    });
  });
}

async function loadIpLocation() {
  const data = await fetchJson("/api/geo");
  const lat = round4(data.latitude);
  const lon = round4(data.longitude);
  if (lat == null || lon == null) throw Object.assign(new Error("ip-miss"), { code: 0 });
  const region = String(data.regionCode || "");
  const city = data.city || "";
  let name = city && region.length === 2 ? `${city}, ${region}` : city;
  let zip = String(data.postalCode || "").replace(/\D/g, "").slice(0, 5);
  if (!/,\s*[A-Z]{2}$/.test(name) && zip.length === 5) {
    try {
      const fromZip = await geocodeZip(zip);
      name = fromZip.name;
      return { ...fromZip, lat, lon, source: "ip" };
    } catch (error) {
      /* keep the city from the edge */
    }
  }
  return { lat, lon, name: name || "Nearby town", zip, source: "ip" };
}

async function searchPlace(query) {
  const q = String(query || "").trim();
  if (/^\d{5}$/.test(q)) return geocodeZip(q);
  if (q.length < 2) throw Object.assign(new Error("not-found"), { code: 0 });
  const rows = await fetchJson(
    `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=us&limit=1&q=${encodeURIComponent(q)}`,
    { headers: { Accept: "application/json" } }
  );
  const hit = Array.isArray(rows) ? rows[0] : null;
  if (!hit) throw Object.assign(new Error("not-found"), { code: 0 });
  const lat = round4(hit.lat);
  const lon = round4(hit.lon);
  const named = await nameFromCoords(lat, lon);
  return { ...named, source: "search" };
}

function applyAway(fix) {
  writeAwayFix(fix);
  houseId = "beach";
  storageSet("weather-house", "beach");
  syncHouses();
  showAwayTools(true);
  if (fix?.name) paintPlace(fix.name);
  else syncPin();
}

function showAwayTools(show) {
  const form = document.getElementById("place-search");
  if (form) form.hidden = !show;
}

async function usePreciseLocation() {
  showLocError("");
  writeAwayMode("auto");
  houseId = "beach";
  storageSet("weather-house", "beach");
  syncHouses();
  showAwayTools(true);
  syncPin();
  const button = document.getElementById("precise-btn");
  if (button) button.classList.add("is-busy");
  try {
    const coarse = await getDevicePosition(false);
    let lat = round4(coarse.coords.latitude);
    let lon = round4(coarse.coords.longitude);
    try {
      const fine = await getDevicePosition(true);
      lat = round4(fine.coords.latitude);
      lon = round4(fine.coords.longitude);
    } catch (error) {
      /* the coarse fix is enough */
    }
    if (readAwayMode() === "manual") return;
    const named = await nameFromCoords(lat, lon);
    if (readAwayMode() === "manual") return;
    applyAway({ ...named, source: "gps" });
    await refresh();
  } catch (error) {
    if (readAwayMode() === "manual") return;
    try {
      const ip = await loadIpLocation();
      if (readAwayMode() === "manual") return;
      applyAway(ip);
      await refresh();
    } catch (ipError) {
      showLocError(gpsMessage(error));
    }
  } finally {
    if (button) button.classList.remove("is-busy");
  }
}

async function useIpLocation() {
  houseId = "beach";
  storageSet("weather-house", "beach");
  syncHouses();
  showAwayTools(true);
  showLocError("");
  if (readAwayMode() === "manual") {
    const locked = readAwayFix();
    if (locked) {
      applyAway(locked);
      await refresh();
      return;
    }
    writeAwayMode("auto");
  }
  const cached = readAwayFix();
  if (cached && cached.source !== "manual" && cached.source !== "zip" && cached.source !== "search") {
    applyAway(cached);
    await refresh();
  } else if (!cached) {
    paintPlace("Finding nearby town…");
  }
  try {
    const ip = await loadIpLocation();
    if (readAwayMode() === "manual") return;
    applyAway(ip);
    await refresh();
  } catch (error) {
    if (readAwayMode() === "manual") return;
    if (!readAwayFix()) {
      showLocError("Couldn’t estimate a nearby town from this network. Enter a ZIP or town.");
      const place = document.getElementById("place");
      if (place && place.textContent === "Finding nearby town…") paintPlace("Away");
      const plain = document.getElementById("plain");
      if (plain) plain.textContent = "Set a ZIP or town to load Away weather.";
    }
  }
}

async function loadMeteo() {
  const here = house();
  if (here.lat == null || here.lon == null) return null;
  const day = new Date();
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone(), day: "numeric" }).format(day);
  const past = String(Math.max(0, Math.min(30, Number(parts) - 1)));
  const params = new URLSearchParams({
    latitude: String(here.lat),
    longitude: String(here.lon),
    current: [
      "temperature_2m",
      "relative_humidity_2m",
      "apparent_temperature",
      "precipitation",
      "weather_code",
      "cloud_cover",
      "pressure_msl",
      "wind_speed_10m",
      "wind_direction_10m",
      "wind_gusts_10m",
      "dew_point_2m",
      "visibility",
      "is_day",
    ].join(","),
    hourly: "temperature_2m,precipitation_probability,weather_code,uv_index,is_day",
    daily: "temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,weather_code,uv_index_max",
    temperature_unit: "fahrenheit",
    wind_speed_unit: "mph",
    precipitation_unit: "inch",
    timezone: zone(),
    past_days: past,
    forecast_days: "10",
  });
  return fetchJson(`https://api.open-meteo.com/v1/forecast?${params}`);
}

async function loadAlerts() {
  const here = house();
  if (here.lat == null || here.lon == null) return null;
  return fetchJson(`https://api.weather.gov/alerts/active?point=${here.lat},${here.lon}`, {
    headers: { Accept: "application/geo+json" },
  });
}

function plainSentence(meteo) {
  const hours = meteo?.hourly;
  if (!hours?.time) return "Forecast details are still loading.";
  const now = Date.now();
  let next = null;
  let rainy = 0;
  hours.time.forEach((stamp, i) => {
    const when = new Date(stamp).getTime();
    if (when < now - 30 * 60000 || when > now + 24 * 3600000) return;
    const pop = num(hours.precipitation_probability?.[i]) || 0;
    if (pop >= 30) {
      rainy += 1;
      if (!next || pop > next.pop) next = { pop, when: new Date(stamp) };
    }
  });
  if (!next) return "No rain in the next 24 hours.";
  const day = weekday(next.when);
  const todayName = weekday(new Date());
  const when = day === todayName ? "later today" : day;
  return rainy > 6
    ? `Rain is likely ${when}, about a ${next.pop}% chance.`
    : `No rain for a stretch. Next rain: ${when}, ${next.pop}% chance.`;
}

function tile(label, value, note) {
  return `<article class="tile"><span>${label}</span><strong>${value}</strong><small>${note}</small></article>`;
}

function hpaToIn(hpa) {
  return hpa == null ? null : hpa * 0.02953;
}

function renderNow(meteo) {
  const current = meteo?.current || {};
  const code = num(current.weather_code);
  const isDay = current.is_day !== 0;
  const label = weatherFromCode(code, isDay);
  const temp = num(current.temperature_2m);
  const feels = num(current.apparent_temperature);
  const todayIndex = (meteo?.daily?.time || []).findIndex((day) => day === new Date().toLocaleDateString("en-CA", { timeZone: zone() }));
  const idx = todayIndex >= 0 ? todayIndex : 0;
  const high = num(meteo?.daily?.temperature_2m_max?.[idx]);
  const low = num(meteo?.daily?.temperature_2m_min?.[idx]);
  const wind = num(current.wind_speed_10m);
  const dir = compass(num(current.wind_direction_10m));
  const condition = label.charAt(0).toUpperCase() + label.slice(1).toLowerCase();
  document.getElementById("now-icon").innerHTML = iconFor(label);
  document.getElementById("now-temp").textContent = temp == null ? "--°" : `${Math.round(temp)}°`;
  document.getElementById("now-cond").textContent = condition;
  const feelsText = `Feels like ${feels == null ? "--" : Math.round(feels)}°`;
  const windText = wind == null ? "Wind —" : `Wind ${Math.round(wind)}\u00a0mph\u00a0${dir}`;
  document.getElementById("now-feels").innerHTML = `<span>${feelsText}</span> · <span>${windText}</span>`;
  document.getElementById("now-range").textContent = `High ${high == null ? "--" : Math.round(high)}° · Low ${low == null ? "--" : Math.round(low)}°`;
  document.getElementById("plain").textContent = plainSentence(meteo);
  const gust = num(current.wind_gusts_10m);
  const humidity = num(current.relative_humidity_2m);
  const dew = num(current.dew_point_2m);
  const sun = sunTimes(house().lat, house().lon, new Date());
  const uv = num(meteo?.daily?.uv_index_max?.[idx]);
  const pressure = hpaToIn(num(current.pressure_msl));
  const vis = num(current.visibility);
  const clouds = num(current.cloud_cover);
  const precip = num(meteo?.daily?.precipitation_sum?.[idx]);
  const uvNote = uv == null ? "—" : uv < 3 ? "Low" : uv < 6 ? "Moderate" : uv < 8 ? "High" : "Very high";
  document.getElementById("tiles").innerHTML = [
    tile("Wind", wind == null ? "—" : `${dir} ${Math.round(wind)}`, gust == null ? "Gusts —" : `Gusts ${Math.round(gust)} mph`),
    tile("Humidity", humidity == null ? "—" : `${Math.round(humidity)}%`, dew == null ? "Dew point —" : `Dew point ${Math.round(dew)}°`),
    tile("Sun", sun.sunrise ? clock(sun.sunrise) : "—", sun.sunset ? `Sets ${clock(sun.sunset)}` : "Sunset —"),
    tile("UV", uv == null ? "—" : String(Math.round(uv)), uvNote),
    tile("Pressure", pressure == null ? "—" : `${pressure.toFixed(2)}"`, "Sea level"),
    tile("Visibility", vis == null ? "—" : `${Math.round(vis / 1609.344)} mi`, clouds == null ? "Clouds —" : `${Math.round(clouds)}% cloud cover`),
    tile("Clouds", clouds == null ? "—" : `${Math.round(clouds)}%`, label),
    tile("Precip", precip == null ? "—" : `${precip.toFixed(2)}"`, "Today’s total"),
  ].join("");
}

function renderAlerts(payload) {
  const features = (payload?.features || [])
    .map((feature) => feature.properties || {})
    .filter((props) => {
      const name = String(props.event || "").toLowerCase();
      if (props.status && props.status !== "Actual") return false;
      return name.includes("warning") || name.includes("watch") || name.includes("advisory");
    });
  const banner = document.getElementById("alert-banner");
  const list = document.getElementById("alert-list");
  if (!features.length) {
    delete document.documentElement.dataset.alert;
    banner.hidden = true;
    list.hidden = true;
    return;
  }
  const top = features[0];
  const level = String(top.event || "").toLowerCase().includes("warning") ? "warning" : "watch";
  document.documentElement.dataset.alert = level;
  const until = top.ends || top.expires;
  const untilText = until
    ? new Date(until).toLocaleString("en-US", { timeZone: zone(), hour: "numeric", minute: "2-digit" })
    : "";
  const area = String(top.areaDesc || "").split(";")[0].trim();
  const extra = features.length > 1 ? ` · +${features.length - 1} more` : "";
  document.getElementById("alert-title").textContent = top.event || "Weather alert";
  document.getElementById("alert-meta").textContent =
    [untilText ? `Until ${untilText}` : "", area].filter(Boolean).join(" · ") + extra;
  list.replaceChildren(
    ...features.map((props) => {
      const item = document.createElement("details");
      item.className = "alert-item";
      item.dataset.severity = String(props.severity || "moderate").toLowerCase();
      const summary = document.createElement("summary");
      summary.textContent = props.event || "Alert";
      const body = document.createElement("div");
      body.className = "alert-item-body";
      const text = document.createElement("p");
      text.className = "alert-desc";
      text.textContent = [props.headline, props.description].filter(Boolean).join("\n\n");
      body.append(text);
      item.append(summary, body);
      return item;
    })
  );
  banner.hidden = false;
}


function precipAmount(inches) {
  if (inches == null || inches < 0.05) return "";
  if (inches < 0.1) return "<0.1 in";
  const rounded = Math.round(inches * 10) / 10;
  if (rounded >= 10 || Math.abs(rounded - Math.round(rounded)) < 0.001) return `${Math.round(rounded)} in`;
  return `${rounded.toFixed(1)} in`;
}

function dayIcon(code) {
  const sun = `<circle cx="12" cy="12" r="3.7" fill="#f5b301"/><g stroke="#f5b301" stroke-width="1.7" stroke-linecap="round"><path d="M12 2.6v2.1M12 19.3v2.1M2.6 12h2.1M19.3 12h2.1M5.1 5.1l1.5 1.5M17.4 17.4l1.5 1.5M18.9 5.1 17.4 6.6M6.6 17.4 5.1 18.9"/></g>`;
  const cloud = `<path fill="#b0b8c2" d="M8 16.6h8.1a3.1 3.1 0 0 0 .3-6.2 4 4 0 0 0-7.6-1.1 2.8 2.8 0 0 0-.8 7.3z"/>`;
  const drops = `<g stroke="#3b82f6" stroke-width="1.5" stroke-linecap="round"><path d="M9.2 17.2 8.3 19.4M12.4 17.2 11.5 19.4M15.6 17.2 14.7 19.4"/></g>`;
  const flakes = `<g fill="#7eb6e8"><circle cx="9" cy="18.2" r="1.05"/><circle cx="12.4" cy="19.3" r="1.05"/><circle cx="15.6" cy="18" r="1.05"/></g>`;
  const bolt = `<path fill="#f5b301" d="m13.4 14.4 2.3.1-2.6 3.6h1.8L12.6 22l2.6-4.2h-1.9l.1-3.4z"/>`;
  const wrap = (body) => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  const c = Number(code);
  if (c === 0) return wrap(sun);
  if (c === 1 || c === 2) {
    return wrap(
      `<circle cx="15.2" cy="7.6" r="2.5" fill="#f5b301"/><g stroke="#f5b301" stroke-width="1.35" stroke-linecap="round"><path d="M15.2 3.2v1.3M15.2 10.6v1.3M11.4 7.6h1.3M17.6 7.6h1.3M12.6 5l.9.9M17 9.4l.9.9M17.8 5l-.9.9M13.5 9.4l-.9.9"/></g><path fill="#b0b8c2" d="M6.2 17.6h8.4a2.9 2.9 0 0 0 .2-5.8 3.6 3.6 0 0 0-7-1.1 2.6 2.6 0 0 0-1.6 6.9z"/>`
    );
  }
  if ([71, 73, 75, 77, 85, 86].includes(c)) return wrap(cloud + flakes);
  if ([95, 96, 99].includes(c)) return wrap(cloud + bolt);
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(c)) return wrap(cloud + drops);
  if (c === 45 || c === 48) {
    return wrap(
      `${cloud}<g stroke="#b0b8c2" stroke-width="1.4" stroke-linecap="round"><path d="M7.5 18.6h6.2M9.2 20.6h5"/></g>`
    );
  }
  return wrap(cloud);
}

function renderRanges(meteo) {
  const daily = meteo?.daily;
  const host = document.getElementById("ranges");
  if (!daily?.time) {
    host.innerHTML = "";
    return;
  }
  const today = new Date().toLocaleDateString("en-CA", { timeZone: zone() });
  const rows = daily.time
    .map((day, i) => ({
      day,
      code: num(daily.weather_code?.[i]),
      lo: num(daily.temperature_2m_min?.[i]),
      hi: num(daily.temperature_2m_max?.[i]),
      pop: num(daily.precipitation_probability_max?.[i]),
      inches: num(daily.precipitation_sum?.[i]),
    }))
    .filter((row) => row.day >= today && row.lo != null && row.hi != null)
    .slice(0, 10);
  if (!rows.length) return;
  const min = Math.min(...rows.map((row) => row.lo)) - 2;
  const max = Math.max(...rows.map((row) => row.hi)) + 2;
  const span = Math.max(1, max - min);
  host.innerHTML = rows
    .map((row) => {
      let left = ((row.lo - min) / span) * 100;
      let width = ((row.hi - row.lo) / span) * 100;
      if (width < 8) {
        left = Math.max(0, left - (8 - width) / 2);
        width = 8;
        if (left + width > 100) left = 100 - width;
      }
      const right = Math.max(0, 100 - left - width);
      const label =
        row.day === today
          ? "Today"
          : new Date(`${row.day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
      const wet = row.pop != null && row.pop >= 30;
      const pop = row.pop == null ? "" : `${Math.round(row.pop)}%`;
      const amount = precipAmount(row.inches);
      const condition = weatherFromCode(row.code, true);
      return `<div class="range-row" role="listitem" aria-label="${label}, ${condition}, ${pop || "no precip chance"}${amount ? `, ${amount}` : ""}, low ${Math.round(row.lo)}°, high ${Math.round(row.hi)}°">
        <span class="range-day">${label}</span>
        <span class="range-ico">${dayIcon(row.code)}</span>
        <span class="range-pop${wet ? " is-wet" : ""}"><b>${pop}</b>${amount ? `<small>${escapeHtml(amount)}</small>` : ""}</span>
        <span class="range-lo">${Math.round(row.lo)}°</span>
        <span class="range-track"><span class="range-fill" style="clip-path:inset(0 ${right.toFixed(1)}% 0 ${left.toFixed(1)}%)"></span></span>
        <span class="range-hi">${Math.round(row.hi)}°</span>
      </div>`;
    })
    .join("");
}

function monthPrecip(meteo) {
  const daily = meteo?.daily;
  if (!daily?.time) return null;
  const today = localYmd();
  const month = today.slice(0, 7);
  let seen = false;
  const total = daily.time.reduce((sum, day, i) => {
    if (!day.startsWith(month) || day > today) return sum;
    const inches = num(daily.precipitation_sum?.[i]);
    if (inches == null) return sum;
    seen = true;
    return sum + inches;
  }, 0);
  return seen ? total : null;
}

function localYmd(date = new Date()) {
  return date.toLocaleDateString("en-CA", { timeZone: zone() });
}

function zoneOffsetMinutes(date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone(),
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (type) => Number(parts.find((part) => part.type === type)?.value);
  const asUTC = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  return Math.round((asUTC - date.getTime()) / 60000);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[ch]));
}

function skyLine(label, value) {
  if (value == null || value === "") return "";
  return `<div class="sky-line"><span>${label}</span><b>${value}</b></div>`;
}

function recordLine(label, value) {
  if (value == null || value === "") return "";
  return `<div class="record-line"><span>${label}</span><b>${value}</b></div>`;
}

function formatUsnoTime(value) {
  if (!value || !/^\d{1,2}:\d{2}$/.test(value)) return null;
  const [hourText, minute] = value.split(":");
  const hour = Number(hourText);
  const suffix = hour >= 12 ? "PM" : "AM";
  return `${hour % 12 || 12}:${minute} ${suffix}`;
}

function climateNumber(value) {
  const text = String(value ?? "").trim();
  if (!/^-?\d+(\.\d+)?$/.test(text)) return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n <= -90 || n >= 140) return null;
  return Math.round(n);
}

async function loadMoon(lat, lon) {
  const ymd = localYmd();
  const [year, month, day] = ymd.split("-").map(Number);
  const noonGuess = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const tz = Math.round((zoneOffsetMinutes(noonGuess) / 60) * 2) / 2;
  const data = await fetchJson(
    `https://aa.usno.navy.mil/api/rstt/oneday?date=${ymd}&coords=${lat},${lon}&tz=${tz}`
  );
  const moon = data?.properties?.data;
  if (!moon?.curphase) throw new Error("moon");
  const when = (phen) => moon.moondata?.find((row) => row.phen === phen)?.time;
  const lit = String(moon.fracillum || "").replace("%", "").trim();
  return {
    name: moon.curphase,
    lit: lit || null,
    rise: formatUsnoTime(when("Rise")),
    set: formatUsnoTime(when("Set")),
  };
}

async function nearestClimateStation(lat, lon) {
  const pad = 0.8;
  const bbox = [lon - pad, lat - pad, lon + pad, lat + pad].map((n) => n.toFixed(3)).join(",");
  const meta = await fetchJson("https://data.rcc-acis.org/StnMeta", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      bbox,
      meta: "name,sids,ll",
      elems: ["maxt", "mint"],
      sdate: "2015-01-01",
      edate: "2015-12-31",
    }),
  });
  const stations = (meta.meta || [])
    .map((station) => {
      const sids = station.sids || [];
      const sid =
        sids.find((item) => /^USW\d+ 6$/.test(item)) ||
        sids.find((item) => /^USC\d+ 6$/.test(item)) ||
        sids.find((item) => item.endsWith(" 6"));
      if (!sid || !Array.isArray(station.ll)) return null;
      const dLat = (station.ll[1] - lat) * 111;
      const dLon = (station.ll[0] - lon) * 111 * Math.cos((lat * Math.PI) / 180);
      return { sid, name: station.name || "", km: Math.hypot(dLat, dLon), firstOrder: sid.startsWith("USW") };
    })
    .filter(Boolean)
    .sort((a, b) => a.km - b.km);
  return stations.find((station) => station.firstOrder && station.km <= 80) || stations[0] || null;
}

async function loadClimate(lat, lon) {
  const station = await nearestClimateStation(lat, lon);
  if (!station) return null;
  const ymd = localYmd();
  const monthDay = ymd.slice(5);
  const year = Number(ymd.slice(0, 4));
  const [normals, records] = await Promise.all([
    fetchJson("https://data.rcc-acis.org/StnData", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sid: station.sid,
        sdate: ymd,
        edate: ymd,
        elems: [
          { name: "maxt", normal: "1", units: "degreeF", prec: 0 },
          { name: "mint", normal: "1", units: "degreeF", prec: 0 },
        ],
      }),
    }),
    fetchJson("https://data.rcc-acis.org/StnData", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sid: station.sid,
        sdate: `${year - 70}-${monthDay}`,
        edate: `${year - 1}-${monthDay}`,
        elems: [
          {
            name: "maxt",
            interval: [1, 0, 0],
            duration: 1,
            smry: { reduce: "max", add: "date" },
            smry_only: 1,
            units: "degreeF",
            prec: 0,
          },
          {
            name: "mint",
            interval: [1, 0, 0],
            duration: 1,
            smry: { reduce: "min", add: "date" },
            smry_only: 1,
            units: "degreeF",
            prec: 0,
          },
        ],
      }),
    }),
  ]);
  const row = normals?.data?.[0] || [];
  const summary = records?.smry || [];
  return {
    name: normals?.meta?.name || station.name,
    normalHigh: climateNumber(row[1]),
    normalLow: climateNumber(row[2]),
    recordHigh: climateNumber(summary[0]?.[0]),
    recordLow: climateNumber(summary[1]?.[0]),
  };
}

let almanacToken = 0;

function paintMoon(moon) {
  const card = document.getElementById("moon-card");
  if (!card) return;
  const lit = moon?.lit == null || moon.lit === "" ? "" : `${moon.lit}%`;
  card.innerHTML = `
    <p class="hourly-kicker">Moon</p>
    ${skyLine("Phase", moon?.name ? escapeHtml(moon.name) : "")}
    ${skyLine("Illumination", lit)}
    ${skyLine("Moonrise", moon?.rise || "")}
    ${skyLine("Moonset", moon?.set || "")}`;
}

function paintClimate(climate, mtd) {
  const card = document.getElementById("record-card");
  if (!card) return;
  const rows = [
    recordLine("Normal high", climate?.normalHigh == null ? "" : `${climate.normalHigh}°`),
    recordLine("Normal low", climate?.normalLow == null ? "" : `${climate.normalLow}°`),
    recordLine("Record high", climate?.recordHigh == null ? "" : `${climate.recordHigh}°`),
    recordLine("Record low", climate?.recordLow == null ? "" : `${climate.recordLow}°`),
    recordLine("Month to date", mtd == null ? "" : `${mtd.toFixed(2)}"`),
  ].join("");
  const source = climate?.name ? `<p class="radar-attrib">${escapeHtml(climate.name)} · NOAA ACIS</p>` : "";
  card.innerHTML = rows || source ? `<p class="hourly-kicker">Today’s climate</p>${rows}${source}` : "";
}

function renderAlmanac(meteo) {
  const here = house();
  if (here.lat == null || here.lon == null) return;
  const token = ++almanacToken;
  const sun = sunTimes(here.lat, here.lon, new Date());
  const length = sun.sunrise && sun.sunset ? dayLength(sun.sunrise, sun.sunset) : "";
  document.getElementById("sky-card").innerHTML = `
    <p class="hourly-kicker">Sky</p>
    ${skyLine("Sunrise", sun.sunrise ? clock(sun.sunrise) : "")}
    ${skyLine("Sunset", sun.sunset ? clock(sun.sunset) : "")}
    ${skyLine("Day length", length)}`;
  paintMoon(moonPhase());
  const mtd = monthPrecip(meteo);
  paintClimate(null, mtd);
  Promise.all([
    loadMoon(here.lat, here.lon).catch(() => null),
    loadClimate(here.lat, here.lon).catch(() => null),
  ]).then(([moon, climate]) => {
    if (token !== almanacToken) return;
    if (moon?.name) paintMoon(moon);
    paintClimate(climate, mtd);
  });
}

function radarLayerName(age) {
  if (!age) return "nexrad-n0q-900913";
  return `nexrad-n0q-900913-m${String(age).padStart(2, "0")}m`;
}

function radarTileUrl(age) {
  const stamp = radarCache || "0";
  return `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/${radarLayerName(age)}/{z}/{x}/{y}.png?v=${stamp}`;
}

function basemapUrl() {
  const dark = document.documentElement.dataset.theme !== "light";
  const name = dark ? "World_Dark_Gray_Base" : "World_Light_Gray_Base";
  return `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${name}/MapServer/tile/{z}/{y}/{x}`;
}

function radarIsShowing() {
  const panel = document.getElementById("panel-radar");
  return Boolean(panel && !panel.hidden && document.visibilityState !== "hidden");
}

function frameClock(age) {
  if (!radarValid) return "—";
  const when = new Date(radarValid.getTime() - age * 60000);
  return when.toLocaleString("en-US", { timeZone: zone(), hour: "numeric", minute: "2-digit" });
}

function updatedAgo() {
  if (!radarValid) return "Updated —";
  const mins = Math.max(0, Math.round((Date.now() - radarValid.getTime()) / 60000));
  return mins === 1 ? "Updated 1 min ago" : `Updated ${mins} min ago`;
}

function showRadarFrame(index) {
  radarIndex = index;
  radarFrames.forEach((layer, i) => layer.setOpacity(i === index ? 0.75 : 0));
  const stamp = document.getElementById("radar-stamp");
  const time = document.getElementById("radar-time");
  if (stamp) stamp.textContent = frameClock(RADAR_AGES[index]);
  if (time) time.textContent = updatedAgo();
}

function setRadarPlaying(playing) {
  const button = document.getElementById("radar-play");
  if (button) {
    button.setAttribute("aria-pressed", playing ? "true" : "false");
    button.textContent = playing ? "Pause" : "Play";
  }
  clearInterval(radarTimer);
  radarTimer = null;
  if (!playing) return;
  radarTimer = setInterval(() => {
    if (!radarIsShowing()) {
      setRadarPlaying(false);
      return;
    }
    showRadarFrame((radarIndex + 1) % RADAR_AGES.length);
  }, 480);
}

async function loadRadarValid() {
  const data = await fetchJson("https://mesonet.agron.iastate.edu/data/gis/images/4326/USCOMP/n0q_0.json");
  const valid = data?.meta?.valid;
  radarValid = valid ? new Date(valid) : null;
}

async function refreshRadarTiles() {
  await loadRadarValid().catch(() => {});
  const stamp = radarValid ? radarValid.toISOString() : String(Date.now());
  if (stamp !== radarCache) {
    radarCache = stamp;
    radarFrames.forEach((layer, i) => layer.setUrl(radarTileUrl(RADAR_AGES[i])));
  }
  showRadarFrame(radarIndex);
}

function ensureRadarMap() {
  if (radarMap || typeof L === "undefined") return;
  const here = house();
  radarMap = L.map("radar-map", { zoomControl: false, scrollWheelZoom: false }).setView([here.lat, here.lon], 7);
  radarBase = L.tileLayer(basemapUrl(), {
    maxZoom: 16,
    attribution: "Tiles &copy; Esri",
  }).addTo(radarMap);
  radarFrames = RADAR_AGES.map((age, i) =>
    L.tileLayer(radarTileUrl(age), { opacity: i === RADAR_AGES.length - 1 ? 0.75 : 0 }).addTo(radarMap)
  );
  const accent = getComputedStyle(document.documentElement).getPropertyValue("--blue").trim() || "#3e7ca8";
  radarMarker = L.circleMarker([here.lat, here.lon], {
    radius: 7,
    color: "#ffffff",
    weight: 2,
    fillColor: accent,
    fillOpacity: 1,
  }).addTo(radarMap);
  showRadarFrame(RADAR_AGES.length - 1);
}

function mountRadar() {
  const here = house();
  document.getElementById("radar-title").textContent = `Radar · ${here.name}`;
  document.getElementById("radar-link").href = "https://mesonet.agron.iastate.edu/GIS/apps/rview/warnings.phtml";
  ensureRadarMap();
  if (!radarMap) return;
  radarMap.setView([here.lat, here.lon], 7);
  const accent = getComputedStyle(document.documentElement).getPropertyValue("--blue").trim() || "#3e7ca8";
  radarMarker.setLatLng([here.lat, here.lon]);
  radarMarker.setStyle({ fillColor: accent });
  if (radarBase) radarBase.setUrl(basemapUrl());
  radarMap.invalidateSize();
  refreshRadarTiles();
}

function renderAll() {
  if (!bundle?.meteo) return;
  renderNow(bundle.meteo);
  renderAlerts(bundle.alerts);
  renderRanges(bundle.meteo);
  renderAlmanac(bundle.meteo);
  setUpdated();
  placeTitle().then((title) => {
    paintPlace(title);
  });
}

async function refresh() {
  document.getElementById("now-cond").textContent = "Loading…";
  const [meteo, alerts] = await Promise.all([
    loadMeteo().catch(() => null),
    loadAlerts().catch(() => null),
  ]);
  bundle = { meteo, alerts };
  renderAll();
  if (currentTab() === "radar") mountRadar();
}

function currentTab() {
  const hash = location.hash.replace("#", "");
  if (TABS.includes(hash)) return hash;
  const saved = storageGet("weather-tab-mock");
  return TABS.includes(saved) ? saved : "now";
}

function showTab(name) {
  const tab = TABS.includes(name) ? name : "now";
  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.hidden = panel.dataset.panel !== tab;
  });
  document.querySelectorAll(".tabbar [data-tab]").forEach((button) => {
    button.setAttribute("aria-selected", button.dataset.tab === tab ? "true" : "false");
  });
  storageSet("weather-tab-mock", tab);
  if (location.hash !== `#${tab}`) history.replaceState(null, "", `#${tab}`);
  if (tab === "radar") mountRadar();
  window.scrollTo(0, 0);
}

function syncHouses() {
  document.querySelectorAll(".tabs-houses [data-house]").forEach((button) => {
    button.setAttribute("aria-selected", button.dataset.house === houseId ? "true" : "false");
  });
}

function syncPalette() {
  const name = document.documentElement.dataset.palette || "slate";
  document.querySelectorAll(".palette-picker [data-palette]").forEach((button) => {
    button.setAttribute("aria-pressed", button.dataset.palette === name ? "true" : "false");
  });
}

document.querySelector(".tabbar").addEventListener("click", (event) => {
  const button = event.target.closest("[data-tab]");
  if (button) showTab(button.dataset.tab);
});

document.querySelector(".tabs-houses").addEventListener("click", (event) => {
  const button = event.target.closest("[data-house]");
  if (!button) return;
  if (button.dataset.house === "beach") {
    useIpLocation();
    return;
  }
  houseId = "home";
  storageSet("weather-house", "home");
  showLocError("");
  showAwayTools(false);
  syncHouses();
  syncPin();
  refresh();
});

document.getElementById("precise-btn").addEventListener("click", () => {
  usePreciseLocation();
});

document.getElementById("place-search").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = document.getElementById("place-query");
  showLocError("");
  try {
    const found = await searchPlace(input.value);
    writeAwayMode("manual");
    applyAway({ ...found, source: "manual" });
    input.value = "";
    await refresh();
  } catch (error) {
    showLocError(gpsMessage(error));
  }
});

document.getElementById("refresh-btn").addEventListener("click", async () => {
  const button = document.getElementById("refresh-btn");
  button.classList.add("is-busy");
  button.disabled = true;
  try {
    await refresh();
  } finally {
    button.classList.remove("is-busy");
    button.disabled = false;
  }
});

function syncThemePill() {
  const theme = document.documentElement.dataset.theme === "light" ? "light" : "dark";
  document.querySelectorAll(".theme-pill [data-theme-choice]").forEach((button) => {
    button.setAttribute("aria-pressed", button.dataset.themeChoice === theme ? "true" : "false");
  });
}

document.querySelector(".theme-pill").addEventListener("click", (event) => {
  const button = event.target.closest("[data-theme-choice]");
  if (!button) return;
  const next = button.dataset.themeChoice === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = next;
  storageSet("weather-theme", next);
  if (radarBase) radarBase.setUrl(basemapUrl());
  const palette = document.documentElement.dataset.palette || "slate";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", CHROME[palette][next]);
  syncThemePill();
});
syncThemePill();

document.querySelector(".palette-picker").addEventListener("click", (event) => {
  const button = event.target.closest("[data-palette]");
  if (!button) return;
  const palette = button.dataset.palette;
  document.documentElement.dataset.palette = palette;
  storageSet("weather-palette", palette);
  const theme = document.documentElement.dataset.theme === "light" ? "light" : "dark";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", CHROME[palette][theme]);
  syncPalette();
});

document.getElementById("radar-play").addEventListener("click", () => {
  const playing = document.getElementById("radar-play").getAttribute("aria-pressed") === "true";
  setRadarPlaying(!playing);
});

document.addEventListener("visibilitychange", () => {
  if (!radarIsShowing()) setRadarPlaying(false);
});

setInterval(() => {
  if (radarMap && radarIsShowing()) refreshRadarTiles();
}, 5 * 60 * 1000);

document.getElementById("alert-toggle").addEventListener("click", () => {
  const list = document.getElementById("alert-list");
  const open = list.hidden;
  list.hidden = !open;
  document.getElementById("alert-banner").classList.toggle("is-open", open);
  document.getElementById("alert-toggle").setAttribute("aria-expanded", open ? "true" : "false");
});

window.addEventListener("hashchange", () => showTab(currentTab()));

houseId = storageGet("weather-house") === "beach" ? "beach" : "home";
syncHouses();
syncPalette();
showTab(currentTab());
if (houseId === "beach") {
  showAwayTools(true);
  useIpLocation();
} else {
  refresh();
}
