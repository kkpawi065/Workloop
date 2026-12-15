import React, { useEffect, useMemo, useState } from 'react';
import { FileText, Download, Info, CheckCircle2, ClipboardCheck } from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { MiniDatePicker } from './FloatingBubbles';
import { requestExport, reportExportError, elementsToPdfBlob, mk } from '../lib/exporter';
import { db, getAuthHeaders, handleFirestoreError, OperationType } from '../lib/firebase';
import { fetchSpreadsheetData } from '../services/sheetsService';
import type { Semester } from '../constants/semesters';
import { semesterLabel as semesterLabelOf } from '../constants/semesters';
import TeacherProgressSignoffModal, { type ReportSignoffRecord, makeSignoffDocId } from './TeacherProgressSignoffModal';
import {
  ACADEMIC_DELIVERABLES,
  academicStatusMeta,
  buildStyledReportElement,
  sortAndFormatClasses,
  type AcademicChecklistData,
  type AcademicChecklistStatus,
  type ReportTemplateId,
} from './ReportPdfTemplates';

/* ---------------------------------------------------------------------------------------------
 * Per-teacher performance report (PDF, one A4 page per foreign teacher).
 * Rating scale (5 levels, same words as the Google Forms):
 *   ดีมาก 5 · ดี 4 · พอใช้ 3 · ควรปรับปรุง 2 · ควรปรับปรุงอย่างเร่งด่วน 1
 * Quantitative = average score out of 5, qualitative = the level that the average falls in.
 * ------------------------------------------------------------------------------------------- */

const SCALE: { th: string; en: string; value: number }[] = [
  { th: 'ดีมาก', en: 'Excellent', value: 5 },
  { th: 'ดี', en: 'Good', value: 4 },
  { th: 'พอใช้', en: 'Fair', value: 3 },
  { th: 'ควรปรับปรุง', en: 'Needs improvement', value: 2 },
  { th: 'ควรปรับปรุงอย่างเร่งด่วน', en: 'Urgent improvement', value: 1 },
];

/** English names for the form's criteria, used when the report is English-only (unknown criteria keep their original text). */
const CRITERIA_EN: Record<string, string> = {
  'ความเข้าใจในการสื่อสาร': 'Clarity of communication',
  'ความน่าสนใจของบทเรียน': 'Interest of the lesson',
  'การอธิบายเนื้อหา': 'Explanation of content',
  'การเปิดโอกาสให้มีส่วนร่วมกับกิจกรรมอย่างทั่วถึง': 'Equal opportunity to join activities',
  'ความใส่ใจและเท่าเทียม': 'Care and fairness',
  'การสร้างพลังบวก': 'Creating a positive atmosphere',
  'ความเข้าใจพฤติกรรมและวัฒนธรรมของผู้เรียน': 'Understanding learner behaviour and culture',
  'ความตรงต่อเวลาและการแต่งกาย': 'Punctuality and dress',
  'เนื้อหาสาระที่นำเสนอมีความถูกต้องตามหลักวิชา': 'Content is academically accurate',
  'การจัดกิจกรรมที่สอดคล้องกับวัตถุประสงค์ของบทเรียน': 'Activities match the lesson objectives',
  'การใช้สื่อการสอนที่เหมาะสมกับนักเรียน': 'Teaching materials suit the students',
  'การปรับวิธีการสอนให้เข้ากับระดับภาษาของนักเรียน': 'Teaching adapted to the students language level',
  'ความสามารถในการควบคุมชั้นเรียน': 'Classroom management',
  'การให้คะแนนและการเก็บคะแนน': 'Grading and score keeping',
  'การแจ้งผลคะแนนหรือข้อปรับปรุง': 'Sharing results and areas to improve',
  'การวางตัวเป็นกลาง ยุติธรรมและไม่ลำเอียง': 'Neutral, fair and unbiased conduct',
  'ความตรงต่อเวลา': 'Punctuality',
  'การแต่งกายเรียบร้อยและเหมาะสม': 'Neat and appropriate dress',
  'ความสุภาพและเป็นกันเองกับนักเรียน': 'Politeness and friendliness with students',
};
const critName = (name: string, th: boolean) => (th ? name : CRITERIA_EN[name.trim()] || name);

/** Reports are marked with * when there is not enough data behind a score. */
export const LOW_TEACHER_N = 3; // fewer than 3 observations
export const LOW_STUDENT_N = 10; // fewer than 10 student responses

/** A cell can hold several answers ("ดี, พอใช้"); they are averaged. */
export function parseRating(cell: unknown): number | null {
  const parts = String(cell ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const vals: number[] = [];
  for (const p of parts) {
    const hit = SCALE.find((s) => s.th === p);
    if (hit) vals.push(hit.value);
  }
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}

export function ratingLevel(avg: number | null): number {
  if (avg === null) return 0;
  return avg >= 4.5 ? 5 : avg >= 3.5 ? 4 : avg >= 2.5 ? 3 : avg >= 1.5 ? 2 : 1;
}

export function ratingLabel(avg: number | null, lang: string): string {
  const v = ratingLevel(avg);
  if (!v) return '-';
  const s = SCALE.find((x) => x.value === v)!;
  return lang === 'th' ? s.th : s.en;
}

/** Foreign teacher names are shown in English only (Thai nicknames in brackets are dropped). */
export function cleanForeignName(raw: string): string {
  return String(raw || '').replace(/\([^)]*\)/g, ' ').replace(/[฀-๿]/g, '').replace(/\s+/g, ' ').trim();
}

export function nameKey(raw: string): string {
  return cleanForeignName(raw)
    .toLowerCase()
    .replace(/\b(mr|mrs|ms|miss|dr)\b\.?/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export interface CommentItem { date: string; text: string }
export interface CriterionStat { name: string; avg: number | null }
export interface SourceStats { n: number; overall: number | null; criteria: CriterionStat[]; comments: CommentItem[] }
export interface ScheduleInfo { periods: number; classes: string[]; subjects: string[] }
export interface TeacherReport {
  key: string;
  name: string;
  teacher: SourceStats;
  student: SourceStats;
  schedule: ScheduleInfo | null;
}

type Values = unknown[][] | null | undefined;
const safeDate = (fn: (s: string) => string, s: string): string => {
  try {
    const r = fn(s);
    return typeof r === 'string' ? r : s;
  } catch {
    return s;
  }
};
const str = (c: unknown) => String(c ?? '').trim();
const emptyStats = (): SourceStats => ({ n: 0, overall: null, criteria: [], comments: [] });

function analyse(values: Values, kind: 'teacher' | 'student', normalizeDate: (s: string) => string) {
  const out = new Map<string, { display: string; stats: SourceStats }>();
  if (!values || values.length < 2) return out;
  const headers = (values[0] || []).map(str);
  const rows = values.slice(1);

  // rating columns = Google Forms grid questions "Section [item]" that really hold ratings
  const ratingCols: { idx: number; name: string }[] = [];
  headers.forEach((h, idx) => {
    const m = h.match(/\[([^\]]+)\]\s*$/);
    if (!m) return;
    if (rows.some((r) => parseRating(r?.[idx]) !== null)) ratingCols.push({ idx, name: m[1].trim() });
  });

  let fgn = headers.findIndex((h) => /ต่างชาติ|foreign/i.test(h));
  if (fgn === -1) fgn = kind === 'teacher' ? 2 : 4;
  const commentCol = headers.findIndex((h) => !h.includes('[') && /ความเห็น|ข้อเสนอแนะ|comment|feedback/i.test(h));
  let dateCol = headers.findIndex((h) => /วันที่ประเมิน/.test(h));
  if (dateCol === -1) dateCol = headers.findIndex((h) => /วันที่|date/i.test(h));

  const acc = new Map<string, { display: string; n: number; sums: number[][]; comments: CommentItem[] }>();
  for (const row of rows) {
    if (!row) continue;
    const key = nameKey(str(row[fgn]));
    if (!key) continue;
    let g = acc.get(key);
    if (!g) {
      g = { display: cleanForeignName(str(row[fgn])), n: 0, sums: ratingCols.map(() => []), comments: [] };
      acc.set(key, g);
    }
    g.n += 1;
    ratingCols.forEach((c, i) => {
      const v = parseRating(row[c.idx]);
      if (v !== null) g!.sums[i].push(v);
    });
    if (commentCol !== -1) {
      const text = str(row[commentCol]);
      if (text.length > 1) g.comments.push({ date: dateCol === -1 ? '' : safeDate(normalizeDate, str(row[dateCol])), text });
    }
  }
  acc.forEach((g, key) => {
    const criteria = ratingCols.map((c, i) => ({
      name: c.name,
      avg: g.sums[i].length ? g.sums[i].reduce((a, b) => a + b, 0) / g.sums[i].length : null,
    }));
    const have = criteria.filter((c) => c.avg !== null) as { name: string; avg: number }[];
    const overall = have.length ? have.reduce((a, b) => a + b.avg, 0) / have.length : null;
    g.comments.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    out.set(key, { display: g.display, stats: { n: g.n, overall, criteria, comments: g.comments } });
  });
  return out;
}

function loadSchedule(values: Values) {
  const out = new Map<string, { display: string; info: { periods: number; classes: Set<string>; subjects: Set<string> } }>();
  if (!values || values.length < 2) return out;
  const sh = (values[0] || []).map(str);
  const nameI = sh.findIndex((h) => /ชื่อ-?สกุล|ชื่อครู|teacher|name/i.test(h));
  const typeI = sh.findIndex((h) => /ประเภท|type/i.test(h));
  const classI = sh.findIndex((h) => /^(ชั้น|class)/i.test(h));
  const subjI = sh.findIndex((h) => /ชื่อวิชา|subject/i.test(h));
  if (nameI === -1) return out;
  for (const r of values.slice(1)) {
    const name = str(r?.[nameI]);
    if (!name || /[฀-๿]/.test(name)) continue; // foreign teachers only
    const key = nameKey(name);
    if (!key) continue;
    const type = typeI === -1 ? '' : str(r?.[typeI]);
    if (type && type !== 'สอน') continue;
    let g = out.get(key);
    if (!g) {
      g = { display: cleanForeignName(name), info: { periods: 0, classes: new Set(), subjects: new Set() } };
      out.set(key, g);
    }
    g.info.periods += 1;
    if (classI !== -1 && str(r?.[classI])) g.info.classes.add(str(r?.[classI]));
    if (subjI !== -1 && str(r?.[subjI])) g.info.subjects.add(str(r?.[subjI]));
  }
  return out;
}

export function buildReports(args: {
  teacherValues: Values;
  studentValues: Values;
  scheduleValues: Values;
  normalizeDate?: (s: string) => string;
}): TeacherReport[] {
  const norm = args.normalizeDate || ((s: string) => s);
  const t = analyse(args.teacherValues, 'teacher', norm);
  const s = analyse(args.studentValues, 'student', norm);
  const sch = loadSchedule(args.scheduleValues);

  // merge spelling variants: a key that is contained (word-wise) in a longer key becomes that longer key
  const allKeys = Array.from(new Set([...sch.keys(), ...t.keys(), ...s.keys()])).sort((a, b) => b.length - a.length);
  const canon: string[] = [];
  const toCanon = new Map<string, string>();
  for (const k of allKeys) {
    const hit = canon.find((c) => (' ' + c + ' ').includes(' ' + k + ' '));
    if (hit) toCanon.set(k, hit);
    else {
      canon.push(k);
      toCanon.set(k, k);
    }
  }
  const reports = new Map<string, TeacherReport>();
  const ensure = (c: string, display: string) => {
    let r = reports.get(c);
    if (!r) {
      r = { key: c, name: display, teacher: emptyStats(), student: emptyStats(), schedule: null };
      reports.set(c, r);
    }
    if (display.length > r.name.length) r.name = display;
    return r;
  };
  sch.forEach((v, k) => {
    const r = ensure(toCanon.get(k)!, v.display);
    const prev = r.schedule || { periods: 0, classes: [], subjects: [] };
    r.schedule = {
      periods: prev.periods + v.info.periods,
      classes: sortAndFormatClasses(Array.from(new Set([...prev.classes, ...v.info.classes])), true),
      subjects: Array.from(new Set([...prev.subjects, ...v.info.subjects])),
    };
  });
  t.forEach((v, k) => { ensure(toCanon.get(k)!, v.display).teacher = v.stats; });
  s.forEach((v, k) => { ensure(toCanon.get(k)!, v.display).student = v.stats; });
  return Array.from(reports.values()).sort((a, b) => a.name.localeCompare(b.name));
}

/* ---------------------------------- report page (drawn as plain HTML, then turned into a PDF page) ---------------------------------- */

const levelColor = (avg: number | null) => {
  const v = ratingLevel(avg);
  return v === 5 ? '#10b981' : v === 4 ? '#0ea5e9' : v === 3 ? '#f59e0b' : v === 2 ? '#f97316' : v === 1 ? '#ef4444' : '#cbd5e1';
};
const fmt = (n: number | null) => (n === null ? '-' : n.toFixed(2));
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

export function buildReportElement(
  r: TeacherReport,
  o: {
    lang: string;
    semesterLabel: string;
    issued: string;
    includeComments: boolean;
    includeChecklist?: boolean;
    checklist?: AcademicChecklistData | null;
    template?: ReportTemplateId;
  }
): HTMLElement {
  const tpl = o.template || 'lavender-exec';
  if (tpl !== 'classic') {
    const styled = buildStyledReportElement(r, {
      template: tpl,
      lang: o.lang,
      semesterLabel: o.semesterLabel,
      issued: o.issued,
      includeComments: o.includeComments,
      includeChecklist: o.includeChecklist,
      checklist: o.checklist,
      lowTeacherN: LOW_TEACHER_N,
      lowStudentN: LOW_STUDENT_N,
      ratingLevel,
      ratingLabel,
      critName,
      scale: SCALE,
    });
    if (styled) return styled;
  }
  const th = o.lang === 'th';
  const T = (a: string, b: string) => (th ? a : b);
  const tLow = r.teacher.n > 0 && r.teacher.n < LOW_TEACHER_N;
  const sLow = r.student.n > 0 && r.student.n < LOW_STUDENT_N;
  const star = (low: boolean) => (low ? ' *' : '');

  const page = mk(
    'div',
    'width:794px;height:1123px;box-sizing:border-box;padding:40px 44px 56px;background:#ffffff;color:#0f172a;position:relative;overflow:hidden;font-family:"Sarabun","Noto Sans Thai","Quicksand",system-ui,sans-serif;'
  );

  // header
  const head = mk('div', 'display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #7e22ce;padding-bottom:10px;margin-bottom:14px;', undefined, page);
  const hl = mk('div', '', undefined, head);
  mk('div', 'font-size:13px;font-weight:700;color:#7e22ce;letter-spacing:0.3px;', T('รายงานผลการปฏิบัติงานครูต่างชาติ', 'Foreign Teacher Performance Report'), hl);
  mk('div', 'font-size:28px;font-weight:700;line-height:1.2;margin-top:2px;', r.name, hl);
  const hr = mk('div', 'text-align:right;font-size:12px;color:#475569;line-height:1.5;', undefined, head);
  mk('div', 'font-weight:700;', o.semesterLabel, hr);
  mk('div', '', T('วันที่ออกรายงาน ', 'Issued ') + o.issued, hr);

  // summary tiles
  const tiles = mk('div', 'display:flex;gap:10px;margin-bottom:16px;', undefined, page);
  const tile = (title: string, big: string, sub: string, color: string) => {
    const e = mk('div', 'flex:1;border:1px solid #e2e8f0;border-top:4px solid ' + color + ';border-radius:10px;padding:10px 12px;', undefined, tiles);
    mk('div', 'font-size:12px;color:#64748b;font-weight:700;', title, e);
    mk('div', 'font-size:26px;font-weight:700;line-height:1.25;', big, e);
    mk('div', 'font-size:12px;color:#334155;', sub, e);
  };
  tile(
    T('การสังเกตการสอน (ครู)', 'Teaching observation'),
    r.teacher.n ? fmt(r.teacher.overall) + ' / 5' + star(tLow) : '-',
    r.teacher.n ? ratingLabel(r.teacher.overall, o.lang) + ' · ' + r.teacher.n + T(' ครั้ง', ' observations') : T('ยังไม่มีข้อมูล', 'No data yet'),
    levelColor(r.teacher.overall)
  );
  tile(
    T('ผลจากผู้เรียน', 'Student feedback'),
    r.student.n ? fmt(r.student.overall) + ' / 5' + star(sLow) : '-',
    r.student.n ? ratingLabel(r.student.overall, o.lang) + ' · ' + r.student.n + T(' คน', ' responses') : T('ยังไม่มีข้อมูล', 'No data yet'),
    levelColor(r.student.overall)
  );
  tile(
    T('ภาระงานสอน', 'Teaching load'),
    r.schedule ? String(r.schedule.periods) + T(' คาบ/สัปดาห์', ' periods/week') : '-',
    r.schedule ? r.schedule.classes.length + T(' ห้องเรียน', ' classes') : T('ไม่พบในตารางสอน', 'Not in schedule'),
    '#6366f1'
  );

  // criteria sections
  const section = (title: string, stats: SourceStats, low: boolean) => {
    const sec = mk('div', 'margin-bottom:12px;', undefined, page);
    mk('div', 'font-size:14px;font-weight:700;margin-bottom:6px;color:#1e293b;', title + star(low), sec);
    if (!stats.n) {
      mk('div', 'font-size:12px;color:#94a3b8;padding:4px 0;', T('ยังไม่มีข้อมูล', 'No data yet'), sec);
      return;
    }
    stats.criteria.forEach((c) => {
      const row = mk('div', 'display:flex;align-items:center;gap:8px;margin-bottom:4px;', undefined, sec);
      mk('div', 'width:300px;font-size:12px;line-height:1.3;', cut(critName(c.name, th), 70), row);
      const track = mk('div', 'flex:1;height:10px;background:#f1f5f9;border-radius:5px;overflow:hidden;', undefined, row);
      mk('div', 'height:10px;border-radius:5px;background:' + levelColor(c.avg) + ';width:' + (c.avg === null ? 0 : Math.round((c.avg / 5) * 100)) + '%;', undefined, track);
      mk('div', 'width:46px;text-align:right;font-size:12px;font-weight:700;', fmt(c.avg) + star(low), row);
      mk('div', 'width:120px;font-size:11px;color:#475569;', ratingLabel(c.avg, o.lang), row);
    });
  };
  section(T('ผลการสังเกตการสอน (รายด้าน)', 'Teaching observation by criterion'), r.teacher, tLow);
  section(T('ผลจากผู้เรียน (รายด้าน)', 'Student feedback by criterion'), r.student, sLow);

  // schedule detail
  if (r.schedule && (r.schedule.subjects.length || r.schedule.classes.length)) {
    const sec = mk('div', 'margin-bottom:12px;font-size:12px;line-height:1.5;color:#334155;', undefined, page);
    mk('div', 'font-size:14px;font-weight:700;color:#1e293b;margin-bottom:2px;', T('วิชาและห้องที่สอน', 'Subjects and classes'), sec);
    if (r.schedule.subjects.length) mk('div', '', T('วิชา: ', 'Subjects: ') + cut(r.schedule.subjects.join(', '), 160), sec);
    if (r.schedule.classes.length) mk('div', '', T('ชั้นเรียน: ', 'Classes: ') + cut(sortAndFormatClasses(r.schedule.classes, th).join(', '), 220), sec);
  }

  // comments
  if (o.includeComments && (r.teacher.comments.length || r.student.comments.length)) {
    const wrap = mk('div', 'display:flex;gap:12px;', undefined, page);
    const col = (title: string, items: CommentItem[]) => {
      const c = mk('div', 'flex:1;min-width:0;', undefined, wrap);
      mk('div', 'font-size:14px;font-weight:700;color:#1e293b;margin-bottom:4px;', title, c);
      if (!items.length) mk('div', 'font-size:12px;color:#94a3b8;', T('ไม่มีความเห็น', 'No comments'), c);
      items.slice(0, 3).forEach((it) => {
        const b = mk('div', 'border-left:3px solid #c4b5fd;background:#faf5ff;padding:5px 8px;margin-bottom:5px;font-size:11.5px;line-height:1.4;', undefined, c);
        if (it.date) mk('div', 'font-size:10.5px;color:#7c3aed;font-weight:700;', it.date, b);
        mk('div', 'word-break:break-word;', cut(it.text, 150), b);
      });
    };
    col(T('ความเห็นผู้ประเมิน (ล่าสุด)', 'Evaluator comments (latest)'), r.teacher.comments);
    col(T('ความเห็นจากผู้เรียน (ล่าสุด)', 'Student comments (latest)'), r.student.comments);
  }

  // small print in the page corners: scale legend (left) and low-data warning / generator (right)
  const legend = SCALE.map((s) => s.value + '=' + (th ? s.th : s.en)).join(' · ');
  const foot = mk('div', 'position:absolute;left:44px;right:44px;bottom:16px;display:flex;justify-content:space-between;align-items:flex-end;gap:16px;font-size:8px;line-height:1.4;color:#64748b;', undefined, page);
  const fl = mk('div', 'max-width:60%;', undefined, foot);
  mk('div', '', T('สเกลคะแนน: ', 'Scale: ') + legend, fl);
  if (tLow || sLow) {
    mk(
      'div',
      'color:#b45309;font-weight:700;',
      T(
        '* ข้อมูลยังน้อย (ครู < ' + LOW_TEACHER_N + ' ครั้ง, ผู้เรียน < ' + LOW_STUDENT_N + ' คน) ค่าเฉลี่ยอาจไม่สะท้อนภาพรวม',
        '* Limited data (teacher < ' + LOW_TEACHER_N + ' observations, students < ' + LOW_STUDENT_N + ' responses): averages may not be representative'
      ),
      fl
    );
  }
  mk('div', 'text-align:right;', 'WorkLoop · ' + o.semesterLabel + ' · ' + o.issued, foot);
  return page;
}

/* ---------------------------------- the page in the app ---------------------------------- */

interface ReportPanelProps {
  teacherData: { values?: any[][] } | null;
  studentData: { values?: any[][] } | null;
  scheduleData: { values?: any[][] } | null;
  lang: string;
  theme: string;
  semesterLabel: string;
  normalizeDate: (s: string) => string;
  currentSemesterId?: string;
  semesters?: Semester[];
  accessToken?: string | null;
  user?: any;
}

function ReportPanelInner({ teacherData, studentData, scheduleData, lang, theme, semesterLabel: baseSemesterLabel, normalizeDate, semesters, accessToken, currentSemesterId, user }: ReportPanelProps) {
  const th = lang === 'th';
  const dark = theme === 'dark';
  const [busy, setBusy] = useState<string | null>(null);
  const [includeComments, setIncludeComments] = useState(true);
  const [includeChecklist, setIncludeChecklist] = useState(true);
  const [activeProfile, setActiveProfile] = useState<{ key: string; tab: 'progress' | 'signoff' } | null>(null);
  const [signoffs, setSignoffs] = useState<Record<string, ReportSignoffRecord>>({});
  const [checklists, setChecklists] = useState<Record<string, AcademicChecklistData>>({});
  // language of the PDF itself (independent of the app's language): Thai only or English only
  const [reportLang, setReportLang] = useState<'th' | 'en'>(lang === 'en' ? 'en' : 'th');
  // follow the language the user sets in the app
  useEffect(() => {
    setReportLang(lang === 'en' ? 'en' : 'th');
  }, [lang]);

  /* ----- filters: semester / academic year, time range, level, teacher ----- */
  const [semSel, setSemSel] = useState<string>(currentSemesterId || '');
  useEffect(() => {
    if (currentSemesterId) setSemSel(currentSemesterId);
  }, [currentSemesterId]);
  const [period, setPeriod] = useState<'all' | 'today' | 'week' | 'month' | 'custom'>('all');
  const [cFrom, setCFrom] = useState('');
  const [cTo, setCTo] = useState('');
  const [level, setLevel] = useState('all');
  const [teacherSel, setTeacherSel] = useState('all');
  const [extra, setExtra] = useState<{ teacher: Values; student: Values; schedule: Values; note: string } | null>(null);
  const [extraState, setExtraState] = useState<'idle' | 'loading' | 'error'>('idle');
  const isCurrent = !semSel || semSel === currentSemesterId;

  useEffect(() => {
    if (isCurrent || !accessToken || !semesters) {
      setExtra(null);
      setExtraState('idle');
      return;
    }
    let dead = false;
    setExtraState('loading');
    (async () => {
      try {
        const list = (semSel.startsWith('year:') ? semesters.filter((s) => String(s.year) === semSel.slice(5)) : semesters.filter((s) => s.id === semSel)).sort((a, b) => a.year - b.year || a.term - b.term);
        if (!list.length) throw new Error('semester not found');
        const loaded = await Promise.all(
          list.map(async (s) => ({
            t: await fetchSpreadsheetData(accessToken, s.teacherSheetId, undefined, false, 'teacher', s.id).catch(() => null),
            st: await fetchSpreadsheetData(accessToken, s.studentSheetId, s.studentGid, false, 'student', s.id).catch(() => null),
            sc: await fetchSpreadsheetData(accessToken, s.scheduleSheetId, s.scheduleGid, false, 'schedule', s.id).catch(() => null),
          }))
        );
        let note = '';
        const merge = (pick: (x: (typeof loaded)[number]) => { values?: any[][] } | null): Values => {
          const first = pick(loaded[0])?.values;
          if (!first) return null;
          let out = first.slice();
          const h0 = JSON.stringify((first[0] || []).map(str));
          for (let i = 1; i < loaded.length; i++) {
            const vv = pick(loaded[i])?.values;
            if (!vv) continue;
            if (JSON.stringify((vv[0] || []).map(str)) === h0) out = out.concat(vv.slice(1));
            else note = 'headers differ';
          }
          return out;
        };
        const res = { teacher: merge((x) => x.t), student: merge((x) => x.st), schedule: loaded[loaded.length - 1].sc?.values ?? null, note };
        if (!dead) {
          setExtra(res);
          setExtraState('idle');
        }
      } catch (e) {
        console.warn('Semester load failed', e);
        if (!dead) setExtraState('error');
      }
    })();
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [semSel, isCurrent, accessToken]);

  const rawT: Values = isCurrent ? teacherData?.values : extra?.teacher;
  const rawS: Values = isCurrent ? studentData?.values : extra?.student;
  const rawSch: Values = isCurrent ? scheduleData?.values : extra?.schedule;
  const range = useMemo(() => rangeFor(period, cFrom, cTo), [period, cFrom, cTo]);
  const filters: ReportFilters = { from: range.from, to: range.to, level, teacher: teacherSel };
  const fsig = [range.from, range.to, level, teacherSel].join('|');
  const fT = useMemo(() => filterValues(rawT, 'teacher', filters, normalizeDate), [rawT, fsig]); // eslint-disable-line react-hooks/exhaustive-deps
  const fS = useMemo(() => filterValues(rawS, 'student', filters, normalizeDate), [rawS, fsig]); // eslint-disable-line react-hooks/exhaustive-deps
  const fSch = useMemo(() => filterValues(rawSch, 'schedule', filters, normalizeDate), [rawSch, level]); // eslint-disable-line react-hooks/exhaustive-deps
  const dayFilter = useMemo(() => weekdaysIn(range.from, range.to), [range.from, range.to]);
  const baseReports = useMemo(() => {
    try {
      return buildReports({ teacherValues: rawT, studentValues: rawS, scheduleValues: rawSch, normalizeDate });
    } catch {
      return [] as TeacherReport[];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawT, rawS, rawSch]);
  const trendFilter = (vv: Values, kind: 'teacher' | 'student') => filterValues(vv, kind, { ...filters, from: '', to: '' }, normalizeDate);
  const trendSig = level + '|' + teacherSel;
  const semOptions = useMemo(() => {
    const list = [...(semesters || [])].sort((a, b) => b.year - a.year || b.term - a.term);
    const opts: { value: string; label: string }[] = [];
    const years = Array.from(new Set(list.map((s) => s.year)));
    years.forEach((y) => {
      const ofYear = list.filter((s) => s.year === y);
      if (ofYear.length >= 2) opts.push({ value: 'year:' + y, label: (th ? 'ทั้งปีการศึกษา ' : 'Whole academic year ') + y });
      ofYear.forEach((s) => opts.push({ value: s.id, label: semesterLabelOf(s, th ? 'th' : 'en') }));
    });
    return opts;
  }, [semesters, th]);
  const baseLabel = isCurrent
    ? baseSemesterLabel
    : semSel.startsWith('year:')
      ? (th ? 'ปีการศึกษา ' : 'Academic year ') + semSel.slice(5)
      : (() => {
          const s = (semesters || []).find((x) => x.id === semSel);
          return s ? semesterLabelOf(s, th ? 'th' : 'en') : semSel;
        })();
  const periodText =
    period === 'all' ? '' : period === 'today' ? (th ? 'วันนี้ ' : 'Today ') + shortDate(range.from) : period === 'week' ? (th ? 'สัปดาห์นี้ ' : 'This week ') + shortDate(range.from) + '–' + shortDate(range.to) : period === 'month' ? (th ? 'เดือนนี้' : 'This month') : (range.from ? shortDate(range.from) : '…') + '–' + (range.to ? shortDate(range.to) : '…');
  const levelText = level === 'all' ? '' : level === 'low' ? (th ? 'ม.ต้น' : 'Lower secondary') : level === 'high' ? (th ? 'ม.ปลาย' : 'Upper secondary') : (th ? 'ม.' : 'M.') + level;
  const teacherText = teacherSel === 'all' ? '' : baseReports.find((r) => r.key === teacherSel)?.name || '';
  const semesterLabel = [baseLabel, periodText, levelText, teacherText].filter(Boolean).join(' · ');
  const nT = rawT ? Math.max(0, filterCount(fT)) : 0;
  const nS = rawS ? Math.max(0, filterCount(fS)) : 0;
  const resetFilters = () => {
    setPeriod('all');
    setCFrom('');
    setCTo('');
    setLevel('all');
    setTeacherSel('all');
  };
  useEffect(() => {
    setTeacherSel('all');
  }, [semSel]);

  const reports = useMemo(() => {
    try {
      return buildReports({ teacherValues: fT, studentValues: fS, scheduleValues: fSch, normalizeDate });
    } catch (e) {
      console.error('Report build failed', e);
      return [] as TeacherReport[];
    }
    // normalizeDate is re-created on every Dashboard render; the data decides when to rebuild
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fT, fS, fSch]);

  const activeSignoffSemId = useMemo(() => {
    if (semSel && /^[0-9]{4}-[1-9]$/.test(semSel)) return semSel;
    if (currentSemesterId && /^[0-9]{4}-[1-9]$/.test(currentSemesterId)) return currentSemesterId;
    return '2569-1';
  }, [semSel, currentSemesterId]);

  useEffect(() => {
    if (!user?.uid) {
      setSignoffs({});
      return;
    }
    const q = query(
      collection(db, 'report_signoffs'),
      where('semesterId', '==', activeSignoffSemId),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const map: Record<string, ReportSignoffRecord> = {};
        snap.forEach((d) => {
          const rec = { id: d.id, ...(d.data() as Omit<ReportSignoffRecord, 'id'>) };
          map[d.id] = rec;
          if (rec.teacherKey) map[rec.teacherKey] = rec;
        });
        setSignoffs(map);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'report_signoffs');
      }
    );
    return () => unsub();
  }, [user?.uid, activeSignoffSemId]);

  useEffect(() => {
    if (!user?.uid) {
      setChecklists({});
      return;
    }
    const q = query(
      collection(db, 'academic_submissions'),
      where('semesterId', '==', activeSignoffSemId),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const map: Record<string, AcademicChecklistData> = {};
        snap.forEach((d) => {
          const data = d.data() as Partial<AcademicChecklistData> & { teacherKey?: string };
          if (data?.teacherKey) {
            map[data.teacherKey] = {
              syllabus: (data.syllabus as AcademicChecklistStatus) || 'pending',
              lessonPlan: (data.lessonPlan as AcademicChecklistStatus) || 'pending',
              midtermExam: (data.midtermExam as AcademicChecklistStatus) || 'pending',
              finalExam: (data.finalExam as AcademicChecklistStatus) || 'pending',
              grades: (data.grades as AcademicChecklistStatus) || 'pending',
              teachingLog: (data.teachingLog as AcademicChecklistStatus) || 'pending',
              notes: typeof data.notes === 'string' ? data.notes : '',
            };
          }
        });
        setChecklists(map);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'academic_submissions');
      }
    );
    return () => unsub();
  }, [user?.uid, activeSignoffSemId]);

  const getChecklist = (r: TeacherReport): AcademicChecklistData | null => {
    if (checklists[r.key]) return checklists[r.key];
    const hitKey = Object.keys(checklists).find((k) => sameTeacher(k, r.key));
    return hitKey ? checklists[hitKey] : null;
  };

  const getSignoff = (r: TeacherReport) =>
    signoffs[makeSignoffDocId(activeSignoffSemId, r.key)] || signoffs[r.key];

  const acknowledgedCount = useMemo(
    () => reports.filter((r) => !!getSignoff(r)).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reports, signoffs, activeSignoffSemId]
  );

  const selectedProfileReport = useMemo(
    () => (activeProfile ? reports.find((r) => r.key === activeProfile.key) || baseReports.find((r) => r.key === activeProfile.key) || null : null),
    [activeProfile, reports, baseReports]
  );

  const make = async (list: TeacherReport[], filename: string, id: string) => {
    if (busy || list.length === 0) return;
    setBusy(id);
    try {
      const issued = new Date().toISOString().split('T')[0];
      let source = list;
      let translateFailed = false;
      if (reportLang === 'en' && includeComments) {
        try {
          source = await translateReportComments(list);
        } catch (err) {
          console.warn('Comment translation failed', err);
          translateFailed = true; // fall back to the original comments
        }
      }
      const roots = source.map((r) =>
        buildReportElement(r, {
          lang: reportLang,
          semesterLabel,
          issued,
          includeComments,
          includeChecklist,
          checklist: includeChecklist ? getChecklist(r) : null,
          template: 'lavender-exec',
        })
      );
      const { blob, preview } = await elementsToPdfBlob(roots, { orientation: 'portrait' });
      let previewBlob: Blob | undefined;
      try {
        previewBlob = preview ? await (await fetch(preview)).blob() : undefined;
      } catch {
        previewBlob = undefined; // preview is optional
      }
      requestExport({
        filename,
        blob,
        title: th ? 'ตัวอย่างรายงานก่อนดาวน์โหลด (PDF)' : 'Report preview before download (PDF)',
        previewImage: previewBlob,
        note: th
          ? 'แสดงหน้าแรกของรายงาน (' + list.length + ' หน้า) เครื่องหมาย * หมายถึงข้อมูลยังน้อย'
          : 'Showing the first page of the report (' + list.length + ' page(s)). * means limited data.' + (translateFailed ? ' Comments could not be translated and are shown in the original language.' : ''),
      });
    } catch (e) {
      reportExportError((th ? 'สร้างรายงานไม่สำเร็จ: ' : 'Could not create the report: ') + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(null);
    }
  };

  const parts = useMemo(() => {
    try {
      return buildParticipation({ teacherValues: fT, scheduleValues: fSch, normalizeDate, days: dayFilter, foreign: teacherSel === 'all' ? undefined : teacherSel });
    } catch (e) {
      console.error('Participation build failed', e);
      return [] as ThaiPart[];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fT, fSch, dayFilter, teacherSel]);

  const loadTrendData = async (): Promise<TrendData> => {
    if (!semesters || semesters.length < 2 || !accessToken) return null;
    try {
      const sems = [...semesters].sort((a, b) => a.year - b.year || a.term - b.term);
      return { sems, rows: await loadTrendRows(sems, accessToken, normalizeDate, trendFilter) };
    } catch (e) {
      console.warn('Trend load failed', e);
      return null;
    }
  };

  const makeDetailedPdf = async () => {
    if (busy || reports.length === 0) return;
    setBusy('detail-pdf');
    try {
      const issued = new Date().toISOString().split('T')[0];
      const trend = await loadTrendData();
      const roots = buildDetailedPages({
        lang: reportLang,
        semesterLabel,
        issued,
        reports,
        parts,
        trend,
        includeChecklist,
        checklists,
      });
      const { blob, preview } = await elementsToPdfBlob(roots, { orientation: 'portrait' });
      let previewBlob: Blob | undefined;
      try {
        previewBlob = preview ? await (await fetch(preview)).blob() : undefined;
      } catch {
        previewBlob = undefined;
      }
      requestExport({
        filename: 'Detailed_Report_' + semesterLabel.replace(/[^0-9A-Za-z]+/g, '_') + '.pdf',
        blob,
        title: th ? 'ตัวอย่างรายงานภาพรวมแบบละเอียดก่อนดาวน์โหลด (PDF)' : 'Detailed overview report preview before download (PDF)',
        previewImage: previewBlob,
        note: th ? 'แสดงหน้าแรกของรายงาน (' + roots.length + ' หน้า) * หมายถึงข้อมูลยังน้อย' + (trend ? '' : ' · ไม่มีการเปรียบเทียบข้ามภาคเรียน (มีภาคเรียนเดียวหรือโหลดไม่สำเร็จ)') : 'Showing the first page (' + roots.length + ' page(s)). * means limited data.' + (trend ? '' : ' Semester comparison not included (single semester or load failed).'),
      });
    } catch (e) {
      reportExportError((th ? 'สร้างรายงานไม่สำเร็จ: ' : 'Could not create the report: ') + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(null);
    }
  };

  const makeDoc = async (list: TeacherReport[], filename: string, id: string) => {
    if (busy || list.length === 0) return;
    setBusy(id);
    try {
      const issued = new Date().toISOString().split('T')[0];
      let source = list;
      let translateFailed = false;
      if (reportLang === 'en' && includeComments) {
        try {
          source = await translateReportComments(list);
        } catch (err) {
          console.warn('Comment translation failed', err);
          translateFailed = true;
        }
      }
      const html = buildTeacherReportsDocHtml({
        list: source,
        lang: reportLang,
        semesterLabel,
        issued,
        includeComments,
        includeChecklist,
        getChecklist,
      });
      const blob = new Blob(['\uFEFF' + html], { type: 'application/msword;charset=utf-8' });
      const previewRows: unknown[][] = [
        [
          th ? 'ครูต่างชาติ' : 'Foreign Teacher',
          th ? 'สังเกตการสอน' : 'Observation',
          th ? 'ผลจากผู้เรียน' : 'Students',
          th ? 'คาบ/สัปดาห์' : 'Periods/wk',
          ...(includeChecklist ? [th ? 'เช็กลิสต์' : 'Checklist'] : []),
        ],
        ...source.map((r) => {
          const chk = includeChecklist ? getChecklist(r) : null;
          const done = includeChecklist
            ? ACADEMIC_DELIVERABLES.filter((d) => {
                const st = chk ? chk[d.key] : 'pending';
                return st === 'submitted' || st === 'approved';
              }).length
            : 0;
          return [
            r.name,
            r.teacher.n ? `${fmt(r.teacher.overall)}/5 (n=${r.teacher.n})` : '-',
            r.student.n ? `${fmt(r.student.overall)}/5 (n=${r.student.n})` : '-',
            r.schedule ? r.schedule.periods : '-',
            ...(includeChecklist ? [`${done}/${ACADEMIC_DELIVERABLES.length}`] : []),
          ];
        }),
      ];
      requestExport({
        filename,
        blob,
        title: th ? 'ตัวอย่างรายงานก่อนดาวน์โหลด (Docs / Word)' : 'Report preview before download (Docs / Word)',
        previewRows,
        note: th
          ? `ไฟล์ .doc เปิดแก้ไขได้ทั้งใน Microsoft Word และ Google Docs (${list.length} คน)`
          : `.doc file editable in Microsoft Word & Google Docs (${list.length} teacher(s)).` + (translateFailed ? ' Comments could not be translated.' : ''),
      });
    } catch (e) {
      reportExportError((th ? 'สร้างไฟล์ Docs ไม่สำเร็จ: ' : 'Could not create the Docs file: ') + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(null);
    }
  };

  const makeDetailedDoc = async () => {
    if (busy || reports.length === 0) return;
    setBusy('detail-doc');
    try {
      const issued = new Date().toISOString().split('T')[0];
      const trend = await loadTrendData();
      const html = buildDetailedDocHtml({
        lang: reportLang,
        semesterLabel,
        issued,
        reports,
        parts,
        trend,
        includeChecklist,
        checklists,
      });
      const blob = new Blob(['\uFEFF' + html], { type: 'application/msword;charset=utf-8' });
      const { preview } = buildDetailedCsv({
        lang: reportLang,
        semesterLabel,
        issued,
        reports,
        parts,
        trend,
        includeChecklist,
        checklists,
      });
      requestExport({
        filename: 'Detailed_Report_' + semesterLabel.replace(/[^0-9A-Za-z]+/g, '_') + '.doc',
        blob,
        title: th ? 'ตัวอย่างรายงานภาพรวมแบบละเอียดก่อนดาวน์โหลด (Docs / Word)' : 'Detailed overview report preview (Docs / Word)',
        previewRows: preview,
        note: th
          ? 'ไฟล์ .doc เปิดแก้ไขใน Microsoft Word หรืออัปโหลดเข้า Google Docs ได้ทันที'
          : '.doc file editable in Microsoft Word or Google Docs.',
      });
    } catch (e) {
      reportExportError((th ? 'สร้างไฟล์ Docs ไม่สำเร็จ: ' : 'Could not create the Docs file: ') + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(null);
    }
  };

  const makeDetailedCsv = async () => {
    if (busy || reports.length === 0) return;
    setBusy('detail-csv');
    try {
      const issued = new Date().toISOString().split('T')[0];
      const trend = await loadTrendData();
      const { csv, preview } = buildDetailedCsv({
        lang: reportLang,
        semesterLabel,
        issued,
        reports,
        parts,
        trend,
        includeChecklist,
        checklists,
      });
      requestExport({
        filename: 'Detailed_Data_' + semesterLabel.replace(/[^0-9A-Za-z]+/g, '_') + '.csv',
        blob: new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }),
        title: th ? 'ตัวอย่างข้อมูลรายงานละเอียดก่อนดาวน์โหลด (Excel/CSV)' : 'Detailed data preview before download (Excel/CSV)',
        previewRows: preview,
        note: th
          ? `ไฟล์ CSV เปิดด้วย Excel ได้ มี ${includeChecklist ? 6 : 5} ส่วนในไฟล์เดียว (คะแนนรายครู, รายเกณฑ์, เปรียบเทียบภาคเรียน, ครูไทยที่ต้องเข้าประเมิน, บันทึกการประเมิน${includeChecklist ? ', เช็กลิสต์เอกสารวิชาการ' : ''})`
          : `CSV opens in Excel. One file with ${includeChecklist ? 6 : 5} sections (scores, criteria, semester comparison, Thai co-teacher duty, evaluation log${includeChecklist ? ', academic checklist' : ''}).`,
      });
    } catch (e) {
      reportExportError((th ? 'สร้างไฟล์ไม่สำเร็จ: ' : 'Could not create the file: ') + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(null);
    }
  };

  const card = dark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-100 text-slate-900 shadow-sm shadow-slate-200/20';
  const sub = dark ? 'text-slate-400' : 'text-slate-500';
  const cell = (avg: number | null, n: number, low: boolean) =>
    n && avg !== null ? (
      <span className="inline-flex flex-wrap items-center justify-center gap-1.5">
        <ScoreChip avg={avg} low={low} dark={dark} />
        <span className={'text-[11px] ' + sub}>{ratingLabel(avg, lang)} · n={n}</span>
      </span>
    ) : (
      <NoData th={th} dark={dark} />
    );

  return (
    <div className="flex flex-col gap-4 pb-10">
      <div className={'rounded-[2rem] border p-4 sm:p-6 ' + card}>
        {/* Title + main action */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className={'w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ' + (dark ? 'bg-violet-500/15' : 'bg-violet-50')}>
              <FileText className="w-5 h-5 text-violet-600 dark:text-violet-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black">{th ? 'ศูนย์รายงานผลการประเมิน' : 'Report center'}</h2>
              <p className={'text-[11px] sm:text-xs font-semibold mt-0.5 ' + sub}>
                {semesterLabel}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto shrink-0">
            <button
              type="button"
              disabled={!!busy || reports.length === 0}
              onClick={() => make(reports, 'Foreign_Teacher_Reports_' + semesterLabel.replace(/[^0-9A-Za-z]+/g, '_') + '.pdf', 'all')}
              className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl text-xs font-black bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {busy === 'all' ? (th ? 'กำลังสร้าง...' : 'Creating...') : th ? 'รายงานทุกคน (PDF)' : 'All reports (PDF)'}
            </button>
            <button
              type="button"
              disabled={!!busy || reports.length === 0}
              onClick={() => makeDoc(reports, 'Foreign_Teacher_Reports_' + semesterLabel.replace(/[^0-9A-Za-z]+/g, '_') + '.doc', 'all-doc')}
              className={'flex-1 sm:flex-none px-4 py-2.5 rounded-xl text-xs font-black border disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ' + (dark ? 'border-sky-700/70 bg-sky-950/35 text-sky-300 hover:bg-sky-950/60' : 'border-sky-300 bg-sky-50/70 text-sky-700 hover:bg-sky-100/80')}
            >
              <FileText className="w-3.5 h-3.5" />
              {busy === 'all-doc' ? (th ? 'กำลังสร้าง...' : 'Creating...') : th ? 'รายงานทุกคน (Docs)' : 'All reports (Docs)'}
            </button>
          </div>
        </div>

        <FilterCard th={th} dark={dark} card={card} sub={sub} semOptions={semOptions} semSel={semSel || (currentSemesterId || '')} onSem={setSemSel} semLoading={extraState} period={period} onPeriod={setPeriod} cFrom={cFrom} cTo={cTo} onFrom={setCFrom} onTo={setCTo} level={level} onLevel={setLevel} teacher={teacherSel} onTeacher={setTeacherSel} teachers={baseReports.map((r) => ({ key: r.key, name: r.name }))} nT={nT} nS={nS} shown={reports.length} onReset={resetFilters} active={period !== 'all' || level !== 'all' || teacherSel !== 'all'}>
          <div className="flex flex-col gap-1 min-w-0">
            <span className="text-[10px] font-black uppercase tracking-wider leading-none text-inherit opacity-60">{th ? 'ภาษารายงาน' : 'Report language'}</span>
            <div className={'flex w-full items-center p-1 rounded-xl gap-0.5 h-9 ' + (dark ? 'bg-slate-800' : 'bg-violet-50')} role="group" aria-label={th ? 'ภาษาของรายงาน' : 'Report language'}>
              {(['th', 'en'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setReportLang(l)}
                  aria-pressed={reportLang === l}
                  className={'flex-1 h-7 rounded-lg text-[11px] font-black transition-colors cursor-pointer ' + (reportLang === l ? 'bg-violet-600 text-white shadow-sm' : dark ? 'text-slate-300 hover:bg-slate-700' : 'text-violet-700 hover:bg-white/70')}
                >
                  {l === 'th' ? (th ? 'ภาษาไทย' : 'Thai') : th ? 'ภาษาอังกฤษ' : 'English'}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1 min-w-0">
            <span className="text-[10px] font-black uppercase tracking-wider leading-none text-inherit opacity-60">{th ? 'เนื้อหาในรายงาน' : 'Report content'}</span>
            <label className={'flex items-center gap-2.5 h-9 px-3 rounded-xl border text-xs font-bold cursor-pointer select-none ' + (dark ? 'border-slate-700 bg-slate-900 text-slate-200' : 'border-violet-200/80 bg-white text-slate-700')}>
              <input type="checkbox" className="w-4 h-4 accent-violet-600 shrink-0" checked={includeComments} onChange={(e) => setIncludeComments(e.target.checked)} />
              <span className="truncate">{th ? 'รวมความเห็นของผู้ประเมิน' : 'Include evaluator comments'}</span>
            </label>
          </div>
          <div className="flex flex-col gap-1 min-w-0">
            <span className="text-[10px] font-black uppercase tracking-wider leading-none text-inherit opacity-60">{th ? 'เช็กลิสต์เอกสารวิชาการ' : 'Academic checklist'}</span>
            <label className={'flex items-center gap-2.5 h-9 px-3 rounded-xl border text-xs font-bold cursor-pointer select-none ' + (dark ? 'border-slate-700 bg-slate-900 text-slate-200' : 'border-violet-200/80 bg-white text-slate-700')}>
              <input type="checkbox" className="w-4 h-4 accent-violet-600 shrink-0" checked={includeChecklist} onChange={(e) => setIncludeChecklist(e.target.checked)} />
              <span className="truncate">{th ? 'รวมข้อมูล Academic Checklist' : 'Include Academic Checklist'}</span>
            </label>
          </div>
        </FilterCard>

      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4 items-stretch">
      <ParticipationCard parts={parts} th={th} dark={dark} card={card} sub={sub} busy={busy} disabled={reports.length === 0} onPdf={makeDetailedPdf} onDoc={makeDetailedDoc} onCsv={makeDetailedCsv} />

      {reports.length > 0 && <CoverageCard reports={reports} th={th} dark={dark} card={card} sub={sub} lang={lang} />}
      </div>

      {semesters && semesters.length >= 2 && (
        <TrendCard semesters={semesters} accessToken={accessToken} lang={lang} dark={dark} card={card} sub={sub} normalizeDate={normalizeDate} filter={trendFilter} fsig={trendSig} />
      )}

      <div className={'rounded-[2rem] border overflow-hidden ' + card}>
        {reports.length > 0 && (
          <div className={'px-4 sm:px-5 py-3 border-b flex flex-wrap items-center justify-between gap-2 ' + (dark ? 'border-slate-800 bg-slate-900/60' : 'border-purple-100 bg-purple-50/30')}>
            <div className="flex items-center gap-2 text-xs font-black">
              <ClipboardCheck className="w-4 h-4 text-teal-500" />
              <span>{th ? 'สรุปรายบุคคล · โปรไฟล์พัฒนาการ & การรับทราบผล' : 'Individual Profiles · Progress & Sign-off'}</span>
            </div>
            <span className={'px-2.5 py-1 rounded-full text-[11px] font-black border inline-flex items-center gap-1.5 ' + (dark ? 'bg-teal-950/40 border-teal-800/60 text-teal-300' : 'bg-teal-50 border-teal-200 text-teal-700')}>
              <CheckCircle2 className="w-3.5 h-3.5" />
              {th ? `รับทราบผลแล้ว ${acknowledgedCount} / ${reports.length} คน` : `Signed off ${acknowledgedCount} / ${reports.length}`}
            </span>
          </div>
        )}
        {reports.length === 0 ? (
          <p className={'p-6 text-xs font-semibold ' + sub}>{th ? 'ยังไม่มีข้อมูลครูต่างชาติของภาคเรียนนี้' : 'No foreign teacher data for this semester yet.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs table-fixed min-w-[880px]">
              <colgroup><col className="w-[21%]" /><col className="w-[17%]" /><col className="w-[17%]" /><col className="w-[11%]" /><col className="w-[14%]" /><col className="w-[20%]" /></colgroup>
              <thead>
                <tr className={dark ? 'bg-slate-800 text-slate-300' : 'bg-purple-50 text-purple-900'}>
                  <th className="text-left font-black pl-5 pr-3 py-2.5">{th ? 'ครูต่างชาติ' : 'Foreign teacher'}</th>
                  <th className="text-center font-black px-3 py-2.5">{th ? 'สังเกตการสอน' : 'Observation'}</th>
                  <th className="text-center font-black px-3 py-2.5">{th ? 'ผู้เรียน' : 'Students'}</th>
                  <th className="text-center font-black px-3 py-2.5">{th ? 'คาบ/สัปดาห์' : 'Periods/wk'}</th>
                  <th className="text-center font-black px-3 py-2.5">{th ? 'การรับทราบผล' : 'Sign-off'}</th>
                  <th className="text-center font-black pl-3 pr-5 py-2.5">{th ? 'จัดการ' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((r) => {
                  const sRec = getSignoff(r);
                  return (
                    <tr key={r.key} className={'border-t transition-colors ' + (dark ? 'border-slate-800 hover:bg-slate-800/40' : 'border-slate-100 hover:bg-purple-50/50')}>
                      <td className="pl-5 pr-3 py-2.5 font-black">
                        <button
                          type="button"
                          onClick={() => setActiveProfile({ key: r.key, tab: 'progress' })}
                          className="text-left hover:text-purple-600 dark:hover:text-purple-300 transition-colors cursor-pointer underline-offset-2 hover:underline"
                        >
                          {r.name}
                        </button>
                      </td>
                      <td className="px-3 py-2.5 text-center">{cell(r.teacher.overall, r.teacher.n, r.teacher.n > 0 && r.teacher.n < LOW_TEACHER_N)}</td>
                      <td className="px-3 py-2.5 text-center">{cell(r.student.overall, r.student.n, r.student.n > 0 && r.student.n < LOW_STUDENT_N)}</td>
                      <td className="px-3 py-2.5 text-center">{r.schedule ? <span className={'inline-flex rounded-full px-2.5 py-0.5 text-xs font-black ' + (dark ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-700')}>{r.schedule.periods}</span> : <NoData th={th} dark={dark} />}</td>
                      <td className="px-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => setActiveProfile({ key: r.key, tab: 'signoff' })}
                          className={
                            'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black border cursor-pointer transition-colors whitespace-nowrap ' +
                            (sRec
                              ? sRec.status === 'action_planned'
                                ? dark ? 'bg-indigo-950/60 border-indigo-700/60 text-indigo-300 hover:bg-indigo-900/60' : 'bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100'
                                : dark ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300 hover:bg-emerald-900/60' : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                              : dark ? 'bg-slate-800 border-slate-700 text-slate-300 hover:border-teal-500' : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-teal-400 hover:text-teal-700')
                          }
                        >
                          {sRec ? <CheckCircle2 className="w-3 h-3 shrink-0" /> : <ClipboardCheck className="w-3 h-3 shrink-0" />}
                          <span>
                            {sRec
                              ? sRec.status === 'action_planned'
                                ? th ? 'ส่งแผนแล้ว' : 'Plan Sent'
                                : th ? 'รับทราบแล้ว' : 'Signed Off'
                              : th ? 'รับทราบผล' : 'Sign Off'}
                          </span>
                        </button>
                      </td>
                      <td className="pl-3 pr-5 py-2.5 text-center">
                        <div className="inline-flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setActiveProfile({ key: r.key, tab: 'progress' })}
                            className={'px-2.5 py-1.5 rounded-xl text-[11px] font-black border whitespace-nowrap cursor-pointer ' + (dark ? 'border-teal-700/60 text-teal-300 hover:bg-teal-950/40' : 'border-teal-300 text-teal-700 hover:bg-teal-50')}
                            title={th ? 'ดูโปรไฟล์และกราฟพัฒนาการ' : 'View progress profile'}
                          >
                            {th ? 'โปรไฟล์' : 'Profile'}
                          </button>
                          <button
                            type="button"
                            disabled={!!busy}
                            onClick={() => make([r], 'Report_' + r.name.replace(/[^0-9A-Za-z]+/g, '_') + '.pdf', r.key)}
                            className={'px-2.5 py-1.5 rounded-xl text-[11px] font-black border disabled:opacity-50 whitespace-nowrap cursor-pointer ' + (dark ? 'border-violet-700/60 text-violet-300 hover:bg-violet-950/40' : 'border-violet-300 text-violet-700 hover:bg-violet-50')}
                          >
                            {busy === r.key ? (th ? 'กำลังสร้าง...' : 'Creating...') : 'PDF'}
                          </button>
                          <button
                            type="button"
                            disabled={!!busy}
                            onClick={() => makeDoc([r], 'Report_' + r.name.replace(/[^0-9A-Za-z]+/g, '_') + '.doc', `doc:${r.key}`)}
                            className={'px-2.5 py-1.5 rounded-xl text-[11px] font-black border disabled:opacity-50 whitespace-nowrap cursor-pointer ' + (dark ? 'border-sky-700/60 text-sky-300 hover:bg-sky-950/40' : 'border-sky-300 text-sky-700 hover:bg-sky-50')}
                            title={th ? 'ดาวน์โหลดไฟล์ Word / Google Docs (.doc)' : 'Download editable Word / Google Docs (.doc)'}
                          >
                            {busy === `doc:${r.key}` ? (th ? 'กำลังสร้าง...' : 'Creating...') : 'Docs'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedProfileReport && activeProfile && (
        <TeacherProgressSignoffModal
          report={selectedProfileReport}
          initialTab={activeProfile.tab}
          teacherValues={fT}
          studentValues={fS}
          normalizeDate={normalizeDate}
          semesterId={activeSignoffSemId}
          semesterLabel={semesterLabel}
          signoff={getSignoff(selectedProfileReport)}
          user={user}
          dark={dark}
          lang={lang}
          busy={busy}
          onRequestPdf={() => make([selectedProfileReport], 'Report_' + selectedProfileReport.name.replace(/[^0-9A-Za-z]+/g, '_') + '.pdf', selectedProfileReport.key)}
          onClose={() => setActiveProfile(null)}
        />
      )}
    </div>
  );
}

type TrendRow = { key: string; name: string; vals: Record<string, { t: number | null; tn: number; s: number | null; sn: number }> };

/** Same teacher across semesters: equal keys, or one name's words all appear in the other. */
function sameTeacher(a: string, b: string): boolean {
  if (a === b) return true;
  const wa = a.split(' ').filter(Boolean);
  const wb = b.split(' ').filter(Boolean);
  if (!wa.length || !wb.length) return false;
  const [small, big] = wa.length <= wb.length ? [wa, wb] : [wb, wa];
  return small.length >= 2 && small.every((w) => big.includes(w));
}

/** Loads every semester's data and merges teachers across semesters (used by the comparison card and the detailed exports). */
async function loadTrendRows(sems: Semester[], accessToken: string, normalizeDate: (s: string) => string, filter?: (v: Values, kind: 'teacher' | 'student') => Values): Promise<TrendRow[]> {
  const per = await Promise.all(
    sems.map(async (s) => {
      const [t, st] = await Promise.all([
        fetchSpreadsheetData(accessToken, s.teacherSheetId, undefined, false, 'teacher', s.id).catch(() => null),
        fetchSpreadsheetData(accessToken, s.studentSheetId, s.studentGid, false, 'student', s.id).catch(() => null),
      ]);
      return { id: s.id, list: buildReports({ teacherValues: filter ? filter(t?.values, 'teacher') : t?.values, studentValues: filter ? filter(st?.values, 'student') : st?.values, scheduleValues: null, normalizeDate }) };
    })
  );
  const merged: TrendRow[] = [];
  per.forEach(({ id, list }) =>
    list.forEach((r) => {
      let row = merged.find((x) => sameTeacher(x.key, r.key));
      if (!row) {
        row = { key: r.key, name: r.name, vals: {} };
        merged.push(row);
      }
      row.vals[id] = { t: r.teacher.overall, tn: r.teacher.n, s: r.student.overall, sn: r.student.n };
    })
  );
  merged.sort((a, b) => a.name.localeCompare(b.name));
  return merged;
}

/* ---------------- Thai co-teacher participation ---------------- */
export interface ThaiAssign { day: string; period: string; cls: string; foreign: string; code: string }
export interface ThaiEval { date: string; foreign: string; cls: string; period: string }
export interface ThaiPart { name: string; assigned: ThaiAssign[]; evals: ThaiEval[] }

const DAY_KEYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์'];
const DAY_SHORT: Record<string, string> = { 'อาทิตย์': 'อา.', 'จันทร์': 'จ.', 'อังคาร': 'อ.', 'พุธ': 'พ.', 'พฤหัส': 'พฤ.', 'ศุกร์': 'ศ.', 'เสาร์': 'ส.' };
const dayShort = (d: string) => {
  const k = DAY_KEYS.find((x) => d.startsWith(x));
  return k ? DAY_SHORT[k] : d;
};
const thaiKey = (s: string) => str(s).replace(/(นางสาว|น\.ส\.|นาย|นาง|ครู|ดร\.?|อาจารย์)/g, '').replace(/\s+/g, ' ').trim();
const sameThai = (a: string, b: string) => {
  const x = thaiKey(a);
  const y = thaiKey(b);
  if (!x || !y) {
    const ca = str(a).replace(/\s+/g, ' ').trim().toLowerCase();
    const cb = str(b).replace(/\s+/g, ' ').trim().toLowerCase();
    return !!ca && ca === cb;
  }
  if (x === y) return true;
  const fx = x.split(' ')[0];
  const fy = y.split(' ')[0];
  return fx.length >= 3 && fx === fy;
};
const classKey = (s: string) => {
  const m = str(s).match(/(\d{1,2})\s*\/\s*(\d{1,2})/);
  return m ? m[1] + '/' + m[2] : str(s).replace(/\s+/g, '');
};
const sameForeign = (a: string, b: string) => {
  const x = nameKey(a);
  const y = nameKey(b);
  return !!x && !!y && (x === y || x.includes(y) || y.includes(x));
};
const shortDate = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : iso);

/** Thai co-teachers = Thai teacher rows whose course code carries '*' (team-taught with a foreign teacher in the same day/period/class). */
function buildParticipationRaw(args: { teacherValues: Values; scheduleValues: Values; normalizeDate?: (s: string) => string }): ThaiPart[] {
  const norm = args.normalizeDate || ((s: string) => s);
  const out: ThaiPart[] = [];
  const getP = (name: string) => {
    let p = out.find((x) => sameThai(x.name, name));
    if (!p) {
      p = { name, assigned: [], evals: [] };
      out.push(p);
    }
    return p;
  };
  const sv = args.scheduleValues;
  if (sv && sv.length > 1) {
    const sh = (sv[0] || []).map(str);
    const nameI = sh.findIndex((h) => /ชื่อ-?สกุล|ชื่อครู|teacher|name/i.test(h));
    const dayI = sh.findIndex((h) => /^(วัน|day)/i.test(h));
    const typeI = sh.findIndex((h) => /ประเภท|type/i.test(h));
    const periodI = sh.findIndex((h) => /คาบ|period/i.test(h));
    const classI = sh.findIndex((h) => /^(ชั้น|class)/i.test(h));
    const codeI = sh.findIndex((h) => /รหัสวิชา|code/i.test(h));
    if (nameI !== -1 && dayI !== -1 && periodI !== -1 && classI !== -1) {
      const rows = sv.slice(1);
      const teaching = (r: unknown[]) => {
        const ty = typeI === -1 ? '' : str(r?.[typeI]);
        return !ty || ty === 'สอน';
      };
      const slot = (r: unknown[]) => str(r?.[dayI]).replace(/^วัน/, '') + '|' + str(r?.[periodI]) + '|' + classKey(str(r?.[classI]));
      const fmap = new Map<string, string[]>();
      for (const r of rows) {
        const name = str(r?.[nameI]);
        if (!name || /[฀-๿]/.test(name) || !teaching(r)) continue;
        const k = slot(r);
        const arr = fmap.get(k) || [];
        const fname = cleanForeignName(name);
        if (!arr.includes(fname)) arr.push(fname);
        fmap.set(k, arr);
      }
      for (const r of rows) {
        const name = str(r?.[nameI]);
        if (!name || !/[฀-๿]/.test(name) || !teaching(r)) continue;
        const code = codeI === -1 ? '' : str(r?.[codeI]);
        if (!code.includes('*')) continue;
        const fl = fmap.get(slot(r)) || [];
        if (!fl.length) continue;
        const p = getP(name);
        fl.forEach((f) =>
          p.assigned.push({ day: str(r?.[dayI]).replace(/^วัน/, ''), period: str(r?.[periodI]), cls: str(r?.[classI]), foreign: f, code: code.replace('*', '') })
        );
      }
    }
  }
  const tv = args.teacherValues;
  if (tv && tv.length > 1) {
    const h = (tv[0] || []).map(str);
    let evI = h.findIndex((x) => /ผู้ประเมิน|evaluator/i.test(x));
    if (evI === -1) evI = 1;
    let fI = h.findIndex((x) => /ต่างชาติ|foreign/i.test(x));
    if (fI === -1) fI = 2;
    let dI = h.findIndex((x) => /วันที่ประเมิน/.test(x));
    if (dI === -1) dI = 0;
    let cI = h.findIndex((x) => /ระดับชั้น|classroom|ชั้นเรียน/i.test(x));
    if (cI === -1) cI = 4;
    for (const r of tv.slice(1)) {
      const ev = str(r?.[evI]);
      if (!ev) continue;
      const foreign = cleanForeignName(str(r?.[fI]));
      if (!foreign) continue;
      const cls = classKey(str(r?.[cI]));
      const iso = safeDate(norm, str(r?.[dI]));
      const dt = new Date(iso + 'T00:00:00');
      const dk = isNaN(dt.getTime()) ? '' : DAY_KEYS[dt.getDay()];
      const p = getP(ev);
      const hit = p.assigned.find((a) => sameForeign(a.foreign, foreign) && classKey(a.cls) === cls && !!dk && a.day.startsWith(dk));
      p.evals.push({ date: iso, foreign, cls, period: hit ? hit.period : '' });
    }
  }
  const dayRank = (d: string) => {
    const i = DAY_KEYS.findIndex((x) => d.startsWith(x));
    return i <= 0 ? 7 : i;
  };
  out.forEach((p) => {
    p.assigned.sort((a, b) => dayRank(a.day) - dayRank(b.day) || (parseInt(a.period) || 0) - (parseInt(b.period) || 0));
    p.evals.sort((a, b) => a.date.localeCompare(b.date));
  });
  out.sort((a, b) => thaiKey(a.name).localeCompare(thaiKey(b.name), 'th'));
  return out;
}

function TrendCard({ semesters, accessToken, lang, dark, card, sub, normalizeDate, filter, fsig }: {
  filter?: (v: Values, kind: 'teacher' | 'student') => Values; fsig?: string;
  semesters: Semester[]; accessToken?: string | null; lang: string; dark: boolean; card: string; sub: string; normalizeDate: (s: string) => string;
}) {
  const th = lang === 'th';
  const sems = useMemo(() => [...semesters].sort((a, b) => a.year - b.year || a.term - b.term), [semesters]);
  const sig = sems.map((s) => s.id).join('|');
  const [rows, setRows] = useState<TrendRow[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [src, setSrc] = useState<'t' | 's'>('t');

  useEffect(() => {
    if (!accessToken || sems.length < 2) return;
    let dead = false;
    setState('loading');
    (async () => {
      try {
        const merged = await loadTrendRows(sems, accessToken, normalizeDate, filter);
        if (!dead) {
          setRows(merged);
          setState('idle');
        }
      } catch (e) {
        console.warn('Trend load failed', e);
        if (!dead) setState('error');
      }
    })();
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken, sig, fsig]);

  const pick = (row: TrendRow, id: string) => {
    const v = row.vals[id];
    if (!v) return { avg: null as number | null, n: 0 };
    return src === 't' ? { avg: v.t, n: v.tn } : { avg: v.s, n: v.sn };
  };
  const low = src === 't' ? LOW_TEACHER_N : LOW_STUDENT_N;
  const semName = (s: Semester) => (th ? 'ภาค ' : 'Term ') + s.term + '/' + s.year;

  return (
    <div className={'rounded-[2rem] border p-4 sm:p-6 ' + card}>
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h3 className="text-sm font-black">{th ? 'เปรียบเทียบข้ามภาคเรียน' : 'Semester comparison'}</h3>
          <p className={'text-[11px] font-semibold mt-0.5 ' + sub}>
            {th ? 'คะแนนเฉลี่ย (เต็ม 5) ของครูแต่ละคน และการเปลี่ยนแปลงจากภาคแรกถึงภาคล่าสุดที่มีข้อมูล' : 'Average score (out of 5) per teacher and the change from the first to the latest semester with data'}
          </p>
        </div>
        <div className={'inline-flex w-full sm:w-fit p-1 rounded-xl gap-1 ' + (dark ? 'bg-slate-800' : 'bg-purple-50')} role="group">
          {(['t', 's'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setSrc(k)}
              aria-pressed={src === k}
              className={'flex-1 sm:flex-none px-4 py-1.5 rounded-lg text-[11px] font-black transition-colors ' + (src === k ? 'bg-purple-600 text-white shadow-sm' : dark ? 'text-slate-300 hover:bg-slate-700' : 'text-purple-700 hover:bg-white/70')}
            >
              {k === 't' ? (th ? 'สังเกตการสอน' : 'Observation') : th ? 'ผู้เรียน' : 'Students'}
            </button>
          ))}
        </div>
      </div>
      {state === 'loading' && <p className={'text-xs font-semibold mt-3 ' + sub}>{th ? 'กำลังโหลดข้อมูลทุกภาคเรียน...' : 'Loading all semesters...'}</p>}
      {state === 'error' && <p className="text-xs font-semibold mt-3 text-red-600">{th ? 'โหลดข้อมูลเปรียบเทียบไม่สำเร็จ' : 'Could not load the comparison data'}</p>}
      {state === 'idle' && rows.length > 0 && (
        <div className="overflow-x-auto mt-3">
          <table className="w-full text-xs table-fixed min-w-[560px]">
            <colgroup><col className="w-[28%]" />{sems.map((s) => <col key={s.id} />)}<col className="w-[16%]" /></colgroup>
            <thead>
              <tr className={dark ? 'bg-slate-800 text-slate-300' : 'bg-purple-50 text-purple-900'}>
                <th className="text-left font-black px-4 py-2.5">{th ? 'ครูต่างชาติ' : 'Foreign teacher'}</th>
                {sems.map((s) => (
                  <th key={s.id} className="text-left font-black px-3 py-2.5 whitespace-nowrap">{semName(s)}</th>
                ))}
                <th className="text-left font-black px-3 py-2.5">{th ? 'เปลี่ยนแปลง' : 'Change'}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const have = sems.map((s) => pick(r, s.id)).filter((x) => x.avg !== null) as { avg: number; n: number }[];
                const delta = have.length >= 2 ? have[have.length - 1].avg - have[0].avg : null;
                return (
                  <tr key={r.key} className={'border-t transition-colors ' + (dark ? 'border-slate-800 hover:bg-slate-800/40' : 'border-slate-100 hover:bg-purple-50/50')}>
                    <td className="px-4 py-2.5 font-black">{r.name}</td>
                    {sems.map((s) => {
                      const c = pick(r, s.id);
                      return (
                        <td key={s.id} className="px-3 py-2.5">
                          {c.avg === null ? (
                            <NoData th={th} dark={dark} />
                          ) : (
                            <span className="inline-flex flex-wrap items-center gap-1.5">
                              <ScoreChip avg={c.avg} low={c.n < low} dark={dark} />
                              <span className={'text-[11px] ' + sub}>{ratingLabel(c.avg, lang)} · n={c.n}</span>
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2.5 font-black">
                      {delta === null ? (
                        <NoData th={th} dark={dark} />
                      ) : Math.abs(delta) < 0.05 ? (
                        <span className={'inline-flex rounded-full px-2.5 py-0.5 text-xs font-black ' + (dark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600')}>= 0.00</span>
                      ) : delta > 0 ? (
                        <span className={'inline-flex rounded-full px-2.5 py-0.5 text-xs font-black ' + (dark ? 'bg-emerald-950/40 text-emerald-300' : 'bg-emerald-50 text-emerald-700')}>▲ +{delta.toFixed(2)}</span>
                      ) : (
                        <span className={'inline-flex rounded-full px-2.5 py-0.5 text-xs font-black ' + (dark ? 'bg-rose-950/40 text-rose-300' : 'bg-rose-50 text-rose-700')}>▼ {delta.toFixed(2)}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {state === 'idle' && rows.length === 0 && <p className={'text-xs font-semibold mt-3 ' + sub}>{th ? 'ยังไม่มีข้อมูลให้เปรียบเทียบ' : 'No data to compare yet'}</p>}
      <p className={'flex items-start gap-1.5 text-[10.5px] font-semibold mt-3 ' + sub}>
        <Info className="w-3.5 h-3.5 shrink-0 mt-px" />
        {th ? '* = ข้อมูลยังน้อย (ครู < ' + LOW_TEACHER_N + ' ครั้ง, ผู้เรียน < ' + LOW_STUDENT_N + ' คน) การเปลี่ยนแปลงอาจยังสรุปไม่ได้' : '* = limited data (teacher < ' + LOW_TEACHER_N + ', students < ' + LOW_STUDENT_N + '). The change may not be conclusive.'}
      </p>
    </div>
  );
}

/* ---------------- Detailed overall report (PDF + CSV) ---------------- */
type TrendData = { sems: Semester[]; rows: TrendRow[] } | null;

function buildDetailedPages(o: {
  lang: string;
  semesterLabel: string;
  issued: string;
  reports: TeacherReport[];
  parts: ThaiPart[];
  trend: TrendData;
  includeChecklist?: boolean;
  checklists?: Record<string, AcademicChecklistData>;
}): HTMLElement[] {
  const th = o.lang === 'th';
  const T = (a: string, b: string) => (th ? a : b);
  const pages: HTMLElement[] = [];
  const footerRightEls: HTMLElement[] = [];

  const FONT = '"Sarabun","Noto Sans Thai",sans-serif';
  const PAGE =
    `width:794px;height:1123px;box-sizing:border-box;padding:26px 34px 52px;background:#FFFFFF;color:#2D2545;position:relative;overflow:hidden;font-family:${FONT};`;

  const TONES = {
    lavender: { bg: '#F4F0FF', border: '#E3D9FA', label: '#6B46C1', value: '#281F44' },
    mint: { bg: '#E6F8F1', border: '#CBEFE1', label: '#1E6E54', value: '#154F3C' },
    amber: { bg: '#FEF8E2', border: '#F6E3A6', label: '#9A6312', value: '#6B4208' },
    rose: { bg: '#FCEEF3', border: '#F5D2DF', label: '#A63D62', value: '#7D2847' },
    sky: { bg: '#E8F4FE', border: '#CFE6FA', label: '#255E9E', value: '#1A4578' },
    slate: { bg: '#F5F6FA', border: '#E2E6F0', label: '#525E75', value: '#2D3648' },
  } as const;
  type ToneKey = keyof typeof TONES;

  const scoreColor = (avg: number | null) => {
    if (avg === null) return '#64748B';
    if (avg >= 4.5) return '#1E6E54';
    if (avg >= 3.5) return '#255E9E';
    if (avg >= 2.5) return '#9A6312';
    return '#A63D62';
  };

  const newPage = (title: string, footerNote?: string) => {
    const page = mk('div', PAGE);

    // Soft Lilac Executive Header Band
    const head = mk(
      'div',
      'display:flex;justify-content:space-between;align-items:center;gap:14px;background:#F4F0FF;border:1px solid #E7DFFA;border-radius:18px;padding:13px 20px 15px;margin-bottom:14px;box-sizing:border-box;',
      undefined,
      page
    );
    const hl = mk('div', 'min-width:0;flex:1;', undefined, head);
    mk('div', 'font-size:11px;font-weight:700;color:#7C5CCF;line-height:1.38;', T('รายงานภาพรวมแบบละเอียด', 'Detailed Overview Report'), hl);
    mk('div', 'font-size:21px;font-weight:700;line-height:1.3;color:#281F44;margin-top:2px;', title, hl);
    const hr = mk('div', 'text-align:right;font-size:10.5px;color:#5B527A;line-height:1.5;flex-shrink:0;', undefined, head);
    mk('div', 'font-size:11.5px;font-weight:700;color:#4C3B80;', o.semesterLabel, hr);
    mk('div', 'font-weight:600;', T('วันที่ออกรายงาน ', 'Issued ') + o.issued, hr);

    // Soft Pastel Footer
    const foot = mk(
      'div',
      'position:absolute;left:34px;right:34px;bottom:16px;padding-top:8px;border-top:1px solid #EAE4F6;display:flex;justify-content:space-between;align-items:center;gap:12px;font-size:9px;line-height:1.4;color:#6B6385;',
      undefined,
      page
    );
    mk(
      'div',
      'max-width:65%;',
      footerNote ||
        T(
          `* ข้อมูลยังน้อย (ครู < ${LOW_TEACHER_N} ครั้ง, ผู้เรียน < ${LOW_STUDENT_N} คน)`,
          `* Limited data (teacher < ${LOW_TEACHER_N} obs., students < ${LOW_STUDENT_N} resp.)`
        ),
      foot
    );
    const fr = mk('div', 'text-align:right;font-weight:600;white-space:nowrap;', '', foot);
    footerRightEls.push(fr);
    pages.push(page);
    return page;
  };

  const tile = (parent: HTMLElement, title: string, big: string, tone: ToneKey, subText?: string) => {
    const c = TONES[tone];
    const e = mk(
      'div',
      `flex:1;background:${c.bg};border:1px solid ${c.border};border-radius:14px;padding:10px 14px 12px;box-sizing:border-box;`,
      undefined,
      parent
    );
    mk('div', `font-size:10.5px;font-weight:700;color:${c.label};line-height:1.38;`, title, e);
    mk('div', `font-size:21px;font-weight:700;line-height:1.25;color:${c.value};margin-top:3px;font-variant-numeric:tabular-nums;`, big, e);
    if (subText) mk('div', 'font-size:9.5px;font-weight:600;color:#5B527A;margin-top:2px;line-height:1.35;', subText, e);
  };

  type FlexCol = { label: string; width: string; align?: 'left' | 'center' | 'right' };
  const makeSectionCard = (
    parent: HTMLElement,
    opts: {
      title: string;
      subtitle?: string;
      headBg: string;
      headColor: string;
      borderColor: string;
      colBg?: string;
      mb?: number;
      cols: FlexCol[];
      rowCount: number;
      renderRow: (rowIdx: number, cells: HTMLElement[]) => void;
      minRowHeight?: number;
    }
  ) => {
    const card = mk(
      'div',
      `border:1px solid ${opts.borderColor};border-radius:14px;overflow:hidden;background:#FFFFFF;margin-bottom:${opts.mb ?? 14}px;box-sizing:border-box;`,
      undefined,
      parent
    );
    const bar = mk(
      'div',
      `display:flex;justify-content:space-between;align-items:center;gap:10px;background:${opts.headBg};color:${opts.headColor};padding:6px 14px 9px;border-bottom:1px solid ${opts.borderColor};box-sizing:border-box;`,
      undefined,
      card
    );
    mk('div', 'font-size:12px;font-weight:700;line-height:1.4;', opts.title, bar);
    if (opts.subtitle) {
      mk('div', 'font-size:9.5px;font-weight:600;opacity:0.88;line-height:1.4;white-space:nowrap;', opts.subtitle, bar);
    }

    // Column Header Row (Flexbox optically centered for html2canvas)
    const headerRow = mk(
      'div',
      `display:flex;align-items:stretch;background:${opts.colBg || '#FAF8FF'};border-bottom:1px solid ${opts.borderColor};min-height:30px;box-sizing:border-box;`,
      undefined,
      card
    );
    opts.cols.forEach((col, ci) => {
      const jc = col.align === 'center' ? 'center' : col.align === 'right' ? 'flex-end' : 'flex-start';
      const ta = col.align || 'left';
      mk(
        'div',
        `width:${col.width};flex-shrink:0;padding:5px 10px 8px;display:flex;align-items:center;justify-content:${jc};text-align:${ta};font-size:10px;font-weight:700;color:#5B527A;line-height:1.35;box-sizing:border-box;${ci > 0 ? `border-left:1px solid ${opts.borderColor};` : ''}`,
        col.label,
        headerRow
      );
    });

    // Body Rows
    for (let ri = 0; ri < opts.rowCount; ri++) {
      const rowBg = ri % 2 === 1 ? '#FCFAFF' : '#FFFFFF';
      const rowBorder = ri === opts.rowCount - 1 ? 'none' : '1px solid #EFEAF9';
      const rowEl = mk(
        'div',
        `display:flex;align-items:stretch;background:${rowBg};border-bottom:${rowBorder};min-height:${opts.minRowHeight ?? 34}px;box-sizing:border-box;`,
        undefined,
        card
      );
      const cellEls = opts.cols.map((col, ci) => {
        const jc = col.align === 'center' ? 'center' : col.align === 'right' ? 'flex-end' : 'flex-start';
        const ta = col.align || 'left';
        return mk(
          'div',
          `width:${col.width};flex-shrink:0;padding:6px 10px 8px;display:flex;align-items:center;justify-content:${jc};text-align:${ta};font-size:10.5px;line-height:1.4;color:#2D2545;box-sizing:border-box;${ci > 0 ? 'border-left:1px solid #F2EEF9;' : ''}`,
          undefined,
          rowEl
        );
      });
      opts.renderRow(ri, cellEls);
    }
    return card;
  };

  // Clean aligned score text (no circles/pills around numbers)
  const renderScoreCell = (cell: HTMLElement, avg: number | null, n: number, lowN: number) => {
    if (!n || avg === null) {
      mk('span', 'color:#94A3B8;font-weight:600;', '—', cell);
      return;
    }
    const col = scoreColor(avg);
    const wrap = mk(
      'div',
      'display:flex;align-items:baseline;justify-content:center;gap:5px;width:100%;font-variant-numeric:tabular-nums;',
      undefined,
      cell
    );
    mk('span', `display:inline-block;min-width:34px;text-align:right;font-size:11px;font-weight:700;color:${col};line-height:1.35;`, fmt(avg) + (n < lowN ? '*' : ''), wrap);
    mk('span', 'display:inline-block;min-width:44px;text-align:left;font-size:9.5px;font-weight:500;color:#64748B;line-height:1.35;', `(n=${n})`, wrap);
  };

  const rs = o.reports;
  const chunk = <X,>(a: X[], n: number) => {
    const c: X[][] = [];
    for (let i = 0; i < a.length; i += n) c.push(a.slice(i, i + n));
    return c;
  };

  // ==================== PAGE 1: EVALUATION OVERVIEW ====================
  let p = newPage(T('ภาพรวมผลการประเมิน', 'Evaluation Overview'));
  const none = rs.filter((r) => r.teacher.n === 0).length;
  const lowN = rs.filter((r) => r.teacher.n > 0 && r.teacher.n < LOW_TEACHER_N).length;
  const tiles = mk('div', 'display:flex;gap:10px;margin-bottom:14px;', undefined, p);
  tile(tiles, T('ครูต่างชาติ', 'Foreign Teachers'), String(rs.length), 'lavender');
  tile(tiles, T('ข้อมูลเพียงพอ', 'Enough Data'), String(rs.length - none - lowN), 'mint');
  tile(tiles, T('ข้อมูลยังน้อย', 'Limited Data'), String(lowN), 'amber');
  tile(tiles, T('ยังไม่เคยถูกสังเกต', 'Never Observed'), String(none), 'rose');

  // Shared 4-column grid widths (38% / 22% / 22% / 18%) so Table 1 and Table 2 align straight down the page
  makeSectionCard(p, {
    title: T('คะแนนเฉลี่ยรายครู', 'Average Score per Teacher'),
    subtitle: T('คะแนนเต็ม 5 · * ข้อมูลยังน้อย', 'Out of 5 · * Limited data'),
    headBg: '#F2ECFE',
    headColor: '#4C3B80',
    borderColor: '#E5DBFA',
    cols: [
      { label: T('ครูต่างชาติ', 'Foreign Teacher'), width: '38%', align: 'left' },
      { label: T('สังเกตการสอน', 'Observation'), width: '22%', align: 'center' },
      { label: T('ผลจากผู้เรียน', 'Students'), width: '22%', align: 'center' },
      { label: T('คาบ/สัปดาห์', 'Periods/wk'), width: '18%', align: 'center' },
    ],
    rowCount: rs.length,
    minRowHeight: 34,
    renderRow: (ri, cells) => {
      const r = rs[ri];
      mk('div', 'font-weight:700;color:#281F44;word-break:break-word;line-height:1.38;', r.name, cells[0]);
      renderScoreCell(cells[1], r.teacher.overall, r.teacher.n, LOW_TEACHER_N);
      renderScoreCell(cells[2], r.student.overall, r.student.n, LOW_STUDENT_N);
      if (r.schedule) {
        mk('span', 'font-size:11px;font-weight:700;color:#5638A8;font-variant-numeric:tabular-nums;line-height:1.35;', String(r.schedule.periods), cells[3]);
      } else {
        mk('span', 'color:#94A3B8;font-weight:600;', '—', cells[3]);
      }
    },
  });

  if (o.trend && o.trend.sems.length >= 2) {
    const { sems, rows } = o.trend;
    const isTwoTerms = sems.length === 2;
    const teacherW = isTwoTerms ? 38 : 30;
    const semW = isTwoTerms ? 22 : Math.floor(54 / sems.length);
    const changeW = isTwoTerms ? 18 : 100 - teacherW - semW * sems.length;
    makeSectionCard(p, {
      title: T('เปรียบเทียบข้ามภาคเรียน', 'Semester Comparison'),
      subtitle: T('O = สังเกตการสอน · S = ผู้เรียน', 'O = Observation · S = Students'),
      headBg: '#E8F4FE',
      headColor: '#255E9E',
      borderColor: '#D6E8FA',
      colBg: '#F4F9FE',
      mb: 0,
      cols: [
        { label: T('ครูต่างชาติ', 'Foreign Teacher'), width: `${teacherW}%`, align: 'left' },
        ...sems.map((s) => ({ label: (th ? 'ภาค ' : 'Term ') + s.term + '/' + s.year, width: `${semW}%`, align: 'center' as const })),
        { label: T('เปลี่ยนแปลง', 'Change (obs.)'), width: `${changeW}%`, align: 'center' },
      ],
      rowCount: rows.length,
      minRowHeight: 46,
      renderRow: (ri, cells) => {
        const r = rows[ri];
        mk('div', 'font-weight:700;color:#281F44;word-break:break-word;line-height:1.38;', r.name, cells[0]);
        sems.forEach((s, si) => {
          const v = r.vals[s.id];
          const cell = cells[1 + si];
          if (!v || (v.t === null && v.s === null)) {
            mk('span', 'color:#94A3B8;font-weight:600;', '—', cell);
            return;
          }
          // Fixed-width centered block so O/S, scores, and (n=...) align vertically across all rows
          const stack = mk('div', 'display:flex;flex-direction:column;gap:3px;width:116px;margin:0 auto;', undefined, cell);
          const line = (tag: string, tagCol: string, avg: number | null, n: number, low: number) => {
            const ln = mk(
              'div',
              'display:flex;align-items:baseline;font-size:10px;line-height:1.35;font-variant-numeric:tabular-nums;',
              undefined,
              stack
            );
            mk('span', `width:15px;flex-shrink:0;text-align:left;font-weight:700;color:${tagCol};`, tag, ln);
            mk(
              'span',
              'width:36px;flex-shrink:0;text-align:right;font-weight:700;color:#281F44;',
              n && avg !== null ? fmt(avg) + (n < low ? '*' : '') : '—',
              ln
            );
            mk(
              'span',
              'flex:1;padding-left:6px;text-align:left;font-size:9.5px;color:#64748B;font-weight:500;',
              n && avg !== null ? `(n=${n})` : '',
              ln
            );
          };
          line('O', '#255E9E', v.t, v.tn, LOW_TEACHER_N);
          line('S', '#1E6E54', v.s, v.sn, LOW_STUDENT_N);
        });

        const obs = sems.map((s) => r.vals[s.id]).map((v) => (v && v.t !== null ? v.t : null));
        const have = obs.filter((x) => x !== null) as number[];
        const d = have.length >= 2 ? have[have.length - 1] - have[0] : null;
        const deltaCell = cells[cells.length - 1];
        if (d === null) {
          mk('span', 'color:#94A3B8;font-weight:600;', '—', deltaCell);
        } else if (Math.abs(d) < 0.05) {
          mk('span', 'font-size:10.5px;font-weight:700;color:#64748B;font-variant-numeric:tabular-nums;', '0.00', deltaCell);
        } else if (d > 0) {
          mk('span', 'font-size:11px;font-weight:700;color:#1E6E54;font-variant-numeric:tabular-nums;', `+${d.toFixed(2)}`, deltaCell);
        } else {
          mk('span', 'font-size:11px;font-weight:700;color:#A63D62;font-variant-numeric:tabular-nums;', d.toFixed(2), deltaCell);
        }
      },
    });
  }

  // ==================== CRITERIA PAGES ====================
  chunk(rs, 6).forEach((grp, gi) => {
    p = newPage(T('คะแนนรายเกณฑ์', 'Score by Criterion') + (gi > 0 ? ` (${gi + 1})` : ''));
    (['teacher', 'student'] as const).forEach((src) => {
      const names: string[] = [];
      grp.forEach((r) => r[src].criteria.forEach((c) => !names.includes(c.name) && names.push(c.name)));
      if (!names.length) return;
      const w = Math.floor(54 / grp.length);
      const critW = 100 - w * grp.length;
      const isTeacher = src === 'teacher';
      makeSectionCard(p, {
        title: isTeacher ? T('การสังเกตการสอน (รายด้าน)', 'Teaching Observation by Criterion') : T('ผลจากผู้เรียน (รายด้าน)', 'Student Feedback by Criterion'),
        subtitle: T('คะแนนเฉลี่ยเต็ม 5', 'Avg out of 5'),
        headBg: isTeacher ? '#E8F4FE' : '#E6F8F1',
        headColor: isTeacher ? '#255E9E' : '#1E6E54',
        borderColor: isTeacher ? '#D6E8FA' : '#CFECE0',
        colBg: isTeacher ? '#F4F9FE' : '#F3FBF7',
        mb: isTeacher ? 12 : 0,
        minRowHeight: 28,
        cols: [
          { label: T('เกณฑ์การประเมิน', 'Criterion'), width: `${critW}%`, align: 'left' },
          ...grp.map((r) => ({
            label: cut(r.name.replace(/^(Mr|Ms|Mrs|Miss)\.?\s+/i, ''), 16),
            width: `${w}%`,
            align: 'center' as const,
          })),
        ],
        rowCount: names.length,
        renderRow: (ri, cells) => {
          const nm = names[ri];
          mk('div', 'font-size:10px;font-weight:600;color:#334155;line-height:1.35;', cut(critName(nm, th), 58), cells[0]);
          grp.forEach((r, idx) => {
            const c = r[src].criteria.find((x) => x.name === nm);
            const avg = c && c.avg !== null ? c.avg : null;
            if (avg === null) {
              mk('span', 'color:#94A3B8;font-weight:600;font-size:10px;', '—', cells[1 + idx]);
            } else {
              mk('span', `font-size:10.5px;font-weight:700;color:${scoreColor(avg)};font-variant-numeric:tabular-nums;`, fmt(avg), cells[1 + idx]);
            }
          });
        },
      });
    });
  });

  // ==================== THAI CO-TEACHER PARTICIPATION PAGES ====================
  const withDuty = o.parts.filter((x) => x.assigned.length > 0);
  const missing = withDuty.filter((x) => x.evals.length === 0);
  const ordered = [...o.parts].sort((a, b) => (a.evals.length === 0 ? 0 : 1) - (b.evals.length === 0 ? 0 : 1) || a.name.localeCompare(b.name, 'th'));
  chunk(ordered.length ? ordered : [], 5).forEach((grp, gi) => {
    p = newPage(
      T('การเข้าประเมินของครูไทย', 'Thai Co-Teacher Participation') + (gi > 0 ? ` (${gi + 1})` : ''),
      T('ครูไทยที่มีเครื่องหมาย * ในตารางสอน (สอนร่วมครูต่างชาติ)', 'Thai teachers marked * in the timetable (co-teaching)')
    );
    if (gi === 0) {
      const tl = mk('div', 'display:flex;gap:10px;margin-bottom:14px;', undefined, p);
      tile(tl, T('ครูไทยที่มีคาบต้องประเมิน', 'Co-Teachers with Duty'), String(withDuty.length), 'lavender');
      tile(tl, T('เข้าประเมินแล้ว', 'Evaluated'), String(withDuty.length - missing.length), 'mint');
      tile(tl, T('ยังไม่เข้าประเมิน', 'Not Yet Evaluated'), String(missing.length), 'rose');
    }
    const maxLines = 10;
    const renderLines = (cell: HTMLElement, items: string[]) => {
      if (!items.length) {
        mk('span', 'color:#94A3B8;font-weight:600;', '—', cell);
        return;
      }
      const box = mk('div', 'display:flex;flex-direction:column;gap:2.5px;width:100%;', undefined, cell);
      items.slice(0, maxLines).forEach((ln) => {
        mk('div', 'font-size:9.5px;color:#334155;line-height:1.38;', ln, box);
      });
      if (items.length > maxLines) {
        mk('div', 'font-size:9px;font-weight:700;color:#7C5CCF;', `+${items.length - maxLines}${T(' รายการ', ' more')}`, box);
      }
    };
    makeSectionCard(p, {
      title: T('รายการติดตามการเข้าประเมินของครูไทย', 'Co-Teacher Evaluation Log'),
      subtitle: T('วัน · คาบ · ชั้น · ครูต่างชาติ', 'Day/Date · Period · Class · Teacher'),
      headBg: '#F2ECFE',
      headColor: '#4C3B80',
      borderColor: '#E5DBFA',
      mb: 0,
      minRowHeight: 38,
      cols: [
        { label: T('ครูไทย', 'Thai Teacher'), width: '18%', align: 'left' },
        { label: T('สถานะ', 'Status'), width: '15%', align: 'center' },
        { label: T('ต้องเข้าประเมิน', 'Assigned Slots'), width: '33.5%', align: 'left' },
        { label: T('เข้าประเมินแล้ว', 'Evaluated'), width: '33.5%', align: 'left' },
      ],
      rowCount: grp.length,
      renderRow: (ri, cells) => {
        const x = grp[ri];
        mk('div', 'font-weight:700;color:#281F44;font-size:10px;word-break:break-word;line-height:1.38;', x.name, cells[0]);
        if (x.evals.length > 0) {
          mk('span', 'font-size:9.8px;font-weight:700;color:#1E6E54;line-height:1.35;', T(`เข้าแล้ว ${x.evals.length} ครั้ง`, `Done (${x.evals.length})`), cells[1]);
        } else if (x.assigned.length > 0) {
          mk('span', 'font-size:9.8px;font-weight:700;color:#A63D62;line-height:1.35;', T('ยังไม่เข้า', 'Pending'), cells[1]);
        } else {
          mk('span', 'color:#94A3B8;font-weight:600;', '—', cells[1]);
        }
        renderLines(
          cells[2],
          x.assigned.map((a) => `${dayShort(a.day)} · ${T('คาบ ', 'P')}${a.period} · ${a.cls} · ${a.foreign}`)
        );
        renderLines(
          cells[3],
          x.evals.map((e) => `${shortDate(e.date)} · ${e.period ? T('คาบ ', 'P') + e.period : T('คาบ -', 'P -')} · ${e.cls} · ${e.foreign}`)
        );
      },
    });
  });
  if (!ordered.length) {
    p = newPage(T('การเข้าประเมินของครูไทย', 'Thai Co-Teacher Participation'));
    const emptyBox = mk(
      'div',
      'border:1px dashed #DDD0FA;background:#FAF8FF;border-radius:14px;padding:24px;text-align:center;font-size:12px;font-weight:600;color:#6B6385;line-height:1.5;',
      T('ยังไม่มีข้อมูลการประเมินหรือครูไทยที่มีเครื่องหมาย *', 'No evaluations or co-teachers (*) found yet'),
      p
    );
    void emptyBox;
  }

  // ==================== OPTIONAL ACADEMIC CHECKLIST SUMMARY PAGE ====================
  if (o.includeChecklist && rs.length > 0) {
    const chkMap = o.checklists || {};
    const findChk = (r: TeacherReport): AcademicChecklistData | null => {
      if (chkMap[r.key]) return chkMap[r.key];
      const hitKey = Object.keys(chkMap).find((k) => sameTeacher(k, r.key));
      return hitKey ? chkMap[hitKey] : null;
    };
    const totalSlots = rs.length * ACADEMIC_DELIVERABLES.length;
    let doneSlots = 0;
    let revSlots = 0;
    let pendingSlots = 0;
    let completeTeachers = 0;
    rs.forEach((r) => {
      const c = findChk(r);
      let dCount = 0;
      ACADEMIC_DELIVERABLES.forEach((item) => {
        const st: AcademicChecklistStatus = c ? c[item.key] : 'pending';
        if (st === 'submitted' || st === 'approved') {
          doneSlots++;
          dCount++;
        } else if (st === 'revision') revSlots++;
        else pendingSlots++;
      });
      if (dCount === ACADEMIC_DELIVERABLES.length) completeTeachers++;
    });
    const overallPct = totalSlots > 0 ? Math.round((doneSlots / totalSlots) * 100) : 0;

    chunk(rs, 16).forEach((grp, gi) => {
      p = newPage(
        T('เช็กลิสต์เอกสารวิชาการ (Academic Checklist)', 'Academic Checklist') + (gi > 0 ? ` (${gi + 1})` : ''),
        T('สถานะการส่งเอกสารวิชาการประจำภาคเรียน', 'Semester academic deliverable submission status')
      );
      if (gi === 0) {
        const tl = mk('div', 'display:flex;gap:10px;margin-bottom:14px;', undefined, p);
        tile(tl, T('ความคืบหน้าภาพรวม', 'Overall Progress'), `${overallPct}%`, 'lavender', `${doneSlots}/${totalSlots}`);
        tile(tl, T('ส่งครบทุกข้อ', 'Complete'), `${completeTeachers} / ${rs.length}`, 'mint');
        tile(tl, T('รอแก้ไข', 'Needs Revision'), String(revSlots), 'amber');
        tile(tl, T('ยังไม่ส่ง', 'Pending'), String(pendingSlots), 'slate');
      }
      makeSectionCard(p, {
        title: T('สรุปการส่งเอกสารวิชาการรายบุคคล', 'Academic Deliverables by Teacher'),
        subtitle: T('ครบ 6 รายการต่อภาคเรียน', '6 deliverables per semester'),
        headBg: '#F2ECFE',
        headColor: '#4C3B80',
        borderColor: '#E5DBFA',
        mb: 0,
        minRowHeight: 34,
        cols: [
          { label: T('ครูต่างชาติ', 'Foreign Teacher'), width: '24%', align: 'left' },
          ...ACADEMIC_DELIVERABLES.map((d) => ({ label: th ? d.th : d.en, width: '11%', align: 'center' as const })),
          { label: T('สรุป', 'Done'), width: '10%', align: 'center' },
        ],
        rowCount: grp.length,
        renderRow: (ri, cells) => {
          const r = grp[ri];
          const c = findChk(r);
          mk('div', 'font-weight:700;color:#281F44;font-size:10px;word-break:break-word;line-height:1.38;', r.name, cells[0]);
          let done = 0;
          ACADEMIC_DELIVERABLES.forEach((d, di) => {
            const st: AcademicChecklistStatus = c ? c[d.key] : 'pending';
            if (st === 'submitted' || st === 'approved') done++;
            const meta = academicStatusMeta(st, th);
            mk('span', `font-size:9.5px;font-weight:700;color:${meta.text};line-height:1.35;`, meta.label, cells[1 + di]);
          });
          const allDone = done === ACADEMIC_DELIVERABLES.length;
          mk(
            'span',
            `font-size:10px;font-weight:700;color:${allDone ? '#1E6E54' : '#5638A8'};font-variant-numeric:tabular-nums;line-height:1.35;`,
            `${done}/${ACADEMIC_DELIVERABLES.length}`,
            cells[cells.length - 1]
          );
        },
      });
    });
  }

  // Stamp page numbers on every page footer
  const totalPages = pages.length;
  footerRightEls.forEach((el, idx) => {
    el.textContent = `WorkLoop · ${o.semesterLabel} · ${o.issued} · ${T('หน้า ', 'Page ')}${idx + 1}/${totalPages}`;
  });
  return pages;
}

const escDoc = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

function buildTeacherReportsDocHtml(o: {
  list: TeacherReport[];
  lang: string;
  semesterLabel: string;
  issued: string;
  includeComments: boolean;
  includeChecklist: boolean;
  getChecklist: (r: TeacherReport) => AcademicChecklistData | null;
}): string {
  const th = o.lang === 'th';
  const T = (a: string, b: string) => (th ? a : b);
  const legend = SCALE.map((s) => `${s.value}=${th ? s.th : s.en}`).join(' · ');

  const scoreBg = (avg: number | null) =>
    avg === null ? '#F1F5F9' : avg >= 4.5 ? '#E6F8F1' : avg >= 3.5 ? '#E8F4FE' : avg >= 2.5 ? '#FEF7DF' : '#FCEEF3';
  const scoreCol = (avg: number | null) =>
    avg === null ? '#64748B' : avg >= 4.5 ? '#1E6E54' : avg >= 3.5 ? '#255E9E' : avg >= 2.5 ? '#9A6312' : '#A63D62';

  const pagesHtml = o.list
    .map((r, idx) => {
      const tLow = r.teacher.n > 0 && r.teacher.n < LOW_TEACHER_N;
      const sLow = r.student.n > 0 && r.student.n < LOW_STUDENT_N;
      const star = (low: boolean) => (low ? ' *' : '');

      const renderCriteriaTable = (title: string, stats: SourceStats, low: boolean, headBg: string, headCol: string, borderCol: string) => {
        const rows = !stats.n
          ? `<tr><td colspan="3" style="padding:8px 10px; color:#94A3B8; text-align:center; border:1px solid ${borderCol};">${T('ยังไม่มีข้อมูล', 'No data yet')}</td></tr>`
          : stats.criteria
              .map(
                (c, ci) => `<tr style="background:${ci % 2 === 1 ? '#FCFAFF' : '#FFFFFF'};">
                  <td style="padding:5px 8px; border:1px solid ${borderCol}; vertical-align:middle; color:#2D2545;">${escDoc(critName(c.name, th))}</td>
                  <td style="width:14%; padding:5px 6px; border:1px solid ${borderCol}; text-align:center; vertical-align:middle; font-weight:bold; color:${scoreCol(c.avg)}; background:${scoreBg(c.avg)};">${escDoc(fmt(c.avg) + star(low))}</td>
                  <td style="width:20%; padding:5px 6px; border:1px solid ${borderCol}; text-align:center; vertical-align:middle; color:#5B527A;">${escDoc(ratingLabel(c.avg, o.lang))}</td>
                </tr>`
              )
              .join('');
        return `
          <table class="sec" style="border-color:${borderCol};">
            <thead>
              <tr><th colspan="3" style="background:${headBg}; color:${headCol}; border:1px solid ${borderCol}; text-align:left; padding:6px 10px;">${escDoc(title + star(low))}</th></tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>`;
      };

      const checklistHtml = o.includeChecklist
        ? (() => {
            const chk = o.getChecklist(r);
            const done = ACADEMIC_DELIVERABLES.filter((d) => {
              const st = chk ? chk[d.key] : 'pending';
              return st === 'submitted' || st === 'approved';
            }).length;
            const pct = Math.round((done / ACADEMIC_DELIVERABLES.length) * 100);
            const row1 = ACADEMIC_DELIVERABLES.slice(0, 3);
            const row2 = ACADEMIC_DELIVERABLES.slice(3, 6);
            const renderRow = (items: typeof ACADEMIC_DELIVERABLES) =>
              `<tr>${items
                .map((d) => {
                  const st: AcademicChecklistStatus = chk ? chk[d.key] : 'pending';
                  const m = academicStatusMeta(st, th);
                  return `<td style="width:33.33%; padding:6px 8px; border:1px solid #E5DBFA; background:${m.bg}; vertical-align:middle;">
                    <div style="font-size:10pt; font-weight:bold; color:#281F44;">${escDoc(th ? d.th : d.en)}</div>
                    <div style="font-size:9.5pt; font-weight:bold; color:${m.text}; margin-top:2px;">${escDoc(m.label)}</div>
                  </td>`;
                })
                .join('')}</tr>`;
            const noteRow = chk?.notes?.trim()
              ? `<tr><td colspan="3" style="padding:5px 8px; border:1px solid #E5DBFA; background:#FAF8FF; font-size:9.5pt; color:#524A6E;"><strong>${T('หมายเหตุ:', 'Note:')}</strong> ${escDoc(chk.notes.trim())}</td></tr>`
              : '';
            return `
              <table class="sec" style="border-color:#E5DBFA;">
                <thead>
                  <tr>
                    <th colspan="2" style="background:#F3EEFF; color:#5638A8; border:1px solid #E5DBFA; text-align:left; padding:6px 10px;">${T('เช็กลิสต์เอกสารวิชาการ (Academic Checklist)', 'Academic Checklist')}</th>
                    <th style="background:#F3EEFF; color:#4C3B80; border:1px solid #E5DBFA; text-align:right; padding:6px 10px;">${escDoc(`${done}/${ACADEMIC_DELIVERABLES.length} (${pct}%)`)}</th>
                  </tr>
                </thead>
                <tbody>${renderRow(row1)}${renderRow(row2)}${noteRow}</tbody>
              </table>`;
          })()
        : '';

      const commentsHtml =
        o.includeComments && (r.teacher.comments.length || r.student.comments.length)
          ? (() => {
              const colHtml = (items: CommentItem[]) =>
                !items.length
                  ? `<div style="color:#94A3B8;">${T('ไม่มีความเห็น', 'No comments')}</div>`
                  : items
                      .slice(0, 3)
                      .map(
                        (it) =>
                          `<div style="margin-bottom:5px; padding-bottom:4px; border-bottom:1px solid #ECE7F8;">${it.date ? `<div style="font-size:9pt; font-weight:bold; color:#7C5CCF;">${escDoc(it.date)}</div>` : ''}<div>${escDoc(it.text)}</div></div>`
                      )
                      .join('');
              return `
                <table class="sec" style="border-color:#E5DBFA;">
                  <thead>
                    <tr>
                      <th style="width:50%; background:#EDE6FE; color:#5638A8; border:1px solid #E5DBFA; text-align:left; padding:6px 10px;">${T('ความเห็นผู้ประเมิน (ล่าสุด)', 'Evaluator comments (latest)')}</th>
                      <th style="width:50%; background:#E2F1FE; color:#255E9E; border:1px solid #D3E7FA; text-align:left; padding:6px 10px;">${T('ความเห็นจากผู้เรียน (ล่าสุด)', 'Student comments (latest)')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style="vertical-align:top; padding:7px 9px; border:1px solid #E5DBFA; background:#FAF8FF;">${colHtml(r.teacher.comments)}</td>
                      <td style="vertical-align:top; padding:7px 9px; border:1px solid #D3E7FA; background:#F6FAFF;">${colHtml(r.student.comments)}</td>
                    </tr>
                  </tbody>
                </table>`;
            })()
          : '';

      const classesStr = r.schedule?.classes?.length ? sortAndFormatClasses(r.schedule.classes, th).join(', ') : '-';
      const subjectsStr = r.schedule?.subjects?.length ? r.schedule.subjects.join(', ') : '-';

      return `
        ${idx > 0 ? '<br clear="all" style="page-break-before:always;" />' : ''}
        <table style="width:100%; border-collapse:collapse; background:#F4F0FF; border:1px solid #E7DFFA; margin-bottom:10px;">
          <tr>
            <td style="padding:10px 14px; vertical-align:middle;">
              <div style="font-size:10.5pt; font-weight:bold; color:#7C5CCF;">${T('รายงานผลการปฏิบัติงานครูต่างชาติ', 'Foreign Teacher Performance Report')}</div>
              <div style="font-size:17pt; font-weight:bold; color:#281F44; margin-top:2px;">${escDoc(r.name)}</div>
              <div style="font-size:10pt; color:#5B527A; margin-top:2px;">${escDoc(o.semesterLabel)} · ${T('ออกรายงาน ', 'Issued ')}${escDoc(o.issued)}</div>
            </td>
            <td style="width:20%; text-align:center; padding:8px; background:#E8F4FE; border-left:1px solid #D8EBFC; vertical-align:middle;">
              <div style="font-size:9.5pt; font-weight:bold; color:#255E9E;">${T('นิเทศการสอน', 'Observation')}</div>
              <div style="font-size:15pt; font-weight:bold; color:#281F44;">${r.teacher.n ? escDoc(fmt(r.teacher.overall) + star(tLow)) : '-'}</div>
              <div style="font-size:9pt; color:#5B527A;">${r.teacher.n ? `${r.teacher.n} ${T('ครั้ง', 'obs.')}` : T('ไม่มีข้อมูล', 'No data')}</div>
            </td>
            <td style="width:20%; text-align:center; padding:8px; background:#E6F8F1; border-left:1px solid #D1F3E6; vertical-align:middle;">
              <div style="font-size:9.5pt; font-weight:bold; color:#1E6E54;">${T('ผลจากผู้เรียน', 'Students')}</div>
              <div style="font-size:15pt; font-weight:bold; color:#281F44;">${r.student.n ? escDoc(fmt(r.student.overall) + star(sLow)) : '-'}</div>
              <div style="font-size:9pt; color:#5B527A;">${r.student.n ? `${r.student.n} ${T('คน', 'resp.')}` : T('ไม่มีข้อมูล', 'No data')}</div>
            </td>
          </tr>
        </table>
        <table style="width:100%; border-collapse:collapse; background:#F8F6FF; border:1px solid #EAE2FA; margin-bottom:10px; font-size:10.5pt;">
          <tr>
            <td style="width:28%; padding:7px 10px; border-right:1px solid #E4DBFA; vertical-align:middle;">
              <div style="font-size:9.5pt; font-weight:bold; color:#7C5CCF;">${T('ภาระงานสอน', 'Teaching Load')}</div>
              <div style="font-weight:bold; color:#281F44;">${r.schedule ? `${r.schedule.periods} ${T('คาบ/สัปดาห์', 'periods/wk')} (${r.schedule.classes.length} ${T('ห้อง', 'classes')})` : '-'}</div>
            </td>
            <td style="padding:7px 10px; vertical-align:middle; color:#334155;">
              <div><strong>${T('วิชา:', 'Subjects:')}</strong> ${escDoc(subjectsStr)}</div>
              <div><strong>${T('ชั้นเรียน:', 'Classes:')}</strong> ${escDoc(classesStr)}</div>
            </td>
          </tr>
        </table>
        ${renderCriteriaTable(T('ผลการสังเกตการสอน (รายด้าน)', 'Teaching observation by criterion'), r.teacher, tLow, '#E8F4FE', '#255E9E', '#DCECF9')}
        ${renderCriteriaTable(T('ผลจากผู้เรียน (รายด้าน)', 'Student feedback by criterion'), r.student, sLow, '#E6F8F1', '#1E6E54', '#D3EFE4')}
        ${checklistHtml}
        ${commentsHtml}
        <div style="margin-top:8px; padding-top:6px; border-top:1px solid #EAE4F6; font-size:8.5pt; color:#6B6385;">
          ${T('สเกลคะแนน: ', 'Scale: ')}${escDoc(legend)} · WorkLoop · ${escDoc(o.semesterLabel)} · ${escDoc(o.issued)}
        </div>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>${escDoc(T('รายงานผลการปฏิบัติงานครูต่างชาติ', 'Foreign Teacher Performance Report'))}</title>
<style>
  @page { size: A4 portrait; margin: 1.3cm; }
  body { font-family: "Sarabun", "TH Sarabun New", "Noto Sans Thai", Arial, sans-serif; font-size: 11pt; color: #2D2545; line-height: 1.45; }
  table.sec { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 10.5pt; }
</style>
</head>
<body>${pagesHtml}</body>
</html>`;
}

function buildDetailedDocHtml(o: {
  lang: string;
  semesterLabel: string;
  issued: string;
  reports: TeacherReport[];
  parts: ThaiPart[];
  trend: TrendData;
  includeChecklist?: boolean;
  checklists?: Record<string, AcademicChecklistData>;
}): string {
  const th = o.lang === 'th';
  const T = (a: string, b: string) => (th ? a : b);
  const rs = o.reports;
  const none = rs.filter((r) => r.teacher.n === 0).length;
  const lowN = rs.filter((r) => r.teacher.n > 0 && r.teacher.n < LOW_TEACHER_N).length;

  const banner = (title: string) => `
    <table style="width:100%; border-collapse:collapse; background:#F4F0FF; border:1px solid #E7DFFA; margin-bottom:10px;">
      <tr>
        <td style="padding:10px 14px; vertical-align:middle;">
          <div style="font-size:10pt; font-weight:bold; color:#7C5CCF;">${T('รายงานภาพรวมแบบละเอียด', 'Detailed Overview Report')}</div>
          <div style="font-size:16pt; font-weight:bold; color:#281F44;">${escDoc(title)}</div>
        </td>
        <td style="text-align:right; padding:10px 14px; vertical-align:middle; font-size:10pt; color:#5B527A;">
          <div style="font-weight:bold; color:#4C3B80;">${escDoc(o.semesterLabel)}</div>
          <div>${T('วันที่ออกรายงาน ', 'Issued ')}${escDoc(o.issued)}</div>
        </td>
      </tr>
    </table>`;

  const avgRows = rs
    .map(
      (r, i) => `<tr style="background:${i % 2 === 1 ? '#FCFAFF' : '#FFFFFF'};">
        <td style="padding:6px 8px; border:1px solid #E5DBFA; font-weight:bold; vertical-align:middle;">${escDoc(r.name)}</td>
        <td style="padding:6px 8px; border:1px solid #E5DBFA; text-align:center; vertical-align:middle;">${r.teacher.n && r.teacher.overall !== null ? escDoc(`${fmt(r.teacher.overall)}${r.teacher.n < LOW_TEACHER_N ? ' *' : ''} (n=${r.teacher.n})`) : '—'}</td>
        <td style="padding:6px 8px; border:1px solid #E5DBFA; text-align:center; vertical-align:middle;">${r.student.n && r.student.overall !== null ? escDoc(`${fmt(r.student.overall)}${r.student.n < LOW_STUDENT_N ? ' *' : ''} (n=${r.student.n})`) : '—'}</td>
        <td style="padding:6px 8px; border:1px solid #E5DBFA; text-align:center; vertical-align:middle;">${r.schedule ? r.schedule.periods : '—'}</td>
      </tr>`
    )
    .join('');

  const trendHtml =
    o.trend && o.trend.sems.length >= 2
      ? (() => {
          const { sems, rows } = o.trend;
          const isTwo = sems.length === 2;
          const tW = isTwo ? 38 : 30;
          const sW = isTwo ? 22 : Math.floor(54 / sems.length);
          const cW = isTwo ? 18 : 100 - tW - sW * sems.length;
          return `
            <table class="sec">
              <thead>
                <tr><th colspan="${sems.length + 2}" style="background:#E8F4FE; color:#255E9E; border:1px solid #D6E8FA; text-align:left; padding:6px 10px;">${T('เปรียบเทียบข้ามภาคเรียน (O = สังเกตการสอน, S = ผู้เรียน)', 'Semester Comparison (O = Observation, S = Students)')}</th></tr>
                <tr style="background:#F4F9FE; color:#5B527A;">
                  <th style="width:${tW}%; padding:6px 8px; border:1px solid #D6E8FA; text-align:left;">${T('ครูต่างชาติ', 'Foreign Teacher')}</th>
                  ${sems.map((s) => `<th style="width:${sW}%; padding:6px 8px; border:1px solid #D6E8FA; text-align:center;">${escDoc((th ? 'ภาค ' : 'Term ') + s.term + '/' + s.year)}</th>`).join('')}
                  <th style="width:${cW}%; padding:6px 8px; border:1px solid #D6E8FA; text-align:center;">${T('เปลี่ยนแปลง', 'Change (obs.)')}</th>
                </tr>
              </thead>
              <tbody>
                ${rows
                  .map((r, i) => {
                    const obs = sems.map((s) => r.vals[s.id]).map((v) => (v && v.t !== null ? v.t : null));
                    const have = obs.filter((x) => x !== null) as number[];
                    const d = have.length >= 2 ? have[have.length - 1] - have[0] : null;
                    const deltaTxt = d === null ? '—' : Math.abs(d) < 0.05 ? '= 0.00' : d > 0 ? `+${d.toFixed(2)}` : d.toFixed(2);
                    return `<tr style="background:${i % 2 === 1 ? '#FCFAFF' : '#FFFFFF'};">
                      <td style="padding:6px 8px; border:1px solid #D6E8FA; font-weight:bold; vertical-align:middle;">${escDoc(r.name)}</td>
                      ${sems
                        .map((s) => {
                          const v = r.vals[s.id];
                          if (!v) return `<td style="padding:6px 8px; border:1px solid #D6E8FA; text-align:center; vertical-align:middle;">—</td>`;
                          const ot = v.tn && v.t !== null ? `${fmt(v.t)}${v.tn < LOW_TEACHER_N ? '*' : ''} (n=${v.tn})` : '—';
                          const st = v.sn && v.s !== null ? `${fmt(v.s)}${v.sn < LOW_STUDENT_N ? '*' : ''} (n=${v.sn})` : '—';
                          return `<td style="padding:6px 8px; border:1px solid #D6E8FA; text-align:center; vertical-align:middle;">O ${escDoc(ot)}<br/>S ${escDoc(st)}</td>`;
                        })
                        .join('')}
                      <td style="padding:6px 8px; border:1px solid #D6E8FA; text-align:center; font-weight:bold; vertical-align:middle;">${escDoc(deltaTxt)}</td>
                    </tr>`;
                  })
                  .join('')}
              </tbody>
            </table>`;
        })()
      : '';

  const partOrdered = [...o.parts].sort((a, b) => (a.evals.length === 0 ? 0 : 1) - (b.evals.length === 0 ? 0 : 1) || a.name.localeCompare(b.name, 'th'));
  const partHtml = `
    <br clear="all" style="page-break-before:always;" />
    ${banner(T('การเข้าประเมินของครูไทย', 'Thai Co-Teacher Participation'))}
    <table class="sec">
      <thead>
        <tr style="background:#F2ECFE; color:#4C3B80;">
          <th style="width:20%; padding:6px 8px; border:1px solid #E5DBFA; text-align:left;">${T('ครูไทย', 'Thai Teacher')}</th>
          <th style="width:14%; padding:6px 8px; border:1px solid #E5DBFA; text-align:center;">${T('สถานะ', 'Status')}</th>
          <th style="width:33%; padding:6px 8px; border:1px solid #E5DBFA; text-align:left;">${T('ต้องเข้าประเมิน', 'Assigned Slots')}</th>
          <th style="width:33%; padding:6px 8px; border:1px solid #E5DBFA; text-align:left;">${T('เข้าประเมินแล้ว', 'Evaluated')}</th>
        </tr>
      </thead>
      <tbody>
        ${
          partOrdered.length === 0
            ? `<tr><td colspan="4" style="padding:12px; border:1px solid #E5DBFA; text-align:center; color:#94A3B8;">${T('ยังไม่มีข้อมูล', 'No data yet')}</td></tr>`
            : partOrdered
                .map(
                  (x, i) => `<tr style="background:${i % 2 === 1 ? '#FCFAFF' : '#FFFFFF'};">
                    <td style="padding:6px 8px; border:1px solid #E5DBFA; font-weight:bold; vertical-align:middle;">${escDoc(x.name)}</td>
                    <td style="padding:6px 8px; border:1px solid #E5DBFA; text-align:center; vertical-align:middle;">${escDoc(x.evals.length > 0 ? T(`เข้าแล้ว ${x.evals.length} ครั้ง`, `Done ${x.evals.length}`) : x.assigned.length ? T('ยังไม่เข้า', 'Pending') : '—')}</td>
                    <td style="padding:6px 8px; border:1px solid #E5DBFA; vertical-align:middle;">${x.assigned.length ? x.assigned.map((a) => escDoc(`${dayShort(a.day)} · ${T('คาบ ', 'P')}${a.period} · ${a.cls} · ${a.foreign}`)).join('<br/>') : '—'}</td>
                    <td style="padding:6px 8px; border:1px solid #E5DBFA; vertical-align:middle;">${x.evals.length ? x.evals.map((e) => escDoc(`${shortDate(e.date)} · ${e.period ? T('คาบ ', 'P') + e.period : T('คาบ -', 'P -')} · ${e.cls} · ${e.foreign}`)).join('<br/>') : '—'}</td>
                  </tr>`
                )
                .join('')
        }
      </tbody>
    </table>`;

  const checklistSectionHtml =
    o.includeChecklist && rs.length > 0
      ? (() => {
          const chkMap = o.checklists || {};
          const findChk = (r: TeacherReport): AcademicChecklistData | null => {
            if (chkMap[r.key]) return chkMap[r.key];
            const hitKey = Object.keys(chkMap).find((k) => sameTeacher(k, r.key));
            return hitKey ? chkMap[hitKey] : null;
          };
          return `
            <br clear="all" style="page-break-before:always;" />
            ${banner(T('เช็กลิสต์เอกสารวิชาการ (Academic Checklist)', 'Academic Checklist'))}
            <table class="sec">
              <thead>
                <tr style="background:#F2ECFE; color:#4C3B80;">
                  <th style="padding:6px 8px; border:1px solid #E5DBFA; text-align:left;">${T('ครูต่างชาติ', 'Foreign Teacher')}</th>
                  ${ACADEMIC_DELIVERABLES.map((d) => `<th style="padding:6px 5px; border:1px solid #E5DBFA; text-align:center;">${escDoc(th ? d.th : d.en)}</th>`).join('')}
                  <th style="padding:6px 6px; border:1px solid #E5DBFA; text-align:center;">${T('สรุป', 'Done')}</th>
                </tr>
              </thead>
              <tbody>
                ${rs
                  .map((r, i) => {
                    const c = findChk(r);
                    let done = 0;
                    const cols = ACADEMIC_DELIVERABLES.map((d) => {
                      const st: AcademicChecklistStatus = c ? c[d.key] : 'pending';
                      if (st === 'submitted' || st === 'approved') done++;
                      const m = academicStatusMeta(st, th);
                      return `<td style="padding:5px 4px; border:1px solid #E5DBFA; text-align:center; vertical-align:middle; background:${m.bg}; color:${m.text}; font-weight:bold; font-size:9.5pt;">${escDoc(m.label)}</td>`;
                    }).join('');
                    return `<tr style="background:${i % 2 === 1 ? '#FCFAFF' : '#FFFFFF'};">
                      <td style="padding:6px 8px; border:1px solid #E5DBFA; font-weight:bold; vertical-align:middle;">${escDoc(r.name)}</td>
                      ${cols}
                      <td style="padding:6px 6px; border:1px solid #E5DBFA; text-align:center; font-weight:bold; vertical-align:middle;">${done}/${ACADEMIC_DELIVERABLES.length}</td>
                    </tr>`;
                  })
                  .join('')}
              </tbody>
            </table>`;
        })()
      : '';

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>${escDoc(T('รายงานภาพรวมแบบละเอียด', 'Detailed Overview Report'))}</title>
<style>
  @page { size: A4 portrait; margin: 1.3cm; }
  body { font-family: "Sarabun", "TH Sarabun New", "Noto Sans Thai", Arial, sans-serif; font-size: 11pt; color: #2D2545; line-height: 1.45; }
  table.sec { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 10pt; }
</style>
</head>
<body>
  ${banner(T('ภาพรวมผลการประเมิน', 'Evaluation Overview'))}
  <table style="width:100%; border-collapse:separate; border-spacing:6px; margin-bottom:10px;">
    <tr>
      <td style="width:25%; background:#F4F0FF; border:1px solid #E3D9FA; padding:8px 10px;"><div style="font-size:9.5pt; color:#6B46C1; font-weight:bold;">${T('ครูต่างชาติ', 'Foreign Teachers')}</div><div style="font-size:16pt; font-weight:bold; color:#281F44;">${rs.length}</div></td>
      <td style="width:25%; background:#E6F8F1; border:1px solid #CBEFE1; padding:8px 10px;"><div style="font-size:9.5pt; color:#1E6E54; font-weight:bold;">${T('ข้อมูลเพียงพอ', 'Enough Data')}</div><div style="font-size:16pt; font-weight:bold; color:#154F3C;">${rs.length - none - lowN}</div></td>
      <td style="width:25%; background:#FEF8E2; border:1px solid #F6E3A6; padding:8px 10px;"><div style="font-size:9.5pt; color:#9A6312; font-weight:bold;">${T('ข้อมูลยังน้อย', 'Limited Data')}</div><div style="font-size:16pt; font-weight:bold; color:#6B4208;">${lowN}</div></td>
      <td style="width:25%; background:#FCEEF3; border:1px solid #F5D2DF; padding:8px 10px;"><div style="font-size:9.5pt; color:#A63D62; font-weight:bold;">${T('ยังไม่เคยถูกสังเกต', 'Never Observed')}</div><div style="font-size:16pt; font-weight:bold; color:#7D2847;">${none}</div></td>
    </tr>
  </table>
  <table class="sec">
    <thead>
      <tr><th colspan="4" style="background:#F2ECFE; color:#4C3B80; border:1px solid #E5DBFA; text-align:left; padding:6px 10px;">${T('คะแนนเฉลี่ยรายครู (เต็ม 5)', 'Average Score per Teacher (Out of 5)')}</th></tr>
      <tr style="background:#FAF8FF; color:#5B527A;">
        <th style="width:38%; padding:6px 8px; border:1px solid #E5DBFA; text-align:left;">${T('ครูต่างชาติ', 'Foreign Teacher')}</th>
        <th style="width:22%; padding:6px 8px; border:1px solid #E5DBFA; text-align:center;">${T('สังเกตการสอน', 'Observation')}</th>
        <th style="width:22%; padding:6px 8px; border:1px solid #E5DBFA; text-align:center;">${T('ผลจากผู้เรียน', 'Students')}</th>
        <th style="width:18%; padding:6px 8px; border:1px solid #E5DBFA; text-align:center;">${T('คาบ/สัปดาห์', 'Periods/wk')}</th>
      </tr>
    </thead>
    <tbody>${avgRows}</tbody>
  </table>
  ${trendHtml}
  ${partHtml}
  ${checklistSectionHtml}
</body>
</html>`;
}

function buildDetailedCsv(o: {
  lang: string;
  semesterLabel: string;
  issued: string;
  reports: TeacherReport[];
  parts: ThaiPart[];
  trend: TrendData;
  includeChecklist?: boolean;
  checklists?: Record<string, AcademicChecklistData>;
}): { csv: string; preview: string[][] } {
  const th = o.lang === 'th';
  const T = (a: string, b: string) => (th ? a : b);
  const rows: string[][] = [];
  const add = (...c: (string | number)[]) => rows.push(c.map((x) => String(x ?? '')));
  const blank = () => rows.push([]);
  add('WorkLoop', o.semesterLabel, T('วันที่ออกรายงาน', 'Issued'), o.issued);
  blank();
  add(T('1) คะแนนรายครู', '1) Scores per teacher'));
  add(T('ครูต่างชาติ', 'Foreign teacher'), T('สังเกตการสอน (เฉลี่ย)', 'Observation avg'), T('สังเกตการสอน (ครั้ง)', 'Observation n'), T('ผู้เรียน (เฉลี่ย)', 'Students avg'), T('ผู้เรียน (คน)', 'Students n'), T('คาบ/สัปดาห์', 'Periods/wk'));
  o.reports.forEach((r) => add(r.name, r.teacher.overall === null ? '' : fmt(r.teacher.overall), r.teacher.n, r.student.overall === null ? '' : fmt(r.student.overall), r.student.n, r.schedule ? r.schedule.periods : ''));
  blank();
  add(T('2) คะแนนรายเกณฑ์', '2) Score by criterion'));
  (['teacher', 'student'] as const).forEach((src) => {
    const names: string[] = [];
    o.reports.forEach((r) => r[src].criteria.forEach((c) => !names.includes(c.name) && names.push(c.name)));
    if (!names.length) return;
    add(src === 'teacher' ? T('สังเกตการสอน', 'Observation') : T('ผู้เรียน', 'Students'), ...o.reports.map((r) => r.name));
    names.forEach((nm) => add(critName(nm, th), ...o.reports.map((r) => { const c = r[src].criteria.find((x) => x.name === nm); return c && c.avg !== null ? fmt(c.avg) : ''; })));
  });
  blank();
  if (o.trend && o.trend.sems.length >= 2) {
    const { sems, rows: tr } = o.trend;
    add(T('3) เปรียบเทียบข้ามภาคเรียน', '3) Semester comparison'));
    add(T('ครูต่างชาติ', 'Foreign teacher'), ...sems.flatMap((s) => { const l = (th ? 'ภาค ' : 'Term ') + s.term + '/' + s.year; return [l + ' ' + T('สังเกต', 'obs'), l + ' n', l + ' ' + T('ผู้เรียน', 'students'), l + ' n']; }));
    tr.forEach((r) => add(r.name, ...sems.flatMap((s) => { const v = r.vals[s.id]; return v ? [v.t === null ? '' : fmt(v.t), v.tn, v.s === null ? '' : fmt(v.s), v.sn] : ['', '', '', '']; })));
    blank();
  }
  add(T('4) ครูไทย: คาบที่ต้องเข้าประเมินและสถานะ', '4) Thai co-teachers: assigned slots and status'));
  add(T('ครูไทย', 'Thai teacher'), T('สถานะ', 'Status'), T('จำนวนครั้งที่ประเมิน', 'Evaluations'), T('ครูต่างชาติ', 'Foreign teacher'), T('วัน', 'Day'), T('คาบ', 'Period'), T('ชั้น', 'Class'), T('รหัสวิชา', 'Course code'));
  o.parts.forEach((x) => {
    const st = x.evals.length === 0 ? (x.assigned.length ? T('ยังไม่เข้าประเมิน', 'Not yet evaluated') : '-') : T('เข้าประเมินแล้ว', 'Evaluated');
    if (!x.assigned.length) add(x.name, st, x.evals.length, '', '', '', '', '');
    x.assigned.forEach((a) => add(x.name, st, x.evals.length, a.foreign, a.day, a.period, a.cls, a.code));
  });
  blank();
  add(T('5) บันทึกการประเมินของครูไทย', '5) Evaluation log by Thai teachers'));
  add(T('ครูไทย', 'Thai teacher'), T('วันที่', 'Date'), T('ครูต่างชาติ', 'Foreign teacher'), T('ชั้น', 'Class'), T('คาบ (ตามตารางสอน)', 'Period (from schedule)'));
  o.parts.forEach((x) => x.evals.forEach((e) => add(x.name, e.date, e.foreign, e.cls, e.period)));
  if (o.includeChecklist) {
    const chkMap = o.checklists || {};
    const findChk = (r: TeacherReport): AcademicChecklistData | null => {
      if (chkMap[r.key]) return chkMap[r.key];
      const hitKey = Object.keys(chkMap).find((k) => sameTeacher(k, r.key));
      return hitKey ? chkMap[hitKey] : null;
    };
    blank();
    add(T('6) เช็กลิสต์เอกสารวิชาการ (Academic Checklist)', '6) Academic Checklist'));
    add(
      T('ครูต่างชาติ', 'Foreign teacher'),
      ...ACADEMIC_DELIVERABLES.map((d) => (th ? d.th : d.en)),
      T('ส่งแล้ว', 'Completed'),
      T('หมายเหตุ', 'Notes')
    );
    o.reports.forEach((r) => {
      const c = findChk(r);
      let done = 0;
      const statuses = ACADEMIC_DELIVERABLES.map((d) => {
        const st: AcademicChecklistStatus = c ? c[d.key] : 'pending';
        if (st === 'submitted' || st === 'approved') done++;
        return academicStatusMeta(st, th).label;
      });
      add(r.name, ...statuses, `${done}/${ACADEMIC_DELIVERABLES.length}`, c?.notes || '');
    });
  }
  const esc = (c: string) => '"' + c.replace(/"/g, '""') + '"';
  return { csv: rows.map((r) => r.map(esc).join(',')).join('\r\n'), preview: rows.slice(0, 40) };
}

function NoData({ th, dark }: { th: boolean; dark: boolean }) {
  return (
    <span className={'inline-flex items-center rounded-full border border-dashed px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ' + (dark ? 'border-slate-700 text-slate-500' : 'border-slate-300 text-slate-400')}>
      {th ? 'ไม่มีข้อมูล' : 'No data'}
    </span>
  );
}

function ScoreChip({ avg, low, dark }: { avg: number; low: boolean; dark: boolean }) {
  const tone = avg >= 4.5
    ? (dark ? 'border-emerald-900/50 bg-emerald-950/30 text-emerald-300' : 'border-emerald-200 bg-emerald-50 text-emerald-700')
    : avg >= 3.5
      ? (dark ? 'border-sky-900/50 bg-sky-950/30 text-sky-300' : 'border-sky-200 bg-sky-50 text-sky-700')
      : avg >= 2.5
        ? (dark ? 'border-amber-900/50 bg-amber-950/30 text-amber-300' : 'border-amber-200 bg-amber-50 text-amber-800')
        : (dark ? 'border-rose-900/50 bg-rose-950/30 text-rose-300' : 'border-rose-200 bg-rose-50 text-rose-700');
  return (
    <span className={'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-black ' + tone}>
      {avg.toFixed(2)}{low ? ' *' : ''}
    </span>
  );
}

function CoverageCard({ reports, th, dark, card, sub, lang }: { reports: any[]; th: boolean; dark: boolean; card: string; sub: string; lang: string }) {
  const [sel, setSel] = useState<'ok' | 'low' | 'none' | null>(null);
  const none = reports.filter((r) => r.teacher.n === 0);
  const low = reports.filter((r) => r.teacher.n > 0 && r.teacher.n < LOW_TEACHER_N);
  const ok = reports.filter((r) => r.teacher.n >= LOW_TEACHER_N);
  const list = sel === 'ok' ? ok : sel === 'low' ? low : sel === 'none' ? none : [];
  const chip = (cls: string, on?: boolean) => 'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-black cursor-pointer transition-all ' + cls + (on ? ' ring-2 ring-purple-400' : ' opacity-80 hover:opacity-100');
  const toggle = (k: 'ok' | 'low' | 'none') => setSel(sel === k ? null : k);
  const cellOf = (avg: number | null, n: number, lowFlag: boolean) =>
    n && avg !== null ? (
      <span className="inline-flex flex-wrap items-center gap-1.5">
        <ScoreChip avg={avg} low={lowFlag} dark={dark} />
        <span className={'text-[11px] ' + sub}>{ratingLabel(avg, lang)} · n={n}</span>
      </span>
    ) : (
      <NoData th={th} dark={dark} />
    );
  return (
    <div className={'rounded-2xl sm:rounded-3xl border p-3.5 sm:p-5 flex flex-col min-w-0 ' + card}>
      <h3 className="text-sm font-black">{th ? 'ความครอบคลุมการประเมิน' : 'Evaluation coverage'}</h3>
      <p className={'text-[11px] font-semibold mt-0.5 ' + sub}>
        {th ? 'จำนวนครั้งที่ครูแต่ละคนถูกสังเกตการสอนในภาคเรียนนี้' : 'How many times each teacher was observed this semester'}
      </p>
      <div className="flex flex-wrap items-center gap-2 mt-2.5">
        <button type="button" aria-pressed={sel === 'ok'} onClick={() => toggle('ok')} className={chip(dark ? 'border-emerald-900/50 bg-emerald-950/30 text-emerald-300' : 'border-emerald-200 bg-emerald-50 text-emerald-700', sel === 'ok')}>{th ? 'ข้อมูลเพียงพอ ' : 'Enough data '}{ok.length}</button>
        <button type="button" aria-pressed={sel === 'low'} onClick={() => toggle('low')} className={chip(dark ? 'border-amber-900/50 bg-amber-950/30 text-amber-300' : 'border-amber-200 bg-amber-50 text-amber-800', sel === 'low')}>{th ? 'ข้อมูลยังน้อย ' : 'Limited data '}{low.length}</button>
        <button type="button" aria-pressed={sel === 'none'} onClick={() => toggle('none')} className={chip(dark ? 'border-rose-900/50 bg-rose-950/30 text-rose-300' : 'border-rose-200 bg-rose-50 text-rose-700', sel === 'none')}>{th ? 'ยังไม่เคยถูกสังเกตการสอน ' : 'Never observed '}{none.length}</button>
        {sel === null && <span className={'text-[11px] font-semibold ' + sub}>{th ? 'เลือกกลุ่มเพื่อดูรายชื่อ' : 'Pick a group to see names'}</span>}
      </div>
      {sel === null ? null : list.length === 0 ? (
        <p className={'text-xs font-semibold mt-3 ' + sub}>{th ? 'ไม่มีรายชื่อในกลุ่มนี้' : 'No one in this group'}</p>
      ) : (
        <div className="mt-3 space-y-1.5 max-h-72 overflow-y-auto pr-1">
          {list.map((r) => (
            <details key={r.key} className={'rounded-xl border px-3 py-2 ' + (dark ? 'border-slate-800' : 'border-slate-100')}>
              <summary className="flex items-center justify-between gap-2 cursor-pointer text-xs font-black list-none">
                <span className="min-w-0 truncate">{r.name}</span>
                <span className={r.teacher.n === 0 ? 'text-rose-600' : r.teacher.n < LOW_TEACHER_N ? 'text-amber-600' : 'text-emerald-600'}>
                  {r.teacher.n === 0 ? (th ? 'ยังไม่เคย' : 'Never') : (th ? 'สังเกต ' + r.teacher.n + ' ครั้ง' : 'Observed ' + r.teacher.n + 'x')}
                </span>
              </summary>
              <div className="mt-2 space-y-2 text-[11px] font-semibold">
                <div className="flex items-center justify-between gap-2">
                  <span className={'font-black ' + sub}>{th ? 'สังเกตการสอน' : 'Observation'}</span>
                  {cellOf(r.teacher.overall, r.teacher.n, r.teacher.n > 0 && r.teacher.n < LOW_TEACHER_N)}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className={'font-black ' + sub}>{th ? 'ผู้เรียน' : 'Students'}</span>
                  {cellOf(r.student.overall, r.student.n, r.student.n > 0 && r.student.n < LOW_STUDENT_N)}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className={'font-black ' + sub}>{th ? 'คาบ/สัปดาห์' : 'Periods/wk'}</span>
                  {r.schedule ? <span className={'inline-flex rounded-full px-2.5 py-0.5 text-xs font-black ' + (dark ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-700')}>{r.schedule.periods}</span> : <NoData th={th} dark={dark} />}
                </div>
              </div>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}

function ParticipationCard({ parts, th, dark, card, sub, busy, disabled, onPdf, onDoc, onCsv }: {
  parts: ThaiPart[]; th: boolean; dark: boolean; card: string; sub: string; busy: string | null; disabled: boolean; onPdf: () => void; onDoc: () => void; onCsv: () => void;
}) {
  const duty = parts.filter((p) => p.assigned.length > 0);
  const missing = duty.filter((p) => p.evals.length === 0);
  const [sel, setSel] = useState<'all' | 'done' | 'none' | null>(null);
  const ordered0 = [...parts].sort((a, b) => (a.evals.length === 0 ? 0 : 1) - (b.evals.length === 0 ? 0 : 1) || a.name.localeCompare(b.name, 'th'));
  const ordered = ordered0.filter((p) => (sel === 'done' ? p.evals.length > 0 : sel === 'none' ? p.assigned.length > 0 && p.evals.length === 0 : sel === 'all' ? p.assigned.length > 0 || p.evals.length > 0 : false));
  const chip = (cls: string, on?: boolean) => 'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-black cursor-pointer transition-all ' + cls + (on ? ' ring-2 ring-purple-400' : ' opacity-80 hover:opacity-100');
  const slotChip = dark ? 'border-slate-700 bg-slate-800 text-slate-200' : 'border-slate-200 bg-white text-slate-700';
  const btn = 'flex-1 sm:flex-none px-3 py-1.5 rounded-lg text-[11px] font-black flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50 cursor-pointer transition-colors ';
  return (
    <div className={'rounded-2xl sm:rounded-3xl border p-3.5 sm:p-5 flex flex-col min-w-0 ' + card}>
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5">
        <div className="min-w-0">
          <h3 className="text-sm font-black">{th ? 'การเข้าประเมินของครูไทย' : 'Thai co-teacher participation'}</h3>
          <p className={'text-[11px] font-semibold mt-0.5 ' + sub}>
            {th ? 'ครูไทยที่มี * ในตารางสอน (สอนร่วมครูต่างชาติ)' : 'Thai teachers marked * in the timetable (co-teaching)'}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 mt-2.5">
        <button type="button" aria-pressed={sel === 'all'} onClick={() => setSel(sel === 'all' ? null : 'all')} className={chip(dark ? 'border-indigo-900/50 bg-indigo-950/30 text-indigo-300' : 'border-indigo-200 bg-indigo-50 text-indigo-700', sel === 'all')}>{th ? 'ทั้งหมด ' : 'All '}{duty.length}</button>
        <button type="button" aria-pressed={sel === 'done'} onClick={() => setSel(sel === 'done' ? null : 'done')} className={chip(dark ? 'border-emerald-900/50 bg-emerald-950/30 text-emerald-300' : 'border-emerald-200 bg-emerald-50 text-emerald-700', sel === 'done')}>{th ? 'เข้าแล้ว ' : 'Done '}{duty.length - missing.length}</button>
        <button type="button" aria-pressed={sel === 'none'} onClick={() => setSel(sel === 'none' ? null : 'none')} className={chip(dark ? 'border-rose-900/50 bg-rose-950/30 text-rose-300' : 'border-rose-200 bg-rose-50 text-rose-700', sel === 'none')}>{th ? 'ยังไม่เข้า ' : 'Not yet '}{missing.length}</button>
        {sel === null && <span className={'text-[11px] font-semibold ' + sub}>{th ? 'เลือกกลุ่มเพื่อดูรายชื่อ' : 'Pick a group to see names'}</span>}
      </div>
      {sel === null ? null : ordered.length === 0 ? (
        <p className={'text-xs font-semibold mt-3 ' + sub}>{th ? 'ไม่มีรายชื่อในกลุ่มนี้' : 'No one in this group'}</p>
      ) : (
        <div className="mt-3 space-y-1.5 max-h-72 overflow-y-auto pr-1">
          {ordered.map((p, idx) => {
            const none = p.evals.length === 0;
            return (
              <details key={`${p.name}-${idx}`} className={'rounded-xl border px-3 py-2 ' + (dark ? 'border-slate-800' : 'border-slate-100')}>
                <summary className="flex items-center justify-between gap-2 cursor-pointer text-xs font-black list-none">
                  <span className="min-w-0 truncate">{p.name}</span>
                  <span className={none ? (p.assigned.length ? 'text-rose-600' : sub) : 'text-emerald-600'}>
                    {none ? (p.assigned.length ? (th ? 'ยังไม่เข้าประเมิน' : 'Not yet evaluated') : '-') : (th ? 'เข้าแล้ว ' + p.evals.length + ' ครั้ง' : 'Done ' + p.evals.length + ' time(s)')}
                  </span>
                </summary>
                <div className="mt-2 space-y-2 text-[11px] font-semibold">
                  <div>
                    <div className={'font-black mb-1 ' + sub}>{th ? 'ต้องเข้าประเมิน' : 'Assigned'}</div>
                    {p.assigned.length ? (
                      <div className="flex flex-wrap gap-1">
                        {p.assigned.map((a, i) => (
                          <span key={i} className={'px-1.5 py-0.5 rounded-md border ' + slotChip}>{dayShort(a.day)} · {(th ? 'คาบ ' : 'P') + a.period} · {a.cls} · {a.foreign}</span>
                        ))}
                      </div>
                    ) : (
                      <span className={sub}>-</span>
                    )}
                  </div>
                  <div>
                    <div className={'font-black mb-1 ' + sub}>{th ? 'เข้าประเมินแล้ว' : 'Evaluated'}</div>
                    {p.evals.length ? (
                      <div className="flex flex-wrap gap-1">
                        {p.evals.map((e, i) => (
                          <span key={i} className={'px-1.5 py-0.5 rounded-md border ' + slotChip}>{shortDate(e.date)} · {e.period ? (th ? 'คาบ ' : 'P') + e.period : th ? 'คาบ -' : 'P -'} · {e.cls} · {e.foreign}</span>
                        ))}
                      </div>
                    ) : (
                      <span className={sub}>-</span>
                    )}
                  </div>
                </div>
              </details>
            );
          })}
        </div>
      )}
      {sel !== null && (
        <p className={'flex items-start gap-1.5 text-[10.5px] font-semibold mt-3 ' + sub}>
          <Info className="w-3.5 h-3.5 shrink-0 mt-px" />
          {th ? 'คาบ "-" = ไม่พบคาบตรงกับตารางสอน' : 'Period "-" = no matching timetable slot'}
        </p>
      )}
      <div className="flex flex-row flex-wrap gap-2 mt-auto pt-3">
        <button type="button" disabled={disabled || !!busy} onClick={onPdf} className={btn + 'bg-violet-600 text-white hover:bg-violet-700'}>
          <Download className="w-3.5 h-3.5" />
          {busy === 'detail-pdf' ? (th ? 'กำลังสร้าง...' : 'Creating...') : th ? 'รายงานละเอียด (PDF)' : 'Detailed (PDF)'}
        </button>
        <button type="button" disabled={disabled || !!busy} onClick={onDoc} className={btn + (dark ? 'border border-sky-700/70 bg-sky-950/35 text-sky-300 hover:bg-sky-950/60' : 'border border-sky-300 bg-sky-50/70 text-sky-700 hover:bg-sky-100/80')}>
          <FileText className="w-3.5 h-3.5" />
          {busy === 'detail-doc' ? (th ? 'กำลังสร้าง...' : 'Creating...') : th ? 'รายงานละเอียด (Docs)' : 'Detailed (Docs)'}
        </button>
        <button type="button" disabled={disabled || !!busy} onClick={onCsv} className={btn + (dark ? 'border border-violet-700/60 text-violet-300 hover:bg-violet-950/40' : 'border border-violet-300 text-violet-700 hover:bg-violet-50')}>
          <Download className="w-3.5 h-3.5" />
          {busy === 'detail-csv' ? (th ? 'กำลังสร้าง...' : 'Creating...') : th ? 'ข้อมูล (Excel/CSV)' : 'Data (Excel/CSV)'}
        </button>
      </div>
    </div>
  );
}

export interface ReportFilters { from: string; to: string; level: string; teacher: string }
const isoLocal = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
function rangeFor(p: string, cFrom: string, cTo: string): { from: string; to: string } {
  const now = new Date();
  if (p === 'today') {
    const t = isoLocal(now);
    return { from: t, to: t };
  }
  if (p === 'week') {
    const d = new Date(now);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const a = isoLocal(d);
    d.setDate(d.getDate() + 6);
    return { from: a, to: isoLocal(d) };
  }
  if (p === 'month') return { from: isoLocal(new Date(now.getFullYear(), now.getMonth(), 1)), to: isoLocal(new Date(now.getFullYear(), now.getMonth() + 1, 0)) };
  if (p === 'custom') return { from: cFrom, to: cTo };
  return { from: '', to: '' };
}
/** Weekdays covered by a range shorter than a week (so "today" only expects the duties of today's weekday). */
function weekdaysIn(from: string, to: string): Set<string> | undefined {
  if (!from || !to) return undefined;
  const a = new Date(from + 'T00:00:00');
  const b = new Date(to + 'T00:00:00');
  if (isNaN(a.getTime()) || isNaN(b.getTime()) || b < a || (b.getTime() - a.getTime()) / 86400000 >= 6) return undefined;
  const s = new Set<string>();
  for (const d = new Date(a); d <= b; d.setDate(d.getDate() + 1)) s.add(DAY_KEYS[d.getDay()]);
  return s;
}
const gradeOf = (s: string): number | null => {
  const t = str(s);
  let m = t.match(/(\d{1,2})\s*\/\s*\d/);
  if (!m) m = t.match(/(?:ม\.?|M\.?)\s*(\d)/i);
  return m ? parseInt(m[1], 10) : null;
};
const levelOk = (g: number | null, lv: string) => {
  if (lv === 'all') return true;
  if (g === null) return false;
  if (lv === 'low') return g >= 1 && g <= 3;
  if (lv === 'high') return g >= 4 && g <= 6;
  return g === parseInt(lv, 10);
};
const filterCount = (v: Values) => (v && v.length ? v.length - 1 : 0);
function filterValues(values: Values, kind: 'teacher' | 'student' | 'schedule', f: ReportFilters, normalizeDate: (s: string) => string): Values {
  if (!values || values.length < 2) return values;
  const headers = (values[0] || []).map(str);
  let rows = values.slice(1);
  if (kind === 'schedule') {
    if (f.level !== 'all') {
      const ci = headers.findIndex((h) => /^(ชั้น|class)/i.test(h));
      if (ci !== -1) rows = rows.filter((r) => levelOk(gradeOf(str(r?.[ci])), f.level));
    }
    return [values[0], ...rows];
  }
  let dateCol = kind === 'teacher' ? headers.findIndex((h) => /วันที่ประเมิน/.test(h)) : -1;
  if (dateCol === -1) dateCol = headers.findIndex((h) => /วันที่|date|timestamp|ประทับเวลา/i.test(h));
  if (dateCol === -1) dateCol = 0;
  let classCol = headers.findIndex((h) => /ระดับชั้น|classroom|ชั้นเรียน|ห้องเรียน/i.test(h));
  if (classCol === -1) classCol = kind === 'teacher' ? 4 : 2;
  let fgn = headers.findIndex((h) => /ต่างชาติ|foreign/i.test(h));
  if (fgn === -1) fgn = kind === 'teacher' ? 2 : 4;
  rows = rows.filter((r) => {
    if (!r) return false;
    if (f.from || f.to) {
      const iso = safeDate(normalizeDate, str(r[dateCol]));
      if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
      if (f.from && iso < f.from) return false;
      if (f.to && iso > f.to) return false;
    }
    if (f.level !== 'all' && !levelOk(gradeOf(str(r[classCol])), f.level)) return false;
    if (f.teacher !== 'all' && !sameTeacher(nameKey(str(r[fgn])), f.teacher)) return false;
    return true;
  });
  return [values[0], ...rows];
}

export function buildParticipation(args: { teacherValues: Values; scheduleValues: Values; normalizeDate?: (s: string) => string; days?: Set<string>; foreign?: string }): ThaiPart[] {
  const days = args.days ? Array.from(args.days) : null;
  return buildParticipationRaw(args)
    .map((p) => ({
      ...p,
      assigned: p.assigned.filter((a) => (!days || days.some((d) => a.day.startsWith(d))) && (!args.foreign || sameTeacher(nameKey(a.foreign), args.foreign))),
    }))
    .filter((p) => p.assigned.length > 0 || p.evals.length > 0);
}

function FilterCard(p: {
  th: boolean; dark: boolean; card: string; sub: string;
  semOptions: { value: string; label: string }[]; semSel: string; onSem: (v: string) => void; semLoading: string;
  period: string; onPeriod: (v: 'all' | 'today' | 'week' | 'month' | 'custom') => void; cFrom: string; cTo: string; onFrom: (v: string) => void; onTo: (v: string) => void;
  level: string; onLevel: (v: string) => void; teacher: string; onTeacher: (v: string) => void; teachers: { key: string; name: string }[];
  nT: number; nS: number; shown: number; onReset: () => void; active: boolean; children?: React.ReactNode;
}) {
  const { th, dark } = p;
  const lab = 'text-[10px] font-black uppercase tracking-wider leading-none ' + p.sub;
  const field = 'h-9 w-full px-2.5 rounded-xl border text-xs font-bold outline-none cursor-pointer truncate ' + (dark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-purple-100 text-purple-900 focus:border-purple-400');
  const seg = (on: boolean) => 'flex-1 h-7 px-2 rounded-lg text-[11px] font-black transition-colors whitespace-nowrap ' + (on ? 'bg-purple-600 text-white shadow-sm' : dark ? 'text-slate-300 hover:bg-slate-700' : 'text-purple-700 hover:bg-white/70');
  const periods: { v: 'all' | 'today' | 'week' | 'month' | 'custom'; t: string }[] = [
    { v: 'all', t: th ? 'ตลอดช่วง' : 'All time' },
    { v: 'today', t: th ? 'รายวัน' : 'Day' },
    { v: 'week', t: th ? 'รายสัปดาห์' : 'Week' },
    { v: 'month', t: th ? 'รายเดือน' : 'Month' },
    { v: 'custom', t: th ? 'กำหนดเอง' : 'Custom' },
  ];
  const status =
    p.semLoading === 'loading'
      ? th ? 'กำลังโหลดข้อมูลภาคเรียนที่เลือก...' : 'Loading the selected semester...'
      : p.semLoading === 'error'
        ? th ? 'โหลดข้อมูลภาคเรียนที่เลือกไม่สำเร็จ' : 'Could not load the selected semester'
        : th
          ? 'สังเกตการสอน ' + p.nT + ' ครั้ง · ผู้เรียน ' + p.nS + ' คน · ครูต่างชาติ ' + p.shown + ' คน · * = ข้อมูลยังน้อย · ใช้ภายในโรงเรียนเท่านั้น'
          : p.nT + ' observations · ' + p.nS + ' student responses · ' + p.shown + ' teachers · * = limited data · internal use only';
  return (
    <div className={'mt-4 pt-4 border-t space-y-3 ' + (dark ? 'border-slate-800' : 'border-slate-100')} role="region" aria-label={th ? 'ตัวกรองและตัวเลือกรายงาน' : 'Report filters and options'}>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <label className="flex flex-col gap-1 min-w-0">
          <span className={lab}>{th ? 'ปีการศึกษา / ภาคเรียน' : 'Year / semester'}</span>
          <select className={field} value={p.semSel} onChange={(e) => p.onSem(e.target.value)}>
            {p.semOptions.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 min-w-0">
          <span className={lab}>{th ? 'ระดับชั้น' : 'Level'}</span>
          <select className={field} value={p.level} onChange={(e) => p.onLevel(e.target.value)}>
            <option value="all">{th ? 'ทุกระดับ' : 'All levels'}</option>
            <option value="low">{th ? 'ม.ต้น (ม.1–3)' : 'Lower (M.1–3)'}</option>
            <option value="high">{th ? 'ม.ปลาย (ม.4–6)' : 'Upper (M.4–6)'}</option>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={String(n)}>{(th ? 'ม.' : 'M.') + n}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 min-w-0">
          <span className={lab}>{th ? 'ครูต่างชาติ' : 'Foreign teacher'}</span>
          <select className={field} value={p.teacher} onChange={(e) => p.onTeacher(e.target.value)}>
            <option value="all">{th ? 'ทุกคน' : 'Everyone'}</option>
            {p.teachers.map((t) => (
              <option key={t.key} value={t.key}>{t.name}</option>
            ))}
          </select>
        </label>
        <div className="flex flex-col gap-1 min-w-0">
          <span className={lab}>{th ? 'ช่วงเวลา' : 'Time range'}</span>
          <div className={'flex w-full items-center p-1 rounded-xl gap-0.5 h-9 ' + (dark ? 'bg-slate-800' : 'bg-purple-50')} role="group">
            {periods.map((o) => (
              <button key={o.v} type="button" aria-pressed={p.period === o.v} onClick={() => p.onPeriod(o.v)} className={seg(p.period === o.v)}>{o.t}</button>
            ))}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
        {p.children}
        <button type="button" disabled={!p.active} onClick={p.onReset} className="h-9 px-3 rounded-xl text-[11px] font-black border border-purple-300 text-purple-700 hover:bg-purple-50 disabled:opacity-40 lg:justify-self-end lg:w-full cursor-pointer">
          {th ? 'ล้างตัวกรอง' : 'Reset filters'}
        </button>
      </div>
      {p.period === 'custom' && (
        <div className="flex flex-col gap-1 max-w-sm">
          <span className={lab}>{th ? 'กำหนดช่วงวันที่' : 'Custom dates'}</span>
          <div className="flex items-center gap-1.5">
            <MiniDatePicker dark={dark} lang={th ? 'th' : 'en'} className={field} value={p.cFrom} onChange={(v) => p.onFrom(v)} ariaLabel={th ? 'ตั้งแต่วันที่' : 'From'} />
            <span className={'text-xs font-bold ' + p.sub}>–</span>
            <MiniDatePicker dark={dark} lang={th ? 'th' : 'en'} className={field} value={p.cTo} onChange={(v) => p.onTo(v)} ariaLabel={th ? 'ถึงวันที่' : 'To'} />
          </div>
        </div>
      )}
      <p className={'flex items-center gap-1.5 text-[11px] font-semibold ' + p.sub}>
        <Info className="w-3.5 h-3.5 shrink-0" />
        {status}
      </p>
    </div>
  );
}

class ReportErrorBoundary extends React.Component<{ children: React.ReactNode; lang: string }, { error: string }> {
  declare props: Readonly<{ children: React.ReactNode; lang: string }>;
  state = { error: '' };
  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 text-red-700 p-4 text-xs font-semibold">
        {this.props.lang === 'th' ? 'หน้ารายงานเกิดข้อผิดพลาด: ' : 'The report page hit an error: '}
        {this.state.error}
      </div>
    );
  }
}

/** Translate the Thai comments shown in the report (first 3 per source) into English via the server. */
async function translateReportComments(list: TeacherReport[]): Promise<TeacherReport[]> {
  const texts: string[] = [];
  const seen = new Set<string>();
  const need = (c: CommentItem) => {
    const t = c.text.slice(0, 600);
    if (/[\u0E00-\u0E7F]/.test(t) && !seen.has(t)) {
      seen.add(t);
      texts.push(t);
    }
  };
  list.forEach((r) => {
    r.teacher.comments.slice(0, 3).forEach(need);
    r.student.comments.slice(0, 3).forEach(need);
  });
  if (texts.length === 0) return list;

  const headers = await getAuthHeaders();
  const map = new Map<string, string>();
  for (let i = 0; i < texts.length; i += 40) {
    const chunk = texts.slice(i, i + 40);
    const res = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ texts: chunk }),
    });
    if (!res.ok) throw new Error('Translate HTTP ' + res.status);
    const data: any = await res.json();
    chunk.forEach((t, k) => map.set(t, (data.translations && data.translations[k]) || t));
  }
  const tr = (items: CommentItem[]) =>
    items.map((c, idx) => (idx < 3 ? { ...c, text: map.get(c.text.slice(0, 600)) ?? c.text } : c));
  return list.map((r) => ({
    ...r,
    teacher: { ...r.teacher, comments: tr(r.teacher.comments) },
    student: { ...r.student, comments: tr(r.student.comments) },
  }));
}

export default function ReportPanel(props: ReportPanelProps) {
  return (
    <ReportErrorBoundary lang={props.lang}>
      <ReportPanelInner {...props} />
    </ReportErrorBoundary>
  );
}
