import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Eye, FileText, Image as ImageIcon, LayoutGrid, Palette, X, ZoomIn } from 'lucide-react';
import { mk, type TimetableExportItem } from '../lib/exporter';

export type TimetableTemplateId = 'lavender' | 'stationery' | 'peach-sage' | 'pastel-days' | 'classic';

export interface TimetableTemplateMeta {
  id: TimetableTemplateId;
  nameTh: string;
  nameEn: string;
  tagTh: string;
  tagEn: string;
  descTh: string;
  descEn: string;
  swatches: [string, string, string];
}

export const TIMETABLE_TEMPLATE_STORAGE_KEY = 'workloop_timetable_export_template_v2';

export const TIMETABLE_TEMPLATES: TimetableTemplateMeta[] = [
  {
    id: 'pastel-days',
    nameTh: '4. Pastel Day-Color Ribbon (รูปแบบหลัก)',
    nameEn: '4. Pastel Day-Color Ribbon (Default)',
    tagTh: 'พาสเทลประจำวัน · การ์ดมีหัวสี · ภาษาอังกฤษล้วน',
    tagEn: 'Pastel Weekday Floating Cards · English Only',
    descTh: 'แยกสีวันจันทร์–ศุกร์แบบพาสเทลอ่อนน่ารัก การ์ดคาบเรียนลอยโปร่งพร้อมแถบหัวรหัสวิชาและห้องเรียน ภาษาอังกฤษล้วน',
    descEn: 'Soft weekday pastel column with floating rounded white slot cards and tinted subject headers in English.',
    swatches: ['#FEF3C7', '#FCE7F3', '#E0F2FE'],
  },
  {
    id: 'lavender',
    nameTh: '1. Soft Lavender & Milk',
    nameEn: '1. Soft Lavender & Milk',
    tagTh: 'พาสเทลม่วงนม · เบนโตะโค้งมน',
    tagEn: 'Soft Lilac Bento Cards',
    descTh: 'แถบหัวสีม่วงอ่อนโค้งมน การ์ดคาบเรียนสีพาสเทลแยกตามรายวิชา (ฟ้า/มิ้นต์/ม่วง/พีช) ไม่มีขอบหนา เข้ากับธีม WorkLoop',
    descEn: 'Soft lilac header banner with rounded pastel subject cards and clean hairline borders.',
    swatches: ['#EDE9FE', '#BAE6FD', '#A7F3D0'],
  },
  {
    id: 'stationery',
    nameTh: '2. Japanese Stationery Grid',
    nameEn: '2. Japanese Stationery Grid',
    tagTh: 'มินิมอลญี่ปุ่น · ฟ้าอ่อน-ครีม',
    tagEn: 'Airy Japanese Stationery',
    descTh: 'เส้นขอบฟ้าอ่อนบางเฉียบ มีแถบริบบิ้นสรุปคาบด้านบน สะอาด โปร่ง อ่านง่ายมากทั้งแบบสีและพิมพ์ขาวดำ',
    descEn: 'Crisp powder-sky top bar, airy hairline grid, and delicate pastel subject accents ideal for print.',
    swatches: ['#E0F2FE', '#F1F5F9', '#FEF3C7'],
  },
  {
    id: 'peach-sage',
    nameTh: '3. Peach Cream & Sage',
    nameEn: '3. Peach Cream & Sage',
    tagTh: 'อบอุ่นมินิมอล · พีชครีม-เขียวเซจ',
    tagEn: 'Warm Peach & Botanical Sage',
    descTh: 'กระดาษโทนครีมอบอุ่น เส้นคั่นเขียวเซจ การ์ดวิชาสีพีช–เขียวอ่อน–ข้าวโอ๊ต ละมุนตากึ่งทางการ',
    descEn: 'Warm ivory sheet with sage rule, oat period headers, and calm botanical pastel slot cards.',
    swatches: ['#FDE7DC', '#CBE6D8', '#F4EDE0'],
  },
];

export const CLASSIC_TIMETABLE_META: TimetableTemplateMeta = {
  id: 'classic',
  nameTh: 'Classic (แบบเดิม)',
  nameEn: 'Classic (Original)',
  tagTh: 'รูปแบบดั้งเดิม',
  tagEn: 'Original Grid',
  descTh: 'ตารางสอนรูปแบบเดิมของระบบ',
  descEn: 'Original timetable export layout',
  swatches: ['#EEF2FF', '#FFF7ED', '#6366F1'],
};

export function loadSavedTimetableTemplate(): TimetableTemplateId {
  try {
    const v = localStorage.getItem(TIMETABLE_TEMPLATE_STORAGE_KEY);
    if (v === 'lavender' || v === 'stationery' || v === 'peach-sage' || v === 'pastel-days' || v === 'classic') return v;
  } catch {
    /* ignore */
  }
  return 'pastel-days';
}

export function saveTimetableTemplate(id: TimetableTemplateId): void {
  try {
    localStorage.setItem(TIMETABLE_TEMPLATE_STORAGE_KEY, id);
  } catch {
    /* ignore */
  }
}

const DAY_KEYS = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์'];
const DAY_KEYS_EN = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const DAY_DISPLAY_EN = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const FONT_STACK = '"Sarabun","Noto Sans Thai","Quicksand",system-ui,sans-serif';

function dayRank(day: string): number {
  const d = String(day || '').replace(/^วัน/, '').trim().toLowerCase();
  const thIdx = DAY_KEYS.findIndex((k) => d.startsWith(k));
  if (thIdx >= 0) return thIdx;
  const enIdx = DAY_KEYS_EN.findIndex((k) => d.startsWith(k.slice(0, 3)));
  return enIdx >= 0 ? enIdx : 99;
}

export function toEnglishDay(day: string): string {
  const r = dayRank(day);
  return r >= 0 && r < DAY_DISPLAY_EN.length ? DAY_DISPLAY_EN[r] : String(day || '').trim();
}

export function toEnglishClass(cls: string): string {
  const clean = String(cls || '').trim();
  if (!clean) return '';
  const m = clean.match(/^(?:ม\.?|M\.?|Grade\s*)?\s*(\d+)\s*[/.-]\s*(\d+)\s*(.*)$/i);
  if (m) {
    const suffix = (m[3] || '').trim();
    return `M.${m[1]}/${m[2]}${suffix ? ' ' + suffix : ''}`;
  }
  return clean.replace(/^ม\.?\s*/, 'M.');
}

export function toEnglishRoom(room: string): string {
  const clean = String(room || '').trim().replace(/^ห้อง\s*/, '').replace(/^Room\s*/i, '').replace(/^Rm\.?\s*/i, '');
  return clean ? `Room ${clean}` : '';
}

const THAI_CODE_PREFIX_EN: Record<string, string> = {
  'อ': 'E',
  'จ': 'C',
  'ญ': 'J',
  'ฝ': 'F',
  'ท': 'TH',
  'ค': 'MA',
  'ว': 'SC',
  'ส': 'SO',
  'พ': 'PE',
  'ศ': 'AR',
  'ง': 'OC',
  'ก': 'ACT',
  'I': 'I',
};

function toEnglishSubjectCode(code?: string): string {
  const clean = String(code || '').trim();
  if (!clean) return '';
  const m = clean.match(/^([ก-ฮ])(\d[\dA-Za-z*/-]*)$/);
  if (m && THAI_CODE_PREFIX_EN[m[1]]) {
    return `${THAI_CODE_PREFIX_EN[m[1]]}${m[2]}`;
  }
  return clean;
}

function toEnglishSubjectName(name?: string): string {
  const clean = String(name || '').trim();
  if (!clean) return '';
  if (!/[\u0E00-\u0E7F]/.test(clean)) return clean;
  if (/โฮมรูม/.test(clean)) return 'Homeroom';
  if (/ลูกเสือ|ยุวกาชาด|ลส\.นน\./.test(clean)) return 'Scouts / Red Cross';
  if (/ชุมนุม/.test(clean)) return 'Club Activity';
  if (/ซ่อมเสริม|PLC/i.test(clean)) return 'Remedial / PLC';
  if (/พัฒนาพื้นที่/.test(clean)) return 'Campus Activity';
  if (/แนะแนว/.test(clean)) return 'Guidance';
  if (/โอเน็ต|ONET/i.test(clean)) return 'O-NET Preparation';
  if (/ภาษาอังกฤษเพื่อการสื่อสาร/.test(clean)) return 'English for Communication';
  if (/ภาษาอังกฤษเพิ่มเติม/.test(clean)) return 'Additional English';
  if (/ภาษาอังกฤษพื้นฐาน/.test(clean)) return 'Basic English';
  if (/ภาษาอังกฤษ/.test(clean)) return 'English';
  if (/ภาษาจีน/.test(clean)) return 'Chinese';
  if (/ภาษาญี่ปุ่น/.test(clean)) return 'Japanese';
  if (/กิจกรรม/.test(clean)) return 'Student Activity';
  return clean;
}

export function toEnglishTeacherLabel(raw?: string): string {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  // If name has English characters plus Thai parenthetical nickname, keep crisp English part
  if (/[A-Za-z]/.test(clean)) {
    const stripped = clean.replace(/\([^)]*[\u0E00-\u0E7F][^)]*\)/g, '').replace(/[\u0E00-\u0E7F]+/g, '').replace(/\s+/g, ' ').trim();
    if (stripped) return stripped;
  }
  return clean;
}

function periodNum(p: string): number {
  const n = parseInt(String(p || ''), 10);
  return isNaN(n) ? 999 : n;
}

export interface BuildTimetableOptions {
  title: string;
  subtitle?: string;
  lang: string;
  template: TimetableTemplateId;
  rootId?: string;
}

interface PreparedTimetableData {
  periods: string[];
  timeOf: Record<string, string>;
  days: string[];
  singleTeacher: boolean;
  colorKeyOf: (item: TimetableExportItem) => string;
  colorIndexOf: (item: TimetableExportItem) => number;
  totalPeriods: number;
  subjectCount: number;
  classCount: number;
  issued: string;
}

function prepareData(items: TimetableExportItem[]): PreparedTimetableData {
  const periods = Array.from(new Set(items.map((i) => i.period))).sort((a, b) => periodNum(a) - periodNum(b));
  const timeOf: Record<string, string> = {};
  items.forEach((i) => {
    if (!timeOf[i.period] && i.timeRange) timeOf[i.period] = i.timeRange.replace(/\s+/g, '');
  });
  const days = Array.from(new Set(items.map((i) => i.day))).sort((a, b) => dayRank(a) - dayRank(b));
  const teachers = Array.from(new Set(items.map((i) => i.teacher).filter(Boolean)));
  const singleTeacher = teachers.length === 1;

  const subjectKeys = Array.from(new Set(items.map((i) => (i.subjectCode || i.subject || '').trim()).filter(Boolean)));
  const classKeys = Array.from(new Set(items.map((i) => (i.classLevel || '').trim()).filter(Boolean)));

  const colorKeyOf = (item: TimetableExportItem) =>
    singleTeacher ? (item.subjectCode || item.subject || '').trim() : (item.teacher || '').trim();
  const paletteKeys = Array.from(new Set(items.map(colorKeyOf).filter(Boolean)));
  const colorIndexOf = (item: TimetableExportItem) => {
    const idx = paletteKeys.indexOf(colorKeyOf(item));
    return idx >= 0 ? idx : 0;
  };

  return {
    periods,
    timeOf,
    days,
    singleTeacher,
    colorKeyOf,
    colorIndexOf,
    totalPeriods: items.length,
    subjectCount: subjectKeys.length,
    classCount: classKeys.length,
    issued: new Date().toISOString().slice(0, 10),
  };
}

function formatWhereEn(i: TimetableExportItem): string {
  return [toEnglishClass(i.classLevel), toEnglishRoom(i.room)].filter(Boolean).join(' · ');
}

function summaryTextEn(d: PreparedTimetableData): string {
  const parts = [
    `${d.totalPeriods} periods/wk`,
    d.subjectCount ? `${d.subjectCount} subjects` : '',
    d.classCount ? `${d.classCount} classes` : '',
  ].filter(Boolean);
  return parts.join('  ·  ');
}

/* ========================= STYLE 1: SOFT LAVENDER & MILK ========================= */
function buildLavenderTimetable(items: TimetableExportItem[], opts: BuildTimetableOptions, d: PreparedTimetableData) {
  const width = Math.max(1140, 145 + Math.max(d.periods.length, 1) * 162);
  const root = mk(
    'div',
    `width:${width}px;background:#FFFFFF;color:#2D2545;padding:28px 32px 24px;box-sizing:border-box;font-family:${FONT_STACK};`
  );
  if (opts.rootId) root.id = opts.rootId;

  const head = mk(
    'div',
    'display:flex;justify-content:space-between;align-items:center;gap:16px;background:#F4F0FF;border:1px solid #E7DFFA;border-radius:18px;padding:16px 22px;margin-bottom:18px;',
    undefined,
    root
  );
  const hl = mk('div', 'min-width:0;', undefined, head);
  mk('div', 'font-size:11.5px;font-weight:700;color:#7C5CCF;letter-spacing:0.25px;', 'Academic Timetable · WorkLoop', hl);
  mk('div', 'font-size:24px;font-weight:800;color:#281F44;line-height:1.2;margin-top:2px;', opts.title, hl);
  if (opts.subtitle) mk('div', 'font-size:13.5px;font-weight:700;color:#5B527A;margin-top:2px;', opts.subtitle, hl);

  const hr = mk('div', 'text-align:right;flex-shrink:0;', undefined, head);
  mk('div', 'font-size:12.5px;font-weight:800;color:#4C3B80;font-variant-numeric:tabular-nums;', summaryTextEn(d), hr);
  mk('div', 'font-size:11px;font-weight:600;color:#7B7196;margin-top:3px;', `Issued ${d.issued}`, hr);

  const SLOT_PALETTE: [string, string, string][] = [
    ['#EAF4FE', '#CFE5FC', '#2563A6'],
    ['#E8F8F1', '#C8EDE0', '#1E7458'],
    ['#F3EEFF', '#E1D6FC', '#6744B8'],
    ['#FFF2EB', '#FADACD', '#B95B3D'],
    ['#FDF0F6', '#F6D4E5', '#A84273'],
    ['#FEF9E6', '#F4E5B3', '#8C6A1B'],
  ];

  const frame = mk('div', 'border:1px solid #E8E2F4;border-radius:16px;overflow:hidden;background:#FFFFFF;', undefined, root);
  const table = mk('table', 'width:100%;border-collapse:collapse;table-layout:fixed;', undefined, frame);
  const headRow = mk('tr', '', undefined, mk('thead', '', undefined, table));
  mk(
    'th',
    'width:122px;padding:12px 10px;background:#F7F4FE;border-bottom:1px solid #E8E2F4;border-right:1px solid #E8E2F4;font-size:12.5px;font-weight:800;color:#5B4B8A;text-align:center;',
    'Day / Period',
    headRow
  );
  d.periods.forEach((p, idx) => {
    const c = mk(
      'th',
      `padding:10px 6px;background:#FAF8FF;border-bottom:1px solid #E8E2F4;${idx < d.periods.length - 1 ? 'border-right:1px solid #EEE9F7;' : ''}text-align:center;`,
      undefined,
      headRow
    );
    mk('div', 'font-size:14.5px;font-weight:800;color:#6E4BC4;font-variant-numeric:tabular-nums;', `Period ${p}`, c);
    mk('div', 'font-size:10.5px;font-weight:600;color:#7B7196;margin-top:2px;font-variant-numeric:tabular-nums;', d.timeOf[p] || '', c);
  });

  const tbody = mk('tbody', '', undefined, table);
  d.days.forEach((day, rIdx) => {
    const tr = mk('tr', '', undefined, tbody);
    const bBot = rIdx < d.days.length - 1 ? 'border-bottom:1px solid #EEE9F7;' : '';
    mk(
      'td',
      `padding:12px 10px;background:#FAF8FF;${bBot}border-right:1px solid #E8E2F4;font-weight:800;font-size:13px;color:#3E3261;text-align:center;vertical-align:middle;`,
      toEnglishDay(day),
      tr
    );
    d.periods.forEach((p, cIdx) => {
      const td = mk(
        'td',
        `padding:7px;${bBot}${cIdx < d.periods.length - 1 ? 'border-right:1px solid #F1EDF8;' : ''}vertical-align:top;min-height:84px;`,
        undefined,
        tr
      );
      items
        .filter((i) => i.day === day && i.period === p)
        .forEach((i, sIdx, arr) => {
          const [bg, bd, codeCol] = SLOT_PALETTE[d.colorIndexOf(i) % SLOT_PALETTE.length];
          const card = mk(
            'div',
            `padding:8px 10px;border-radius:11px;background:${bg};border:1px solid ${bd};${sIdx < arr.length - 1 ? 'margin-bottom:6px;' : ''}`,
            undefined,
            td
          );
          const code = toEnglishSubjectCode(i.subjectCode);
          const subj = toEnglishSubjectName(i.subject) || code || '-';
          if (code) mk('div', `font-size:10.5px;font-weight:800;color:${codeCol};line-height:1.2;`, code, card);
          mk('div', 'font-size:12.5px;font-weight:800;color:#281F44;line-height:1.3;margin-top:1px;word-break:break-word;', subj, card);
          const where = formatWhereEn(i);
          if (where) mk('div', 'font-size:11px;font-weight:600;color:#475569;margin-top:4px;line-height:1.25;font-variant-numeric:tabular-nums;', where, card);
          if (!d.singleTeacher && i.teacher) mk('div', 'font-size:10.5px;color:#64748B;margin-top:2px;line-height:1.25;word-break:break-word;', toEnglishTeacherLabel(i.teacher), card);
        });
    });
  });

  mk('div', 'margin-top:10px;display:flex;justify-content:space-between;font-size:10px;font-weight:600;color:#887FA3;', undefined, root)
    .append(
      mk('span', '', 'Internal School Timetable'),
      mk('span', '', `WorkLoop · ${d.issued}`)
    );

  return { root, tbody };
}

/* ========================= STYLE 2: JAPANESE STATIONERY GRID ========================= */
function buildStationeryTimetable(items: TimetableExportItem[], opts: BuildTimetableOptions, d: PreparedTimetableData) {
  const width = Math.max(1140, 145 + Math.max(d.periods.length, 1) * 162);
  const root = mk(
    'div',
    `width:${width}px;background:#FFFFFF;color:#1E293B;padding:0 0 22px;box-sizing:border-box;font-family:${FONT_STACK};`
  );
  if (opts.rootId) root.id = opts.rootId;

  mk('div', 'height:6px;width:100%;background:#93C5FD;', undefined, root);
  const inner = mk('div', 'padding:22px 32px 0;', undefined, root);

  const head = mk('div', 'display:flex;justify-content:space-between;align-items:flex-end;gap:16px;margin-bottom:16px;', undefined, inner);
  const hl = mk('div', '', undefined, head);
  mk('div', 'font-size:11px;font-weight:700;color:#4B83D8;letter-spacing:0.3px;', 'SEMESTER TIMETABLE', hl);
  mk('div', 'font-size:25px;font-weight:800;color:#1E293B;line-height:1.18;margin-top:2px;', opts.title, hl);
  if (opts.subtitle) mk('div', 'font-size:13.5px;font-weight:600;color:#475569;margin-top:2px;', opts.subtitle, hl);

  const ribbon = mk('div', 'background:#EEF6FC;border:1px solid #D4E8F8;border-radius:12px;padding:9px 16px;text-align:right;flex-shrink:0;', undefined, head);
  mk('div', 'font-size:12px;font-weight:800;color:#1E3A5F;font-variant-numeric:tabular-nums;', summaryTextEn(d), ribbon);
  mk('div', 'font-size:10.5px;font-weight:600;color:#64748B;margin-top:2px;', `WorkLoop · ${d.issued}`, ribbon);

  const SLOT_PALETTE: [string, string, string][] = [
    ['#F4F9FE', '#CBE2F9', '#2563A6'],
    ['#F0FBF6', '#BFEAD9', '#1D7458'],
    ['#FEFBF0', '#F3E3B3', '#8C6619'],
    ['#F7F4FE', '#DFD4FA', '#6744B8'],
    ['#FEF4F7', '#F5D0DE', '#A63E66'],
  ];

  const table = mk('table', 'width:100%;border-collapse:collapse;table-layout:fixed;border:1px solid #DCE7F2;', undefined, inner);
  const headRow = mk('tr', '', undefined, mk('thead', '', undefined, table));
  mk(
    'th',
    'width:120px;padding:11px 8px;background:#EEF6FC;border:1px solid #DCE7F2;font-size:12px;font-weight:800;color:#334155;text-align:center;',
    'Day / Period',
    headRow
  );
  d.periods.forEach((p) => {
    const c = mk('th', 'padding:10px 6px;background:#F5FAFE;border:1px solid #DCE7F2;text-align:center;', undefined, headRow);
    mk('div', 'font-size:14.5px;font-weight:800;color:#2563A6;font-variant-numeric:tabular-nums;', `Period ${p}`, c);
    mk('div', 'font-size:10.5px;font-weight:600;color:#64748B;margin-top:2px;font-variant-numeric:tabular-nums;', d.timeOf[p] || '', c);
  });

  const tbody = mk('tbody', '', undefined, table);
  d.days.forEach((day, rIdx) => {
    const tr = mk('tr', '', undefined, tbody);
    mk(
      'td',
      `padding:11px 8px;border:1px solid #DCE7F2;background:${rIdx % 2 === 0 ? '#F8FBFE' : '#FFFFFF'};font-weight:800;font-size:13px;color:#1E293B;text-align:center;vertical-align:middle;`,
      toEnglishDay(day),
      tr
    );
    d.periods.forEach((p) => {
      const td = mk('td', 'padding:6px;border:1px solid #E5EEF6;vertical-align:top;background:#FFFFFF;', undefined, tr);
      items
        .filter((i) => i.day === day && i.period === p)
        .forEach((i, sIdx, arr) => {
          const [bg, bd, codeCol] = SLOT_PALETTE[d.colorIndexOf(i) % SLOT_PALETTE.length];
          const card = mk(
            'div',
            `padding:7px 9px;border-radius:8px;background:${bg};border:1px solid ${bd};${sIdx < arr.length - 1 ? 'margin-bottom:5px;' : ''}`,
            undefined,
            td
          );
          const top = mk('div', 'display:flex;justify-content:space-between;align-items:baseline;gap:6px;', undefined, card);
          mk('span', `font-size:10.5px;font-weight:800;color:${codeCol};`, toEnglishSubjectCode(i.subjectCode), top);
          const cls = toEnglishClass(i.classLevel);
          if (cls) mk('span', 'font-size:10px;font-weight:700;color:#475569;font-variant-numeric:tabular-nums;', cls, top);
          mk('div', 'font-size:12.5px;font-weight:700;color:#1E293B;line-height:1.3;margin-top:2px;word-break:break-word;', toEnglishSubjectName(i.subject) || '-', card);
          const rm = toEnglishRoom(i.room);
          if (rm) mk('div', 'font-size:10.5px;color:#64748B;margin-top:3px;font-variant-numeric:tabular-nums;', rm, card);
          if (!d.singleTeacher && i.teacher) mk('div', 'font-size:10.5px;color:#475569;margin-top:2px;word-break:break-word;', toEnglishTeacherLabel(i.teacher), card);
        });
    });
  });

  return { root, tbody };
}

/* ========================= STYLE 3: PEACH CREAM & BOTANICAL SAGE ========================= */
function buildPeachSageTimetable(items: TimetableExportItem[], opts: BuildTimetableOptions, d: PreparedTimetableData) {
  const width = Math.max(1140, 145 + Math.max(d.periods.length, 1) * 162);
  const root = mk(
    'div',
    `width:${width}px;background:#FFFDF9;color:#3B322E;padding:28px 32px 24px;box-sizing:border-box;font-family:${FONT_STACK};`
  );
  if (opts.rootId) root.id = opts.rootId;

  const head = mk(
    'div',
    'display:flex;justify-content:space-between;align-items:flex-end;gap:16px;padding-bottom:13px;border-bottom:2px solid #9ECDB8;margin-bottom:18px;',
    undefined,
    root
  );
  const hl = mk('div', '', undefined, head);
  mk('div', 'font-size:11.5px;font-weight:700;color:#C97659;letter-spacing:0.3px;', 'Academic Timetable · WorkLoop', hl);
  mk('div', 'font-size:25px;font-weight:800;color:#332A26;line-height:1.2;margin-top:2px;', opts.title, hl);
  if (opts.subtitle) mk('div', 'font-size:13.5px;font-weight:700;color:#6E625B;margin-top:2px;', opts.subtitle, hl);

  const hr = mk('div', 'text-align:right;flex-shrink:0;', undefined, head);
  mk('div', 'font-size:12.5px;font-weight:800;color:#2F6F54;font-variant-numeric:tabular-nums;', summaryTextEn(d), hr);
  mk('div', 'font-size:11px;font-weight:600;color:#85776F;margin-top:2px;', `Issued ${d.issued}`, hr);

  const SLOT_PALETTE: [string, string, string][] = [
    ['#E4F2EB', '#C5E2D3', '#2B6B50'],
    ['#FCECE3', '#F4D5C4', '#A8573B'],
    ['#FAF3DF', '#ECDCB0', '#876824'],
    ['#F3EFFB', '#DFD6F4', '#664DA8'],
    ['#FCECF1', '#F2D0DC', '#9C4866'],
  ];

  const frame = mk('div', 'border:1px solid #E8DEC9;border-radius:16px;overflow:hidden;background:#FFFFFF;', undefined, root);
  const table = mk('table', 'width:100%;border-collapse:collapse;table-layout:fixed;', undefined, frame);
  const headRow = mk('tr', '', undefined, mk('thead', '', undefined, table));
  mk(
    'th',
    'width:122px;padding:12px 10px;background:#F6EFE2;border-bottom:1px solid #E8DEC9;border-right:1px solid #E8DEC9;font-size:12.5px;font-weight:800;color:#5E524B;text-align:center;',
    'Day / Period',
    headRow
  );
  d.periods.forEach((p, idx) => {
    const c = mk(
      'th',
      `padding:10px 6px;background:#FAF5EC;border-bottom:1px solid #E8DEC9;${idx < d.periods.length - 1 ? 'border-right:1px solid #EFE7D8;' : ''}text-align:center;`,
      undefined,
      headRow
    );
    mk('div', 'font-size:14.5px;font-weight:800;color:#B86548;font-variant-numeric:tabular-nums;', `Period ${p}`, c);
    mk('div', 'font-size:10.5px;font-weight:600;color:#7D6F67;margin-top:2px;font-variant-numeric:tabular-nums;', d.timeOf[p] || '', c);
  });

  const tbody = mk('tbody', '', undefined, table);
  d.days.forEach((day, rIdx) => {
    const tr = mk('tr', '', undefined, tbody);
    const bBot = rIdx < d.days.length - 1 ? 'border-bottom:1px solid #EFE7D8;' : '';
    mk(
      'td',
      `padding:12px 10px;background:#FCF4EE;${bBot}border-right:1px solid #E8DEC9;font-weight:800;font-size:13px;color:#4A3F39;text-align:center;vertical-align:middle;`,
      toEnglishDay(day),
      tr
    );
    d.periods.forEach((p, cIdx) => {
      const td = mk(
        'td',
        `padding:7px;${bBot}${cIdx < d.periods.length - 1 ? 'border-right:1px solid #F4EDE0;' : ''}vertical-align:top;background:#FFFDFB;`,
        undefined,
        tr
      );
      items
        .filter((i) => i.day === day && i.period === p)
        .forEach((i, sIdx, arr) => {
          const [bg, bd, codeCol] = SLOT_PALETTE[d.colorIndexOf(i) % SLOT_PALETTE.length];
          const card = mk(
            'div',
            `padding:8px 10px;border-radius:11px;background:${bg};border:1px solid ${bd};${sIdx < arr.length - 1 ? 'margin-bottom:6px;' : ''}`,
            undefined,
            td
          );
          const code = toEnglishSubjectCode(i.subjectCode);
          if (code) mk('div', `font-size:10.5px;font-weight:800;color:${codeCol};line-height:1.2;`, code, card);
          mk('div', 'font-size:12.5px;font-weight:800;color:#332A26;line-height:1.3;margin-top:1px;word-break:break-word;', toEnglishSubjectName(i.subject) || '-', card);
          const where = formatWhereEn(i);
          if (where) mk('div', 'font-size:11px;font-weight:600;color:#5E524B;margin-top:4px;font-variant-numeric:tabular-nums;', where, card);
          if (!d.singleTeacher && i.teacher) mk('div', 'font-size:10.5px;color:#786B63;margin-top:2px;word-break:break-word;', toEnglishTeacherLabel(i.teacher), card);
        });
    });
  });

  return { root, tbody };
}

/* ========================= STYLE 4: PASTEL DAY-COLOR RIBBON (FLOATING CARDS · ENGLISH ONLY) ========================= */
function buildPastelDaysTimetable(items: TimetableExportItem[], opts: BuildTimetableOptions, d: PreparedTimetableData) {
  const width = Math.max(1160, 156 + Math.max(d.periods.length, 1) * 165);
  const root = mk(
    'div',
    `width:${width}px;background:#FFFFFF;color:#312A36;padding:26px 30px 22px;box-sizing:border-box;font-family:${FONT_STACK};`
  );
  if (opts.rootId) root.id = opts.rootId;

  // Soft blush-lavender header card (English-only)
  const head = mk(
    'div',
    'display:flex;justify-content:space-between;align-items:center;gap:16px;background:#FDF2F7;border:1px solid #F6D8E6;border-radius:18px;padding:15px 22px;margin-bottom:14px;',
    undefined,
    root
  );
  const hl = mk('div', '', undefined, head);
  mk('div', 'font-size:11.5px;font-weight:700;color:#B85A7F;letter-spacing:0.25px;', 'Academic Timetable · WorkLoop', hl);
  mk('div', 'font-size:24px;font-weight:800;color:#312835;line-height:1.2;margin-top:2px;', opts.title, hl);
  if (opts.subtitle) mk('div', 'font-size:13.5px;font-weight:700;color:#6E5C6B;margin-top:2px;', opts.subtitle, hl);

  const hr = mk('div', 'text-align:right;flex-shrink:0;', undefined, head);
  mk('div', 'font-size:12.5px;font-weight:800;color:#7C4663;font-variant-numeric:tabular-nums;', summaryTextEn(d), hr);
  mk('div', 'font-size:11px;font-weight:600;color:#8A7786;margin-top:3px;', `Issued ${d.issued}`, hr);

  // Soft pastel weekday tones [bg, border, text]
  const DAY_PASTELS: Record<number, [string, string, string]> = {
    0: ['#FEF8DF', '#F3E3A4', '#8A6B16'], // Monday
    1: ['#FCECF3', '#F4D0E1', '#A6416E'], // Tuesday
    2: ['#E6F7EE', '#C0E8D4', '#1F6F52'], // Wednesday
    3: ['#FDEFE3', '#F5D4B8', '#A85B2A'], // Thursday
    4: ['#E8F4FE', '#C7E2FA', '#2560A1'], // Friday
    5: ['#F3EDFE', '#DFD2FA', '#6444B5'], // Saturday
    6: ['#FDECEC', '#F5CACA', '#A63E47'], // Sunday
  };

  // Framed floating card header tints [headBg, border, headText]
  const CARD_TINTS: [string, string, string][] = [
    ['#E8F4FE', '#D0E6FA', '#255E9E'],
    ['#E6F8F1', '#C8EDE0', '#1D6E53'],
    ['#F2ECFE', '#E0D4FB', '#5E3DA8'],
    ['#FBEBF2', '#F3D2E1', '#9A3F64'],
    ['#FEF6E0', '#F3E1AF', '#876419'],
  ];

  // Spaced floating rounded table
  const table = mk('table', 'width:100%;border-collapse:separate;border-spacing:7px;table-layout:fixed;', undefined, root);
  const headRow = mk('tr', '', undefined, mk('thead', '', undefined, table));
  mk(
    'th',
    'width:120px;padding:10px 8px;background:#F5F2FA;border:1px solid #E7E0F2;border-radius:12px;font-size:12px;font-weight:800;color:#5B4E73;text-align:center;',
    'Day / Period',
    headRow
  );
  d.periods.forEach((p) => {
    const c = mk('th', 'padding:9px 6px;background:#F8F7FC;border:1px solid #EAE6F3;border-radius:12px;text-align:center;', undefined, headRow);
    mk('div', 'font-size:14px;font-weight:800;color:#4C3B80;font-variant-numeric:tabular-nums;', `Period ${p}`, c);
    mk('div', 'font-size:10px;font-weight:600;color:#7B728E;margin-top:1px;font-variant-numeric:tabular-nums;', d.timeOf[p] || '', c);
  });

  const tbody = mk('tbody', '', undefined, table);
  d.days.forEach((day) => {
    const tr = mk('tr', '', undefined, tbody);
    const rank = dayRank(day);
    const [dBg, dBd, dTxt] = DAY_PASTELS[rank] || ['#F5F3FF', '#E5DDFB', '#4C3B80'];
    mk(
      'td',
      `padding:12px 8px;background:${dBg};border:1px solid ${dBd};border-radius:13px;font-weight:800;font-size:13px;color:${dTxt};text-align:center;vertical-align:middle;`,
      toEnglishDay(day),
      tr
    );
    d.periods.forEach((p) => {
      const slotItems = items.filter((i) => i.day === day && i.period === p);
      if (slotItems.length === 0) {
        mk('td', 'background:#F9FAFC;border:1px solid #EEF1F6;border-radius:13px;height:76px;', '', tr);
      } else {
        const td = mk('td', 'padding:0;vertical-align:top;', undefined, tr);
        slotItems.forEach((i, sIdx, arr) => {
          const [hBg, bd, hTxt] = CARD_TINTS[d.colorIndexOf(i) % CARD_TINTS.length];
          const card = mk(
            'div',
            `border:1px solid ${bd};border-radius:13px;overflow:hidden;background:#FFFFFF;${sIdx < arr.length - 1 ? 'margin-bottom:6px;' : ''}`,
            undefined,
            td
          );
          const top = mk('div', `background:${hBg};padding:4px 9px;display:flex;justify-content:space-between;align-items:center;gap:4px;`, undefined, card);
          mk('span', `font-size:10px;font-weight:800;color:${hTxt};`, toEnglishSubjectCode(i.subjectCode) || 'Subject', top);
          const cls = toEnglishClass(i.classLevel);
          if (cls) mk('span', `font-size:10px;font-weight:800;color:${hTxt};font-variant-numeric:tabular-nums;`, cls, top);
          const body = mk('div', 'padding:6px 9px 8px;', undefined, card);
          mk('div', 'font-size:12px;font-weight:800;color:#2D2545;line-height:1.3;word-break:break-word;', toEnglishSubjectName(i.subject) || '-', body);
          const rm = toEnglishRoom(i.room);
          if (rm) mk('div', 'font-size:10.5px;font-weight:600;color:#64748B;margin-top:3px;font-variant-numeric:tabular-nums;', rm, body);
          if (!d.singleTeacher && i.teacher) mk('div', 'font-size:10px;color:#64748B;margin-top:2px;word-break:break-word;', toEnglishTeacherLabel(i.teacher), body);
        });
      }
    });
  });

  return { root, tbody };
}

export function buildStyledTimetableElement(
  items: TimetableExportItem[],
  opts: BuildTimetableOptions
): { root: HTMLElement; tbody: HTMLElement } | null {
  if (opts.template === 'classic') return null;
  const d = prepareData(items);
  if (opts.template === 'lavender') return buildLavenderTimetable(items, opts, d);
  if (opts.template === 'stationery') return buildStationeryTimetable(items, opts, d);
  if (opts.template === 'peach-sage') return buildPeachSageTimetable(items, opts, d);
  if (opts.template === 'pastel-days') return buildPastelDaysTimetable(items, opts, d);
  return null;
}

/* ========================= SAMPLE FALLBACK FOR PREVIEW ========================= */
export const SAMPLE_TIMETABLE_ITEMS: TimetableExportItem[] = [
  { day: 'จันทร์', period: '2', timeRange: '09.20-10.10', subjectCode: 'อ31210', subject: 'Business', classLevel: '4/6', room: '223', teacher: 'นางสาวปวีณา คอนนอก' },
  { day: 'จันทร์', period: '6', timeRange: '12.40-13.30', subjectCode: 'อ31102', subject: 'Basic English', classLevel: '4/2', room: '223', teacher: 'นางสาวปวีณา คอนนอก' },
  { day: 'จันทร์', period: '7', timeRange: '13.30-14.20', subjectCode: 'อ31210', subject: 'Business', classLevel: '4/7', room: '223', teacher: 'นางสาวปวีณา คอนนอก' },
  { day: 'อังคาร', period: '2', timeRange: '09.20-10.10', subjectCode: 'อ31102', subject: 'Basic English', classLevel: '4/10', room: '223', teacher: 'นางสาวปวีณา คอนนอก' },
  { day: 'อังคาร', period: '3', timeRange: '10.10-11.00', subjectCode: 'อ31210', subject: 'Business', classLevel: '4/6', room: '223', teacher: 'นางสาวปวีณา คอนนอก' },
  { day: 'อังคาร', period: '4', timeRange: '11.00-11.50', subjectCode: 'อ31102', subject: 'Basic English', classLevel: '4/5', room: '223', teacher: 'นางสาวปวีณา คอนนอก' },
  { day: 'อังคาร', period: '6', timeRange: '12.40-13.30', subjectCode: 'อ31102', subject: 'Basic English', classLevel: '4/8', room: '223', teacher: 'นางสาวปวีณา คอนนอก' },
  { day: 'อังคาร', period: '8', timeRange: '14.20-15.10', subjectCode: 'อ31102', subject: 'Basic English', classLevel: '4/4', room: '223', teacher: 'นางสาวปวีณา คอนนอก' },
  { day: 'พุธ', period: '2', timeRange: '09.20-10.10', subjectCode: 'อ31102', subject: 'Basic English', classLevel: '4/10', room: '223', teacher: 'นางสาวปวีณา คอนนอก' },
  { day: 'พุธ', period: '3', timeRange: '10.10-11.00', subjectCode: 'อ31102', subject: 'Basic English', classLevel: '4/8', room: '223', teacher: 'นางสาวปวีณา คอนนอก' },
  { day: 'พุธ', period: '6', timeRange: '12.40-13.30', subjectCode: 'อ31102', subject: 'Basic English', classLevel: '4/4', room: '223', teacher: 'นางสาวปวีณา คอนนอก' },
  { day: 'พุธ', period: '7', timeRange: '13.30-14.20', subjectCode: 'อ31102', subject: 'Basic English', classLevel: '4/2', room: '223', teacher: 'นางสาวปวีณา คอนนอก' },
  { day: 'พุธ', period: '9', timeRange: '15.10-16.00', subjectCode: 'อ31102', subject: 'Basic English', classLevel: '4/5', room: '223', teacher: 'นางสาวปวีณา คอนนอก' },
  { day: 'พฤหัสบดี', period: '2', timeRange: '09.20-10.10', subjectCode: 'อ31102', subject: 'Basic English', classLevel: '4/5', room: '223', teacher: 'นางสาวปวีณา คอนนอก' },
  { day: 'พฤหัสบดี', period: '4', timeRange: '11.00-11.50', subjectCode: 'อ31210', subject: 'Business', classLevel: '4/7', room: '223', teacher: 'นางสาวปวีณา คอนนอก' },
  { day: 'พฤหัสบดี', period: '6', timeRange: '12.40-13.30', subjectCode: 'อ31102', subject: 'Basic English', classLevel: '4/4', room: '223', teacher: 'นางสาวปวีณา คอนนอก' },
  { day: 'พฤหัสบดี', period: '9', timeRange: '15.10-16.00', subjectCode: 'อ31102', subject: 'Basic English', classLevel: '4/2', room: '223', teacher: 'นางสาวปวีณา คอนนอก' },
  { day: 'ศุกร์', period: '4', timeRange: '11.00-11.50', subjectCode: 'อ31102', subject: 'Basic English', classLevel: '4/10', room: '223', teacher: 'นางสาวปวีณา คอนนอก' },
  { day: 'ศุกร์', period: '7', timeRange: '13.30-14.20', subjectCode: 'อ31102', subject: 'Basic English', classLevel: '4/8', room: '223', teacher: 'นางสาวปวีณา คอนนอก' },
];

/* ========================= SCALED LIVE LANDSCAPE PREVIEW ========================= */
function ScaledTimetablePreview({
  buildDom,
  maxWidth,
}: {
  buildDom: () => HTMLElement;
  maxWidth: number;
}) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(maxWidth);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 1200, h: 660 });

  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setContainerWidth(Math.min(w, maxWidth));
    };
    update();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, [maxWidth]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const dom = buildDom();
    host.replaceChildren(dom);
    const raf = requestAnimationFrame(() => {
      const w = dom.offsetWidth || parseInt(dom.style.width || '1200', 10) || 1200;
      const h = dom.scrollHeight || dom.offsetHeight || 660;
      setNaturalSize({ w, h });
    });
    return () => cancelAnimationFrame(raf);
  }, [buildDom]);

  const scale = containerWidth / naturalSize.w;
  const scaledHeight = Math.max(160, Math.round(naturalSize.h * scale));

  return (
    <div ref={outerRef} className="w-full flex justify-center">
      <div
        className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white shadow-sm"
        style={{ width: `${containerWidth}px`, height: `${scaledHeight}px` }}
      >
        <div
          ref={hostRef}
          style={{
            width: `${naturalSize.w}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            pointerEvents: 'none',
          }}
        />
      </div>
    </div>
  );
}

/* ========================= INTERACTIVE 4-STYLE TIMETABLE PREVIEW MODAL ========================= */
interface TimetableTemplatePreviewModalProps {
  selectedTemplate: TimetableTemplateId;
  onSelectTemplate: (id: TimetableTemplateId) => void;
  items: TimetableExportItem[];
  title: string;
  subtitle: string;
  lang: string;
  dark: boolean;
  onExportPng: (template: TimetableTemplateId) => void;
  onExportPdf: (template: TimetableTemplateId) => void;
  onClose: () => void;
}

export function TimetableTemplatePreviewModal({
  selectedTemplate,
  onSelectTemplate,
  items,
  title,
  subtitle,
  lang,
  dark,
  onExportPng,
  onExportPdf,
  onClose,
}: TimetableTemplatePreviewModalProps) {
  const th = lang === 'th';
  const [viewMode, setViewMode] = useState<'grid' | 'zoom'>('zoom');
  const [zoomTemplate, setZoomTemplate] = useState<TimetableTemplateId>(
    selectedTemplate === 'classic' ? 'pastel-days' : selectedTemplate
  );

  const previewItems = useMemo(() => (items.length > 0 ? items : SAMPLE_TIMETABLE_ITEMS), [items]);
  const previewTitle = title || 'Timetable Semester 2/2569';
  const previewSubtitle = items.length > 0 ? subtitle : 'Ms. Paweena Konnok';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const buildForTemplate = (tpl: TimetableTemplateId) => {
    const built = buildStyledTimetableElement(previewItems, {
      title: previewTitle,
      subtitle: previewSubtitle,
      lang,
      template: tpl,
    });
    if (built) return built.root;
    // Fallback classic preview
    return buildLavenderTimetable(previewItems, { title: previewTitle, subtitle: previewSubtitle, lang, template: 'lavender' }, prepareData(previewItems)).root;
  };

  const activeZoomMeta = TIMETABLE_TEMPLATES.find((t) => t.id === zoomTemplate) || TIMETABLE_TEMPLATES[0];

  const modal = (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        data-popup=""
        className={
          'w-full max-w-6xl max-h-[92vh] rounded-[2rem] border shadow-2xl flex flex-col overflow-hidden ' +
          (dark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-purple-100 text-slate-900')
        }
      >
        {/* Header */}
        <div className={'px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3 ' + (dark ? 'border-slate-800 bg-slate-900' : 'border-slate-100 bg-white')}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={'w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ' + (dark ? 'bg-purple-500/20 text-purple-300' : 'bg-purple-50 text-purple-600')}>
              <Palette className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black truncate">
                {th ? 'ตัวอย่างรูปแบบตารางสอน (โทนมินิมอลน่ารัก กึ่งทางการ)' : 'Timetable Export Layout Samples (Cute Minimalist Semi-Formal)'}
              </h3>
              <p className={'text-[11px] font-semibold truncate ' + (dark ? 'text-slate-400' : 'text-slate-500')}>
                {th ? 'เลือกดูเปรียบเทียบ 4 สไตล์จากตารางสอนจริง กดขยายดูเต็มจอ หรือส่งออก PNG / PDF ได้ทันที' : 'Compare 4 styles live from your schedule, zoom full-size, and export PNG or PDF immediately.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className={'flex items-center p-0.5 rounded-xl ' + (dark ? 'bg-slate-800' : 'bg-slate-100')}>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={
                  'px-2.5 py-1 rounded-lg text-[11px] font-black inline-flex items-center gap-1 cursor-pointer ' +
                  (viewMode === 'grid' ? 'bg-purple-600 text-white' : dark ? 'text-slate-300' : 'text-slate-600')
                }
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>{th ? 'เทียบ 4 แบบ' : 'Compare 4'}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('zoom')}
                className={
                  'px-2.5 py-1 rounded-lg text-[11px] font-black inline-flex items-center gap-1 cursor-pointer ' +
                  (viewMode === 'zoom' ? 'bg-purple-600 text-white' : dark ? 'text-slate-300' : 'text-slate-600')
                }
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{th ? 'ดูเต็มจอ' : 'Full View'}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className={'w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer ' + (dark ? 'bg-slate-800 text-slate-300 hover:bg-slate-700' : 'bg-slate-100 text-slate-600 hover:bg-slate-200')}
              aria-label={th ? 'ปิด' : 'Close'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className={'flex-1 overflow-y-auto p-4 sm:p-6 ' + (dark ? 'bg-slate-950/60' : 'bg-slate-50/70')}>
          {viewMode === 'grid' ? (
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {TIMETABLE_TEMPLATES.map((tpl) => {
                  const isActive = selectedTemplate === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      className={
                        'rounded-3xl border p-4 flex flex-col gap-3 transition-colors ' +
                        (isActive
                          ? dark
                            ? 'bg-slate-900 border-purple-500 ring-2 ring-purple-500/30'
                            : 'bg-white border-purple-500 ring-2 ring-purple-200'
                          : dark
                            ? 'bg-slate-900 border-slate-800 hover:border-slate-700'
                            : 'bg-white border-slate-200 hover:border-purple-200')
                      }
                    >
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-black">{th ? tpl.nameTh : tpl.nameEn}</span>
                          <span className="inline-flex items-center gap-1" aria-hidden="true">
                            {tpl.swatches.map((hex) => (
                              <span key={hex} className="w-3.5 h-3.5 rounded-full border border-black/10" style={{ backgroundColor: hex }} />
                            ))}
                          </span>
                        </div>
                        <p className={'text-[11px] font-bold mt-0.5 ' + (dark ? 'text-purple-300' : 'text-purple-600')}>
                          {th ? tpl.tagTh : tpl.tagEn}
                        </p>
                        <p className={'text-[11px] mt-1 leading-relaxed ' + (dark ? 'text-slate-400' : 'text-slate-500')}>
                          {th ? tpl.descTh : tpl.descEn}
                        </p>
                      </div>

                      <div
                        className="cursor-pointer group relative"
                        onClick={() => {
                          setZoomTemplate(tpl.id);
                          setViewMode('zoom');
                        }}
                      >
                        <ScaledTimetablePreview maxWidth={520} buildDom={() => buildForTemplate(tpl.id)} />
                        <div className="absolute bottom-2.5 right-2.5 px-2.5 py-1.5 rounded-xl bg-slate-900/80 text-white text-[10px] font-black inline-flex items-center gap-1 opacity-90 group-hover:opacity-100">
                          <ZoomIn className="w-3.5 h-3.5" />
                          <span>{th ? 'คลิกขยายเต็มจอ' : 'Zoom full view'}</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setZoomTemplate(tpl.id);
                            setViewMode('zoom');
                          }}
                          className={'px-3 py-2 rounded-xl text-xs font-black border inline-flex items-center gap-1.5 cursor-pointer ' + (dark ? 'border-slate-700 text-slate-200 hover:bg-slate-800' : 'border-slate-200 text-slate-700 hover:bg-slate-50')}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{th ? 'ดูเต็มจอ' : 'Inspect'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectTemplate(tpl.id)}
                          className={
                            'flex-1 px-4 py-2 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ' +
                            (isActive ? 'bg-emerald-600 text-white' : 'bg-purple-600 text-white hover:bg-purple-700')
                          }
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{isActive ? (th ? 'กำลังใช้งานรูปแบบนี้' : 'Selected Style') : th ? 'เลือกใช้รูปแบบนี้' : 'Use This Style'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Optional revert to Classic */}
              <div className={'flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ' + (dark ? 'bg-slate-900 border-slate-800 text-slate-300' : 'bg-white border-slate-200 text-slate-600')}>
                <span className="font-semibold">
                  {th ? 'ต้องการสลับกลับไปใช้ตารางแบบเดิม (Classic)?' : 'Want to switch back to the Classic timetable style?'}
                </span>
                <button
                  type="button"
                  onClick={() => onSelectTemplate('classic')}
                  className={
                    'px-3 py-1.5 rounded-xl text-[11px] font-black cursor-pointer ' +
                    (selectedTemplate === 'classic'
                      ? 'bg-emerald-600 text-white'
                      : dark ? 'bg-slate-800 text-slate-200 hover:bg-slate-700' : 'bg-slate-100 text-slate-700 hover:bg-slate-200')
                  }
                >
                  {selectedTemplate === 'classic' ? (th ? 'ใช้อยู่ (แบบเดิม)' : 'Active (Classic)') : th ? 'ใช้แบบเดิม' : 'Use Classic'}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-4">
              <div className="flex flex-wrap items-center justify-center gap-2">
                {TIMETABLE_TEMPLATES.map((tpl) => {
                  const active = zoomTemplate === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setZoomTemplate(tpl.id)}
                      className={
                        'px-3 py-1.5 rounded-xl text-xs font-black border inline-flex items-center gap-2 cursor-pointer transition-colors ' +
                        (active
                          ? 'bg-purple-600 border-purple-600 text-white'
                          : dark
                            ? 'bg-slate-900 border-slate-700 text-slate-200 hover:border-purple-500'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-purple-300')
                      }
                    >
                      <span className="inline-flex items-center gap-0.5">
                        {tpl.swatches.map((hex) => (
                          <span key={hex} className="w-2.5 h-2.5 rounded-full border border-black/15" style={{ backgroundColor: hex }} />
                        ))}
                      </span>
                      <span>{th ? tpl.nameTh : tpl.nameEn}</span>
                    </button>
                  );
                })}
              </div>

              <div className={'w-full max-w-[1060px] rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ' + (dark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200')}>
                <div className="min-w-0">
                  <div className="text-xs font-black">{th ? activeZoomMeta.nameTh : activeZoomMeta.nameEn}</div>
                  <div className={'text-[11px] ' + (dark ? 'text-slate-400' : 'text-slate-500')}>{th ? activeZoomMeta.descTh : activeZoomMeta.descEn}</div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {items.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTemplate(zoomTemplate);
                          onClose();
                          onExportPng(zoomTemplate);
                        }}
                        className={'px-3 py-2 rounded-xl text-xs font-black border inline-flex items-center gap-1.5 cursor-pointer ' + (dark ? 'border-pink-700/70 text-pink-300 hover:bg-pink-950/40' : 'border-pink-200 text-pink-700 hover:bg-pink-50')}
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>PNG</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTemplate(zoomTemplate);
                          onClose();
                          onExportPdf(zoomTemplate);
                        }}
                        className={'px-3 py-2 rounded-xl text-xs font-black border inline-flex items-center gap-1.5 cursor-pointer ' + (dark ? 'border-indigo-700/70 text-indigo-300 hover:bg-indigo-950/40' : 'border-indigo-200 text-indigo-700 hover:bg-indigo-50')}
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>PDF</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTemplate(zoomTemplate);
                      onClose();
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-black bg-purple-600 text-white hover:bg-purple-700 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{th ? 'ใช้รูปแบบนี้' : 'Apply Style'}</span>
                  </button>
                </div>
              </div>

              <ScaledTimetablePreview maxWidth={1060} buildDom={() => buildForTemplate(zoomTemplate)} />
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
