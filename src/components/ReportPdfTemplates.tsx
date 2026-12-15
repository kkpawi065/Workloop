import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Download, Eye, LayoutGrid, Palette, X, ZoomIn } from 'lucide-react';
import { mk } from '../lib/exporter';
import type { CommentItem, SourceStats, TeacherReport } from './ReportPanel';

export type ReportTemplateId = 'lavender-exec' | 'lavender' | 'peach' | 'sky' | 'blush' | 'classic';

export interface ReportTemplateMeta {
  id: ReportTemplateId;
  nameTh: string;
  nameEn: string;
  tagTh: string;
  tagEn: string;
  descTh: string;
  descEn: string;
  swatches: [string, string, string];
  featured?: boolean;
}

export const REPORT_TEMPLATE_STORAGE_KEY = 'workloop_report_pdf_template_v2';

export const REPORT_TEMPLATES: ReportTemplateMeta[] = [
  {
    id: 'lavender-exec',
    nameTh: 'Lavender Executive (สีแบบ 1 + เลย์เอาท์แบบ 4)',
    nameEn: 'Lavender Executive (Palette 1 + Layout 4)',
    tagTh: 'แบบที่เลือก · พาสเทลม่วง-ฟ้า-มิ้นต์ + วงแหวนคะแนน',
    tagEn: 'Selected · Soft Lavender Palette + Executive Rings',
    descTh: 'แถบหัวสีม่วงอ่อนพร้อมวงแหวนคะแนนสีฟ้า-มิ้นต์ ถัดลงมาเป็นแถบภาระงานและชั้นเรียนเรียง ม.ต้น–ม.ปลาย และกล่องกราฟแยกสัดส่วนชัดเจน',
    descEn: 'Soft lilac header with sky & mint score rings, sorted M.1–M.6 class strip, and framed pastel criteria cards.',
    swatches: ['#EDE9FE', '#BAE6FD', '#A7F3D0'],
    featured: true,
  },
  {
    id: 'lavender',
    nameTh: '1. Soft Lavender & Milk',
    nameEn: '1. Soft Lavender & Milk',
    tagTh: 'เบนโตะพาสเทล 2 คอลัมน์',
    tagEn: 'Pastel 2-Column Bento',
    descTh: 'หัวรายงานสีม่วงอ่อนโค้งมน การ์ดสรุป 3 สีพาสเทล และกราฟคะแนนจัดเรียงแบบเบนโตะ 2 คอลัมน์ เข้ากับโทนแอป WorkLoop',
    descEn: 'Soft lilac header, three pastel KPI tiles, and a clean 2-column Bento criteria split.',
    swatches: ['#EDE9FE', '#BAE6FD', '#A7F3D0'],
  },
  {
    id: 'peach',
    nameTh: '2. Peach Cream & Sage',
    nameEn: '2. Peach Cream & Sage',
    tagTh: 'แถบสรุปด้านซ้าย · กึ่งทางการอบอุ่น',
    tagEn: 'Warm Sidebar Editorial',
    descTh: 'พื้นกระดาษครีมอบอุ่น วางการ์ดสรุป 3 ใบแนวตั้งฝั่งซ้าย และกราฟรายด้านเรียงฝั่งขวา อ่านสบายตาแบบกึ่งทางการ',
    descEn: 'Warm ivory sheet with stacked pastel summary cards on the left and airy criteria bars on the right.',
    swatches: ['#FDE7DC', '#CBE6D8', '#F4EDE0'],
  },
  {
    id: 'sky',
    nameTh: '3. Powder Sky & Fresh Mint',
    nameEn: '3. Powder Sky & Fresh Mint',
    tagTh: 'มินิมอลญี่ปุ่น · อ่านง่ายเป็นระเบียบ',
    tagEn: 'Japanese Stationery Grid',
    descTh: 'แถบสรุปผลรวมเป็นริบบิ้นฟ้าอ่อนด้านบน ตารางคะแนนเต็มหน้ากว้างสลับแถวสีอ่อนบาง ๆ อ่านเทียบคะแนนเร็วที่สุด',
    descEn: 'Unified pastel-sky KPI ribbon above crisp zebra-tinted criteria rows and a soft butter-cream class strip.',
    swatches: ['#E0F2FE', '#D1FAE5', '#FEF3C7'],
  },
  {
    id: 'blush',
    nameTh: '4. Blush Rose & Warm Oat',
    nameEn: '4. Blush Rose & Warm Oat',
    tagTh: 'โมเดิร์นกึ่งทางการ · วงแหวนคะแนน',
    tagEn: 'Modern Executive Rings',
    descTh: 'แถบหัวสีชมพูละมุนพร้อมวงแหวนคะแนนรวม 2 วงด้านขวา ถัดลงมาเป็นแถบข้าวโอ๊ตและกล่องกราฟแยกสัดส่วนชัดเจน',
    descEn: 'Soft blush-rose header with dual score progress rings, warm oat summary strip, and framed criteria cards.',
    swatches: ['#FBE4EC', '#EFE7DA', '#C8E9DC'],
  },
];

export const CLASSIC_TEMPLATE_META: ReportTemplateMeta = {
  id: 'classic',
  nameTh: 'Classic (แบบเดิม)',
  nameEn: 'Classic (Original)',
  tagTh: 'รูปแบบดั้งเดิม',
  tagEn: 'Original Layout',
  descTh: 'รูปแบบรายงานเดิมของระบบ',
  descEn: 'Original WorkLoop report layout',
  swatches: ['#7E22CE', '#0EA5E9', '#10B981'],
};

export function loadSavedReportTemplate(): ReportTemplateId {
  try {
    const v = localStorage.getItem(REPORT_TEMPLATE_STORAGE_KEY);
    if (v === 'lavender-exec' || v === 'lavender' || v === 'peach' || v === 'sky' || v === 'blush' || v === 'classic') return v;
  } catch {
    /* ignore */
  }
  return 'lavender-exec';
}

export function saveReportTemplate(id: ReportTemplateId): void {
  try {
    localStorage.setItem(REPORT_TEMPLATE_STORAGE_KEY, id);
  } catch {
    /* ignore */
  }
}

/**
 * Sorts class names from lower secondary to upper secondary (grade 1 -> 6)
 * and numerically by room number (1/1, 1/2, ..., 1/10, 4/2, ..., 4/8),
 * formatting with "ม." in Thai or "M." in English and removing duplicates.
 */
export function sortAndFormatClasses(classes: string[], th: boolean): string[] {
  const parsed: { grade: number; room: number; label: string; raw: string }[] = [];
  const other: string[] = [];
  const seenKey = new Set<string>();
  const seenOther = new Set<string>();

  for (const rawItem of classes) {
    const clean = String(rawItem || '').trim();
    if (!clean) continue;
    const m = clean.match(/^(?:ม\.?|M\.?|Grade\s*)?\s*(\d+)\s*[/.-]\s*(\d+)\s*(.*)$/i);
    if (m) {
      const grade = parseInt(m[1], 10);
      const room = parseInt(m[2], 10);
      const suffix = (m[3] || '').trim();
      const key = `${grade}/${room}${suffix ? ' ' + suffix.toLowerCase() : ''}`;
      if (seenKey.has(key)) continue;
      seenKey.add(key);
      const prefix = th ? 'ม.' : 'M.';
      parsed.push({
        grade,
        room,
        label: `${prefix}${grade}/${room}${suffix ? ' ' + suffix : ''}`,
        raw: clean,
      });
    } else {
      const key = clean.toLowerCase();
      if (!seenOther.has(key)) {
        seenOther.add(key);
        other.push(clean);
      }
    }
  }

  parsed.sort((a, b) => a.grade - b.grade || a.room - b.room || a.label.localeCompare(b.label, undefined, { numeric: true }));
  other.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return [...parsed.map((p) => p.label), ...other];
}

export type AcademicChecklistStatus = 'pending' | 'revision' | 'submitted' | 'approved';
export type AcademicDeliverableKey = 'syllabus' | 'lessonPlan' | 'midtermExam' | 'finalExam' | 'grades' | 'teachingLog';

export interface AcademicChecklistData {
  syllabus: AcademicChecklistStatus;
  lessonPlan: AcademicChecklistStatus;
  midtermExam: AcademicChecklistStatus;
  finalExam: AcademicChecklistStatus;
  grades: AcademicChecklistStatus;
  teachingLog: AcademicChecklistStatus;
  notes?: string;
}

export const ACADEMIC_DELIVERABLES: { key: AcademicDeliverableKey; th: string; en: string }[] = [
  { key: 'syllabus', th: 'โครงสร้างรายวิชา', en: 'Course Syllabus' },
  { key: 'lessonPlan', th: 'แผนการสอน', en: 'Lesson Plans' },
  { key: 'midtermExam', th: 'ข้อสอบกลางภาค', en: 'Midterm Exam' },
  { key: 'finalExam', th: 'ข้อสอบปลายภาค', en: 'Final Exam' },
  { key: 'grades', th: 'ส่งเกรด/คะแนน', en: 'Grade Sheet' },
  { key: 'teachingLog', th: 'บันทึกหลังสอน', en: 'Teaching Log' },
];

export function academicStatusMeta(st: AcademicChecklistStatus, th: boolean) {
  if (st === 'approved') {
    return { label: th ? 'ตรวจแล้ว' : 'Approved', bg: '#E6F8F1', border: '#BDEBD9', text: '#1E6E54', dot: '#28A97C' };
  }
  if (st === 'submitted') {
    return { label: th ? 'ส่งแล้ว' : 'Submitted', bg: '#E8F4FE', border: '#C7E2FA', text: '#255E9E', dot: '#4A93E6' };
  }
  if (st === 'revision') {
    return { label: th ? 'รอแก้ไข' : 'Revision', bg: '#FEF3C7', border: '#F6DC93', text: '#B45309', dot: '#D98A1A' };
  }
  return { label: th ? 'ยังไม่ส่ง' : 'Pending', bg: '#F1F5F9', border: '#E2E8F0', text: '#64748B', dot: '#94A3B8' };
}

export interface BuildStyledReportOptions {
  template: ReportTemplateId;
  lang: string;
  semesterLabel: string;
  issued: string;
  includeComments: boolean;
  includeChecklist?: boolean;
  checklist?: AcademicChecklistData | null;
  lowTeacherN: number;
  lowStudentN: number;
  ratingLevel: (avg: number | null) => number;
  ratingLabel: (avg: number | null, lang: string) => string;
  critName: (name: string, th: boolean) => string;
  scale: { th: string; en: string; value: number }[];
}

const fmt = (n: number | null) => (n === null ? '-' : n.toFixed(2));
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const FONT_STACK = '"Sarabun","Noto Sans Thai",sans-serif';

function makeSvgRing(avg: number | null, label: string, subLabel: string, ringColor: string, trackColor: string, textColor: string): HTMLElement {
  const wrap = mk('div', 'display:flex;flex-direction:column;align-items:center;justify-content:center;width:86px;flex-shrink:0;');
  const box = mk('div', 'position:relative;width:70px;height:70px;display:flex;align-items:center;justify-content:center;', undefined, wrap);
  const pct = avg === null ? 0 : Math.max(0, Math.min(1, avg / 5));
  const r = 29;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - pct);

  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '70');
  svg.setAttribute('height', '70');
  svg.setAttribute('viewBox', '0 0 70 70');
  svg.style.position = 'absolute';
  svg.style.inset = '0';

  const bgCircle = document.createElementNS(ns, 'circle');
  bgCircle.setAttribute('cx', '35');
  bgCircle.setAttribute('cy', '35');
  bgCircle.setAttribute('r', String(r));
  bgCircle.setAttribute('fill', '#ffffff');
  bgCircle.setAttribute('stroke', trackColor);
  bgCircle.setAttribute('stroke-width', '5.5');
  svg.appendChild(bgCircle);

  const fgCircle = document.createElementNS(ns, 'circle');
  fgCircle.setAttribute('cx', '35');
  fgCircle.setAttribute('cy', '35');
  fgCircle.setAttribute('r', String(r));
  fgCircle.setAttribute('fill', 'none');
  fgCircle.setAttribute('stroke', ringColor);
  fgCircle.setAttribute('stroke-width', '5.5');
  fgCircle.setAttribute('stroke-linecap', 'round');
  fgCircle.setAttribute('stroke-dasharray', circ.toFixed(2));
  fgCircle.setAttribute('stroke-dashoffset', offset.toFixed(2));
  fgCircle.setAttribute('transform', 'rotate(-90 35 35)');
  svg.appendChild(fgCircle);

  box.appendChild(svg);

  const inner = mk('div', 'position:relative;z-index:1;text-align:center;line-height:1.2;padding-bottom:3px;', undefined, box);
  mk('div', `font-size:15px;font-weight:700;color:${textColor};font-variant-numeric:tabular-nums;`, fmt(avg), inner);
  mk('div', 'font-size:9px;font-weight:600;color:#6B6385;margin-top:1px;', label, inner);
  mk('div', 'font-size:9px;font-weight:600;color:#6B6385;margin-top:4px;line-height:1.3;text-align:center;white-space:nowrap;', subLabel, wrap);
  return wrap;
}

function addFooter(
  page: HTMLElement,
  o: BuildStyledReportOptions,
  tLow: boolean,
  sLow: boolean,
  borderColor: string,
  textColor: string,
  padX = 36
) {
  const th = o.lang === 'th';
  const T = (a: string, b: string) => (th ? a : b);
  const legend = o.scale.map((s) => `${s.value}=${th ? s.th : s.en}`).join(' · ');
  const foot = mk(
    'div',
    `position:absolute;left:${padX}px;right:${padX}px;bottom:16px;padding-top:8px;border-top:1px solid ${borderColor};display:flex;justify-content:space-between;align-items:flex-end;gap:14px;font-size:8.5px;line-height:1.4;color:${textColor};`,
    undefined,
    page
  );
  const fl = mk('div', 'max-width:65%;', undefined, foot);
  mk('div', '', T('สเกลคะแนน: ', 'Scale: ') + legend, fl);
  if (tLow || sLow) {
    mk(
      'div',
      'color:#b45309;font-weight:700;margin-top:1px;',
      T(
        `* ข้อมูลยังน้อย (ครู < ${o.lowTeacherN} ครั้ง, ผู้เรียน < ${o.lowStudentN} คน) ค่าเฉลี่ยอาจไม่สะท้อนภาพรวม`,
        `* Limited data (teacher < ${o.lowTeacherN} observations, students < ${o.lowStudentN} responses)`
      ),
      fl
    );
  }
  mk('div', 'text-align:right;font-weight:600;white-space:nowrap;', `WorkLoop · ${o.semesterLabel} · ${o.issued}`, foot);
}

/* ========================= STYLE 1: SOFT LAVENDER & MILK (BENTO 2-COL) ========================= */
function buildLavenderBento(r: TeacherReport, o: BuildStyledReportOptions): HTMLElement {
  const th = o.lang === 'th';
  const T = (a: string, b: string) => (th ? a : b);
  const tLow = r.teacher.n > 0 && r.teacher.n < o.lowTeacherN;
  const sLow = r.student.n > 0 && r.student.n < o.lowStudentN;
  const star = (low: boolean) => (low ? ' *' : '');

  const barCol = (avg: number | null) => {
    const v = o.ratingLevel(avg);
    return v === 5 ? '#52C9A2' : v === 4 ? '#74B2F7' : v === 3 ? '#F4B860' : v === 2 ? '#F59373' : v === 1 ? '#EC7B87' : '#CBD5E1';
  };

  const page = mk(
    'div',
    `width:794px;height:1123px;box-sizing:border-box;padding:28px 34px 54px;background:#FFFFFF;color:#2D2545;position:relative;overflow:hidden;font-family:${FONT_STACK};`
  );

  // Header rounded lilac banner
  const head = mk(
    'div',
    'display:flex;justify-content:space-between;align-items:center;gap:14px;background:#F4F0FF;border:1px solid #E9DFFA;border-radius:18px;padding:16px 22px;margin-bottom:14px;',
    undefined,
    page
  );
  const hl = mk('div', 'min-width:0;', undefined, head);
  mk('div', 'font-size:11.5px;font-weight:700;color:#7C5CCF;letter-spacing:0.2px;', T('รายงานผลการปฏิบัติงานครูต่างชาติ', 'Foreign Teacher Performance Report'), hl);
  mk('div', 'font-size:24px;font-weight:700;line-height:1.2;color:#281F44;margin-top:2px;', r.name, hl);
  const hr = mk('div', 'text-align:right;font-size:11px;color:#5B527A;line-height:1.55;flex-shrink:0;', undefined, head);
  mk('div', 'font-weight:700;color:#4C3B80;', o.semesterLabel, hr);
  mk('div', '', T('วันที่ออกรายงาน ', 'Issued ') + o.issued, hr);

  // 3 Soft Pastel KPI Bento Tiles
  const tiles = mk('div', 'display:flex;gap:11px;margin-bottom:14px;', undefined, page);
  const makeTile = (title: string, big: string, sub: string, bg: string, border: string, titleColor: string) => {
    const e = mk('div', `flex:1;background:${bg};border:1px solid ${border};border-radius:16px;padding:13px 16px;`, undefined, tiles);
    mk('div', `font-size:11px;font-weight:700;color:${titleColor};`, title, e);
    mk('div', 'font-size:23px;font-weight:700;line-height:1.22;color:#1F2438;margin-top:3px;font-variant-numeric:tabular-nums;', big, e);
    mk('div', 'font-size:11px;font-weight:600;color:#475569;margin-top:2px;', sub, e);
  };
  makeTile(
    T('การสังเกตการสอน (ครู)', 'Teaching observation'),
    r.teacher.n ? `${fmt(r.teacher.overall)} / 5${star(tLow)}` : '-',
    r.teacher.n ? `${o.ratingLabel(r.teacher.overall, o.lang)} · ${r.teacher.n}${T(' ครั้ง', ' observations')}` : T('ยังไม่มีข้อมูล', 'No data yet'),
    '#E8F4FE',
    '#D4E8FA',
    '#2B6CB0'
  );
  makeTile(
    T('ผลประเมินจากผู้เรียน', 'Student feedback'),
    r.student.n ? `${fmt(r.student.overall)} / 5${star(sLow)}` : '-',
    r.student.n ? `${o.ratingLabel(r.student.overall, o.lang)} · ${r.student.n}${T(' คน', ' responses')}` : T('ยังไม่มีข้อมูล', 'No data yet'),
    '#E6F8F1',
    '#CBEFE1',
    '#1F7A5C'
  );
  makeTile(
    T('ภาระงานสอน', 'Teaching load'),
    r.schedule ? `${r.schedule.periods}${T(' คาบ/สัปดาห์', ' periods/wk')}` : '-',
    r.schedule ? `${r.schedule.classes.length}${T(' ห้องเรียน', ' classes')}` : T('ไม่พบในตารางสอน', 'Not in schedule'),
    '#F2ECFE',
    '#E2D6FA',
    '#6B46C1'
  );

  // 2-Column Bento Body (Left: Teaching Observation + Subjects/Classes | Right: Student Feedback)
  const grid = mk('div', 'display:flex;gap:12px;margin-bottom:14px;align-items:stretch;', undefined, page);
  const leftCol = mk('div', 'width:342px;display:flex;flex-direction:column;gap:12px;flex-shrink:0;', undefined, grid);
  const rightCol = mk('div', 'flex:1;min-width:0;display:flex;flex-direction:column;', undefined, grid);

  // Left Top: Teaching observation criteria card
  const obsCard = mk('div', 'border:1px solid #E8E3F3;border-radius:16px;padding:13px 15px;background:#FFFFFF;', undefined, leftCol);
  mk('div', 'font-size:13px;font-weight:700;color:#2D2545;margin-bottom:9px;', T('ผลการสังเกตการสอน (รายด้าน)', 'Teaching observation by criterion') + star(tLow), obsCard);
  if (!r.teacher.n) {
    mk('div', 'font-size:11.5px;color:#94A3B8;', T('ยังไม่มีข้อมูล', 'No data yet'), obsCard);
  } else {
    r.teacher.criteria.forEach((c) => {
      const item = mk('div', 'margin-bottom:8px;', undefined, obsCard);
      const top = mk('div', 'display:flex;justify-content:space-between;align-items:baseline;gap:6px;margin-bottom:3px;', undefined, item);
      mk('div', 'font-size:11px;font-weight:600;color:#334155;line-height:1.25;', cut(o.critName(c.name, th), 48), top);
      mk('div', 'font-size:10.5px;font-weight:700;color:#2D2545;white-space:nowrap;font-variant-numeric:tabular-nums;', `${fmt(c.avg)}${star(tLow)} · ${o.ratingLabel(c.avg, o.lang)}`, top);
      const track = mk('div', 'height:7px;background:#F1F5F9;border-radius:999px;overflow:hidden;', undefined, item);
      mk('div', `height:7px;border-radius:999px;background:${barCol(c.avg)};width:${c.avg === null ? 0 : Math.round((c.avg / 5) * 100)}%;`, undefined, track);
    });
  }

  // Left Bottom: Subjects & Classes soft lilac bento card
  const subCard = mk('div', 'flex:1;background:#F6F3FE;border:1px solid #E7DFFA;border-radius:16px;padding:13px 15px;', undefined, leftCol);
  mk('div', 'font-size:13px;font-weight:700;color:#4C3B80;margin-bottom:7px;', T('วิชาและห้องที่สอน', 'Subjects and classes'), subCard);
  if (r.schedule && (r.schedule.subjects.length || r.schedule.classes.length)) {
    if (r.schedule.subjects.length) {
      mk('div', 'font-size:10px;font-weight:700;color:#7C5CCF;margin-bottom:2px;', T('รายวิชาที่รับผิดชอบ', 'Subjects'), subCard);
      mk('div', 'font-size:11.5px;font-weight:600;color:#334155;line-height:1.4;margin-bottom:8px;', cut(r.schedule.subjects.join(', '), 120), subCard);
    }
    if (r.schedule.classes.length) {
      mk('div', 'font-size:10px;font-weight:700;color:#7C5CCF;margin-bottom:2px;', T('ห้องเรียนที่สอน', 'Classes'), subCard);
      mk('div', 'font-size:11px;font-weight:500;color:#475569;line-height:1.5;', cut(sortAndFormatClasses(r.schedule.classes, th).join(', '), 220), subCard);
    }
  } else {
    mk('div', 'font-size:11.5px;color:#94A3B8;', T('ไม่พบข้อมูลตารางสอน', 'Not in schedule'), subCard);
  }

  // Right: Student feedback criteria card (compact 13 bars)
  const stuCard = mk('div', 'flex:1;border:1px solid #E8E3F3;border-radius:16px;padding:13px 15px;background:#FFFFFF;', undefined, rightCol);
  mk('div', 'font-size:13px;font-weight:700;color:#2D2545;margin-bottom:8px;', T('ผลจากผู้เรียน (รายด้าน)', 'Student feedback by criterion') + star(sLow), stuCard);
  if (!r.student.n) {
    mk('div', 'font-size:11.5px;color:#94A3B8;', T('ยังไม่มีข้อมูล', 'No data yet'), stuCard);
  } else {
    r.student.criteria.forEach((c) => {
      const item = mk('div', 'margin-bottom:6px;', undefined, stuCard);
      const top = mk('div', 'display:flex;justify-content:space-between;align-items:baseline;gap:6px;margin-bottom:2.5px;', undefined, item);
      mk('div', 'font-size:10.5px;font-weight:600;color:#334155;line-height:1.2;', cut(o.critName(c.name, th), 48), top);
      mk('div', 'font-size:10px;font-weight:700;color:#2D2545;white-space:nowrap;font-variant-numeric:tabular-nums;', `${fmt(c.avg)}${star(sLow)} · ${o.ratingLabel(c.avg, o.lang)}`, top);
      const track = mk('div', 'height:6px;background:#F1F5F9;border-radius:999px;overflow:hidden;', undefined, item);
      mk('div', `height:6px;border-radius:999px;background:${barCol(c.avg)};width:${c.avg === null ? 0 : Math.round((c.avg / 5) * 100)}%;`, undefined, track);
    });
  }

  // Bottom: 2-column Soft Pastel Comments (no harsh left stripe)
  if (o.includeComments && (r.teacher.comments.length || r.student.comments.length)) {
    const cWrap = mk('div', 'display:flex;gap:12px;', undefined, page);
    const makeCol = (title: string, items: CommentItem[], bg: string, border: string, dateColor: string) => {
      const box = mk('div', `flex:1;min-width:0;background:${bg};border:1px solid ${border};border-radius:16px;padding:11px 14px;`, undefined, cWrap);
      mk('div', 'font-size:12.5px;font-weight:700;color:#2D2545;margin-bottom:7px;', title, box);
      if (!items.length) {
        mk('div', 'font-size:11px;color:#94A3B8;', T('ไม่มีความเห็น', 'No comments'), box);
      } else {
        items.slice(0, 3).forEach((it, idx) => {
          const row = mk(
            'div',
            `padding:${idx > 0 ? '6px 0 0' : '0'};margin-top:${idx > 0 ? '6px' : '0'};border-top:${idx > 0 ? `1px solid ${border}` : 'none'};font-size:10.5px;line-height:1.38;color:#334155;`,
            undefined,
            box
          );
          if (it.date) mk('div', `font-size:9.5px;font-weight:700;color:${dateColor};margin-bottom:1px;`, it.date, row);
          mk('div', 'word-break:break-word;', cut(it.text, 125), row);
        });
      }
    };
    makeCol(T('ความเห็นผู้ประเมิน (ล่าสุด)', 'Evaluator comments (latest)'), r.teacher.comments, '#F7F3FF', '#E8DDFB', '#7C5CCF');
    makeCol(T('ความเห็นจากผู้เรียน (ล่าสุด)', 'Student comments (latest)'), r.student.comments, '#EFF7FE', '#D7EAFA', '#2B6CB0');
  }

  addFooter(page, o, tLow, sLow, '#EDE9F7', '#6B6385', 34);
  return page;
}

/* ========================= STYLE 2: PEACH CREAM & BOTANICAL SAGE (SIDEBAR) ========================= */
function buildPeachSage(r: TeacherReport, o: BuildStyledReportOptions): HTMLElement {
  const th = o.lang === 'th';
  const T = (a: string, b: string) => (th ? a : b);
  const tLow = r.teacher.n > 0 && r.teacher.n < o.lowTeacherN;
  const sLow = r.student.n > 0 && r.student.n < o.lowStudentN;
  const star = (low: boolean) => (low ? ' *' : '');

  const barCol = (avg: number | null) => {
    const v = o.ratingLevel(avg);
    return v === 5 ? '#6BBF9B' : v === 4 ? '#E89B7C' : v === 3 ? '#E9C46A' : v === 2 ? '#E78A6B' : v === 1 ? '#D96B6B' : '#D6CFC7';
  };

  const page = mk(
    'div',
    `width:794px;height:1123px;box-sizing:border-box;padding:30px 36px 54px;background:#FFFDF9;color:#3B322E;position:relative;overflow:hidden;font-family:${FONT_STACK};`
  );

  // Header with delicate sage rule
  const head = mk('div', 'display:flex;justify-content:space-between;align-items:flex-end;padding-bottom:11px;border-bottom:2px solid #9ECDB8;margin-bottom:16px;', undefined, page);
  const hl = mk('div', '', undefined, head);
  mk('div', 'font-size:11.5px;font-weight:700;color:#C97659;letter-spacing:0.3px;', T('รายงานผลการปฏิบัติงานครูต่างชาติ', 'Foreign Teacher Performance Report'), hl);
  mk('div', 'font-size:25px;font-weight:700;line-height:1.2;color:#332A26;margin-top:2px;', r.name, hl);
  const hr = mk('div', 'text-align:right;font-size:11px;color:#6E625B;line-height:1.5;', undefined, head);
  mk('div', 'font-weight:700;color:#4A3F39;', o.semesterLabel, hr);
  mk('div', '', T('วันที่ออกรายงาน ', 'Issued ') + o.issued, hr);

  // Main Asymmetric Split: Left Sidebar (216px) + Right Criteria (flex:1)
  const main = mk('div', 'display:flex;gap:18px;margin-bottom:14px;align-items:flex-start;', undefined, page);
  const side = mk('div', 'width:214px;display:flex;flex-direction:column;gap:10px;flex-shrink:0;', undefined, main);
  const content = mk('div', 'flex:1;min-width:0;', undefined, main);

  const sideCard = (title: string, big: string, sub: string, bg: string, border: string, labelCol: string) => {
    const c = mk('div', `background:${bg};border:1px solid ${border};border-radius:16px;padding:13px 15px;`, undefined, side);
    mk('div', `font-size:11px;font-weight:700;color:${labelCol};`, title, c);
    mk('div', 'font-size:23px;font-weight:700;line-height:1.22;color:#332A26;margin-top:3px;font-variant-numeric:tabular-nums;', big, c);
    mk('div', 'font-size:11px;font-weight:600;color:#5E524B;margin-top:2px;', sub, c);
  };
  sideCard(
    T('การสังเกตการสอน (ครู)', 'Teaching observation'),
    r.teacher.n ? `${fmt(r.teacher.overall)} / 5${star(tLow)}` : '-',
    r.teacher.n ? `${o.ratingLabel(r.teacher.overall, o.lang)} · ${r.teacher.n}${T(' ครั้ง', ' obs.')}` : T('ยังไม่มีข้อมูล', 'No data yet'),
    '#FCE7DC',
    '#F5D2BF',
    '#A8563A'
  );
  sideCard(
    T('ผลประเมินจากผู้เรียน', 'Student feedback'),
    r.student.n ? `${fmt(r.student.overall)} / 5${star(sLow)}` : '-',
    r.student.n ? `${o.ratingLabel(r.student.overall, o.lang)} · ${r.student.n}${T(' คน', ' resp.')}` : T('ยังไม่มีข้อมูล', 'No data yet'),
    '#DCEEE4',
    '#C3E0D1',
    '#2F6F54'
  );
  sideCard(
    T('ภาระงานสอน', 'Teaching load'),
    r.schedule ? `${r.schedule.periods}${T(' คาบ/สัปดาห์', ' periods/wk')}` : '-',
    r.schedule ? `${r.schedule.classes.length}${T(' ห้องเรียน', ' classes')}` : T('ไม่พบในตารางสอน', 'Not in schedule'),
    '#F5EFE3',
    '#E8DEC9',
    '#7D6443'
  );

  // Subjects & Classes inside left sidebar
  const subBox = mk('div', 'background:#FAF6EE;border:1px solid #EAE0CF;border-radius:16px;padding:12px 14px;', undefined, side);
  mk('div', 'font-size:12px;font-weight:700;color:#3B322E;margin-bottom:6px;', T('วิชาและห้องที่สอน', 'Subjects & classes'), subBox);
  if (r.schedule && (r.schedule.subjects.length || r.schedule.classes.length)) {
    if (r.schedule.subjects.length) {
      mk('div', 'font-size:10px;font-weight:700;color:#B26B52;margin-bottom:1px;', T('วิชา', 'Subjects'), subBox);
      mk('div', 'font-size:11px;font-weight:600;color:#4A3F39;line-height:1.4;margin-bottom:7px;', cut(r.schedule.subjects.join(', '), 100), subBox);
    }
    if (r.schedule.classes.length) {
      mk('div', 'font-size:10px;font-weight:700;color:#478267;margin-bottom:1px;', T('ชั้นเรียน', 'Classes'), subBox);
      mk('div', 'font-size:10.5px;color:#5E524B;line-height:1.45;', cut(sortAndFormatClasses(r.schedule.classes, th).join(', '), 200), subBox);
    }
  } else {
    mk('div', 'font-size:11px;color:#9A8E86;', T('ไม่พบในตารางสอน', 'Not in schedule'), subBox);
  }

  // Right Column: Stacked Criteria Lists with warm hairlines
  const renderSection = (title: string, stats: SourceStats, low: boolean, mb: number) => {
    const sec = mk('div', `margin-bottom:${mb}px;`, undefined, content);
    mk('div', 'font-size:13.5px;font-weight:700;color:#332A26;margin-bottom:7px;', title + star(low), sec);
    if (!stats.n) {
      mk('div', 'font-size:11.5px;color:#9A8E86;', T('ยังไม่มีข้อมูล', 'No data yet'), sec);
      return;
    }
    stats.criteria.forEach((c) => {
      const row = mk('div', 'display:flex;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid #F1EAE0;', undefined, sec);
      mk('div', 'width:210px;font-size:11px;font-weight:500;color:#433833;line-height:1.25;flex-shrink:0;', cut(o.critName(c.name, th), 44), row);
      const track = mk('div', 'flex:1;height:8px;background:#F1E9DF;border-radius:999px;overflow:hidden;', undefined, row);
      mk('div', `height:8px;border-radius:999px;background:${barCol(c.avg)};width:${c.avg === null ? 0 : Math.round((c.avg / 5) * 100)}%;`, undefined, track);
      mk('div', 'width:38px;text-align:right;font-size:11px;font-weight:700;color:#332A26;font-variant-numeric:tabular-nums;', fmt(c.avg) + star(low), row);
      mk('div', 'width:76px;font-size:10px;font-weight:600;color:#786B63;', o.ratingLabel(c.avg, o.lang), row);
    });
  };
  renderSection(T('ผลการสังเกตการสอน (รายด้าน)', 'Teaching observation by criterion'), r.teacher, tLow, 14);
  renderSection(T('ผลจากผู้เรียน (รายด้าน)', 'Student feedback by criterion'), r.student, sLow, 0);

  // Bottom Full-Width Comments
  if (o.includeComments && (r.teacher.comments.length || r.student.comments.length)) {
    const cWrap = mk('div', 'display:flex;gap:14px;', undefined, page);
    const makeCol = (title: string, items: CommentItem[]) => {
      const box = mk('div', 'flex:1;min-width:0;background:#F9F4EA;border:1px solid #EAE0CF;border-radius:15px;padding:11px 14px;', undefined, cWrap);
      mk('div', 'font-size:12.5px;font-weight:700;color:#332A26;margin-bottom:7px;', title, box);
      if (!items.length) {
        mk('div', 'font-size:11px;color:#9A8E86;', T('ไม่มีความเห็น', 'No comments'), box);
      } else {
        items.slice(0, 3).forEach((it, idx) => {
          const row = mk(
            'div',
            `padding-top:${idx > 0 ? '6px' : '0'};margin-top:${idx > 0 ? '6px' : '0'};border-top:${idx > 0 ? '1px solid #EAE0CF' : 'none'};font-size:10.5px;line-height:1.38;color:#433833;`,
            undefined,
            box
          );
          if (it.date) mk('div', 'font-size:9.5px;font-weight:700;color:#C97659;margin-bottom:1px;', it.date, row);
          mk('div', 'word-break:break-word;', cut(it.text, 130), row);
        });
      }
    };
    makeCol(T('ความเห็นผู้ประเมิน (ล่าสุด)', 'Evaluator comments (latest)'), r.teacher.comments);
    makeCol(T('ความเห็นจากผู้เรียน (ล่าสุด)', 'Student comments (latest)'), r.student.comments);
  }

  addFooter(page, o, tLow, sLow, '#EAE0CF', '#7C7068', 36);
  return page;
}

/* ========================= STYLE 3: POWDER SKY & FRESH MINT (JAPANESE STATIONERY) ========================= */
function buildSkyMint(r: TeacherReport, o: BuildStyledReportOptions): HTMLElement {
  const th = o.lang === 'th';
  const T = (a: string, b: string) => (th ? a : b);
  const tLow = r.teacher.n > 0 && r.teacher.n < o.lowTeacherN;
  const sLow = r.student.n > 0 && r.student.n < o.lowStudentN;
  const star = (low: boolean) => (low ? ' *' : '');

  const barCol = (avg: number | null) => {
    const v = o.ratingLevel(avg);
    return v === 5 ? '#55C8A3' : v === 4 ? '#7BA7F7' : v === 3 ? '#F4BF62' : v === 2 ? '#F39475' : v === 1 ? '#EB7B88' : '#CBD5E1';
  };

  const page = mk(
    'div',
    `width:794px;height:1123px;box-sizing:border-box;padding:0 0 54px;background:#FFFFFF;color:#1E293B;position:relative;overflow:hidden;font-family:${FONT_STACK};`
  );

  // Subtle pastel sky top edge strip
  mk('div', 'height:6px;width:100%;background:#93C5FD;', undefined, page);

  const inner = mk('div', 'padding:22px 38px 0;', undefined, page);

  // Crisp stationery header
  const head = mk('div', 'display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:14px;', undefined, inner);
  const hl = mk('div', '', undefined, head);
  mk('div', 'font-size:11.5px;font-weight:700;color:#4B83D8;letter-spacing:0.25px;', T('รายงานผลการปฏิบัติงานครูต่างชาติ', 'Foreign Teacher Performance Report'), hl);
  mk('div', 'font-size:25px;font-weight:700;line-height:1.18;color:#1E293B;margin-top:2px;', r.name, hl);
  mk('div', 'text-align:right;font-size:11px;font-weight:600;color:#64748B;', `${o.semesterLabel} · ${T('ออกรายงาน ', 'Issued ')}${o.issued}`, head);

  // Unified Horizontal Pastel Sky KPI Ribbon
  const ribbon = mk(
    'div',
    'display:flex;align-items:center;background:#E8F4FA;border:1px solid #D3E9F5;border-radius:16px;padding:13px 0;margin-bottom:15px;',
    undefined,
    inner
  );
  const seg = (big: string, title: string, sub: string, borderLeft: boolean) => {
    const s = mk(
      'div',
      `flex:1;padding:0 18px;border-left:${borderLeft ? '1px solid #C4DFEE' : 'none'};`,
      undefined,
      ribbon
    );
    mk('div', 'font-size:23px;font-weight:700;line-height:1.15;color:#1E293B;font-variant-numeric:tabular-nums;', big, s);
    mk('div', 'font-size:11.5px;font-weight:700;color:#334155;margin-top:2px;', title, s);
    mk('div', 'font-size:10.5px;font-weight:600;color:#64748B;margin-top:1px;', sub, s);
  };
  seg(
    r.teacher.n ? `${fmt(r.teacher.overall)} / 5${star(tLow)}` : '-',
    T('การสังเกตการสอน (ครู)', 'Teaching observation'),
    r.teacher.n ? `${o.ratingLabel(r.teacher.overall, o.lang)} · ${r.teacher.n}${T(' ครั้ง', ' observations')}` : T('ยังไม่มีข้อมูล', 'No data yet'),
    false
  );
  seg(
    r.student.n ? `${fmt(r.student.overall)} / 5${star(sLow)}` : '-',
    T('ผลประเมินจากผู้เรียน', 'Student feedback'),
    r.student.n ? `${o.ratingLabel(r.student.overall, o.lang)} · ${r.student.n}${T(' คน', ' responses')}` : T('ยังไม่มีข้อมูล', 'No data yet'),
    true
  );
  seg(
    r.schedule ? `${r.schedule.periods}${T(' คาบ/สัปดาห์', ' periods/wk')}` : '-',
    T('ภาระงานสอน', 'Teaching load'),
    r.schedule ? `${r.schedule.classes.length}${T(' ห้องเรียน', ' classes')}` : T('ไม่พบในตารางสอน', 'Not in schedule'),
    true
  );

  // Full-width Clean Zebra Criteria Lists
  const renderTable = (title: string, stats: SourceStats, low: boolean, mb: number) => {
    const sec = mk('div', `margin-bottom:${mb}px;`, undefined, inner);
    mk('div', 'font-size:13px;font-weight:700;color:#1E293B;margin-bottom:5px;', title + star(low), sec);
    if (!stats.n) {
      mk('div', 'font-size:11.5px;color:#94A3B8;padding:4px 0;', T('ยังไม่มีข้อมูล', 'No data yet'), sec);
      return;
    }
    stats.criteria.forEach((c, idx) => {
      const row = mk(
        'div',
        `display:flex;align-items:center;gap:10px;padding:3.5px 10px;border-radius:6px;background:${idx % 2 === 0 ? '#F4F9FD' : '#FFFFFF'};`,
        undefined,
        sec
      );
      mk('div', 'width:290px;font-size:11.2px;font-weight:500;color:#334155;line-height:1.28;flex-shrink:0;', cut(o.critName(c.name, th), 64), row);
      const track = mk('div', 'flex:1;height:8px;background:#E6EFF7;border-radius:999px;overflow:hidden;', undefined, row);
      mk('div', `height:8px;border-radius:999px;background:${barCol(c.avg)};width:${c.avg === null ? 0 : Math.round((c.avg / 5) * 100)}%;`, undefined, track);
      mk('div', 'width:42px;text-align:right;font-size:11.2px;font-weight:700;color:#1E293B;font-variant-numeric:tabular-nums;', fmt(c.avg) + star(low), row);
      mk('div', 'width:86px;font-size:10.5px;font-weight:600;color:#64748B;', o.ratingLabel(c.avg, o.lang), row);
    });
  };
  renderTable(T('ผลการสังเกตการสอน (รายด้าน)', 'Teaching observation by criterion'), r.teacher, tLow, 11);
  renderTable(T('ผลจากผู้เรียน (รายด้าน)', 'Student feedback by criterion'), r.student, sLow, 11);

  // Soft Butter-Cream Subjects & Classes Strip
  if (r.schedule && (r.schedule.subjects.length || r.schedule.classes.length)) {
    const strip = mk(
      'div',
      'background:#FEF9E7;border:1px solid #F6E7B4;border-radius:12px;padding:9px 14px;margin-bottom:12px;font-size:11px;line-height:1.45;color:#334155;',
      undefined,
      inner
    );
    mk('div', 'font-size:12px;font-weight:700;color:#7C5D18;margin-bottom:2px;', T('วิชาและห้องที่สอน', 'Subjects & Classes'), strip);
    if (r.schedule.subjects.length) mk('div', '', `${T('วิชา: ', 'Subjects: ')}${cut(r.schedule.subjects.join(', '), 150)}`, strip);
    if (r.schedule.classes.length) mk('div', '', `${T('ชั้นเรียน: ', 'Classes: ')}${cut(sortAndFormatClasses(r.schedule.classes, th).join(', '), 220)}`, strip);
  }

  // Bottom 2 Airy Pastel Comment Cards
  if (o.includeComments && (r.teacher.comments.length || r.student.comments.length)) {
    const cWrap = mk('div', 'display:flex;gap:12px;', undefined, inner);
    const makeCol = (title: string, items: CommentItem[], bg: string, border: string, dateColor: string) => {
      const col = mk('div', 'flex:1;min-width:0;', undefined, cWrap);
      mk('div', 'font-size:12.5px;font-weight:700;color:#1E293B;margin-bottom:5px;', title, col);
      const box = mk('div', `background:${bg};border:1px solid ${border};border-radius:14px;padding:10px 13px;`, undefined, col);
      if (!items.length) {
        mk('div', 'font-size:11px;color:#94A3B8;', T('ไม่มีความเห็น', 'No comments'), box);
      } else {
        items.slice(0, 3).forEach((it, idx) => {
          const row = mk(
            'div',
            `padding-top:${idx > 0 ? '6px' : '0'};margin-top:${idx > 0 ? '6px' : '0'};border-top:${idx > 0 ? `1px solid ${border}` : 'none'};font-size:10.5px;line-height:1.38;color:#334155;`,
            undefined,
            box
          );
          if (it.date) mk('div', `font-size:9.5px;font-weight:700;color:${dateColor};margin-bottom:1px;`, it.date, row);
          mk('div', 'word-break:break-word;', cut(it.text, 130), row);
        });
      }
    };
    makeCol(T('ความเห็นผู้ประเมิน (ล่าสุด)', 'Evaluator comments (latest)'), r.teacher.comments, '#F0F7FF', '#C7DFF9', '#3B73C9');
    makeCol(T('ความเห็นจากผู้เรียน (ล่าสุด)', 'Student comments (latest)'), r.student.comments, '#ECFDF5', '#B5EAD2', '#1F7A5C');
  }

  addFooter(page, o, tLow, sLow, '#E2ECF5', '#64748B', 38);
  return page;
}

/* ========================= STYLE 4: BLUSH ROSE & WARM OAT (EXECUTIVE RINGS) ========================= */
function buildBlushOat(r: TeacherReport, o: BuildStyledReportOptions): HTMLElement {
  const th = o.lang === 'th';
  const T = (a: string, b: string) => (th ? a : b);
  const tLow = r.teacher.n > 0 && r.teacher.n < o.lowTeacherN;
  const sLow = r.student.n > 0 && r.student.n < o.lowStudentN;
  const star = (low: boolean) => (low ? ' *' : '');

  const barCol = (avg: number | null) => {
    const v = o.ratingLevel(avg);
    return v === 5 ? '#6BC1A2' : v === 4 ? '#DF92AE' : v === 3 ? '#E5C489' : v === 2 ? '#E79A7E' : v === 1 ? '#D97282' : '#DDD6CC';
  };

  const page = mk(
    'div',
    `width:794px;height:1123px;box-sizing:border-box;padding:26px 34px 54px;background:#FFFEFD;color:#352F36;position:relative;overflow:hidden;font-family:${FONT_STACK};`
  );

  // Executive Blush-Rose Header Band with Dual SVG Score Rings
  const head = mk(
    'div',
    'display:flex;justify-content:space-between;align-items:center;gap:14px;background:#FCEEF3;border:1px solid #F5D7E2;border-radius:18px;padding:14px 20px;margin-bottom:11px;',
    undefined,
    page
  );
  const hl = mk('div', 'min-width:0;flex:1;', undefined, head);
  mk('div', 'font-size:11.5px;font-weight:700;color:#B95D7E;letter-spacing:0.25px;', T('รายงานผลการปฏิบัติงานครูต่างชาติ', 'Foreign Teacher Performance Report'), hl);
  mk('div', 'font-size:24px;font-weight:700;line-height:1.18;color:#312832;margin-top:2px;', r.name, hl);
  mk('div', 'font-size:11px;font-weight:600;color:#6E5F68;margin-top:4px;', `${o.semesterLabel} · ${T('ออกรายงาน ', 'Issued ')}${o.issued}`, hl);

  const rings = mk('div', 'display:flex;align-items:center;gap:12px;flex-shrink:0;', undefined, head);
  rings.appendChild(
    makeSvgRing(
      r.teacher.overall,
      T('นิเทศ', 'Obs.'),
      r.teacher.n ? `${r.teacher.n}${T(' ครั้ง', ' obs.')}${star(tLow)}` : '-',
      '#D87A9A',
      '#F3D9E3',
      '#312832'
    )
  );
  rings.appendChild(
    makeSvgRing(
      r.student.overall,
      T('ผู้เรียน', 'Student'),
      r.student.n ? `${r.student.n}${T(' คน', ' resp.')}${star(sLow)}` : '-',
      '#62BA9B',
      '#D7EEE5',
      '#312832'
    )
  );

  // Warm Oat Summary Bar (Teaching Load + Subjects & Classes)
  const oatBar = mk(
    'div',
    'display:flex;align-items:flex-start;gap:18px;background:#F7F2E8;border:1px solid #EAE0CE;border-radius:14px;padding:10px 16px;margin-bottom:12px;',
    undefined,
    page
  );
  const oatL = mk('div', 'width:195px;flex-shrink:0;', undefined, oatBar);
  mk('div', 'font-size:10px;font-weight:700;color:#8D7557;', T('ภาระงานสอน', 'Teaching Load'), oatL);
  mk(
    'div',
    'font-size:15px;font-weight:700;color:#352F36;margin-top:1px;font-variant-numeric:tabular-nums;',
    r.schedule ? `${r.schedule.periods}${T(' คาบ/สัปดาห์', ' periods/wk')}` : '-',
    oatL
  );
  mk('div', 'font-size:10.5px;color:#6E6359;', r.schedule ? `${r.schedule.classes.length}${T(' ห้องเรียน', ' classes')}` : T('ไม่พบในตารางสอน', 'Not in schedule'), oatL);

  const oatR = mk('div', 'flex:1;min-width:0;border-left:1px solid #E3D7C3;padding-left:16px;font-size:10.8px;line-height:1.45;color:#473E44;', undefined, oatBar);
  if (r.schedule && (r.schedule.subjects.length || r.schedule.classes.length)) {
    if (r.schedule.subjects.length) mk('div', 'font-weight:700;', `${T('วิชา: ', 'Subjects: ')}${cut(r.schedule.subjects.join(', '), 120)}`, oatR);
    if (r.schedule.classes.length) mk('div', 'color:#6E6359;margin-top:2px;', `${T('ชั้นเรียน: ', 'Classes: ')}${cut(sortAndFormatClasses(r.schedule.classes, th).join(', '), 220)}`, oatR);
  } else {
    mk('div', 'color:#948980;', T('ไม่พบข้อมูลวิชาและชั้นเรียน', 'No schedule subjects/classes'), oatR);
  }

  // Framed Criteria Card Helper
  const makeCard = (title: string, stats: SourceStats, low: boolean, headBg: string, headText: string, mb: number) => {
    const card = mk('div', `border:1px solid #EBE3D6;border-radius:14px;overflow:hidden;background:#FFFFFF;margin-bottom:${mb}px;`, undefined, page);
    mk('div', `background:${headBg};color:${headText};font-size:12.5px;font-weight:700;padding:7px 14px;`, title + star(low), card);
    const body = mk('div', 'padding:8px 14px 9px;', undefined, card);
    if (!stats.n) {
      mk('div', 'font-size:11px;color:#948980;', T('ยังไม่มีข้อมูล', 'No data yet'), body);
      return;
    }
    stats.criteria.forEach((c) => {
      const row = mk('div', 'display:flex;align-items:center;gap:10px;padding:2.8px 0;', undefined, body);
      mk('div', 'width:280px;font-size:11px;font-weight:500;color:#3F3740;line-height:1.25;flex-shrink:0;', cut(o.critName(c.name, th), 62), row);
      const track = mk('div', 'flex:1;height:8px;background:#F4EFE7;border-radius:999px;overflow:hidden;', undefined, row);
      mk('div', `height:8px;border-radius:999px;background:${barCol(c.avg)};width:${c.avg === null ? 0 : Math.round((c.avg / 5) * 100)}%;`, undefined, track);
      mk('div', 'width:40px;text-align:right;font-size:11px;font-weight:700;color:#312832;font-variant-numeric:tabular-nums;', fmt(c.avg) + star(low), row);
      mk('div', 'width:82px;font-size:10px;font-weight:600;color:#786E74;', o.ratingLabel(c.avg, o.lang), row);
    });
  };

  makeCard(T('ผลการสังเกตการสอน (รายด้าน)', 'Teaching observation by criterion'), r.teacher, tLow, '#E3F3EC', '#27664E', 10);
  makeCard(T('ผลจากผู้เรียน (รายด้าน)', 'Student feedback by criterion'), r.student, sLow, '#FBE8EF', '#9E4566', 11);

  // Bottom 2 Framed Comment Panels
  if (o.includeComments && (r.teacher.comments.length || r.student.comments.length)) {
    const cWrap = mk('div', 'display:flex;gap:12px;', undefined, page);
    const makeCommentBox = (title: string, items: CommentItem[], headBg: string, bodyBg: string, border: string, headCol: string, dateCol: string) => {
      const card = mk('div', `flex:1;min-width:0;border:1px solid ${border};border-radius:14px;overflow:hidden;background:${bodyBg};`, undefined, cWrap);
      mk('div', `background:${headBg};color:${headCol};font-size:12px;font-weight:700;padding:6px 13px;`, title, card);
      const body = mk('div', 'padding:8px 13px 10px;', undefined, card);
      if (!items.length) {
        mk('div', 'font-size:11px;color:#948980;', T('ไม่มีความเห็น', 'No comments'), body);
      } else {
        items.slice(0, 3).forEach((it, idx) => {
          const row = mk(
            'div',
            `padding-top:${idx > 0 ? '5px' : '0'};margin-top:${idx > 0 ? '5px' : '0'};border-top:${idx > 0 ? `1px solid ${border}` : 'none'};font-size:10.5px;line-height:1.36;color:#3F3740;`,
            undefined,
            body
          );
          if (it.date) mk('div', `font-size:9.5px;font-weight:700;color:${dateCol};margin-bottom:1px;`, it.date, row);
          mk('div', 'word-break:break-word;', cut(it.text, 125), row);
        });
      }
    };
    makeCommentBox(T('ความเห็นผู้ประเมิน (ล่าสุด)', 'Evaluator comments (latest)'), r.teacher.comments, '#F6DCE6', '#FEF6F9', '#F0D3DF', '#8F3F5D', '#B95D7E');
    makeCommentBox(T('ความเห็นจากผู้เรียน (ล่าสุด)', 'Student comments (latest)'), r.student.comments, '#ECE3D2', '#FAF7F1', '#E5DAC6', '#6F583D', '#8D7557');
  }

  addFooter(page, o, tLow, sLow, '#EBE3D6', '#7A6E74', 34);
  return page;
}

/* ========================= FEATURED MERGED STYLE: LAVENDER EXECUTIVE (STYLE 1 COLORS + STYLE 4 LAYOUT) ========================= */
function buildLavenderExecutive(r: TeacherReport, o: BuildStyledReportOptions): HTMLElement {
  const th = o.lang === 'th';
  const T = (a: string, b: string) => (th ? a : b);
  const tLow = r.teacher.n > 0 && r.teacher.n < o.lowTeacherN;
  const sLow = r.student.n > 0 && r.student.n < o.lowStudentN;
  const star = (low: boolean) => (low ? ' *' : '');

  const barCol = (avg: number | null) => {
    const v = o.ratingLevel(avg);
    return v === 5 ? '#52C9A2' : v === 4 ? '#74B2F7' : v === 3 ? '#F4B860' : v === 2 ? '#F59373' : v === 1 ? '#EC7B87' : '#CBD5E1';
  };

  const page = mk(
    'div',
    `width:794px;height:1123px;box-sizing:border-box;padding:24px 34px 52px;background:#FFFFFF;color:#2D2545;position:relative;overflow:hidden;font-family:${FONT_STACK};`
  );

  // Top Soft Lilac Executive Header Band with Dual Sky & Mint Score Rings
  const head = mk(
    'div',
    'display:flex;justify-content:space-between;align-items:center;gap:16px;background:#F4F0FF;border:1px solid #E7DFFA;border-radius:18px;padding:14px 20px 16px;margin-bottom:12px;box-sizing:border-box;',
    undefined,
    page
  );
  const hl = mk('div', 'min-width:0;flex:1;', undefined, head);
  mk('div', 'font-size:11.5px;font-weight:700;color:#7C5CCF;line-height:1.4;', T('รายงานผลการปฏิบัติงานครูต่างชาติ', 'Foreign Teacher Performance Report'), hl);
  mk('div', 'font-size:22px;font-weight:700;line-height:1.32;color:#281F44;margin-top:2px;', r.name, hl);
  mk('div', 'font-size:11px;font-weight:600;color:#5B527A;line-height:1.45;margin-top:4px;', `${o.semesterLabel} · ${T('ออกรายงาน ', 'Issued ')}${o.issued}`, hl);

  const rings = mk('div', 'display:flex;align-items:center;gap:12px;flex-shrink:0;', undefined, head);
  rings.appendChild(
    makeSvgRing(
      r.teacher.overall,
      T('นิเทศ', 'Obs.'),
      r.teacher.n ? `${r.teacher.n}${T(' ครั้ง', ' obs.')}${star(tLow)}` : '-',
      '#64A8F5',
      '#D8EBFC',
      '#281F44'
    )
  );
  rings.appendChild(
    makeSvgRing(
      r.student.overall,
      T('ผู้เรียน', 'Student'),
      r.student.n ? `${r.student.n}${T(' คน', ' resp.')}${star(sLow)}` : '-',
      '#4EC69E',
      '#D1F3E6',
      '#281F44'
    )
  );

  // Soft Lilac-Milk Summary Strip (Teaching Load + Subjects & Sorted Classes M.1 -> M.6)
  const summaryBar = mk(
    'div',
    'display:flex;align-items:flex-start;gap:18px;background:#F8F6FF;border:1px solid #EAE2FA;border-radius:14px;padding:10px 16px 12px;margin-bottom:12px;box-sizing:border-box;',
    undefined,
    page
  );
  const sumL = mk('div', 'width:185px;flex-shrink:0;', undefined, summaryBar);
  mk('div', 'font-size:10.5px;font-weight:700;color:#7C5CCF;line-height:1.38;', T('ภาระงานสอน', 'Teaching Load'), sumL);
  mk(
    'div',
    'font-size:15px;font-weight:700;color:#281F44;line-height:1.35;margin-top:2px;font-variant-numeric:tabular-nums;',
    r.schedule ? `${r.schedule.periods}${T(' คาบ/สัปดาห์', ' periods/wk')}` : '-',
    sumL
  );
  mk('div', 'font-size:10.5px;font-weight:500;color:#5B527A;line-height:1.4;margin-top:2px;', r.schedule ? `${r.schedule.classes.length}${T(' ห้องเรียน', ' classes')}` : T('ไม่พบในตารางสอน', 'Not in schedule'), sumL);

  const sumR = mk('div', 'flex:1;min-width:0;border-left:1px solid #E4DBFA;padding-left:16px;font-size:11px;line-height:1.5;color:#334155;', undefined, summaryBar);
  if (r.schedule && (r.schedule.subjects.length || r.schedule.classes.length)) {
    if (r.schedule.subjects.length) mk('div', 'font-weight:700;color:#2D2545;', `${T('วิชา: ', 'Subjects: ')}${cut(r.schedule.subjects.join(', '), 125)}`, sumR);
    if (r.schedule.classes.length) {
      const sortedList = sortAndFormatClasses(r.schedule.classes, th);
      mk('div', 'color:#524A6E;margin-top:4px;font-variant-numeric:tabular-nums;', `${T('ชั้นเรียน: ', 'Classes: ')}${cut(sortedList.join(', '), 240)}`, sumR);
    }
  } else {
    mk('div', 'color:#94A3B8;', T('ไม่พบข้อมูลวิชาและชั้นเรียน', 'No schedule subjects/classes'), sumR);
  }

  const compact = !!(o.includeChecklist && o.includeComments && (r.teacher.comments.length || r.student.comments.length));

  // Framed Criteria Card Helper (Style 4 structure + Style 1 pastel sky & mint headers)
  const makeCard = (title: string, stats: SourceStats, low: boolean, headBg: string, headText: string, borderCol: string, mb: number) => {
    const card = mk('div', `border:1px solid ${borderCol};border-radius:14px;overflow:hidden;background:#FFFFFF;margin-bottom:${mb}px;box-sizing:border-box;`, undefined, page);
    mk(
      'div',
      `background:${headBg};color:${headText};font-size:12px;font-weight:700;line-height:1.4;padding:${compact ? '5px 14px 7px' : '6px 14px 9px'};border-bottom:1px solid ${borderCol};`,
      title + star(low),
      card
    );
    const body = mk('div', `padding:${compact ? '6px 14px 8px' : '9px 14px 11px'};`, undefined, card);
    if (!stats.n) {
      mk('div', 'font-size:11px;color:#94A3B8;line-height:1.45;padding:2px 0;', T('ยังไม่มีข้อมูล', 'No data yet'), body);
      return;
    }
    stats.criteria.forEach((c) => {
      const row = mk('div', `display:flex;align-items:center;gap:10px;padding:${compact ? '2px 0' : '3px 0'};`, undefined, body);
      mk('div', `width:282px;font-size:${compact ? '10.5px' : '11px'};font-weight:500;color:#334155;line-height:1.35;flex-shrink:0;`, cut(o.critName(c.name, th), 62), row);
      const track = mk('div', `flex:1;height:${compact ? '7px' : '8px'};background:#F1F5F9;border-radius:999px;overflow:hidden;`, undefined, row);
      mk('div', `height:${compact ? '7px' : '8px'};border-radius:999px;background:${barCol(c.avg)};width:${c.avg === null ? 0 : Math.round((c.avg / 5) * 100)}%;`, undefined, track);
      mk('div', `width:40px;text-align:right;font-size:${compact ? '10.5px' : '11px'};font-weight:700;color:#281F44;line-height:1.35;font-variant-numeric:tabular-nums;`, fmt(c.avg) + star(low), row);
      mk('div', `width:84px;font-size:${compact ? '9.5px' : '10px'};font-weight:600;color:#64748B;line-height:1.35;`, o.ratingLabel(c.avg, o.lang), row);
    });
  };

  makeCard(T('ผลการสังเกตการสอน (รายด้าน)', 'Teaching observation by criterion'), r.teacher, tLow, '#E8F4FE', '#255E9E', '#DCECF9', compact ? 8 : 11);
  makeCard(T('ผลจากผู้เรียน (รายด้าน)', 'Student feedback by criterion'), r.student, sLow, '#E6F8F1', '#1E6E54', '#D3EFE4', compact ? 8 : 11);

  // Optional Academic Checklist Card (Soft Lavender, roomy 2-line mini-cards, zero text clipping)
  if (o.includeChecklist) {
    const chk = o.checklist;
    const doneCount = ACADEMIC_DELIVERABLES.filter((d) => {
      const st = chk ? chk[d.key] : 'pending';
      return st === 'submitted' || st === 'approved';
    }).length;
    const revCount = ACADEMIC_DELIVERABLES.filter((d) => (chk ? chk[d.key] : 'pending') === 'revision').length;
    const pct = Math.round((doneCount / ACADEMIC_DELIVERABLES.length) * 100);

    const card = mk(
      'div',
      `border:1px solid #E5DBFA;border-radius:14px;overflow:hidden;background:#FFFFFF;margin-bottom:${compact ? '8px' : '11px'};box-sizing:border-box;`,
      undefined,
      page
    );
    const cardHead = mk(
      'div',
      `display:flex;justify-content:space-between;align-items:center;gap:12px;background:#F3EEFF;color:#5638A8;font-size:12px;font-weight:700;line-height:1.4;padding:${compact ? '5px 14px 7px' : '6px 14px 9px'};border-bottom:1px solid #E5DBFA;`,
      undefined,
      card
    );
    mk('div', 'line-height:1.4;', T('เช็กลิสต์เอกสารวิชาการ (Academic Checklist)', 'Academic Checklist'), cardHead);
    const summaryText =
      T(`ส่งแล้ว ${doneCount}/${ACADEMIC_DELIVERABLES.length} รายการ (${pct}%)`, `${doneCount}/${ACADEMIC_DELIVERABLES.length} Completed (${pct}%)`) +
      (revCount > 0 ? T(` · รอแก้ไข ${revCount}`, ` · ${revCount} Revision`) : '');
    mk(
      'div',
      'font-size:10.5px;font-weight:700;color:#4C3B80;line-height:1.4;white-space:nowrap;font-variant-numeric:tabular-nums;',
      summaryText,
      cardHead
    );

    const body = mk('div', `padding:${compact ? '7px 12px 9px' : '10px 14px 12px'};`, undefined, card);
    const grid = mk('div', `display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:${compact ? '6px 8px' : '8px 10px'};`, undefined, body);
    ACADEMIC_DELIVERABLES.forEach((d) => {
      const st: AcademicChecklistStatus = chk ? chk[d.key] : 'pending';
      const meta = academicStatusMeta(st, th);
      const cell = mk(
        'div',
        `display:flex;flex-direction:column;justify-content:center;gap:2px;padding:${compact ? '5px 9px 7px' : '7px 11px 9px'};border-radius:10px;border:1px solid ${meta.border};background:${meta.bg};box-sizing:border-box;`,
        undefined,
        grid
      );
      mk('div', 'font-size:10.5px;font-weight:700;color:#281F44;line-height:1.38;', th ? d.th : d.en, cell);
      const stRow = mk('div', 'display:flex;align-items:center;gap:5px;line-height:1.35;', undefined, cell);
      mk('span', `display:inline-block;width:6px;height:6px;border-radius:999px;background:${meta.dot};flex-shrink:0;margin-top:1px;`, undefined, stRow);
      mk('span', `font-size:9.5px;font-weight:700;color:${meta.text};line-height:1.35;`, meta.label, stRow);
    });
    if (chk?.notes && chk.notes.trim()) {
      mk(
        'div',
        'margin-top:8px;padding-top:6px;border-top:1px dashed #E7DFFA;font-size:10px;color:#524A6E;line-height:1.45;',
        `${T('หมายเหตุ: ', 'Note: ')}${cut(chk.notes.trim(), 130)}`,
        body
      );
    }
  }

  // Bottom 2 Framed Comment Panels (Style 4 framed cards + Style 1 lilac & sky palette)
  if (o.includeComments && (r.teacher.comments.length || r.student.comments.length)) {
    const cWrap = mk('div', 'display:flex;gap:12px;', undefined, page);
    const makeCommentBox = (title: string, items: CommentItem[], headBg: string, bodyBg: string, border: string, headCol: string, dateCol: string) => {
      const card = mk('div', `flex:1;min-width:0;border:1px solid ${border};border-radius:14px;overflow:hidden;background:${bodyBg};box-sizing:border-box;`, undefined, cWrap);
      mk(
        'div',
        `background:${headBg};color:${headCol};font-size:11.5px;font-weight:700;line-height:1.4;padding:${compact ? '5px 12px 7px' : '6px 13px 9px'};border-bottom:1px solid ${border};`,
        title,
        card
      );
      const body = mk('div', `padding:${compact ? '6px 12px 8px' : '8px 13px 10px'};`, undefined, card);
      if (!items.length) {
        mk('div', 'font-size:11px;color:#94A3B8;line-height:1.45;', T('ไม่มีความเห็น', 'No comments'), body);
      } else {
        items.slice(0, compact ? 2 : 3).forEach((it, idx) => {
          const row = mk(
            'div',
            `padding-top:${idx > 0 ? (compact ? '5px' : '6px') : '0'};margin-top:${idx > 0 ? (compact ? '5px' : '6px') : '0'};border-top:${idx > 0 ? `1px solid ${border}` : 'none'};font-size:${compact ? '10px' : '10.5px'};line-height:1.44;color:#334155;`,
            undefined,
            body
          );
          if (it.date) mk('div', `font-size:9.5px;font-weight:700;color:${dateCol};line-height:1.35;margin-bottom:2px;`, it.date, row);
          mk('div', 'word-break:break-word;', cut(it.text, compact ? 110 : 125), row);
        });
      }
    };
    makeCommentBox(T('ความเห็นผู้ประเมิน (ล่าสุด)', 'Evaluator comments (latest)'), r.teacher.comments, '#EDE6FE', '#FAF8FF', '#E4DAFB', '#5638A8', '#7C5CCF');
    makeCommentBox(T('ความเห็นจากผู้เรียน (ล่าสุด)', 'Student comments (latest)'), r.student.comments, '#E2F1FE', '#F6FAFF', '#D3E7FA', '#255E9E', '#3272BA');
  }

  addFooter(page, o, tLow, sLow, '#EAE4F6', '#6B6385', 34);
  return page;
}

export function buildStyledReportElement(r: TeacherReport, o: BuildStyledReportOptions): HTMLElement | null {
  if (o.template === 'lavender-exec') return buildLavenderExecutive(r, o);
  if (o.template === 'lavender') return buildLavenderBento(r, o);
  if (o.template === 'peach') return buildPeachSage(r, o);
  if (o.template === 'sky') return buildSkyMint(r, o);
  if (o.template === 'blush') return buildBlushOat(r, o);
  return null;
}

/* ========================= SAMPLE REPORT FALLBACK FOR PREVIEW ========================= */
export const SAMPLE_TEACHER_REPORT: TeacherReport = {
  key: 'sample-teacher',
  name: 'Mr. Christopher Shu Tanwie',
  teacher: {
    n: 34,
    overall: 3.82,
    criteria: [
      { name: 'เนื้อหาสาระที่นำเสนอมีความถูกต้องตามหลักวิชา', avg: 4.03 },
      { name: 'การจัดกิจกรรมที่สอดคล้องกับวัตถุประสงค์ของบทเรียน', avg: 3.82 },
      { name: 'การใช้สื่อการสอนที่เหมาะสมกับนักเรียน', avg: 3.85 },
      { name: 'การปรับวิธีการสอนให้เข้ากับระดับภาษาของนักเรียน', avg: 3.71 },
      { name: 'ความสามารถในการควบคุมชั้นเรียน', avg: 3.68 },
    ],
    comments: [
      { date: '2026-12-09', text: 'The instructor had students do exercises on Wordwall, designed based on previously taught lessons.' },
      { date: '2026-12-02', text: 'Students practiced speaking conversational sentences.' },
      { date: '2026-11-30', text: 'Questions were asked for students to practice talking about their favorite foods and giving reasons.' },
    ],
  },
  student: {
    n: 152,
    overall: 4.42,
    criteria: [
      { name: 'ความเข้าใจในการสื่อสาร', avg: 4.16 },
      { name: 'ความน่าสนใจของบทเรียน', avg: 4.30 },
      { name: 'การอธิบายเนื้อหา', avg: 4.23 },
      { name: 'การเปิดโอกาสให้มีส่วนร่วมกับกิจกรรมอย่างทั่วถึง', avg: 4.49 },
      { name: 'ความใส่ใจและเท่าเทียม', avg: 4.39 },
      { name: 'การสร้างพลังบวก', avg: 4.36 },
      { name: 'การให้คะแนนและการเก็บคะแนน', avg: 4.47 },
      { name: 'การแจ้งผลคะแนนหรือข้อปรับปรุง', avg: 4.35 },
      { name: 'การวางตัวเป็นกลาง ยุติธรรมและไม่ลำเอียง', avg: 4.50 },
      { name: 'ความตรงต่อเวลา', avg: 4.58 },
      { name: 'การแต่งกายเรียบร้อยและเหมาะสม', avg: 4.68 },
      { name: 'ความสุภาพและเป็นกันเองกับนักเรียน', avg: 4.51 },
      { name: 'ความเข้าใจพฤติกรรมและวัฒนธรรมของผู้เรียน', avg: 4.45 },
    ],
    comments: [
      { date: '2026-11-21', text: 'There should be someone to translate when explaining complex grammar.' },
      { date: '2026-11-19', text: 'The teacher is very friendly and makes speaking activities fun.' },
      { date: '2026-11-18', text: 'Easy to understand and practical for real communication.' },
    ],
  },
  schedule: {
    periods: 22,
    subjects: ['Communication', 'Listening'],
    classes: ['5/10', '5/4', '3/10', '1/7', '1/5', '5/2', '1/3', '1/8', '6/10', '5/1', '1/1', '1/9', '1/10', '1/4', '1/6', '5/5', '5/8', '1/2', '6/9', '4/10', '5/9'],
  },
};

/* ========================= SCALED LIVE A4 PREVIEW COMPONENT ========================= */
function ScaledA4Preview({
  buildDom,
  maxWidth,
}: {
  buildDom: () => HTMLElement;
  maxWidth: number;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const outerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(maxWidth);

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
    host.replaceChildren(buildDom());
  }, [buildDom]);

  const scale = containerWidth / 794;
  const scaledHeight = Math.round(1123 * scale);

  return (
    <div ref={outerRef} className="w-full flex justify-center">
      <div
        className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white shadow-sm"
        style={{ width: `${containerWidth}px`, height: `${scaledHeight}px` }}
      >
        <div
          ref={hostRef}
          style={{
            width: '794px',
            height: '1123px',
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            pointerEvents: 'none',
          }}
        />
      </div>
    </div>
  );
}

/* ========================= INTERACTIVE 4-STYLE PREVIEW MODAL ========================= */
interface ReportTemplatePreviewModalProps {
  selectedTemplate: ReportTemplateId;
  onSelectTemplate: (id: ReportTemplateId) => void;
  reports: TeacherReport[];
  reportLang: 'th' | 'en';
  onChangeReportLang: (l: 'th' | 'en') => void;
  includeComments: boolean;
  semesterLabel: string;
  buildPageElement: (r: TeacherReport, template: ReportTemplateId, lang: 'th' | 'en', issued: string) => HTMLElement;
  onExportSample?: (r: TeacherReport, template: ReportTemplateId) => void;
  lang: string;
  dark: boolean;
  onClose: () => void;
}

export function ReportTemplatePreviewModal({
  selectedTemplate,
  onSelectTemplate,
  reports,
  reportLang,
  onChangeReportLang,
  semesterLabel,
  buildPageElement,
  onExportSample,
  lang,
  dark,
  onClose,
}: ReportTemplatePreviewModalProps) {
  const th = lang === 'th';
  const [viewMode, setViewMode] = useState<'grid' | 'zoom'>('zoom');
  const [zoomTemplate, setZoomTemplate] = useState<ReportTemplateId>(selectedTemplate === 'classic' ? 'lavender-exec' : selectedTemplate);
  const [teacherKey, setTeacherKey] = useState<string>(reports[0]?.key || SAMPLE_TEACHER_REPORT.key);

  const previewReport = useMemo(() => {
    if (!reports.length) return SAMPLE_TEACHER_REPORT;
    return reports.find((r) => r.key === teacherKey) || reports[0];
  }, [reports, teacherKey]);

  const issued = useMemo(() => new Date().toISOString().split('T')[0], []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const allTemplates = [...REPORT_TEMPLATES, CLASSIC_TEMPLATE_META];
  const activeZoomMeta = allTemplates.find((t) => t.id === zoomTemplate) || REPORT_TEMPLATES[0];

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
        {/* Top Modal Header */}
        <div className={'px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3 ' + (dark ? 'border-slate-800 bg-slate-900' : 'border-slate-100 bg-white')}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={'w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ' + (dark ? 'bg-purple-500/20 text-purple-300' : 'bg-purple-50 text-purple-600')}>
              <Palette className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black truncate">
                {th ? 'ตัวอย่างรูปแบบรายงาน PDF (โทนมินิมอลน่ารัก กึ่งทางการ)' : 'PDF Report Layout Samples (Cute Minimalist Semi-Formal)'}
              </h3>
              <p className={'text-[11px] font-semibold truncate ' + (dark ? 'text-slate-400' : 'text-slate-500')}>
                {th ? 'เลือกดูเปรียบเทียบ 4 สไตล์จากข้อมูลจริง กดขยายดูเต็มหน้า หรือเลือกใช้ส่งออก PDF ได้ทันที' : 'Compare all 4 styles with live data, zoom full-page, and apply instantly to PDF export.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Teacher selector if multiple teachers */}
            {reports.length > 1 && (
              <select
                value={previewReport.key}
                onChange={(e) => setTeacherKey(e.target.value)}
                className={'h-8 px-2.5 rounded-xl border text-[11px] font-bold max-w-[180px] ' + (dark ? 'bg-slate-800 border-slate-700 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-700')}
                aria-label={th ? 'เลือกครูตัวอย่าง' : 'Select preview teacher'}
              >
                {reports.map((r) => (
                  <option key={r.key} value={r.key}>{r.name}</option>
                ))}
              </select>
            )}

            {/* Report language toggle */}
            <div className={'flex items-center p-0.5 rounded-xl ' + (dark ? 'bg-slate-800' : 'bg-slate-100')}>
              {(['th', 'en'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => onChangeReportLang(l)}
                  className={
                    'px-2.5 py-1 rounded-lg text-[11px] font-black transition-colors cursor-pointer ' +
                    (reportLang === l ? 'bg-purple-600 text-white' : dark ? 'text-slate-300' : 'text-slate-600')
                  }
                >
                  {l === 'th' ? 'TH' : 'EN'}
                </button>
              ))}
            </div>

            {/* Grid vs Full Zoom toggle */}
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
                <span>{th ? 'เทียบทุกแบบ' : 'Compare All'}</span>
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
                <span>{th ? 'ดูเต็มหน้า' : 'Full Page'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className={'w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer ' + (dark ? 'bg-slate-800 text-slate-300 hover:bg-slate-700' : 'bg-slate-100 text-slate-600 hover:bg-slate-200')}
              aria-label={th ? 'ปิดหน้าต่าง' : 'Close'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className={'flex-1 overflow-y-auto p-4 sm:p-6 ' + (dark ? 'bg-slate-950/60' : 'bg-slate-50/70')}>
          {viewMode === 'grid' ? (
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {REPORT_TEMPLATES.map((tpl) => {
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
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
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
                      </div>

                      {/* Live Scaled A4 Preview */}
                      <div
                        className="cursor-pointer group relative"
                        onClick={() => {
                          setZoomTemplate(tpl.id);
                          setViewMode('zoom');
                        }}
                      >
                        <ScaledA4Preview
                          maxWidth={480}
                          buildDom={() => buildPageElement(previewReport, tpl.id, reportLang, issued)}
                        />
                        <div className="absolute bottom-3 right-3 px-2.5 py-1.5 rounded-xl bg-slate-900/80 text-white text-[10px] font-black inline-flex items-center gap-1 opacity-90 group-hover:opacity-100">
                          <ZoomIn className="w-3.5 h-3.5" />
                          <span>{th ? 'คลิกขยายเต็มหน้า' : 'Zoom full page'}</span>
                        </div>
                      </div>

                      {/* Actions */}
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
                          <span>{th ? 'ดูเต็มหน้า' : 'Inspect'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectTemplate(tpl.id)}
                          className={
                            'flex-1 px-4 py-2 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ' +
                            (isActive
                              ? 'bg-emerald-600 text-white'
                              : 'bg-purple-600 text-white hover:bg-purple-700')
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

              {/* Quiet toggle to revert to Classic if desired */}
              <div className={'flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ' + (dark ? 'bg-slate-900 border-slate-800 text-slate-300' : 'bg-white border-slate-200 text-slate-600')}>
                <span className="font-semibold">
                  {th ? 'ต้องการใช้รูปแบบเดิม (Classic) แทนหรือไม่?' : 'Prefer the original Classic layout?'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setZoomTemplate('classic');
                      setViewMode('zoom');
                    }}
                    className={'px-3 py-1.5 rounded-xl text-[11px] font-black border cursor-pointer ' + (dark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-200 hover:bg-slate-50')}
                  >
                    {th ? 'ดูแบบเดิม' : 'Preview Classic'}
                  </button>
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
            </div>
          ) : (
            /* Full-page zoom mode */
            <div className="flex flex-col items-center gap-4">
              {/* Quick style switcher bar */}
              <div className="flex flex-wrap items-center justify-center gap-2">
                {allTemplates.map((tpl) => {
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

              {/* Action bar for zoomed template */}
              <div className={'w-full max-w-[794px] rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ' + (dark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200')}>
                <div className="min-w-0">
                  <div className="text-xs font-black">{th ? activeZoomMeta.nameTh : activeZoomMeta.nameEn}</div>
                  <div className={'text-[11px] ' + (dark ? 'text-slate-400' : 'text-slate-500')}>{th ? activeZoomMeta.descTh : activeZoomMeta.descEn}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {onExportSample && reports.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectTemplate(zoomTemplate);
                        onExportSample(previewReport, zoomTemplate);
                      }}
                      className={'px-3 py-2 rounded-xl text-xs font-black border inline-flex items-center gap-1.5 cursor-pointer ' + (dark ? 'border-purple-600 text-purple-300 hover:bg-purple-950/40' : 'border-purple-300 text-purple-700 hover:bg-purple-50')}
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{th ? 'ส่งออก PDF หน้านี้' : 'Export This PDF'}</span>
                    </button>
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

              {/* Large Crisp Full A4 Preview */}
              <ScaledA4Preview
                maxWidth={794}
                buildDom={() => buildPageElement(previewReport, zoomTemplate, reportLang, issued)}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
