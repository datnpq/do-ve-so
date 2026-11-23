const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const engine = require('./public/lottery-engine.js');

const PORT = Number(process.env.PORT) || 3456;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

// RSS feeds for live Vietnamese lottery results (best-effort when online)
const RSS_FEEDS = {
  mb: 'https://xskt.com.vn/rss-feed/mien-bac-xsmb.rss',
  mn: 'https://xskt.com.vn/rss-feed/mien-nam-xsmn.rss',
  mt: 'https://xskt.com.vn/rss-feed/mien-trung-xsmt.rss'
};

const rssCache = new Map();
const CACHE_TTL_MS = 10 * 60 * 1000;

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

async function fetchLiveRss(region, dateStr) {
  const feedUrl = RSS_FEEDS[region];
  if (!feedUrl) return null;

  const cacheKey = region;
  let xml = null;
  const cached = rssCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    xml = cached.xml;
  } else {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const resp = await fetch(feedUrl, {
        signal: controller.signal,
        headers: { 'User-Agent': 'DoVeSoWebapp/1.0' }
      });
      if (!resp.ok) return null;
      xml = await resp.text();
      rssCache.set(cacheKey, { ts: Date.now(), xml });
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  const d = engine.parseDateYMD(dateStr);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dayNoPad = String(d.getDate());
  const monthNoPad = String(d.getMonth() + 1);
  const datePatterns = [`${dd}/${mm}`, `${dayNoPad}/${mm}`, `${dd}/${monthNoPad}`, `${dayNoPad}/${monthNoPad}`];

  const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
  for (const item of items) {
    const titleMatch = item.match(/<title>([\s\S]*?)<\/title>/i);
    const descMatch = item.match(/<description>([\s\S]*?)<\/description>/i);
    if (!titleMatch || !descMatch) continue;
    const title = stripHtml(titleMatch[1]);
    if (!datePatterns.some((pat) => title.includes(pat))) continue;

    const expectedProvinces = engine.getProvincesForDate(region, dateStr);
    if (region === 'mb') {
      const prizes = parseMbDescription(descMatch[1]);
      if (prizes) {
        const prov = expectedProvinces[0] || { code: 'mb', name: 'Miền Bắc (XSMB)' };
        return {
          region,
          date: dateStr,
          source: 'live',
          provinces: [{ code: prov.code, name: prov.name, region, date: dateStr, prizes }]
        };
      }
    } else {
      const parsed = parseMnMtDescription(descMatch[1], expectedProvinces);
      if (parsed.length > 0) {
        return {
          region,
          date: dateStr,
          source: 'live',
          provinces: parsed.map((p) => ({ ...p, region, date: dateStr }))
        };
      }
    }
  }
  return null;
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache'
  });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = reqUrl.pathname;

  if (pathname === '/api/results') {
    const region = reqUrl.searchParams.get('region') || 'mn';
    const dateStr = reqUrl.searchParams.get('date') || engine.formatDateYMD(new Date());
    const mode = reqUrl.searchParams.get('mode') || 'auto';

    if (!engine.REGIONS[region]) {
      return sendJson(res, 400, { error: 'Invalid region. Use mn, mt, or mb.' });
    }

    if (mode !== 'demo') {
      const live = await fetchLiveRss(region, dateStr);
      if (live) {
        return sendJson(res, 200, live);
      }
    }

    const fallback = engine.generateDayResults(region, dateStr);
    return sendJson(res, 200, fallback);
  }

  // Static file serving
  let filePath = pathname === '/' ? '/index.html' : pathname;
  filePath = path.normalize(filePath).replace(/^(\.\.[/\\])+/, '');
  const absPath = path.join(PUBLIC_DIR, filePath);

  if (!absPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  fs.readFile(absPath, (err, content) => {
    if (err) {
      res.writeHead(err.code === 'ENOENT' ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end(err.code === 'ENOENT' ? 'Not Found' : 'Server Error');
    }
    const ext = path.extname(absPath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Webapp Dò Vé Số đang chạy tại: http://127.0.0.1:${PORT}`);
});
