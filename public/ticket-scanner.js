(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TicketScanner = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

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
    {
      region: 'mb',
      code: 'mb',
      keys: ['mien bac', 'thu do', 'ha noi', 'thai binh', 'quang ninh', 'bac ninh', 'hai phong', 'nam dinh']
    }
  ];

  function removeDiacritics(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase();
  }

  function parseTicketText(rawText, fallbackRegion = 'mn') {
    const text = String(rawText || '');
    const normalized = removeDiacritics(text);

    let detectedProvince = null;
    for (const item of PROVINCE_KEYWORDS) {
      if (item.keys.some((k) => normalized.includes(k))) {
        detectedProvince = { region: item.region, code: item.code };
        break;
      }
    }

    const targetRegion = detectedProvince ? detectedProvince.region : fallbackRegion;
    const expectedDigits = targetRegion === 'mb' ? 5 : 6;

    let detectedDate = null;
    const dateMatch = text.match(/\b(0?[1-9]|[12]\d|3[01])\s*[\/\-.]\s*(0?[1-9]|1[0-2])\s*[\/\-.]\s*(20\d{2})\b/);
    if (dateMatch) {
      const dd = String(dateMatch[1]).padStart(2, '0');
      const mm = String(dateMatch[2]).padStart(2, '0');
      const yyyy = dateMatch[3];
      detectedDate = `${yyyy}-${mm}-${dd}`;
    }

    const cleanedForDigits = text
      .replace(/\b\d{1,2}\s*[\/\-.]\s*\d{1,2}\s*[\/\-.]\s*20\d{2}\b/g, ' ')
      .replace(/10[.,]000/g, ' ')
      .replace(/2[.,]000[.,]000[.,]000/g, ' ');

    const candidates = new Set();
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
      }, 8000);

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
   * Crop a live <video> element to the exact central guide-frame ROI,
   * accounting for CSS object-fit: cover scaling.
   */
  function cropVideoToGuideFrame(videoEl, frameWidthRatio = 0.86, frameHeightRatio = 0.44) {
    const vw = videoEl.videoWidth;
    const vh = videoEl.videoHeight;
    const rect = videoEl.getBoundingClientRect();
    const cw = rect.width || vw;
    const ch = rect.height || vh;

    // Compute visible video sub-rect under object-fit: cover
    const videoAspect = vw / vh;
    const boxAspect = cw / ch;
    let visX = 0;
    let visY = 0;
    let visW = vw;
    let visH = vh;

    if (videoAspect > boxAspect) {
      visW = vh * boxAspect;
      visX = (vw - visW) / 2;
    } else {
      visH = vw / boxAspect;
      visY = (vh - visH) / 2;
    }

    const cropW = Math.max(1, Math.round(visW * frameWidthRatio));
    const cropH = Math.max(1, Math.round(visH * frameHeightRatio));
    const cropX = Math.max(0, Math.round(visX + (visW - cropW) / 2));
    const cropY = Math.max(0, Math.round(visY + (visH - cropH) / 2));

    const canvas = document.createElement('canvas');
    canvas.width = cropW;
    canvas.height = cropH;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(videoEl, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

    return {
      canvas,
      dataUrl: canvas.toDataURL('image/jpeg', 0.92)
    };
  }

  /**
   * Otsu threshold binarization + grayscale preprocessing for clean digit OCR.
   */
  function preprocessForOcr(sourceEl, binarize = true) {
    const srcW = sourceEl.videoWidth || sourceEl.naturalWidth || sourceEl.width;
    const srcH = sourceEl.videoHeight || sourceEl.naturalHeight || sourceEl.height;
    const maxW = 960;
    const scale = srcW > maxW ? maxW / srcW : 1;
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(sourceEl, 0, 0, w, h);

    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const hist = new Uint32Array(256);
    const grays = new Uint8Array(w * h);

    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      const g = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
      grays[p] = g;
      hist[g]++;
    }

    if (binarize) {
      // Compute Otsu threshold
      const total = w * h;
      let sum = 0;
      for (let t = 0; t < 256; t++) sum += t * hist[t];
      let sumB = 0;
      let wB = 0;
      let maxVar = 0;
      let threshold = 128;
      for (let t = 0; t < 256; t++) {
        wB += hist[t];
        if (wB === 0) continue;
        const wF = total - wB;
        if (wF === 0) break;
        sumB += t * hist[t];
        const mB = sumB / wB;
        const mF = (sum - sumB) / wF;
        const between = wB * wF * (mB - mF) * (mB - mF);
        if (between > maxVar) {
          maxVar = between;
          threshold = t;
        }
      }

      for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        const v = grays[p] > threshold ? 255 : 0;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
      }
    } else {
      for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        const contrasted = Math.max(0, Math.min(255, (grays[p] - 128) * 1.45 + 128));
        data[i] = contrasted;
        data[i + 1] = contrasted;
        data[i + 2] = contrasted;
      }
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas;
  }

  /**
   * Run OCR on a ticket image or cropped digit strip.
   * When options.digitsOnly is true, uses Tesseract digit whitelist (0-9) for speed & accuracy.
   */
  async function recognizeTicketImage(sourceEl, fallbackRegion, onProgress, options = {}) {
    const digitsOnly = Boolean(options.digitsOnly);
    try {
      if (onProgress) onProgress('Đang khởi động bộ nhận diện chữ số...');
      const Tesseract = await loadTesseract();
      const processedCanvas = preprocessForOcr(sourceEl, digitsOnly);

      if (onProgress) onProgress(digitsOnly ? 'Đang đọc dãy số trong khung...' : 'Đang đọc thông tin trên tờ vé...');

      const worker = await Tesseract.createWorker('eng', 1, {
        logger: (m) => {
          if (m.status === 'recognizing text' && onProgress) {
            const pct = Math.round((m.progress || 0) * 100);
            onProgress(`Đang quét vé số... ${pct}%`);
          }
        }
      });

      let rawText = '';
      try {
        if (digitsOnly) {
          await worker.setParameters({
            tessedit_char_whitelist: '0123456789 ',
            tessedit_pageseg_mode: '6'
          });
        }
        const result = await worker.recognize(processedCanvas);
        rawText = (result && result.data && result.data.text) || '';
      } finally {
        await worker.terminate();
      }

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

  function generateDemoTicketImage(draw, ticketNumber) {
    const canvas = document.createElement('canvas');
    canvas.width = 760;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 760, 360);
    grad.addColorStop(0, '#fffbeb');
    grad.addColorStop(0.5, '#fef3c7');
    grad.addColorStop(1, '#fde68a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 760, 360);

    ctx.strokeStyle = '#b91c1c';
    ctx.lineWidth = 6;
    ctx.strokeRect(14, 14, 732, 332);
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, 712, 312);

    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(24, 24, 712, 66);

    ctx.fillStyle = '#fef3c7';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`XỔ SỐ KIẾN THIẾT ${String(draw.name || '').toUpperCase()}`, 380, 66);

    const dParts = String(draw.date || '').split('-');
    const vnDate = dParts.length === 3 ? `${dParts[2]}/${dParts[1]}/${dParts[0]}` : draw.date;
    ctx.fillStyle = '#7c2d12';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(`Ngày mở thưởng: ${vnDate}   •   Mệnh giá: 10.000đ`, 380, 128);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(90, 155, 580, 118);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 3;
    ctx.strokeRect(90, 155, 580, 118);

    ctx.fillStyle = '#111827';
    ctx.font = 'bold 74px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(ticketNumber).split('').join(' '), 380, 238);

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
    cropVideoToGuideFrame,
    recognizeTicketImage,
    generateDemoTicketImage
  };
});
