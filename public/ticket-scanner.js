(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TicketScanner = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Normalized Vietnamese province keywords for auto-detection from OCR text
  const PROVINCE_KEYWORDS = [
    { region: 'mn', code: 'hcm', keys: ['tp.hcm', 'tp hcm', 'ho chi minh', 'thanh pho'] },
    { region: 'mn', code: 'tg', keys: ['tien giang'] },
    { region: 'mn', code: 'kg', keys: ['kien giang'] },
    { region: 'mn', code: 'dl', keys: ['da lat', 'lam dong'] },
    { region: 'mn', code: 'dt', keys: ['dong thap'] },
    { region: 'mn', code: 'cm', keys: ['ca mau'] },
    { region: 'mn', code: 'btr', keys: ['ben tre'] },
    { region: 'mn', code: 'vt', keys: ['vung tau', 'ba ria'] },
    { region: 'mn', code: 'bl', keys: ['bac lieu'] },
    { region: 'mn', code: 'dn', keys: ['dong nai'] },
    { region: 'mn', code: 'ct', keys: ['can tho'] },
    { region: 'mn', code: 'st', keys: ['soc trang'] },
    { region: 'mn', code: 'tn', keys: ['tay ninh'] },
    { region: 'mn', code: 'ag', keys: ['an giang'] },
    { region: 'mn', code: 'bth', keys: ['binh thuan'] },
    { region: 'mn', code: 'vl', keys: ['vinh long'] },
    { region: 'mn', code: 'bd', keys: ['binh duong'] },
    { region: 'mn', code: 'tv', keys: ['tra vinh'] },
    { region: 'mn', code: 'la', keys: ['long an'] },
    { region: 'mn', code: 'bp', keys: ['binh phuoc'] },
    { region: 'mn', code: 'hg', keys: ['hau giang'] },
    { region: 'mt', code: 'kt', keys: ['kon tum'] },
    { region: 'mt', code: 'kh', keys: ['khanh hoa'] },
    { region: 'mt', code: 'tth', keys: ['thua thien hue', 'hue'] },
    { region: 'mt', code: 'py', keys: ['phu yen'] },
    { region: 'mt', code: 'dlk', keys: ['dak lak', 'dac lac'] },
    { region: 'mt', code: 'qna', keys: ['quang nam'] },
    { region: 'mt', code: 'dng', keys: ['da nang'] },
    { region: 'mt', code: 'bdi', keys: ['binh dinh'] },
    { region: 'mt', code: 'qt', keys: ['quang tri'] },
    { region: 'mt', code: 'qb', keys: ['quang binh'] },
    { region: 'mt', code: 'gl', keys: ['gia lai'] },
    { region: 'mt', code: 'nt', keys: ['ninh thuan'] },
    { region: 'mt', code: 'qng', keys: ['quang ngai'] },
    { region: 'mt', code: 'dno', keys: ['dak nong'] },
    { region: 'mb', code: 'mb', keys: ['mien bac', 'thu do', 'ha noi', 'thai binh', 'quang ninh', 'bac ninh', 'hai phong', 'nam dinh'] }
  ];

  function removeDiacritics(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase();
  }

  /**
   * Parse OCR text from a Vietnamese lottery ticket to extract:
   * - ticketCandidates: array of 6-digit (or 5-digit for MB) strings
   * - province: { region, code } | null
   * - date: 'YYYY-MM-DD' | null
   */
  function parseTicketText(rawText, fallbackRegion = 'mn') {
    const text = String(rawText || '');
    const normalized = removeDiacritics(text);

    // 1. Detect province & region
    let detectedProvince = null;
    for (const item of PROVINCE_KEYWORDS) {
      if (item.keys.some((k) => normalized.includes(k))) {
        detectedProvince = { region: item.region, code: item.code };
        break;
      }
    }

    const targetRegion = detectedProvince ? detectedProvince.region : fallbackRegion;
    const expectedDigits = targetRegion === 'mb' ? 5 : 6;

    // 2. Detect date (DD/MM/YYYY or DD-MM-YYYY)
    let detectedDate = null;
    const dateMatch = text.match(/\b(0?[1-9]|[12]\d|3[01])\s*[\/\-.]\s*(0?[1-9]|1[0-2])\s*[\/\-.]\s*(20\d{2})\b/);
    if (dateMatch) {
      const dd = String(dateMatch[1]).padStart(2, '0');
      const mm = String(dateMatch[2]).padStart(2, '0');
      const yyyy = dateMatch[3];
      detectedDate = `${yyyy}-${mm}-${dd}`;
    }

    // 3. Extract candidate ticket numbers
    // Remove dates and price strings like 10.000 before scanning for ticket numbers
    const cleanedForDigits = text
      .replace(/\b\d{1,2}\s*[\/\-.]\s*\d{1,2}\s*[\/\-.]\s*20\d{2}\b/g, ' ')
      .replace(/10[.,]000/g, ' ')
      .replace(/2[.,]000[.,]000[.,]000/g, ' ');

    const candidates = new Set();

    // Exact N-digit sequences (including space-separated digits like "1 2 3 4 5 6")
    const spacedRegex =
      expectedDigits === 6
        ? /(?<!\d)(\d[\s\-]?\d[\s\-]?\d[\s\-]?\d[\s\-]?\d[\s\-]?\d)(?!\d)/g
        : /(?<!\d)(\d[\s\-]?\d[\s\-]?\d[\s\-]?\d[\s\-]?\d)(?!\d)/g;

    let m;
    while ((m = spacedRegex.exec(cleanedForDigits)) !== null) {
      const digits = m[1].replace(/\D/g, '');
      if (digits.length === expectedDigits) {
        candidates.add(digits);
      }
    }

    // Also try line-by-line stripping non-digits (good when OCR inserts stray symbols)
    cleanedForDigits.split(/\n+/).forEach((line) => {
      const onlyDigits = line.replace(/\D/g, '');
      if (onlyDigits.length === expectedDigits) {
        candidates.add(onlyDigits);
      }
    });

    return {
      ticketCandidates: Array.from(candidates),
      bestTicket: Array.from(candidates)[0] || '',
      province: detectedProvince,
      date: detectedDate
    };
  }

  // Lazy-load Tesseract.js from CDN (only when browser is online)
  let tesseractPromise = null;
  function loadTesseract() {
    if (typeof window === 'undefined') return Promise.reject(new Error('Browser only'));
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (tesseractPromise) return tesseractPromise;

    tesseractPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      script.async = true;
      const timer = setTimeout(() => {
        tesseractPromise = null;
        reject(new Error('OCR_TIMEOUT'));
      }, 6000);

      script.onload = () => {
        clearTimeout(timer);
        if (window.Tesseract) resolve(window.Tesseract);
        else {
          tesseractPromise = null;
          reject(new Error('OCR_LOAD_FAILED'));
        }
      };
      script.onerror = () => {
        clearTimeout(timer);
        tesseractPromise = null;
        reject(new Error('OCR_OFFLINE'));
      };
      document.head.appendChild(script);
    });

    return tesseractPromise;
  }

  /**
   * Preprocess an image (HTMLImageElement or HTMLCanvasElement) for cleaner digit OCR:
   * resize to optimal width, convert to high-contrast grayscale.
   */
  function preprocessForOcr(sourceEl) {
    const srcW = sourceEl.videoWidth || sourceEl.naturalWidth || sourceEl.width;
    const srcH = sourceEl.videoHeight || sourceEl.naturalHeight || sourceEl.height;
    const maxW = 1100;
    const scale = srcW > maxW ? maxW / srcW : 1;
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(sourceEl, 0, 0, w, h);

    // High-contrast grayscale stretch
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      // Boost contrast around midpoint
      const contrasted = Math.max(0, Math.min(255, (gray - 128) * 1.45 + 128));
      data[i] = contrasted;
      data[i + 1] = contrasted;
      data[i + 2] = contrasted;
    }
    ctx.putImageData(imgData, 0, 0);
    return canvas;
  }

  /**
   * Run OCR on a canvas/image/dataURL.
   * Returns { ok, parsed, rawText, offline }
   */
  async function recognizeTicketImage(sourceEl, fallbackRegion, onProgress) {
    try {
      if (onProgress) onProgress('Đang khởi động bộ nhận diện chữ số...');
      const Tesseract = await loadTesseract();
      const processedCanvas = preprocessForOcr(sourceEl);

      if (onProgress) onProgress('Đang đọc dãy số trên tờ vé...');
      const result = await Tesseract.recognize(processedCanvas, 'eng', {
        logger: (m) => {
          if (m.status === 'recognizing text' && onProgress) {
            const pct = Math.round((m.progress || 0) * 100);
            onProgress(`Đang quét vé số... ${pct}%`);
          }
        }
      });

      const rawText = (result && result.data && result.data.text) || '';
      const parsed = parseTicketText(rawText, fallbackRegion);
      return { ok: true, parsed, rawText, offline: false };
    } catch (err) {
      return {
        ok: false,
        offline: true,
        error: err && err.message ? err.message : 'OCR_UNAVAILABLE',
        parsed: { ticketCandidates: [], bestTicket: '', province: null, date: null },
        rawText: ''
      };
    }
  }

  /**
   * Generate a realistic synthetic Vietnamese lottery ticket image on canvas
   * for instant testing/demo without needing a physical ticket.
   */
  function generateDemoTicketImage(draw, ticketNumber) {
    const canvas = document.createElement('canvas');
    canvas.width = 760;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');

    // Warm paper background
    const grad = ctx.createLinearGradient(0, 0, 760, 360);
    grad.addColorStop(0, '#fffbeb');
    grad.addColorStop(0.5, '#fef3c7');
    grad.addColorStop(1, '#fde68a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 760, 360);

    // Decorative border
    ctx.strokeStyle = '#b91c1c';
    ctx.lineWidth = 6;
    ctx.strokeRect(14, 14, 732, 332);
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, 712, 312);

    // Header band
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(24, 24, 712, 66);

    ctx.fillStyle = '#fef3c7';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`XỔ SỐ KIẾN THIẾT ${String(draw.name || '').toUpperCase()}`, 380, 66);

    // Date & denomination
    const dParts = String(draw.date || '').split('-');
    const vnDate = dParts.length === 3 ? `${dParts[2]}/${dParts[1]}/${dParts[0]}` : draw.date;
    ctx.fillStyle = '#7c2d12';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(`Ngày mở thưởng: ${vnDate}   •   Mệnh giá: 10.000đ`, 380, 128);

    // White box for the big ticket number
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(90, 155, 580, 118);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 3;
    ctx.strokeRect(90, 155, 580, 118);

    // Big crisp ticket digits
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 74px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(ticketNumber).split('').join(' '), 380, 238);

    // Footer text
    ctx.fillStyle = '#92400e';
    ctx.font = '600 16px sans-serif';
    ctx.fillText('VÉ SỐ MẪU KIỂM THỬ — GIẢI ĐẶC BIỆT 2 TỶ ĐỒNG', 380, 312);

    return {
      canvas,
      dataUrl: canvas.toDataURL('image/png'),
      expectedText: `XO SO KIEN THIET ${draw.name}\nNgay ${vnDate}\n${ticketNumber}`
    };
  }

  return {
    removeDiacritics,
    parseTicketText,
    recognizeTicketImage,
    generateDemoTicketImage
  };
});
