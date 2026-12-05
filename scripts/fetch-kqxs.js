#!/usr/bin/env node
/**
 * Fetches real Vietnamese lottery results (XSMN, XSMT, XSMB) from RSS feeds
 * and writes them into public/data/latest.json for fast, proxy-free GitHub Pages hosting.
 */
const fs = require('node:fs');
const path = require('node:path');
const engine = require('../public/lottery-engine.js');

const RSS_FEEDS = {
  mn: 'https://xskt.com.vn/rss-feed/mien-nam-xsmn.rss',
  mt: 'https://xskt.com.vn/rss-feed/mien-trung-xsmt.rss',
  mb: 'https://xskt.com.vn/rss-feed/mien-bac-xsmb.rss'
};

const OUT_PATH = path.join(__dirname, '..', 'public', 'data', 'latest.json');

function stripHtml(text) {
  return String(text || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, '\n')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\r/g, '');
}

function parsePrizeLine(text, labelRegex) {
  const m = text.match(labelRegex);
  if (!m) return [];
  return m[1]
    .split(/[\s,\-]+/)
    .map((s) => s.replace(/\D/g, ''))
    .filter(Boolean);
}

function parseMbDescription(desc) {
  const clean = stripHtml(desc);
  const prizes = {
    db: parsePrizeLine(clean, /ĐB:\s*([^\n]+)/i),
    g1: parsePrizeLine(clean, /1:\s*([^\n]+)/i),
    g2: parsePrizeLine(clean, /2:\s*([^\n]+)/i),
    g3: parsePrizeLine(clean, /3:\s*([^\n]+)/i),
    g4: parsePrizeLine(clean, /4:\s*([^\n]+)/i),
    g5: parsePrizeLine(clean, /5:\s*([^\n]+)/i),
    g6: parsePrizeLine(clean, /6:\s*([^\n]+)/i),
    g7: parsePrizeLine(clean, /7:\s*([^\n]+)/i)
  };
  return prizes.db.length > 0 ? prizes : null;
}

function parseMnMtDescription(desc, expectedProvinces) {
  const clean = stripHtml(desc);
  const blocks = clean.split(/\[([^\]]+)\]/g);
  const results = [];

  if (blocks.length >= 3) {
    for (let i = 1; i < blocks.length; i += 2) {
      const provinceName = blocks[i].trim();
      const body = blocks[i + 1] || '';
      const prizes = {
        db: parsePrizeLine(body, /ĐB:\s*([^\n]+)/i),
        g1: parsePrizeLine(body, /1:\s*([^\n]+)/i),
        g2: parsePrizeLine(body, /2:\s*([^\n]+)/i),
        g3: parsePrizeLine(body, /3:\s*([^\n]+)/i),
        g4: parsePrizeLine(body, /4:\s*([^\n]+)/i),
        g5: parsePrizeLine(body, /5:\s*([^\n]+)/i),
        g6: parsePrizeLine(body, /6:\s*([^\n]+)/i),
        g7: parsePrizeLine(body, /7:\s*([^\n]+)/i),
        g8: parsePrizeLine(body, /8:\s*([^\n]+)/i)
      };
      if (prizes.db.length > 0) {
        const matchedProv = expectedProvinces.find(
          (p) =>
            p.name.toLowerCase().includes(provinceName.toLowerCase()) ||
            provinceName.toLowerCase().includes(p.name.toLowerCase())
        );
        results.push({
          code: matchedProv ? matchedProv.code : provinceName.toLowerCase().replace(/\s+/g, '_'),
          name: matchedProv ? matchedProv.name : provinceName,
          prizes
        });
      }
    }
  }
  return results;
}

function extractDateFromTitle(title, nowYear) {
  // Matches DD/MM/YYYY or DD/MM
  const full = title.match(/\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/);
  if (full) {
    return `${full[3]}-${String(full[2]).padStart(2, '0')}-${String(full[1]).padStart(2, '0')}`;
  }
  const short = title.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  if (short) {
    const month = Number(short[2]);
    const nowMonth = new Date().getMonth() + 1;
    // Handle year boundary (Dec items seen in Jan)
    const year = month === 12 && nowMonth === 1 ? nowYear - 1 : nowYear;
    return `${year}-${String(month).padStart(2, '0')}-${String(short[1]).padStart(2, '0')}`;
  }
  return null;
}

async function fetchRegion(region) {
  const url = RSS_FEEDS[region];
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'DoVeSoBot/1.0 (+https://github.com/datnpq/do-ve-so)' }
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} for ${url}`);
  }
  const xml = await resp.text();
  const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
  const nowYear = new Date().getFullYear();
  const byDate = {};

  for (const item of items) {
    const titleMatch = item.match(/<title>([\s\S]*?)<\/title>/i);
    const descMatch = item.match(/<description>([\s\S]*?)<\/description>/i);
    if (!titleMatch || !descMatch) continue;

    const title = stripHtml(titleMatch[1]);
    const dateStr = extractDateFromTitle(title, nowYear);
    if (!dateStr) continue;

    const expectedProvinces = engine.getProvincesForDate(region, dateStr);
    if (region === 'mb') {
      const prizes = parseMbDescription(descMatch[1]);
      if (prizes) {
        const prov = expectedProvinces[0] || { code: 'mb', name: 'Miền Bắc (XSMB)' };
        byDate[dateStr] = {
          region,
          date: dateStr,
          source: 'live',
          provinces: [{ code: prov.code, name: prov.name, region, date: dateStr, prizes }]
        };
      }
    } else {
      const parsed = parseMnMtDescription(descMatch[1], expectedProvinces);
      if (parsed.length > 0) {
        byDate[dateStr] = {
          region,
          date: dateStr,
          source: 'live',
          provinces: parsed.map((p) => ({ ...p, region, date: dateStr }))
        };
      }
    }
  }

  return byDate;
}

async function main() {
  const existing = fs.existsSync(OUT_PATH)
    ? JSON.parse(fs.readFileSync(OUT_PATH, 'utf8'))
    : { updatedAt: null, data: { mn: {}, mt: {}, mb: {} } };

  const data = existing.data || { mn: {}, mt: {}, mb: {} };
  let fetchedTotal = 0;

  for (const region of ['mn', 'mt', 'mb']) {
    try {
      const regionDays = await fetchRegion(region);
      const dates = Object.keys(regionDays);
      console.log(`[${region.toUpperCase()}] Fetched ${dates.length} day(s): ${dates.join(', ')}`);
      data[region] = { ...(data[region] || {}), ...regionDays };
      fetchedTotal += dates.length;
    } catch (err) {
      console.error(`[${region.toUpperCase()}] Failed to fetch:`, err.message);
    }

    // Keep the most recent 14 days per region to keep JSON compact
    const sortedDates = Object.keys(data[region] || {}).sort().reverse().slice(0, 14);
    const trimmed = {};
    for (const d of sortedDates) trimmed[d] = data[region][d];
    data[region] = trimmed;
  }

  const output = {
    updatedAt: new Date().toISOString(),
    source: 'xskt.com.vn',
    data
  };

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(output, null, 2) + '\n', 'utf8');
  console.log(`Saved ${OUT_PATH} (${fetchedTotal} new/refreshed draw day entries).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
