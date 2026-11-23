const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../public/lottery-engine.js');
const scanner = require('../public/ticket-scanner.js');

const sampleMNDraw = {
  code: 'tg',
  name: 'Tiền Giang',
  region: 'mn',
  date: '2026-11-22',
  prizes: {
    g8: ['84'],
    g7: ['315'],
    g6: ['1284', '5091', '7742'],
    g5: ['4409'],
    g4: ['10293', '88412', '55671', '29018', '71234', '60987', '33210'],
    g3: ['41209', '90876'],
    g2: ['51234'],
    g1: ['61234'],
    db: ['123456']
  }
};

const sampleMBDraw = {
  code: 'mb',
  name: 'Thái Bình (XSMB)',
  region: 'mb',
  date: '2026-11-22',
  prizes: {
    db: ['54321'],
    g1: ['11111'],
    g2: ['22222', '33333'],
    g3: ['44444', '55555', '66666', '77777', '88888', '99999'],
    g4: ['1234', '2345', '3456', '4567'],
    g5: ['5678', '6789', '7890', '8901', '9012', '0123'],
    g6: ['123', '456', '789'],
    g7: ['21', '34', '56', '78']
  }
};

test('XSMN: Giải Đặc Biệt và tính thuế TNCN đúng', () => {
  const res = engine.checkTicket('123456', sampleMNDraw, 2);
  assert.equal(res.valid, true);
  assert.equal(res.won, true);
  assert.equal(res.matches.length, 1);
  assert.equal(res.matches[0].prizeKey, 'db');
  assert.equal(res.totalPerTicket, 2000000000);
  // Tax = 10% * (2,000,000,000 - 10,000,000) = 199,000,000
  assert.equal(res.taxPerTicket, 199000000);
  assert.equal(res.netPerTicket, 1801000000);
  assert.equal(res.totalNet, 3602000000);
});

test('XSMN: Giải Phụ Đặc Biệt (sai số đầu, trùng 5 số cuối GĐB)', () => {
  const res = engine.checkTicket('923456', sampleMNDraw, 1);
  assert.equal(res.won, true);
  assert.equal(res.matches.some((m) => m.prizeKey === 'phu_db'), true);
  assert.equal(res.totalPerTicket, 50000000);
  assert.equal(res.taxPerTicket, 4000000);
});

test('XSMN: Giải Khuyến Khích (đúng số đầu, sai 1 trong 5 số còn lại của GĐB)', () => {
  const res = engine.checkTicket('123956', sampleMNDraw, 1);
  assert.equal(res.won, true);
  assert.equal(res.matches.some((m) => m.prizeKey === 'khuyen_khich'), true);
  assert.equal(res.totalPerTicket, 6000000);
  assert.equal(res.taxPerTicket, 0);
});

test('XSMN: Trúng cộng dồn nhiều giải (Giải 8 + Giải 6)', () => {
  const res = engine.checkTicket('991284', sampleMNDraw, 1);
  assert.equal(res.won, true);
  assert.equal(res.matches.length, 2);
  assert.equal(res.totalPerTicket, 500000); // 400k + 100k
});

test('XSMN: Vé không trúng', () => {
  const res = engine.checkTicket('000000', sampleMNDraw, 1);
  assert.equal(res.valid, true);
  assert.equal(res.won, false);
  assert.equal(res.totalGross, 0);
});

test('XSMN: Sai số lượng chữ số báo lỗi', () => {
  const res = engine.checkTicket('12345', sampleMNDraw, 1);
  assert.equal(res.valid, false);
});

test('XSMB: Trúng cộng dồn Giải Đặc Biệt + Giải 7 (2 số cuối 21)', () => {
  const res = engine.checkTicket('54321', sampleMBDraw, 1);
  assert.equal(res.valid, true);
  assert.equal(res.won, true);
  assert.equal(res.matches.length, 2);
  assert.equal(res.totalPerTicket, 500040000);
});

test('Lịch mở thưởng Chủ Nhật có đúng các đài', () => {
  const mnProvinces = engine.getProvincesForDate('mn', '2026-11-22');
  assert.deepEqual(
    mnProvinces.map((p) => p.name),
    ['Tiền Giang', 'Kiên Giang', 'Đà Lạt']
  );
});

test('Scanner OCR parser: trích xuất đúng đài, ngày và 6 chữ số XSMN', () => {
  const raw = 'XO SO KIEN THIET TIEN GIANG\nNgay mo thuong: 22/11/2026\nMenh gia 10.000d\n0 8 4 3 6 5\nGiai dac biet 2.000.000.000d';
  const parsed = scanner.parseTicketText(raw, 'mn');
  assert.equal(parsed.bestTicket, '084365');
  assert.deepEqual(parsed.province, { region: 'mn', code: 'tg' });
  assert.equal(parsed.date, '2026-11-22');
});

test('Scanner OCR parser: trích xuất đúng XSMB 5 chữ số', () => {
  const raw = 'XO SO KIEN THIET MIEN BAC\n22-11-2026\n90617';
  const parsed = scanner.parseTicketText(raw, 'mn');
  assert.equal(parsed.bestTicket, '90617');
  assert.deepEqual(parsed.province, { region: 'mb', code: 'mb' });
  assert.equal(parsed.date, '2026-11-22');
});
