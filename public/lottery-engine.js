(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LotteryEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const REGIONS = {
    mn: { id: 'mn', name: 'Miền Nam', shortName: 'XSMN', digits: 6, drawTime: '16:15' },
    mt: { id: 'mt', name: 'Miền Trung', shortName: 'XSMT', digits: 6, drawTime: '17:15' },
    mb: { id: 'mb', name: 'Miền Bắc', shortName: 'XSMB', digits: 5, drawTime: '18:15' }
  };

  // 0 = Chủ Nhật, 1 = Thứ 2, ..., 6 = Thứ 7
  const SCHEDULE = {
    mn: {
      0: [
        { code: 'tg', name: 'Tiền Giang' },
        { code: 'kg', name: 'Kiên Giang' },
        { code: 'dl', name: 'Đà Lạt' }
      ],
      1: [
        { code: 'hcm', name: 'TP.HCM' },
        { code: 'dt', name: 'Đồng Tháp' },
        { code: 'cm', name: 'Cà Mau' }
      ],
      2: [
        { code: 'btr', name: 'Bến Tre' },
        { code: 'vt', name: 'Vũng Tàu' },
        { code: 'bl', name: 'Bạc Liêu' }
      ],
      3: [
        { code: 'dn', name: 'Đồng Nai' },
        { code: 'ct', name: 'Cần Thơ' },
        { code: 'st', name: 'Sóc Trăng' }
      ],
      4: [
        { code: 'tn', name: 'Tây Ninh' },
        { code: 'ag', name: 'An Giang' },
        { code: 'bth', name: 'Bình Thuận' }
      ],
      5: [
        { code: 'vl', name: 'Vĩnh Long' },
        { code: 'bd', name: 'Bình Dương' },
        { code: 'tv', name: 'Trà Vinh' }
      ],
      6: [
        { code: 'hcm', name: 'TP.HCM' },
        { code: 'la', name: 'Long An' },
        { code: 'bp', name: 'Bình Phước' },
        { code: 'hg', name: 'Hậu Giang' }
      ]
    },
    mt: {
      0: [
        { code: 'kt', name: 'Kon Tum' },
        { code: 'kh', name: 'Khánh Hòa' },
        { code: 'tth', name: 'Thừa Thiên Huế' }
      ],
      1: [
        { code: 'tth', name: 'Thừa Thiên Huế' },
        { code: 'py', name: 'Phú Yên' }
      ],
      2: [
        { code: 'dlk', name: 'Đắk Lắk' },
        { code: 'qna', name: 'Quảng Nam' }
      ],
      3: [
        { code: 'dng', name: 'Đà Nẵng' },
        { code: 'kh', name: 'Khánh Hòa' }
      ],
      4: [
        { code: 'bdi', name: 'Bình Định' },
        { code: 'qt', name: 'Quảng Trị' },
        { code: 'qb', name: 'Quảng Bình' }
      ],
      5: [
        { code: 'gl', name: 'Gia Lai' },
        { code: 'nt', name: 'Ninh Thuận' }
      ],
      6: [
        { code: 'dng', name: 'Đà Nẵng' },
        { code: 'qng', name: 'Quảng Ngãi' },
        { code: 'dno', name: 'Đắk Nông' }
      ]
    },
    mb: {
      0: [{ code: 'mb', name: 'Thái Bình (XSMB)' }],
      1: [{ code: 'mb', name: 'Hà Nội (XSMB)' }],
      2: [{ code: 'mb', name: 'Quảng Ninh (XSMB)' }],
      3: [{ code: 'mb', name: 'Bắc Ninh (XSMB)' }],
      4: [{ code: 'mb', name: 'Hà Nội (XSMB)' }],
      5: [{ code: 'mb', name: 'Hải Phòng (XSMB)' }],
      6: [{ code: 'mb', name: 'Nam Định (XSMB)' }]
    }
  };

  const PRIZE_SPECS = {
    mn: [
      { key: 'g8', label: 'Giải Tám', digits: 2, count: 1, amount: 100000 },
      { key: 'g7', label: 'Giải Bảy', digits: 3, count: 1, amount: 200000 },
      { key: 'g6', label: 'Giải Sáu', digits: 4, count: 3, amount: 400000 },
      { key: 'g5', label: 'Giải Năm', digits: 4, count: 1, amount: 1000000 },
      { key: 'g4', label: 'Giải Tư', digits: 5, count: 7, amount: 3000000 },
      { key: 'g3', label: 'Giải Ba', digits: 5, count: 2, amount: 10000000 },
      { key: 'g2', label: 'Giải Nhì', digits: 5, count: 1, amount: 15000000 },
      { key: 'g1', label: 'Giải Nhất', digits: 5, count: 1, amount: 30000000 },
      { key: 'db', label: 'Giải Đặc Biệt', digits: 6, count: 1, amount: 2000000000 }
    ],
    mt: [
      { key: 'g8', label: 'Giải Tám', digits: 2, count: 1, amount: 100000 },
      { key: 'g7', label: 'Giải Bảy', digits: 3, count: 1, amount: 200000 },
      { key: 'g6', label: 'Giải Sáu', digits: 4, count: 3, amount: 400000 },
      { key: 'g5', label: 'Giải Năm', digits: 4, count: 1, amount: 1000000 },
      { key: 'g4', label: 'Giải Tư', digits: 5, count: 7, amount: 3000000 },
      { key: 'g3', label: 'Giải Ba', digits: 5, count: 2, amount: 10000000 },
      { key: 'g2', label: 'Giải Nhì', digits: 5, count: 1, amount: 15000000 },
      { key: 'g1', label: 'Giải Nhất', digits: 5, count: 1, amount: 30000000 },
      { key: 'db', label: 'Giải Đặc Biệt', digits: 6, count: 1, amount: 2000000000 }
    ],
    mb: [
      { key: 'db', label: 'Giải Đặc Biệt', digits: 5, count: 1, amount: 500000000 },
      { key: 'g1', label: 'Giải Nhất', digits: 5, count: 1, amount: 10000000 },
      { key: 'g2', label: 'Giải Nhì', digits: 5, count: 2, amount: 5000000 },
      { key: 'g3', label: 'Giải Ba', digits: 5, count: 6, amount: 1000000 },
      { key: 'g4', label: 'Giải Tư', digits: 4, count: 4, amount: 400000 },
      { key: 'g5', label: 'Giải Năm', digits: 4, count: 6, amount: 200000 },
      { key: 'g6', label: 'Giải Sáu', digits: 3, count: 3, amount: 100000 },
      { key: 'g7', label: 'Giải Bảy', digits: 2, count: 4, amount: 40000 }
    ]
  };

  const SPECIAL_PRIZES_MN_MT = {
    phu_db: { key: 'phu_db', label: 'Giải Phụ Đặc Biệt', amount: 50000000 },
    khuyen_khich: { key: 'khuyen_khich', label: 'Giải Khuyến Khích', amount: 6000000 }
  };

  const DAY_NAMES_VI = [
    'Chủ Nhật',
    'Thứ 2',
    'Thứ 3',
    'Thứ 4',
    'Thứ 5',
    'Thứ 6',
    'Thứ 7'
  ];

  function parseDateYMD(dateStr) {
    const parts = String(dateStr).split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) {
      return new Date();
    }
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function formatDateYMD(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function formatDateVN(dateStr) {
    const d = parseDateYMD(dateStr);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${DAY_NAMES_VI[d.getDay()]}, ${dd}/${mm}/${yyyy}`;
  }

  function getProvincesForDate(region, dateStr) {
    const d = parseDateYMD(dateStr);
    const dow = d.getDay();
    return (SCHEDULE[region] && SCHEDULE[region][dow]) || [];
  }

  // Seeded PRNG (mulberry32) for deterministic, realistic offline/demo results
  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(a) {
    return function () {
      let t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function generateDrawForProvince(region, dateStr, province) {
    const specs = PRIZE_SPECS[region];
    const rand = mulberry32(hashSeed(`${region}:${dateStr}:${province.code}`));
    const prizes = {};

    for (const spec of specs) {
      const nums = [];
      const maxVal = Math.pow(10, spec.digits);
      for (let i = 0; i < spec.count; i++) {
        const val = Math.floor(rand() * maxVal);
        nums.push(String(val).padStart(spec.digits, '0'));
      }
      prizes[spec.key] = nums;
    }

    return {
      code: province.code,
      name: province.name,
      region,
      date: dateStr,
      prizes
    };
  }

  function generateDayResults(region, dateStr) {
    const provinces = getProvincesForDate(region, dateStr);
    return {
      region,
      date: dateStr,
      source: 'demo',
      provinces: provinces.map((p) => generateDrawForProvince(region, dateStr, p))
    };
  }

  /**
   * Check a single ticket number against a province draw result.
   * @param {string} rawTicket - Ticket number string
   * @param {object} draw - Province draw object { region, name, prizes: { db: [...], g1: [...], ... } }
   * @param {number} quantity - Number of tickets (default 1)
   */
  function checkTicket(rawTicket, draw, quantity = 1) {
    const region = draw.region || 'mn';
    const regionInfo = REGIONS[region];
    const expectedDigits = regionInfo.digits;
    const clean = String(rawTicket || '').replace(/\D/g, '');
    const qty = Math.max(1, parseInt(quantity, 10) || 1);

    if (clean.length !== expectedDigits) {
      return {
        valid: false,
        error: `Vé số ${regionInfo.shortName} cần đúng ${expectedDigits} chữ số (bạn nhập ${clean.length} số).`,
        ticket: clean,
        quantity: qty,
        matches: [],
        totalPerTicket: 0,
        taxPerTicket: 0,
        netPerTicket: 0,
        totalGross: 0,
        totalTax: 0,
        totalNet: 0
      };
    }

    const specs = PRIZE_SPECS[region];
    const matches = [];
    let wonJackpot = false;

    for (const spec of specs) {
      const prizeNumbers = (draw.prizes && draw.prizes[spec.key]) || [];
      prizeNumbers.forEach((num, idx) => {
        const cleanNum = String(num).replace(/\D/g, '');
        if (!cleanNum) return;
        const suffix = clean.slice(-cleanNum.length);
        if (suffix === cleanNum) {
          if (spec.key === 'db') wonJackpot = true;
          matches.push({
            prizeKey: spec.key,
            prizeLabel: spec.label,
            matchedNumber: cleanNum,
            prizeIndex: idx,
            amount: spec.amount,
            isSpecial: spec.key === 'db'
          });
        }
      });
    }

    // Check Giải Phụ Đặc Biệt & Giải Khuyến Khích for XSMN & XSMT
    if ((region === 'mn' || region === 'mt') && !wonJackpot) {
      const dbList = (draw.prizes && draw.prizes.db) || [];
      if (dbList.length > 0) {
        const dbNum = String(dbList[0]).replace(/\D/g, '');
        if (dbNum.length === 6) {
          // Giải Phụ Đặc Biệt: sai số đầu (index 0), trùng 5 số cuối
          if (clean[0] !== dbNum[0] && clean.slice(1) === dbNum.slice(1)) {
            matches.push({
              prizeKey: SPECIAL_PRIZES_MN_MT.phu_db.key,
              prizeLabel: SPECIAL_PRIZES_MN_MT.phu_db.label,
              matchedNumber: dbNum,
              prizeIndex: 0,
              amount: SPECIAL_PRIZES_MN_MT.phu_db.amount,
              isSpecial: true,
              note: 'Sai chữ số đầu tiên, trùng 5 chữ số cuối của Giải Đặc Biệt'
            });
          } else if (clean[0] === dbNum[0]) {
            // Giải Khuyến Khích: đúng số đầu (index 0), sai đúng 1 trong 5 số còn lại
            let diffCount = 0;
            for (let i = 1; i < 6; i++) {
              if (clean[i] !== dbNum[i]) diffCount++;
            }
            if (diffCount === 1) {
              matches.push({
                prizeKey: SPECIAL_PRIZES_MN_MT.khuyen_khich.key,
                prizeLabel: SPECIAL_PRIZES_MN_MT.khuyen_khich.label,
                matchedNumber: dbNum,
                prizeIndex: 0,
                amount: SPECIAL_PRIZES_MN_MT.khuyen_khich.amount,
                isSpecial: true,
                note: 'Đúng chữ số đầu tiên và chỉ sai 1 số bất kỳ trong 5 số còn lại của GĐB'
              });
            }
          }
        }
      }
    }

    // Sort matches by prize amount descending
    matches.sort((a, b) => b.amount - a.amount);

    const totalPerTicket = matches.reduce((sum, m) => sum + m.amount, 0);
    // Thuế TNCN: 10% phần giá trị trúng thưởng vượt trên 10 triệu đồng / 1 vé
    const taxPerTicket = totalPerTicket > 10000000 ? Math.round((totalPerTicket - 10000000) * 0.1) : 0;
    const netPerTicket = totalPerTicket - taxPerTicket;

    return {
      valid: true,
      won: matches.length > 0,
      ticket: clean,
      quantity: qty,
      provinceName: draw.name,
      region,
      date: draw.date,
      matches,
      totalPerTicket,
      taxPerTicket,
      netPerTicket,
      totalGross: totalPerTicket * qty,
      totalTax: taxPerTicket * qty,
      totalNet: netPerTicket * qty
    };
  }

  /**
   * Compute Đầu - Đuôi (Lô tô 2 chữ số cuối) statistics for a province draw
   */
  function computeHeadTailStats(draw) {
    const heads = Array.from({ length: 10 }, () => []);
    const tails = Array.from({ length: 10 }, () => []);

    if (!draw || !draw.prizes) return { heads, tails };

    Object.values(draw.prizes).forEach((list) => {
      list.forEach((num) => {
        const clean = String(num).replace(/\D/g, '');
        if (clean.length >= 2) {
          const last2 = clean.slice(-2);
          const h = Number(last2[0]);
          const t = Number(last2[1]);
          heads[h].push(last2[1]);
          tails[t].push(last2[0]);
        }
      });
    });

    heads.forEach((arr) => arr.sort());
    tails.forEach((arr) => arr.sort());
    return { heads, tails };
  }

  function formatVND(amount) {
    return new Intl.NumberFormat('vi-VN').format(amount) + ' đ';
  }

  return {
    REGIONS,
    SCHEDULE,
    PRIZE_SPECS,
    SPECIAL_PRIZES_MN_MT,
    DAY_NAMES_VI,
    parseDateYMD,
    formatDateYMD,
    formatDateVN,
    getProvincesForDate,
    generateDrawForProvince,
    generateDayResults,
    checkTicket,
    computeHeadTailStats,
    formatVND
  };
});
