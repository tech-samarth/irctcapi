import * as cheerio from 'cheerio';

const BASE = 'https://erail.in';
const UA = 'Mozilla/5.0 (compatible; RailwayDataClient/1.0; +local-testing)';

function clean(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}
function numberFrom(value) {
  const match = clean(value).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}
function dayOffset(text) {
  const m = clean(text).match(/Day\s*(\d+)/i);
  return m ? Math.max(0, Number(m[1]) - 1) : 0;
}
function parseDayNames(text) {
  const map = { Su: 'Sunday', M: 'Monday', Mo: 'Monday', T: 'Tuesday', Tu: 'Tuesday', W: 'Wednesday', We: 'Wednesday', Th: 'Thursday', F: 'Friday', Sa: 'Saturday', S: 'Saturday' };
  return clean(text).split(/[ ,]+/).map(x => map[x] || x).filter(Boolean);
}

async function fetchHtml(path) {
  const response = await fetch(`${BASE}${path}`, {
    headers: {
      'User-Agent': UA,
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-IN,en;q=0.9',
      'Cache-Control': 'no-cache'
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) {
    const error = new Error(`eRail returned HTTP ${response.status}`);
    error.status = 502;
    throw error;
  }
  const html = await response.text();
  if (!html || html.length < 300) throw Object.assign(new Error('Empty or unexpected response from eRail'), { status: 502 });
  return html;
}

export async function getRoute(trainNo, from, to) {
  const suffix = from && to ? `/${encodeURIComponent(from)}/${encodeURIComponent(to)}` : '';
  const html = await fetchHtml(`/train-enquiry/${encodeURIComponent(trainNo)}${suffix}`);
  const $ = cheerio.load(html);
  const card = $('.ts-card').first();
  if (!card.length) throw Object.assign(new Error('Train not found or eRail page format changed'), { status: 404 });

  const trainName = clean(card.find('.ts-name').first().text());
  const trainType = clean(card.find('.ts-type').first().text());
  const summary = card.find('.ts-journey').first();
  const origin = summary.children('div').first();
  const destination = summary.children('div').last();

  const stations = [];
  let inferredDay = 1;
  let previousClockMinutes = null;
  $('.te-route .te-stop').each((index, element) => {
    const stop = $(element);
    const time = stop.find('.te-time').first();
    const boldTime = clean(time.find('b').first().text());
    const otherTime = clean(time.find('span').first().text());
    const info = stop.find('.te-info').first();
    const stationAnchor = info.find('a').first();
    const code = clean(info.find('.te-code').first().text());
    const chips = info.find('.te-meta .te-chip').map((_, chip) => clean($(chip).text())).get();
    const distance = numberFrom(stop.find('.te-km').first().text());
    const isStart = stop.hasClass('te-src');
    const isEnd = stop.hasClass('te-dst');
    const haltChip = chips.find(x => /^\d+\s*m$/i.test(x));
    const platformChip = chips.find(x => /^PF\s*/i.test(x));
    const arrivalDayChip = chips.find(x => /^Day\s*\d+/i.test(x));
    const clock = (isStart ? boldTime : boldTime).match(/^(\d{1,2}):(\d{2})$/);
    if (arrivalDayChip) inferredDay = dayOffset(arrivalDayChip) + 1;
    else if (clock) {
      const clockMinutes = Number(clock[1]) * 60 + Number(clock[2]);
      if (previousClockMinutes !== null && clockMinutes < previousClockMinutes - 60) inferredDay += 1;
      previousClockMinutes = clockMinutes;
    }
    stations.push({
      sequence: index + 1,
      station_name: clean(stationAnchor.text()),
      station_code: code,
      arrival: isStart ? null : (boldTime || null),
      departure: isEnd ? null : (isStart ? (boldTime || null) : (otherTime && !/^Ends?$/i.test(otherTime) ? otherTime : null)),
      halt_minutes: haltChip ? numberFrom(haltChip) : 0,
      distance_km: distance,
      day_number: inferredDay,
      platform: platformChip ? clean(platformChip.replace(/^PF\s*/i, '')) : null,
      is_source: isStart,
      is_destination: isEnd
    });
  });

  if (!stations.length) throw Object.assign(new Error('Could not parse route stations from eRail response'), { status: 502 });

  const facts = {};
  $('.te-facts > div').each((_, element) => {
    const label = clean($(element).find('span').first().text());
    const value = clean($(element).find('b').first().text());
    if (label) facts[label] = value;
  });
  const classes = (facts.Classes || '').split(/\s+/).filter(Boolean);
  const runningDays = parseDayNames(facts['Runs on'] || '');
  const fromIndex = from ? stations.findIndex(s => s.station_code.toUpperCase() === from.toUpperCase()) : 0;
  const toIndex = to ? stations.findIndex(s => s.station_code.toUpperCase() === to.toUpperCase()) : stations.length - 1;
  if (from && fromIndex < 0) throw Object.assign(new Error(`Boarding station ${from} is not on this train route`), { status: 400 });
  if (to && toIndex < 0) throw Object.assign(new Error(`Destination station ${to} is not on this train route`), { status: 400 });
  if (fromIndex >= toIndex) throw Object.assign(new Error('Destination must come after boarding station'), { status: 400 });
  const selectedStations = stations.slice(fromIndex, toIndex + 1);
  const distanceKm = selectedStations.at(-1).distance_km - selectedStations[0].distance_km;

  return {
    success: true,
    source: 'eRail.in',
    fetched_at: new Date().toISOString(),
    train: {
      number: String(trainNo), name: trainName, type: trainType,
      origin: clean(origin.find('.ts-code').text()),
      destination: clean(destination.find('.ts-code').text()),
      total_distance_km: stations.at(-1).distance_km,
      total_duration: clean(summary.find('.ts-mid span').first().text()),
      running_days: runningDays,
      available_classes: classes,
      facts
    },
    query: { from: from || stations[0].station_code, to: to || stations.at(-1).station_code },
    journey: { distance_km: distanceKm, stations: selectedStations },
    all_stations: stations
  };
}

export async function getFare(trainNo, from, to) {
  if (!from || !to) throw Object.assign(new Error('Query parameters from and to are required'), { status: 400 });
  const html = await fetchHtml(`/train-fare/${encodeURIComponent(trainNo)}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
  const $ = cheerio.load(html);
  const title = clean($('title').text());
  const card = $('.ts-card').first();
  if (!card.length) throw Object.assign(new Error('Train fare not found or eRail page format changed'), { status: 404 });

  const panels = [];
  $('.tf-fares .panel').each((_, panel) => {
    const panelEl = $(panel);
    const heading = clean(panelEl.find('.panel-heading').first().text());
    const table = panelEl.find('table').first();
    if (!table.length) return;
    const rows = [];
    table.find('tr').each((rowIndex, tr) => {
      const cells = $(tr).find('th,td').map((_, cell) => clean($(cell).text())).get();
      if (cells.length) rows.push(cells);
    });
    if (rows.length > 1) {
      const classes = rows[0].slice(1);
      const fares = rows.slice(1).map(row => {
        const item = { passenger_type: row[0], fares: {} };
        classes.forEach((cls, i) => {
          const raw = row[i + 1] ?? '';
          item.fares[cls] = raw === '-' || raw === '' ? null : numberFrom(raw);
        });
        return item;
      });
      panels.push({ heading, classes, fares });
    }
  });

  const fareSummary = panels.find(p => /total fare/i.test(p.heading)) || panels[0] || null;
  const individual = panels.find(p => /individual passenger/i.test(p.heading)) || null;
  return {
    success: true,
    source: 'eRail.in',
    fetched_at: new Date().toISOString(),
    train: { number: String(trainNo), name: clean(card.find('.ts-name').text()) },
    query: { from: from.toUpperCase(), to: to.toUpperCase() },
    title,
    classes: fareSummary?.classes || individual?.classes || [],
    total_fares: fareSummary?.fares || [],
    individual_fares: individual?.fares || [],
    note: 'Fare values are parsed from the eRail page. Verify against an authorized railway fare source before using for actual ticket issuance.'
  };
}

export async function getTrain(trainNo) {
  return getRoute(trainNo);
}
