/* Tab-bar mockup. Fetches the same public sources as the live app. */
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

function house() {
  const saved = readLocations();
  const base = HOUSES[houseId] || HOUSES.home;
  const over = saved[houseId] || {};
  return { ...base, ...over, id: base.id, slot: base.name };
}

function placeFromSaved(entry) {
  const name = String(entry?.name || "");
  return /,\s*[A-Z]{2}$/.test(name) ? name : "";
}

async function placeTitle() {
  const here = house();
  const saved = placeFromSaved(readLocations()[here.id]);
  if (saved) return saved;
  if (here.zip === "21122") return "Pasadena, MD";
  try {
    const data = await fetchJson(`https://api.zippopotam.us/us/${here.zip}`);
    const place = data.places?.[0];
    if (place) return `${place["place name"]}, ${place["state abbreviation"]}`;
  } catch (error) {
    /* keep the slot name */
  }
  return here.slot || "Home";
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

async function loadMeteo() {
  const here = house();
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
  return fetchJson(`https://api.weather.gov/alerts/active?point=${here.lat},${here.lon}`, {
    headers: { Accept: "application/geo+json" },
  });
}

async function loadForecast() {
  const here = house();
  const headers = { Accept: "application/geo+json" };
  const point = await fetchJson(`https://api.weather.gov/points/${here.lat},${here.lon}`, { headers });
  const url = point.properties?.forecast;
  if (!url) return null;
  return fetchJson(url, { headers });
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

function meteoDaily(meteo) {
  const map = new Map();
  (meteo?.daily?.time || []).forEach((day, index) => {
    map.set(day, {
      hi: num(meteo.daily.temperature_2m_max?.[index]),
      lo: num(meteo.daily.temperature_2m_min?.[index]),
      pop: num(meteo.daily.precipitation_probability_max?.[index]),
    });
  });
  return map;
}

function renderDays(forecast, meteo) {
  const periods = forecast?.properties?.periods || [];
  const daily = meteoDaily(meteo);
  const byDate = new Map();
  periods.forEach((period) => {
    const key = new Date(period.startTime).toLocaleDateString("en-CA", { timeZone: zone() });
    const slot = byDate.get(key) || { key, label: "", hi: null, lo: null, text: "", pop: null };
    if (period.isDaytime) {
      slot.label = /today/i.test(period.name) ? "Today" : period.name;
      slot.hi = period.temperature;
      slot.text = period.detailedForecast || period.shortForecast || "";
    } else {
      if (slot.lo == null) slot.lo = period.temperature;
      if (!slot.label) slot.label = /tonight/i.test(period.name) ? "Tonight" : period.name;
      if (!slot.text) slot.text = period.detailedForecast || period.shortForecast || "";
    }
    byDate.set(key, slot);
  });
  byDate.forEach((slot) => {
    const extra = daily.get(slot.key);
    if (!extra) return;
    if (slot.hi == null) slot.hi = extra.hi;
    if (slot.lo == null) slot.lo = extra.lo;
    if (slot.pop == null) slot.pop = extra.pop;
  });
  const days = [...byDate.values()].slice(0, 7);
  const strip = document.getElementById("day-strip");
  if (!days.length) {
    strip.innerHTML = `<p class="plain">Daily forecast is unavailable.</p>`;
    return;
  }
  strip.innerHTML = days
    .map((day, index) => {
      return `<button class="day-card${index === 0 ? " is-selected" : ""}" type="button" data-text="${escapeAttr(day.text)}">
        <span class="dn-face">
          <span class="dn-day"><span class="dn-label">${escapeAttr(day.label)}</span><span class="dn-hi">${day.hi == null ? "–" : Math.round(day.hi)}°</span></span>
          <span class="dn-seam"><span class="dn-pop">${day.pop == null ? "" : `${Math.round(day.pop)}%`}</span></span>
          <span class="dn-night"><span class="dn-lo">${day.lo == null ? "–" : Math.round(day.lo)}°</span></span>
        </span>
      </button>`;
    })
    .join("");
  const first = days[0];
  document.getElementById("detail-name").textContent = first.label;
  document.getElementById("detail-text").textContent = first.text;
}

function escapeAttr(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");
}

function renderHourly(meteo) {
  const hours = meteo?.hourly;
  const host = document.getElementById("hour-scroll");
  if (!hours?.time) {
    host.innerHTML = "";
    return;
  }
  const now = Date.now();
  const points = [];
  hours.time.forEach((stamp, i) => {
    const when = new Date(stamp);
    if (when.getTime() < now - 3 * 3600000 || points.length >= 24) return;
    const temp = num(hours.temperature_2m?.[i]);
    if (temp == null) return;
    points.push({
      temp,
      pop: num(hours.precipitation_probability?.[i]) || 0,
      label: (() => {
        const hour = hourInZone(when);
        if (hour === 0) return "12a";
        if (hour === 12) return "12p";
        return hour > 12 ? `${hour - 12}p` : `${hour}a`;
      })(),
      hour: hourInZone(when),
      now: Math.abs(when.getTime() - now) < 30 * 60000,
    });
  });
  if (points.length < 2) return;
  const w = points.length * 40;
  const h = 150;
  const bar = 26;
  const top = 16;
  const bottom = h - bar;
  const temps = points.map((point) => point.temp);
  const min = Math.min(...temps) - 2;
  const max = Math.max(...temps) + 2;
  const xs = points.map((_, i) => 20 + i * 40);
  const ys = temps.map((temp) => top + ((max - temp) / (max - min)) * (bottom - top));
  const line = xs.map((x, i) => `${i ? "L" : "M"}${x},${ys[i].toFixed(1)}`).join(" ");
  const night = points
    .map((point, i) =>
      point.hour >= 21 || point.hour <= 6
        ? `<rect x="${xs[i] - 20}" y="0" width="40" height="${bottom}" fill="var(--hour-night)"/>`
        : ""
    )
    .join("");
  const bars = points
    .map((point, i) => {
      const bh = Math.max(2, (point.pop / 100) * 18);
      return `<rect x="${xs[i] - 4}" y="${h - 4 - bh}" width="8" height="${bh}" rx="2" fill="var(--hour-pop)"/>`;
    })
    .join("");
  const dots = points
    .map(
      (point, i) =>
        `<circle cx="${xs[i]}" cy="${ys[i].toFixed(1)}" r="${point.now ? 4 : 2.5}" fill="var(--hour-wash)" stroke="${point.now ? "var(--blue)" : "var(--hour-line)"}" stroke-width="2"/>`
    )
    .join("");
  const nowAt = Math.max(0, points.findIndex((point) => point.now));
  host.innerHTML = `
    <svg class="hour-plot" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Hourly temperature and chance of rain">
      <rect width="${w}" height="${bottom}" fill="var(--hour-wash)"/>
      ${night}
      <line x1="0" y1="${top}" x2="${w}" y2="${top}" stroke="var(--hour-grid)"/>
      <line x1="0" y1="${(top + bottom) / 2}" x2="${w}" y2="${(top + bottom) / 2}" stroke="var(--hour-grid)"/>
      <path d="${line} L${xs.at(-1)},${bottom} L${xs[0]},${bottom} Z" fill="var(--hour-fill-top)"/>
      <path d="${line}" fill="none" stroke="var(--hour-line)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>
      <line x1="${xs[nowAt]}" y1="0" x2="${xs[nowAt]}" y2="${bottom}" stroke="var(--blue)" stroke-opacity="0.55"/>
      ${dots}
      ${bars}
    </svg>
    <div class="hour-row temps">${points.map((point) => `<span class="${point.now ? "now" : ""}">${Math.round(point.temp)}°</span>`).join("")}</div>
    <div class="hour-row pops">${points.map((point) => `<span>${point.pop}%</span>`).join("")}</div>
    <div class="hour-row hours">${points.map((point) => `<span class="${point.now ? "now" : ""}">${point.now ? "Now" : point.label}</span>`).join("")}</div>`;
}

function mix(from, to, t) {
  const a = from.match(/\w\w/g).map((hex) => parseInt(hex, 16));
  const b = to.match(/\w\w/g).map((hex) => parseInt(hex, 16));
  const c = a.map((channel, i) => Math.round(channel + (b[i] - channel) * t));
  return `rgb(${c.join(",")})`;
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
      lo: num(daily.temperature_2m_min?.[i]),
      hi: num(daily.temperature_2m_max?.[i]),
    }))
    .filter((row) => row.day >= today && row.lo != null && row.hi != null)
    .slice(0, 10);
  if (!rows.length) return;
  const min = Math.min(...rows.map((row) => row.lo)) - 2;
  const max = Math.max(...rows.map((row) => row.hi)) + 2;
  const span = Math.max(1, max - min);
  host.innerHTML = rows
    .map((row) => {
      const left = ((row.lo - min) / span) * 100;
      const width = Math.max(4, ((row.hi - row.lo) / span) * 100);
      const label = row.day === today ? "Today" : new Date(`${row.day}T12:00:00`).toLocaleDateString("en-US", { weekday: "short" });
      const color = mix("4aa3e0", "e8893a", (row.hi - min) / span);
      return `<div class="range-row">
        <span class="range-day">${label}</span>
        <span class="range-lo">${Math.round(row.lo)}°</span>
        <span class="range-track"><span class="range-fill" style="left:${left.toFixed(1)}%;width:${width.toFixed(1)}%;background:${color}"></span></span>
        <span class="range-hi">${Math.round(row.hi)}°</span>
      </div>`;
    })
    .join("");
}

function monthPrecip(meteo) {
  const daily = meteo?.daily;
  if (!daily?.time) return null;
  const month = new Date().toLocaleDateString("en-CA", { timeZone: zone() }).slice(0, 7);
  return daily.time.reduce((sum, day, i) => (day.startsWith(month) ? sum + (num(daily.precipitation_sum?.[i]) || 0) : sum), 0);
}

function renderAlmanac(meteo) {
  const sun = sunTimes(house().lat, house().lon, new Date());
  const moon = moonPhase();
  const mtd = monthPrecip(meteo);
  document.getElementById("sky-card").innerHTML = `
    <p class="hourly-kicker">Sky</p>
    <div class="sky-line"><span>Sunrise</span><b>${sun.sunrise ? clock(sun.sunrise) : "—"}</b></div>
    <div class="sky-line"><span>Sunset</span><b>${sun.sunset ? clock(sun.sunset) : "—"}</b></div>
    <div class="sky-line"><span>Day length</span><b>${dayLength(sun.sunrise, sun.sunset)}</b></div>`;
  document.getElementById("moon-card").innerHTML = `
    <p class="hourly-kicker">Moon</p>
    <div class="sky-line"><span>Phase</span><b>${moon.name}</b></div>
    <div class="sky-line"><span>Illumination</span><b>${moon.lit}%</b></div>
    <div class="sky-line"><span>Moonrise</span><b>8:12 PM <em class="sample-tag">sample</em></b></div>
    <div class="sky-line"><span>Moonset</span><b>9:04 AM <em class="sample-tag">sample</em></b></div>`;
  document.getElementById("record-card").innerHTML = `
    <p class="hourly-kicker">Today’s climate</p>
    <div class="record-line"><span>Normal high</span><b>48° <em class="sample-tag">sample</em></b></div>
    <div class="record-line"><span>Normal low</span><b>36° <em class="sample-tag">sample</em></b></div>
    <div class="record-line"><span>Record high</span><b>68° <em class="sample-tag">sample</em></b></div>
    <div class="record-line"><span>Record low</span><b>15° <em class="sample-tag">sample</em></b></div>
    <div class="record-line"><span>Month to date</span><b>${mtd == null ? "—" : `${mtd.toFixed(2)}"`}</b></div>`;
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
  renderDays(bundle.forecast, bundle.meteo);
  renderHourly(bundle.meteo);
  renderRanges(bundle.meteo);
  renderAlmanac(bundle.meteo);
  setUpdated();
  placeTitle().then((title) => {
    const place = document.getElementById("place");
    if (place) place.textContent = title;
  });
}

async function refresh() {
  document.getElementById("now-cond").textContent = "Loading…";
  const [meteo, alerts, forecast] = await Promise.all([
    loadMeteo().catch(() => null),
    loadAlerts().catch(() => null),
    loadForecast().catch(() => null),
  ]);
  bundle = { meteo, alerts, forecast };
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
  houseId = button.dataset.house === "beach" ? "beach" : "home";
  storageSet("weather-house", houseId);
  syncHouses();
  refresh();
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

window.addEventListener(
  "scroll",
  () => {
    document.getElementById("loc-head")?.classList.toggle("is-compact", window.scrollY > 28);
  },
  { passive: true }
);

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

document.getElementById("day-strip").addEventListener("click", (event) => {
  const card = event.target.closest(".day-card");
  if (!card) return;
  document.querySelectorAll(".day-card").forEach((item) => item.classList.toggle("is-selected", item === card));
  document.getElementById("detail-name").textContent = card.querySelector(".dn-label")?.textContent || "";
  document.getElementById("detail-text").textContent = card.dataset.text || "";
  document.getElementById("day-tray").classList.add("is-open");
  document.getElementById("tray-handle").setAttribute("aria-expanded", "true");
});

document.getElementById("tray-handle").addEventListener("click", () => {
  const tray = document.getElementById("day-tray");
  const open = !tray.classList.contains("is-open");
  tray.classList.toggle("is-open", open);
  document.getElementById("tray-handle").setAttribute("aria-expanded", open ? "true" : "false");
});

window.addEventListener("hashchange", () => showTab(currentTab()));

houseId = storageGet("weather-house") === "beach" ? "beach" : "home";
syncHouses();
syncPalette();
showTab(currentTab());
refresh();
