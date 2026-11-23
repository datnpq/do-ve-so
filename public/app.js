(function () {
  'use strict';

  const engine = window.LotteryEngine;
  const scanner = window.TicketScanner;
  const HISTORY_KEY = 'do_ve_so_history_v1';

  const state = {
    region: 'mn',
    date: engine.formatDateYMD(new Date()),
    provinceCode: null,
    digitView: 'full',
    dayData: null,
    manualOverrides: {}, // key: `${region}:${date}:${code}` -> prizes object
    matchedHighlight: new Set(), // `${prizeKey}:${prizeIndex}`
    demoCycleIndex: 0,
    cameraStream: null,
    toastTimer: null,
    history: loadHistory()
  };

  // DOM refs
  const els = {
    regionTabs: document.querySelectorAll('.region-tab'),
    drawDate: document.getElementById('drawDate'),
    quickDates: document.getElementById('quickDates'),
    dayLabel: document.getElementById('dayLabel'),
    provincePills: document.getElementById('provincePills'),
    ticketInput: document.getElementById('ticketInput'),
    ticketQty: document.getElementById('ticketQty'),
    digitCounter: document.getElementById('digitCounter'),
    checkForm: document.getElementById('checkForm'),
    btnDemoWin: document.getElementById('btnDemoWin'),
    btnClearInput: document.getElementById('btnClearInput'),
    resultContainer: document.getElementById('resultContainer'),
    boardRegionTag: document.getElementById('boardRegionTag'),
    boardTitle: document.getElementById('boardTitle'),
    boardDateText: document.getElementById('boardDateText'),
    boardTableWrap: document.getElementById('boardTableWrap'),
    digitViewToggle: document.getElementById('digitViewToggle'),
    headTailGrid: document.getElementById('headTailGrid'),
    statsProvinceName: document.getElementById('statsProvinceName'),
    sourceBadge: document.getElementById('sourceBadge'),
    sourceBadgeText: document.getElementById('sourceBadgeText'),
    historyList: document.getElementById('historyList'),
    btnClearHistory: document.getElementById('btnClearHistory'),
    // Modal
    btnOpenManual: document.getElementById('btnOpenManual'),
    manualModal: document.getElementById('manualModal'),
    manualModalSub: document.getElementById('manualModalSub'),
    manualFields: document.getElementById('manualFields'),
    manualForm: document.getElementById('manualForm'),
    btnCloseManual: document.getElementById('btnCloseManual'),
    btnCancelManual: document.getElementById('btnCancelManual'),
    btnResetManual: document.getElementById('btnResetManual'),
    confettiCanvas: document.getElementById('confettiCanvas'),
    // Mobile & Scanner
    toast: document.getElementById('toast'),
    nativeCameraInput: document.getElementById('nativeCameraInput'),
    galleryInput: document.getElementById('galleryInput'),
    btnOpenScanner: document.getElementById('btnOpenScanner'),
    btnQuickNativeCam: document.getElementById('btnQuickNativeCam'),
    btnQuickGallery: document.getElementById('btnQuickGallery'),
    btnQuickDemoScan: document.getElementById('btnQuickDemoScan'),
    btnMobileScan: document.getElementById('btnMobileScan'),
    btnMobileBoard: document.getElementById('btnMobileBoard'),
    boardSection: document.getElementById('boardSection'),
    scannerModal: document.getElementById('scannerModal'),
    btnCloseScanner: document.getElementById('btnCloseScanner'),
    cameraStage: document.getElementById('cameraStage'),
    reviewStage: document.getElementById('reviewStage'),
    cameraVideo: document.getElementById('cameraVideo'),
    cameraFallback: document.getElementById('cameraFallback'),
    cameraFallbackMsg: document.getElementById('cameraFallbackMsg'),
    btnFallbackNativeCam: document.getElementById('btnFallbackNativeCam'),
    btnFallbackGallery: document.getElementById('btnFallbackGallery'),
    btnFallbackDemo: document.getElementById('btnFallbackDemo'),
    btnScannerGallery: document.getElementById('btnScannerGallery'),
    btnCapturePhoto: document.getElementById('btnCapturePhoto'),
    btnScannerDemo: document.getElementById('btnScannerDemo'),
    capturedPreview: document.getElementById('capturedPreview'),
    scanLoadingOverlay: document.getElementById('scanLoadingOverlay'),
    scanProgressText: document.getElementById('scanProgressText'),
    scanFeedback: document.getElementById('scanFeedback'),
    candidateChips: document.getElementById('candidateChips'),
    scanConfirmInput: document.getElementById('scanConfirmInput'),
    btnConfirmAndCheck: document.getElementById('btnConfirmAndCheck'),
    btnRetakePhoto: document.getElementById('btnRetakePhoto'),
    btnReviewNativeCam: document.getElementById('btnReviewNativeCam')
  };

  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function saveHistory() {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history.slice(0, 20)));
    } catch {
      // ignore storage quota errors
    }
  }

  function getOverrideKey(region, date, code) {
    return `${region}:${date}:${code}`;
  }

  function getActiveProvinceDraw() {
    if (!state.dayData || !state.dayData.provinces || !state.dayData.provinces.length) return null;
    const found =
      state.dayData.provinces.find((p) => p.code === state.provinceCode) || state.dayData.provinces[0];
    const overrideKey = getOverrideKey(state.region, state.date, found.code);
    if (state.manualOverrides[overrideKey]) {
      return {
        ...found,
        prizes: state.manualOverrides[overrideKey],
        isManual: true
      };
    }
    return found;
  }

  const RSS_FEEDS = {
    mb: 'https://xskt.com.vn/rss-feed/mien-bac-xsmb.rss',
    mn: 'https://xskt.com.vn/rss-feed/mien-nam-xsmn.rss',
    mt: 'https://xskt.com.vn/rss-feed/mien-trung-xsmt.rss'
  };
  const browserRssCache = new Map();

  function stripRssHtml(text) {
    return String(text || '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/<[^>]+>/g, '\n')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/\r/g, '');
  }

  function parseRssLine(text, regex) {
    const m = text.match(regex);
    if (!m) return [];
    return m[1]
      .split(/[\s,\-]+/)
      .map((s) => s.replace(/\D/g, ''))
      .filter(Boolean);
  }

  async function fetchLiveRssInBrowser(region, dateStr) {
    const feedUrl = RSS_FEEDS[region];
    if (!feedUrl) return null;

    let xml = null;
    const cached = browserRssCache.get(region);
    if (cached && Date.now() - cached.ts < 10 * 60 * 1000) {
      xml = cached.xml;
    } else {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      try {
        const proxyUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(feedUrl)}`;
        const resp = await fetch(proxyUrl, { signal: controller.signal });
        if (!resp.ok) return null;
        xml = await resp.text();
        browserRssCache.set(region, { ts: Date.now(), xml });
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    }

    const d = engine.parseDateYMD(dateStr);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const datePatterns = [`${dd}/${mm}`, `${d.getDate()}/${mm}`, `${dd}/${d.getMonth() + 1}`, `${d.getDate()}/${d.getMonth() + 1}`];

    const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
    for (const item of items) {
      const titleMatch = item.match(/<title>([\s\S]*?)<\/title>/i);
      const descMatch = item.match(/<description>([\s\S]*?)<\/description>/i);
      if (!titleMatch || !descMatch) continue;
      const title = stripRssHtml(titleMatch[1]);
      if (!datePatterns.some((pat) => title.includes(pat))) continue;

      const expectedProvinces = engine.getProvincesForDate(region, dateStr);
      const clean = stripRssHtml(descMatch[1]);

      if (region === 'mb') {
        const prizes = {
          db: parseRssLine(clean, /ĐB:\s*([^\n]+)/i),
          g1: parseRssLine(clean, /1:\s*([^\n]+)/i),
          g2: parseRssLine(clean, /2:\s*([^\n]+)/i),
          g3: parseRssLine(clean, /3:\s*([^\n]+)/i),
          g4: parseRssLine(clean, /4:\s*([^\n]+)/i),
          g5: parseRssLine(clean, /5:\s*([^\n]+)/i),
          g6: parseRssLine(clean, /6:\s*([^\n]+)/i),
          g7: parseRssLine(clean, /7:\s*([^\n]+)/i)
        };
        if (prizes.db.length > 0) {
          const prov = expectedProvinces[0] || { code: 'mb', name: 'Miền Bắc (XSMB)' };
          return {
            region,
            date: dateStr,
            source: 'live',
            provinces: [{ code: prov.code, name: prov.name, region, date: dateStr, prizes }]
          };
        }
      } else {
        const blocks = clean.split(/\[([^\]]+)\]/g);
        const parsed = [];
        for (let i = 1; i < blocks.length; i += 2) {
          const provinceName = blocks[i].trim();
          const body = blocks[i + 1] || '';
          const prizes = {
            db: parseRssLine(body, /ĐB:\s*([^\n]+)/i),
            g1: parseRssLine(body, /1:\s*([^\n]+)/i),
            g2: parseRssLine(body, /2:\s*([^\n]+)/i),
            g3: parseRssLine(body, /3:\s*([^\n]+)/i),
            g4: parseRssLine(body, /4:\s*([^\n]+)/i),
            g5: parseRssLine(body, /5:\s*([^\n]+)/i),
            g6: parseRssLine(body, /6:\s*([^\n]+)/i),
            g7: parseRssLine(body, /7:\s*([^\n]+)/i),
            g8: parseRssLine(body, /8:\s*([^\n]+)/i)
          };
          if (prizes.db.length > 0) {
            const matched = expectedProvinces.find(
              (p) =>
                p.name.toLowerCase().includes(provinceName.toLowerCase()) ||
                provinceName.toLowerCase().includes(p.name.toLowerCase())
            );
            parsed.push({
              code: matched ? matched.code : provinceName.toLowerCase().replace(/\s+/g, '_'),
              name: matched ? matched.name : provinceName,
              region,
              date: dateStr,
              prizes
            });
          }
        }
        if (parsed.length > 0) {
          return { region, date: dateStr, source: 'live', provinces: parsed };
        }
      }
    }
    return null;
  }

  async function loadDayResults() {
    updateSourceBadge('loading', 'Đang tải KQXS...');
    let data = null;

    // 1. Try local Node server API when running locally
    if (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') {
      try {
        const resp = await fetch(
          `/api/results?region=${encodeURIComponent(state.region)}&date=${encodeURIComponent(state.date)}`
        );
        if (resp.ok) {
          data = await resp.json();
        }
      } catch {
        // fallback below
      }
    }

    // 2. When hosted statically (e.g. GitHub Pages), try browser-side live RSS fetch
    if (!data || !data.provinces || !data.provinces.length) {
      data = await fetchLiveRssInBrowser(state.region, state.date);
    }

    // 3. Final fallback to deterministic realistic schedule data
    if (!data || !data.provinces || !data.provinces.length) {
      data = engine.generateDayResults(state.region, state.date);
    }

    state.dayData = data;
    if (!data.provinces.some((p) => p.code === state.provinceCode)) {
      state.provinceCode = data.provinces[0].code;
    }
    state.matchedHighlight.clear();
    els.resultContainer.classList.add('hidden');

    renderQuickDates();
    renderProvinces();
    renderBoard();
    updateDigitCounter();
    syncSourceBadge();
  }

  function syncSourceBadge() {
    const draw = getActiveProvinceDraw();
    if (draw && draw.isManual) {
      updateSourceBadge('manual', 'KQXS nhập thủ công');
    } else if (state.dayData && state.dayData.source === 'live') {
      updateSourceBadge('live', 'Dữ liệu trực tuyến');
    } else {
      updateSourceBadge('demo', 'Dữ liệu mẫu (Offline)');
    }
  }

  function updateSourceBadge(kind, text) {
    els.sourceBadge.className = `status-pill status-${kind}`;
    els.sourceBadgeText.textContent = text;
  }

  function renderQuickDates() {
    const today = new Date();
    const offsets = [
      { label: 'Hôm nay', delta: 0 },
      { label: 'Hôm qua', delta: -1 },
      { label: '2 ngày trước', delta: -2 }
    ];

    els.quickDates.innerHTML = '';
    offsets.forEach(({ label, delta }) => {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + delta);
      const ymd = engine.formatDateYMD(d);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `chip-btn${state.date === ymd ? ' active' : ''}`;
      btn.textContent = label;
      btn.addEventListener('click', () => {
        state.date = ymd;
        els.drawDate.value = ymd;
        loadDayResults();
      });
      els.quickDates.appendChild(btn);
    });

    els.dayLabel.textContent = `(${engine.formatDateVN(state.date)})`;
  }

  function renderProvinces() {
    els.provincePills.innerHTML = '';
    const provinces = (state.dayData && state.dayData.provinces) || [];
    provinces.forEach((prov) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `province-pill${prov.code === state.provinceCode ? ' active' : ''}`;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(prov.code === state.provinceCode));
      btn.textContent = prov.name;
      btn.addEventListener('click', () => {
        state.provinceCode = prov.code;
        state.matchedHighlight.clear();
        els.resultContainer.classList.add('hidden');
        renderProvinces();
        renderBoard();
        syncSourceBadge();
      });
      els.provincePills.appendChild(btn);
    });
  }

  function formatDisplayNumber(numStr) {
    if (state.digitView === '2') return numStr.slice(-2);
    if (state.digitView === '3') return numStr.slice(-3);
    return numStr;
  }

  function renderBoard() {
    const draw = getActiveProvinceDraw();
    if (!draw) return;

    const regionInfo = engine.REGIONS[state.region];
    els.boardRegionTag.textContent = regionInfo.shortName;
    els.boardTitle.textContent = `Xổ số ${draw.name}`;
    els.boardDateText.textContent = `${engine.formatDateVN(state.date)} • Quay thưởng ${regionInfo.drawTime}`;
    els.statsProvinceName.textContent = draw.name;

    const specs = engine.PRIZE_SPECS[state.region];
    const table = document.createElement('table');
    table.className = 'kqxs-table';
    const tbody = document.createElement('tbody');

    specs.forEach((spec) => {
      const tr = document.createElement('tr');
      if (spec.key === 'db') tr.className = 'row-db';

      const th = document.createElement('th');
      th.textContent = spec.label;
      tr.appendChild(th);

      const td = document.createElement('td');
      const wrap = document.createElement('div');
      wrap.className = 'prize-nums';

      const nums = (draw.prizes && draw.prizes[spec.key]) || [];
      nums.forEach((num, idx) => {
        const span = document.createElement('span');
        span.className = 'prize-num';
        if (spec.key === 'db') span.classList.add('is-db');
        if (spec.key === 'g8') span.classList.add('is-g8');
        if (state.matchedHighlight.has(`${spec.key}:${idx}`)) {
          span.classList.add('is-hit');
        }
        span.textContent = formatDisplayNumber(num);
        span.title = `${spec.label}: ${num}`;
        wrap.appendChild(span);
      });

      td.appendChild(wrap);
      tr.appendChild(td);
      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    els.boardTableWrap.innerHTML = '';
    els.boardTableWrap.appendChild(table);

    renderHeadTailStats(draw);
  }

  function renderHeadTailStats(draw) {
    const { heads, tails } = engine.computeHeadTailStats(draw);
    els.headTailGrid.innerHTML = '';

    const buildTable = (titleCol1, titleCol2, arr) => {
      const table = document.createElement('table');
      table.className = 'mini-table';
      table.innerHTML = `<thead><tr><th>${titleCol1}</th><th>${titleCol2}</th></tr></thead>`;
      const tbody = document.createElement('tbody');
      arr.forEach((vals, digit) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `<th>${digit}</th><td>${vals.length ? vals.join(', ') : '—'}</td>`;
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      return table;
    };

    els.headTailGrid.appendChild(buildTable('Đầu', 'Đuôi về', heads));
    els.headTailGrid.appendChild(buildTable('Đuôi', 'Đầu về', tails));
  }

  function parseTicketInput(raw) {
    return String(raw || '')
      .split(/[\s,;]+/)
      .map((s) => s.replace(/\D/g, ''))
      .filter(Boolean);
  }

  function updateDigitCounter() {
    const expected = engine.REGIONS[state.region].digits;
    els.ticketInput.placeholder = expected === 6 ? 'Ví dụ: 123456' : 'Ví dụ: 12345';

    const tokens = parseTicketInput(els.ticketInput.value);
    if (tokens.length <= 1) {
      const len = tokens[0] ? tokens[0].length : 0;
      els.digitCounter.textContent = `${len} / ${expected} số`;
      els.digitCounter.classList.toggle('ready', len === expected);
    } else {
      const validCount = tokens.filter((t) => t.length === expected).length;
      els.digitCounter.textContent = `${tokens.length} vé (${validCount} hợp lệ)`;
      els.digitCounter.classList.toggle('ready', validCount === tokens.length);
    }
  }

  function handleCheckSubmit(e) {
    if (e) e.preventDefault();
    const draw = getActiveProvinceDraw();
    if (!draw) return;

    const tokens = parseTicketInput(els.ticketInput.value);
    const qty = Math.max(1, parseInt(els.ticketQty.value, 10) || 1);

    if (tokens.length === 0) {
      renderResults([{ valid: false, error: 'Vui lòng nhập dãy số trên tờ vé của bạn.' }]);
      els.ticketInput.focus();
      return;
    }

    state.matchedHighlight.clear();
    const results = tokens.map((ticket) => engine.checkTicket(ticket, draw, qty));

    let anyWin = false;
    results.forEach((res) => {
      if (res.valid && res.won) {
        anyWin = true;
        res.matches.forEach((m) => {
          const highlightKey =
            m.prizeKey === 'phu_db' || m.prizeKey === 'khuyen_khich' ? 'db:0' : `${m.prizeKey}:${m.prizeIndex}`;
          state.matchedHighlight.add(highlightKey);
        });
      }
      if (res.valid) {
        addHistoryItem(res);
      }
    });

    renderBoard();
    renderResults(results);
    renderHistory();

    if (anyWin) {
      launchConfetti();
    }
  }

  function renderResults(results) {
    els.resultContainer.innerHTML = '';
    els.resultContainer.classList.remove('hidden');

    results.forEach((res) => {
      const card = document.createElement('div');
      if (!res.valid) {
        card.className = 'result-card error';
        card.innerHTML = `<p class="result-title">Không thể dò vé</p><p style="margin:6px 0 0;font-size:13.5px;">${escapeHtml(
          res.error
        )}</p>`;
        els.resultContainer.appendChild(card);
        return;
      }

      if (res.won) {
        card.className = 'result-card win';
        const matchHtml = res.matches
          .map(
            (m) => `
          <li class="match-item">
            <div>
              <div class="match-label">${escapeHtml(m.prizeLabel)}</div>
              <div class="match-sub">${
                m.note ? escapeHtml(m.note) : `Trùng số <strong>${escapeHtml(m.matchedNumber)}</strong>`
              }</div>
            </div>
            <div class="match-amount">${engine.formatVND(m.amount)}</div>
          </li>`
          )
          .join('');

        const qtyNote = res.quantity > 1 ? ` (x${res.quantity} tờ)` : '';
        const taxHtml =
          res.totalTax > 0
            ? `<div class="payout-row"><span>Thuế TNCN (10% phần vượt 10 triệu/tờ):</span><strong>- ${engine.formatVND(
                res.totalTax
              )}</strong></div>`
            : `<div class="payout-row"><span>Thuế TNCN:</span><span>Miễn thuế (≤ 10 triệu/tờ)</span></div>`;

        card.innerHTML = `
          <div class="result-head">
            <p class="result-title">Chúc mừng! Vé của bạn đã trúng giải!</p>
            <span class="ticket-pill">${escapeHtml(res.ticket)}</span>
          </div>
          <ul class="match-list">${matchHtml}</ul>
          <div class="payout-summary">
            <div class="payout-row">
              <span>Tổng giá trị giải thưởng${qtyNote}:</span>
              <strong>${engine.formatVND(res.totalGross)}</strong>
            </div>
            ${taxHtml}
            <div class="payout-row net">
              <span>Tiền thực lãnh dự kiến:</span>
              <span>${engine.formatVND(res.totalNet)}</span>
            </div>
          </div>
        `;
      } else {
        card.className = 'result-card lose';
        card.innerHTML = `
          <div class="result-head">
            <p class="result-title">Rất tiếc, vé chưa trúng giải</p>
            <span class="ticket-pill">${escapeHtml(res.ticket)}</span>
          </div>
          <p style="margin:8px 0 0;font-size:13.5px;color:var(--text-muted);">
            Đã dò đài <strong>${escapeHtml(res.provinceName)}</strong> (${engine.formatDateVN(
          res.date
        )}). Chúc bạn may mắn ở kỳ quay tiếp theo!
          </p>
        `;
      }

      els.resultContainer.appendChild(card);
    });
  }

  function addHistoryItem(res) {
    const entry = {
      id: Date.now() + Math.random(),
      ticket: res.ticket,
      region: res.region,
      date: res.date,
      provinceCode: state.provinceCode,
      provinceName: res.provinceName,
      won: res.won,
      quantity: res.quantity,
      totalNet: res.totalNet,
      topPrize: res.won ? res.matches[0].prizeLabel : null
    };
    state.history.unshift(entry);
    state.history = state.history.slice(0, 20);
    saveHistory();
  }

  function renderHistory() {
    if (!state.history.length) {
      els.historyList.innerHTML = '<p class="empty-note">Chưa có lịch sử dò vé nào.</p>';
      return;
    }

    els.historyList.innerHTML = '';
    state.history.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'history-item';
      row.title = 'Bấm để dò lại vé này';

      const badgeText = item.won
        ? `${item.topPrize} • ${engine.formatVND(item.totalNet)}`
        : 'Không trúng';

      row.innerHTML = `
        <div class="history-left">
          <span class="history-ticket">${escapeHtml(item.ticket)}${
        item.quantity > 1 ? ` <small>(x${item.quantity})</small>` : ''
      }</span>
          <span class="history-meta">${escapeHtml(item.provinceName)} • ${item.date}</span>
        </div>
        <span class="history-badge ${item.won ? 'win' : 'lose'}">${escapeHtml(badgeText)}</span>
      `;

      row.addEventListener('click', async () => {
        state.region = item.region;
        state.date = item.date;
        state.provinceCode = item.provinceCode;
        els.drawDate.value = item.date;
        els.ticketInput.value = item.ticket;
        els.ticketQty.value = item.quantity || 1;
        syncRegionTabs();
        await loadDayResults();
        handleCheckSubmit();
      });

      els.historyList.appendChild(row);
    });
  }

  function handleDemoWin() {
    const draw = getActiveProvinceDraw();
    if (!draw || !draw.prizes) return;

    const dbNum = (draw.prizes.db && draw.prizes.db[0]) || '';
    const g1Num = (draw.prizes.g1 && draw.prizes.g1[0]) || '';
    const g8Or7 = state.region === 'mb' ? draw.prizes.g7[0] : draw.prizes.g8[0];

    const candidates = [];
    if (dbNum) candidates.push(dbNum); // Giải Đặc Biệt

    if (state.region !== 'mb' && dbNum.length === 6) {
      // Giải Phụ Đặc Biệt: đổi số đầu tiên
      const diffFirst = String((Number(dbNum[0]) + 1) % 10);
      candidates.push(diffFirst + dbNum.slice(1));
      // Giải Khuyến Khích: giữ số đầu, đổi số cuối
      const diffLast = String((Number(dbNum[5]) + 1) % 10);
      candidates.push(dbNum.slice(0, 5) + diffLast);
    }

    if (g1Num) {
      candidates.push(state.region === 'mb' ? g1Num : '8' + g1Num);
    }
    if (g8Or7) {
      const pad = state.region === 'mb' ? '777' : '9999';
      candidates.push(pad + g8Or7);
    }

    const chosen = candidates[state.demoCycleIndex % candidates.length];
    state.demoCycleIndex++;
    els.ticketInput.value = chosen;
    updateDigitCounter();
    handleCheckSubmit();
  }

  // Manual KQXS modal
  function openManualModal() {
    const draw = getActiveProvinceDraw();
    if (!draw) return;

    els.manualModalSub.textContent = `${draw.name} — ${engine.formatDateVN(state.date)} (cách nhiều số bằng dấu cách)`;
    els.manualFields.innerHTML = '';

    const specs = engine.PRIZE_SPECS[state.region];
    specs.forEach((spec) => {
      const row = document.createElement('div');
      row.className = 'manual-row';
      const val = ((draw.prizes && draw.prizes[spec.key]) || []).join(' ');
      row.innerHTML = `
        <label for="manual_${spec.key}">${spec.label} (${spec.digits} số)</label>
        <input type="text" id="manual_${spec.key}" name="${spec.key}" value="${escapeHtml(val)}" placeholder="Nhập ${spec.count} số..." />
      `;
      els.manualFields.appendChild(row);
    });

    els.manualModal.classList.remove('hidden');
  }

  function closeManualModal() {
    els.manualModal.classList.add('hidden');
  }

  function saveManualModal(e) {
    e.preventDefault();
    const draw = getActiveProvinceDraw();
    if (!draw) return;

    const specs = engine.PRIZE_SPECS[state.region];
    const newPrizes = {};
    specs.forEach((spec) => {
      const input = els.manualFields.querySelector(`input[name="${spec.key}"]`);
      const nums = String(input ? input.value : '')
        .split(/[\s,\-]+/)
        .map((s) => s.replace(/\D/g, ''))
        .filter(Boolean);
      newPrizes[spec.key] = nums;
    });

    const key = getOverrideKey(state.region, state.date, draw.code);
    state.manualOverrides[key] = newPrizes;
    state.matchedHighlight.clear();
    closeManualModal();
    renderBoard();
    syncSourceBadge();
    if (parseTicketInput(els.ticketInput.value).length > 0) {
      handleCheckSubmit();
    }
  }

  function resetManualOverride() {
    const draw = getActiveProvinceDraw();
    if (!draw) return;
    const key = getOverrideKey(state.region, state.date, draw.code);
    delete state.manualOverrides[key];
    state.matchedHighlight.clear();
    closeManualModal();
    renderBoard();
    syncSourceBadge();
  }

  function syncRegionTabs() {
    els.regionTabs.forEach((tab) => {
      const active = tab.dataset.region === state.region;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Lightweight confetti celebration
  function launchConfetti() {
    const canvas = els.confettiCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const colors = ['#c81e1e', '#f59e0b', '#fde047', '#16a34a', '#2563eb', '#ec4899'];
    const pieces = Array.from({ length: 90 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * 140,
      w: 6 + Math.random() * 6,
      h: 10 + Math.random() * 6,
      vx: (Math.random() - 0.5) * 4,
      vy: 3 + Math.random() * 4.5,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.2,
      color: colors[Math.floor(Math.random() * colors.length)]
    }));

    let frames = 0;
    function tick() {
      frames++;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.06;
        p.rot += p.vrot;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      if (frames < 110) {
        requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    requestAnimationFrame(tick);
  }

  // Toast helper
  function showToast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      els.toast.classList.add('hidden');
    }, 3200);
  }

  // Camera & Ticket Scanner workflow
  function stopCameraStream() {
    if (state.cameraStream) {
      state.cameraStream.getTracks().forEach((t) => t.stop());
      state.cameraStream = null;
    }
    if (els.cameraVideo) {
      els.cameraVideo.srcObject = null;
    }
  }

  async function startLiveCamera() {
    els.cameraStage.classList.remove('hidden');
    els.reviewStage.classList.add('hidden');
    els.cameraFallback.classList.add('hidden');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      els.cameraFallbackMsg.textContent =
        'Trình duyệt không hỗ trợ mở camera trực tiếp trên kết nối hiện tại. Hãy bấm "Mở máy ảnh điện thoại" bên dưới để chụp vé số ngay!';
      els.cameraFallback.classList.remove('hidden');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      });
      state.cameraStream = stream;
      els.cameraVideo.srcObject = stream;
      await els.cameraVideo.play();
    } catch {
      els.cameraFallbackMsg.textContent =
        'Không thể bật camera trực tiếp (chưa cấp quyền hoặc máy không có camera). Bạn vẫn có thể chụp bằng máy ảnh gốc của điện thoại hoặc thử ảnh vé mẫu!';
      els.cameraFallback.classList.remove('hidden');
    }
  }

  function openScannerModal() {
    els.scannerModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    startLiveCamera();
  }

  function closeScannerModal() {
    stopCameraStream();
    els.scannerModal.classList.add('hidden');
    document.body.style.overflow = '';
  }

  async function applyScannedResultAndCheck(ticketNumber, parsedMeta) {
    let needReload = false;

    if (parsedMeta && parsedMeta.date && /^\d{4}-\d{2}-\d{2}$/.test(parsedMeta.date)) {
      if (parsedMeta.date !== state.date) {
        state.date = parsedMeta.date;
        els.drawDate.value = parsedMeta.date;
        needReload = true;
      }
    }

    if (parsedMeta && parsedMeta.province) {
      if (parsedMeta.province.region !== state.region) {
        state.region = parsedMeta.province.region;
        syncRegionTabs();
        needReload = true;
      }
      state.provinceCode = parsedMeta.province.code;
    }

    if (needReload) {
      await loadDayResults();
    } else if (parsedMeta && parsedMeta.province) {
      renderProvinces();
      renderBoard();
      syncSourceBadge();
    }

    els.ticketInput.value = ticketNumber;
    updateDigitCounter();
    closeScannerModal();
    handleCheckSubmit();

    if (els.resultContainer && !els.resultContainer.classList.contains('hidden')) {
      els.resultContainer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    showToast(`Đã quét vé ${ticketNumber} — Dò xong!`);
  }

  async function processTicketImageElement(sourceEl, previewDataUrl, demoFallbackText) {
    stopCameraStream();
    els.scannerModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    els.cameraStage.classList.add('hidden');
    els.reviewStage.classList.remove('hidden');

    els.capturedPreview.src = previewDataUrl;
    els.scanLoadingOverlay.classList.remove('hidden');
    els.scanProgressText.textContent = 'Đang phân tích ảnh tờ vé số...';
    els.scanFeedback.className = 'scan-feedback';
    els.scanFeedback.textContent = 'Đang đọc dãy số, đài và ngày mở thưởng...';
    els.candidateChips.classList.add('hidden');
    els.candidateChips.innerHTML = '';
    els.scanConfirmInput.value = '';

    const ocrResult = await scanner.recognizeTicketImage(sourceEl, state.region, (msg) => {
      els.scanProgressText.textContent = msg;
    });

    let parsed = ocrResult.parsed;

    // If running demo ticket while offline (CDN unreachable), parse the demo ticket text directly
    if ((!parsed || !parsed.bestTicket) && demoFallbackText) {
      parsed = scanner.parseTicketText(demoFallbackText, state.region);
    }

    els.scanLoadingOverlay.classList.add('hidden');

    if (parsed && parsed.bestTicket) {
      els.scanConfirmInput.value = parsed.bestTicket;

      if (parsed.ticketCandidates && parsed.ticketCandidates.length > 1) {
        els.candidateChips.classList.remove('hidden');
        parsed.ticketCandidates.forEach((cand) => {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'candidate-chip';
          chip.textContent = cand;
          chip.addEventListener('click', () => {
            els.scanConfirmInput.value = cand;
            applyScannedResultAndCheck(cand, parsed);
          });
          els.candidateChips.appendChild(chip);
        });
      }

      els.scanFeedback.className = 'scan-feedback ok';
      els.scanFeedback.textContent = `Đã nhận diện số vé ${parsed.bestTicket}. Đang tự động dò kết quả...`;

      // Auto-check after a short visual beat so user sees the captured ticket & detected number
      setTimeout(() => {
        if (!els.scannerModal.classList.contains('hidden')) {
          applyScannedResultAndCheck(parsed.bestTicket, parsed);
        }
      }, 650);
      return;
    }

    // Fallback when blurry or offline: keep captured photo visible right above numeric keypad
    els.scanFeedback.className = 'scan-feedback warn';
    els.scanFeedback.textContent = ocrResult.offline
      ? 'Đang ở chế độ ngoại tuyến (không tải được OCR trực tuyến). Hãy nhìn ảnh vé vừa chụp phía trên và nhập nhanh dãy số bên dưới để dò ngay!'
      : 'Ảnh hơi mờ hoặc chói sáng nên chưa đọc chắc chắn dãy số. Bạn có thể nhìn ảnh trên để nhập nhanh hoặc bấm "Chụp lại".';
    els.scanConfirmInput.focus();
  }

  function handleCaptureFromVideo() {
    const video = els.cameraVideo;
    if (!video || !video.videoWidth || !video.videoHeight) {
      els.nativeCameraInput.click();
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    processTicketImageElement(canvas, dataUrl, null);
  }

  function handleFileInputChange(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      const img = new Image();
      img.onload = () => {
        processTicketImageElement(img, dataUrl, null);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }

  function handleDemoTicketScan() {
    const draw = getActiveProvinceDraw();
    if (!draw || !draw.prizes) return;
    const dbNum = (draw.prizes.db && draw.prizes.db[0]) || (state.region === 'mb' ? '12345' : '123456');
    const demo = scanner.generateDemoTicketImage(draw, dbNum);
    processTicketImageElement(demo.canvas, demo.dataUrl, demo.expectedText);
  }

  // Event bindings
  els.regionTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const nextRegion = tab.dataset.region;
      if (nextRegion === state.region) return;
      state.region = nextRegion;
      state.provinceCode = null;
      syncRegionTabs();
      loadDayResults();
    });
  });

  els.drawDate.value = state.date;
  els.drawDate.addEventListener('change', () => {
    if (els.drawDate.value) {
      state.date = els.drawDate.value;
      state.provinceCode = null;
      loadDayResults();
    }
  });

  els.ticketInput.addEventListener('input', updateDigitCounter);
  els.checkForm.addEventListener('submit', handleCheckSubmit);
  els.btnDemoWin.addEventListener('click', handleDemoWin);
  els.btnClearInput.addEventListener('click', () => {
    els.ticketInput.value = '';
    els.ticketQty.value = 1;
    state.matchedHighlight.clear();
    els.resultContainer.classList.add('hidden');
    updateDigitCounter();
    renderBoard();
    els.ticketInput.focus();
  });

  els.digitViewToggle.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    state.digitView = btn.dataset.view;
    els.digitViewToggle.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', b === btn);
    });
    renderBoard();
  });

  els.btnClearHistory.addEventListener('click', () => {
    state.history = [];
    saveHistory();
    renderHistory();
  });

  els.btnOpenManual.addEventListener('click', openManualModal);
  els.btnCloseManual.addEventListener('click', closeManualModal);
  els.btnCancelManual.addEventListener('click', closeManualModal);
  els.btnResetManual.addEventListener('click', resetManualOverride);
  els.manualForm.addEventListener('submit', saveManualModal);
  els.manualModal.addEventListener('click', (e) => {
    if (e.target === els.manualModal) closeManualModal();
  });

  // Scanner & Mobile bindings
  els.btnOpenScanner.addEventListener('click', openScannerModal);
  els.btnMobileScan.addEventListener('click', openScannerModal);
  els.btnMobileBoard.addEventListener('click', () => {
    els.boardSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  els.btnQuickNativeCam.addEventListener('click', () => els.nativeCameraInput.click());
  els.btnQuickGallery.addEventListener('click', () => els.galleryInput.click());
  els.btnQuickDemoScan.addEventListener('click', handleDemoTicketScan);

  els.btnCloseScanner.addEventListener('click', closeScannerModal);
  els.scannerModal.addEventListener('click', (e) => {
    if (e.target === els.scannerModal) closeScannerModal();
  });
  els.btnCapturePhoto.addEventListener('click', handleCaptureFromVideo);
  els.btnScannerGallery.addEventListener('click', () => els.galleryInput.click());
  els.btnScannerDemo.addEventListener('click', handleDemoTicketScan);
  els.btnFallbackNativeCam.addEventListener('click', () => els.nativeCameraInput.click());
  els.btnFallbackGallery.addEventListener('click', () => els.galleryInput.click());
  els.btnFallbackDemo.addEventListener('click', handleDemoTicketScan);
  els.btnRetakePhoto.addEventListener('click', startLiveCamera);
  els.btnReviewNativeCam.addEventListener('click', () => els.nativeCameraInput.click());

  els.btnConfirmAndCheck.addEventListener('click', () => {
    const val = String(els.scanConfirmInput.value || '').replace(/\D/g, '');
    if (!val) {
      els.scanConfirmInput.focus();
      return;
    }
    applyScannedResultAndCheck(val, null);
  });
  els.scanConfirmInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      els.btnConfirmAndCheck.click();
    }
  });

  els.nativeCameraInput.addEventListener('change', handleFileInputChange);
  els.galleryInput.addEventListener('change', handleFileInputChange);

  // Boot
  renderHistory();
  loadDayResults();
})();
