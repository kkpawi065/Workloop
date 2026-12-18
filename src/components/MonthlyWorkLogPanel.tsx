import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Link2,
  PenLine,
  Plus,
  Save,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  UserCheck,
  Users,
  Zap,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { elementsToPdfBlob, requestExport, reportExportError, rowsToXlsxBlob } from '../lib/exporter';
import { appendSpreadsheetData } from '../services/sheetsService';
import { isAdminEmail } from '../constants/access';
import { cn } from '../lib/utils';
import { cleanForeignName, nameKey, type TeacherReport } from './ReportPanel';
import { loadSavedReportTemplate, type ReportTemplateId } from './ReportPdfTemplates';
import SectionBackupHistoryBar, { type HistoryRecord } from './SectionBackupHistoryBar';
import { appendBackupRows, formatBackupTimestamp } from '../lib/backupSheetService';

export interface WorkLogEntry {
  id: string;
  date: string; // YYYY-MM-DD
  dayType: 'weekday' | 'special';
  timeRange: string;
  details: string;
  remark: string;
}

export interface MonthlyWorkLogRecord {
  id: string;
  semesterId: string;
  monthKey: string; // YYYY-MM
  teacherKey: string;
  teacherName: string;
  submitterName: string;
  position: string;
  status: 'draft' | 'submitted' | 'verified';
  entries: WorkLogEntry[];
  certifier1Name: string;
  certifier1Role: string;
  certifier2Name: string;
  certifier2Role: string;
  certifier3Name: string;
  certifier3Role: string;
  externalDocUrl?: string;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

interface MonthlyWorkLogPanelProps {
  reports: TeacherReport[];
  scheduleData: { values?: any[][] } | null;
  semesterId: string;
  semesterLabelText: string;
  lang: 'th' | 'en';
  theme: 'light' | 'dark';
  user: any;
  accessToken?: string | null;
  onNotify?: (msg: string) => void;
  initialTeacherKey?: string;
  initialMonthKey?: string;
}

const SEMESTER_PATTERN = /^[0-9]{4}-[1-9]$/;
const MONTH_PATTERN = /^[0-9]{4}-[0-9]{2}$/;
const DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const CERTIFIERS_STORAGE_KEY = 'workloop_monthly_log_certifiers_v1';

const THAI_MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];
const EN_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const WEEKDAY_TH = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const WEEKDAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function currentMonthKey(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

function todayIsoDate(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function isValidHttpsUrl(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.length > 0 && trimmed.length <= 500 && /^https:\/\/[^ ]+$/.test(trimmed);
}

function formatMonthLabel(monthKey: string, th: boolean): string {
  if (!MONTH_PATTERN.test(monthKey)) return monthKey;
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const mIdx = Number(mStr) - 1;
  if (mIdx < 0 || mIdx > 11) return monthKey;
  return th ? `${THAI_MONTHS[mIdx]} ${y + 543}` : `${EN_MONTHS[mIdx]} ${y}`;
}

function getWeekdayIndex(isoDate: string): number {
  if (!DATE_PATTERN.test(isoDate)) return -1;
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
}

function formatDateDisplay(isoDate: string, th: boolean): string {
  if (!DATE_PATTERN.test(isoDate)) return isoDate || '—';
  const [yStr, mStr, dStr] = isoDate.split('-');
  const dow = getWeekdayIndex(isoDate);
  const dayLabel = dow >= 0 ? (th ? WEEKDAY_TH[dow] : WEEKDAY_EN[dow]) : '';
  const yr = th ? Number(yStr) + 543 : Number(yStr);
  return `${dayLabel} ${dStr}/${mStr}/${yr}`;
}

function sanitizeSlug(raw: string): string {
  const ascii = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  if (ascii) return ascii;
  let hash = 0;
  for (let i = 0; i < raw.length; i++) {
    hash = ((hash << 5) - hash + raw.charCodeAt(i)) | 0;
  }
  return 't_' + Math.abs(hash).toString(36);
}

function makeWorkLogDocId(monthKey: string, teacherKey: string): string {
  const safeM = MONTH_PATTERN.test(monthKey) ? monthKey : currentMonthKey();
  return `wlog_${safeM}_${sanitizeSlug(teacherKey)}`.slice(0, 120);
}

function generateMonthWeekdays(monthKey: string): WorkLogEntry[] {
  if (!MONTH_PATTERN.test(monthKey)) return [];
  const [y, m] = monthKey.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  const rows: WorkLogEntry[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(y, m - 1, d);
    const dow = dt.getDay();
    if (dow >= 1 && dow <= 5) {
      const iso = `${y}-${pad(m)}-${pad(d)}`;
      rows.push({
        id: `row_${iso}`,
        date: iso,
        dayType: 'weekday',
        timeRange: '08:00 - 16:30',
        details: '',
        remark: '',
      });
    }
  }
  return rows;
}

/** Extract Google Spreadsheet ID from a standard https://docs.google.com/spreadsheets/d/<ID>/... URL */
function extractGoogleSheetId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  const match = trimmed.match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,80})(?:[/?#]|$)/i);
  return match ? match[1] : null;
}

/** Keep only rows with real content (or special duties) when saving to Firestore to save cloud storage */
function compactEntriesForCloud(sourceEntries: WorkLogEntry[], monthKey: string): WorkLogEntry[] {
  return sourceEntries
    .filter((e) => e.details.trim() !== '' || e.remark.trim() !== '' || e.dayType === 'special')
    .slice(0, 45)
    .map((e, i) => ({
      id: (e.id || `r_${i}`).slice(0, 40),
      date: DATE_PATTERN.test(e.date) ? e.date : `${monthKey}-01`,
      dayType: e.dayType === 'special' ? 'special' : 'weekday',
      timeRange: (e.timeRange || '').trim().slice(0, 40),
      details: (e.details || '').trim().slice(0, 400),
      remark: (e.remark || '').trim().slice(0, 200),
    }));
}

/** Merge compact saved rows back into the full Mon-Fri weekday grid for seamless daily editing */
function mergeWithMonthWeekdays(monthKey: string, savedEntries: WorkLogEntry[]): WorkLogEntry[] {
  const baseWeekdays = generateMonthWeekdays(monthKey);
  if (!savedEntries || savedEntries.length === 0) return baseWeekdays;
  const savedByDate = new Map<string, WorkLogEntry[]>();
  savedEntries.forEach((entry) => {
    const list = savedByDate.get(entry.date) || [];
    list.push(entry);
    savedByDate.set(entry.date, list);
  });
  const merged: WorkLogEntry[] = [];
  const usedDates = new Set<string>();
  baseWeekdays.forEach((w) => {
    const matched = savedByDate.get(w.date);
    if (matched && matched.length > 0) {
      merged.push(...matched);
      usedDates.add(w.date);
    } else {
      merged.push(w);
    }
  });
  savedEntries.forEach((entry) => {
    if (!usedDates.has(entry.date)) {
      merged.push(entry);
    }
  });
  merged.sort((a, b) => a.date.localeCompare(b.date));
  return merged.slice(0, 45);
}

function parseScheduleDutiesByWeekday(
  scheduleValues: any[][],
  targetTeacherKey: string
): Record<number, { periods: number; summary: string }> {
  const result: Record<number, { periods: number; classes: Set<string>; subjects: Set<string> }> = {};
  if (!scheduleValues || scheduleValues.length < 2 || !targetTeacherKey) return {};

  const hdr = (scheduleValues[0] || []).map((c) => String(c ?? '').trim().toLowerCase());
  const findCol = (pats: RegExp[]) => hdr.findIndex((h) => pats.some((p) => p.test(h)));
  const dayCol = findCol([/^day$/, /วัน/]);
  const teacherCol = findCol([/teacher|ครูผู้สอน|ชื่อครู|foreign|ครูต่างชาติ/]);
  const classCol = findCol([/class|ห้องเรียน|ชั้น|ระดับ/]);
  const subjCol = findCol([/subject|วิชา|รายวิชา/]);
  const periodCol = findCol([/period|คาบ/]);

  if (teacherCol === -1 || dayCol === -1) return {};

  const mapDay = (raw: string): number => {
    const s = raw.trim().toLowerCase();
    if (s.includes('จันทร์') || s.startsWith('mon')) return 1;
    if (s.includes('อังคาร') || s.startsWith('tue')) return 2;
    if (s.includes('พุธ') || s.startsWith('wed')) return 3;
    if (s.includes('พฤหัส') || s.startsWith('thu')) return 4;
    if (s.includes('ศุกร์') || s.startsWith('fri')) return 5;
    return -1;
  };

  for (let i = 1; i < scheduleValues.length; i++) {
    const row = scheduleValues[i] || [];
    const tName = cleanForeignName(String(row[teacherCol] ?? ''));
    const tKey = nameKey(tName);
    if (!tKey) continue;
    const match =
      tKey === targetTeacherKey ||
      (' ' + tKey + ' ').includes(' ' + targetTeacherKey + ' ') ||
      (' ' + targetTeacherKey + ' ').includes(' ' + tKey + ' ');
    if (!match) continue;

    const dow = mapDay(String(row[dayCol] ?? ''));
    if (dow < 1 || dow > 5) continue;

    if (!result[dow]) {
      result[dow] = { periods: 0, classes: new Set(), subjects: new Set() };
    }
    const pVal = periodCol >= 0 ? String(row[periodCol] ?? '').trim() : '';
    result[dow].periods += pVal ? 1 : 1;
    const cls = classCol >= 0 ? String(row[classCol] ?? '').trim() : '';
    const subj = subjCol >= 0 ? String(row[subjCol] ?? '').trim() : '';
    if (cls && cls !== '-') result[dow].classes.add(cls);
    if (subj && subj !== '-') result[dow].subjects.add(subj);
  }

  const out: Record<number, { periods: number; summary: string }> = {};
  Object.entries(result).forEach(([dowStr, info]) => {
    const dow = Number(dowStr);
    const clsList = Array.from(info.classes).slice(0, 6).join(', ');
    const subjList = Array.from(info.subjects).slice(0, 3).join(', ');
    const parts: string[] = [];
    parts.push(`Teaching ${info.periods} period(s)`);
    if (clsList) parts.push(`Classes: ${clsList}`);
    if (subjList) parts.push(`Subject: ${subjList}`);
    parts.push('Lesson preparation & student assessment');
    out[dow] = { periods: info.periods, summary: parts.join(' · ') };
  });
  return out;
}

interface DefaultCertifiers {
  certifier1Name: string;
  certifier1Role: string;
  certifier2Name: string;
  certifier2Role: string;
  certifier3Name: string;
  certifier3Role: string;
}

function loadDefaultCertifiers(th: boolean): DefaultCertifiers {
  try {
    const raw = localStorage.getItem(CERTIFIERS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          certifier1Name: String(parsed.certifier1Name || ''),
          certifier1Role: String(parsed.certifier1Role || (th ? 'หัวหน้ากลุ่มสาระการเรียนรู้ภาษาต่างประเทศ' : 'Head of Foreign Languages Dept.')),
          certifier2Name: String(parsed.certifier2Name || ''),
          certifier2Role: String(parsed.certifier2Role || (th ? 'รองผู้อำนวยการกลุ่มบริหารวิชาการ' : 'Deputy Director of Academic Affairs')),
          certifier3Name: String(parsed.certifier3Name || ''),
          certifier3Role: String(parsed.certifier3Role || (th ? 'ผู้อำนวยการโรงเรียน' : 'School Director')),
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    certifier1Name: '',
    certifier1Role: th ? 'หัวหน้ากลุ่มสาระการเรียนรู้ภาษาต่างประเทศ' : 'Head of Foreign Languages Dept.',
    certifier2Name: '',
    certifier2Role: th ? 'รองผู้อำนวยการกลุ่มบริหารวิชาการ' : 'Deputy Director of Academic Affairs',
    certifier3Name: '',
    certifier3Role: th ? 'ผู้อำนวยการโรงเรียน' : 'School Director',
  };
}

function saveDefaultCertifiers(c: DefaultCertifiers) {
  try {
    localStorage.setItem(CERTIFIERS_STORAGE_KEY, JSON.stringify(c));
  } catch {
    // ignore
  }
}

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const PDF_FONT_STACK = '"Sarabun","Noto Sans Thai","Quicksand",system-ui,sans-serif';

interface WorkLogPdfPalette {
  pageBg: string;
  ink: string;
  titleInk: string;
  subInk: string;
  mutedInk: string;
  headBg: string;
  headBorder: string;
  kickerCol: string;
  stripBg: string;
  stripBorder: string;
  stripDiv: string;
  skyBg: string;
  skyBorder: string;
  skyInk: string;
  mintBg: string;
  mintBorder: string;
  mintInk: string;
  cardBorder: string;
  thBg: string;
  thInk: string;
  thBorder: string;
  rowAltBg: string;
  cellBorder: string;
  sigHeadBg: string;
  sigHeadInk: string;
  sigBorder: string;
  sigSubBg: string;
}

function getWorkLogPdfPalette(template: ReportTemplateId): WorkLogPdfPalette {
  if (template === 'peach') {
    return {
      pageBg: '#FFFDF9',
      ink: '#3B322E',
      titleInk: '#332A26',
      subInk: '#6E625B',
      mutedInk: '#8C7E75',
      headBg: '#FDEEE6',
      headBorder: '#F5D6C6',
      kickerCol: '#C97659',
      stripBg: '#F9F4EC',
      stripBorder: '#ECE2D4',
      stripDiv: '#E2D4C1',
      skyBg: '#FDECE3',
      skyBorder: '#F3D2C1',
      skyInk: '#B86245',
      mintBg: '#E7F4EE',
      mintBorder: '#CBE5D8',
      mintInk: '#2E6F56',
      cardBorder: '#EAE0D2',
      thBg: '#F6E7DC',
      thInk: '#5C3B2E',
      thBorder: '#EBD3C3',
      rowAltBg: '#FDF9F3',
      cellBorder: '#F0E7DB',
      sigHeadBg: '#E7F4EE',
      sigHeadInk: '#2E6F56',
      sigBorder: '#CBE5D8',
      sigSubBg: '#FBF8F3',
    };
  }
  if (template === 'sky') {
    return {
      pageBg: '#FFFFFF',
      ink: '#1E293B',
      titleInk: '#1E293B',
      subInk: '#475569',
      mutedInk: '#64748B',
      headBg: '#EBF5FC',
      headBorder: '#D3E9F5',
      kickerCol: '#3B78C8',
      stripBg: '#F4F9FD',
      stripBorder: '#DCECF7',
      stripDiv: '#CBE2F2',
      skyBg: '#E2F1FC',
      skyBorder: '#C7E2F6',
      skyInk: '#255E9E',
      mintBg: '#E6F8F1',
      mintBorder: '#CBEFE1',
      mintInk: '#1E6E54',
      cardBorder: '#D8E8F4',
      thBg: '#E2F1FC',
      thInk: '#1E4E8C',
      thBorder: '#C8E1F4',
      rowAltBg: '#F7FBFE',
      cellBorder: '#E5EFF7',
      sigHeadBg: '#E6F8F1',
      sigHeadInk: '#1E6E54',
      sigBorder: '#CBEFE1',
      sigSubBg: '#F8FBFE',
    };
  }
  if (template === 'blush') {
    return {
      pageBg: '#FFFEFD',
      ink: '#352F36',
      titleInk: '#312832',
      subInk: '#6E5F68',
      mutedInk: '#8A7A84',
      headBg: '#FCEEF3',
      headBorder: '#F5D7E2',
      kickerCol: '#B95D7E',
      stripBg: '#F7F1E7',
      stripBorder: '#EBE0D0',
      stripDiv: '#E0D2BE',
      skyBg: '#FCEAF1',
      skyBorder: '#F3CEDD',
      skyInk: '#A3486A',
      mintBg: '#E8F6F0',
      mintBorder: '#CCEBD9',
      mintInk: '#256D53',
      cardBorder: '#EFE1E7',
      thBg: '#F8E4EC',
      thInk: '#7D3551',
      thBorder: '#EED0DC',
      rowAltBg: '#FDF8FA',
      cellBorder: '#F3E7EC',
      sigHeadBg: '#E8F6F0',
      sigHeadInk: '#256D53',
      sigBorder: '#CCEBD9',
      sigSubBg: '#FBF7F8',
    };
  }
  // Default: Lavender Executive (Soft Lilac + Powder Sky + Fresh Mint — Report Center default)
  return {
    pageBg: '#FFFFFF',
    ink: '#2D2545',
    titleInk: '#281F44',
    subInk: '#5B527A',
    mutedInk: '#6B6385',
    headBg: '#F4F0FF',
    headBorder: '#E7DFFA',
    kickerCol: '#7C5CCF',
    stripBg: '#F8F6FF',
    stripBorder: '#EAE2FA',
    stripDiv: '#E4DBFA',
    skyBg: '#E8F4FE',
    skyBorder: '#D4E8FA',
    skyInk: '#255E9E',
    mintBg: '#E6F8F1',
    mintBorder: '#CBEFE1',
    mintInk: '#1E6E54',
    cardBorder: '#E4DAFB',
    thBg: '#EDE6FE',
    thInk: '#4C3B80',
    thBorder: '#DDD2FA',
    rowAltBg: '#FAF8FF',
    cellBorder: '#EEE9F8',
    sigHeadBg: '#E6F8F1',
    sigHeadInk: '#1E6E54',
    sigBorder: '#D3EFE4',
    sigSubBg: '#FAF8FF',
  };
}

function estimateWorkLogRowHeight(entry: WorkLogEntry): number {
  const detailsText = (entry.details || '—').trim();
  const remarkText = (entry.remark || '—').trim();
  const detailLines = detailsText
    .split('\n')
    .reduce((acc, part) => acc + Math.max(1, Math.ceil(part.length / 44)), 0);
  const remarkLines = remarkText
    .split('\n')
    .reduce((acc, part) => acc + Math.max(1, Math.ceil(part.length / 17)), 0);
  const lines = Math.max(1, detailLines, remarkLines);
  return 11 + lines * 14.5;
}

function buildMonthlyWorkLogPdfPages(args: {
  teacherName: string;
  submitterName: string;
  position: string;
  monthKey: string;
  semesterLabelText: string;
  entries: WorkLogEntry[];
  certifier1Name: string;
  certifier1Role: string;
  certifier2Name: string;
  certifier2Role: string;
  certifier3Name: string;
  certifier3Role: string;
  th: boolean;
}): HTMLElement[] {
  const {
    teacherName,
    submitterName,
    position,
    monthKey,
    semesterLabelText,
    entries,
    certifier1Name,
    certifier1Role,
    certifier2Name,
    certifier2Role,
    certifier3Name,
    certifier3Role,
    th,
  } = args;

  const pal = getWorkLogPdfPalette(loadSavedReportTemplate());
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  const weekdayCount = sorted.filter((e) => e.dayType === 'weekday').length;
  const specialCount = sorted.filter((e) => e.dayType === 'special').length;
  const filledCount = sorted.filter((e) => e.details.trim().length > 0 || e.remark.trim().length > 0).length;
  const monthLabel = formatMonthLabel(monthKey, th);
  const issuedDate = new Date().toLocaleDateString(th ? 'th-TH' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  // Dynamic height-aware pagination so a full month (up to ~26 single-line rows) + 4 signatures fit cleanly on 1 A4 page,
  // and multi-line months split smoothly without clipping or overflowing.
  const PAGE1_BODY_BUDGET = 890;
  const NEXT_PAGE_BODY_BUDGET = 965;
  const SIG_BLOCK_HEIGHT = 166;

  const chunks: WorkLogEntry[][] = [];
  const chunkHeights: number[] = [];

  if (sorted.length === 0) {
    chunks.push([]);
    chunkHeights.push(44);
  } else {
    let current: WorkLogEntry[] = [];
    let currentH = 0;
    for (const row of sorted) {
      const rh = estimateWorkLogRowHeight(row);
      const budget = chunks.length === 0 ? PAGE1_BODY_BUDGET : NEXT_PAGE_BODY_BUDGET;
      if (current.length > 0 && currentH + rh > budget) {
        chunks.push(current);
        chunkHeights.push(currentH);
        current = [row];
        currentH = rh;
      } else {
        current.push(row);
        currentH += rh;
      }
    }
    if (current.length > 0) {
      chunks.push(current);
      chunkHeights.push(currentH);
    }
  }

  const lastPageBudget = chunks.length === 1 ? PAGE1_BODY_BUDGET : NEXT_PAGE_BODY_BUDGET;
  const lastChunkH = chunkHeights[chunkHeights.length - 1] || 0;
  const sigFitsOnLastPage = lastChunkH + SIG_BLOCK_HEIGHT <= lastPageBudget;
  const totalPages = sigFitsOnLastPage ? chunks.length : chunks.length + 1;

  const renderSigCard = (badge: string, name: string, role: string, accentBg: string, accentCol: string) => `
    <div style="flex:1; min-width:0; display:flex; flex-direction:column; align-items:center; justify-content:space-between; text-align:center; padding:8px 6px 9px; background:${pal.sigSubBg}; border:1px solid ${pal.cellBorder}; border-radius:10px; box-sizing:border-box;">
      <div style="display:inline-flex; align-items:center; justify-content:center; padding:2px 8px 3px; border-radius:999px; background:${accentBg}; color:${accentCol}; font-size:9.5px; font-weight:700; line-height:1.25;">
        ${badge}
      </div>
      <div style="width:100%; margin-top:22px;">
        <div style="font-size:9.5px; font-weight:500; color:${pal.subInk}; line-height:1.3; white-space:nowrap;">
          ${th ? 'ลงชื่อ' : 'Signed'} ...............................
        </div>
        <div style="font-size:10px; font-weight:700; color:${pal.titleInk}; line-height:1.3; margin-top:4px; word-break:break-word;">
          ( ${escapeHtml(name || '...............................')} )
        </div>
        <div style="font-size:8.8px; font-weight:500; color:${pal.subInk}; line-height:1.25; margin-top:2px; word-break:break-word;">
          ${escapeHtml(role)}
        </div>
        <div style="font-size:8.5px; font-weight:500; color:${pal.mutedInk}; line-height:1.25; margin-top:3px; white-space:nowrap;">
          ${th ? 'วันที่ ...... / ......... / .........' : 'Date ...... / ......... / .........'}
        </div>
      </div>
    </div>
  `;

  const renderSignatureBlock = () => `
    <div style="margin-top:11px; border:1px solid ${pal.sigBorder}; border-radius:14px; overflow:hidden; background:#FFFFFF;">
      <div style="background:${pal.sigHeadBg}; color:${pal.sigHeadInk}; font-size:11px; font-weight:700; padding:5px 14px 6px; line-height:1.3; display:flex; align-items:center; justify-content:space-between;">
        <span>${th ? 'ส่วนลงชื่อผู้กรอกข้อมูลและคณะผู้รับรองผลการปฏิบัติงาน' : 'Signatures & Certification'}</span>
        <span style="font-size:9.5px; font-weight:600; opacity:0.85;">${escapeHtml(monthLabel)}</span>
      </div>
      <div style="display:flex; align-items:stretch; gap:8px; padding:9px 10px 10px; box-sizing:border-box;">
        ${renderSigCard(
          th ? 'ผู้กรอกข้อมูล' : 'Submitted By',
          submitterName || teacherName,
          position || (th ? 'ครูชาวต่างชาติ' : 'Foreign Teacher'),
          pal.thBg,
          pal.thInk
        )}
        ${renderSigCard(
          th ? 'ผู้รับรองคนที่ 1' : 'Certifier 1',
          certifier1Name,
          certifier1Role || (th ? 'ผู้รับรองคนที่ 1' : 'Certifier 1'),
          pal.skyBg,
          pal.skyInk
        )}
        ${renderSigCard(
          th ? 'ผู้รับรองคนที่ 2' : 'Certifier 2',
          certifier2Name,
          certifier2Role || (th ? 'ผู้รับรองคนที่ 2' : 'Certifier 2'),
          pal.skyBg,
          pal.skyInk
        )}
        ${renderSigCard(
          th ? 'ผู้รับรองคนที่ 3' : 'Certifier 3',
          certifier3Name,
          certifier3Role || (th ? 'ผู้รับรองคนที่ 3' : 'Certifier 3'),
          pal.mintBg,
          pal.mintInk
        )}
      </div>
    </div>
  `;

  const pages: HTMLElement[] = [];
  let rowOffset = 0;

  for (let p = 0; p < totalPages; p++) {
    const pageEl = document.createElement('div');
    pageEl.setAttribute(
      'style',
      `width:794px; height:1123px; box-sizing:border-box; padding:22px 34px 44px; background:${pal.pageBg}; color:${pal.ink}; position:relative; overflow:hidden; font-family:${PDF_FONT_STACK};`
    );

    const chunk = chunks[p] || null;
    const showSigHere = p === totalPages - 1;

    const headerHtml =
      p === 0
        ? `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:14px; background:${pal.headBg}; border:1px solid ${pal.headBorder}; border-radius:18px; padding:12px 18px; margin-bottom:8px; box-sizing:border-box;">
            <div style="min-width:0; flex:1;">
              <div style="font-size:11px; font-weight:700; color:${pal.kickerCol}; line-height:1.3;">
                ${th ? 'แบบรายงานการปฏิบัติงานประจำเดือนครูชาวต่างชาติ' : 'Foreign Teacher Monthly Work Log'}
              </div>
              <div style="font-size:21px; font-weight:700; line-height:1.2; color:${pal.titleInk}; margin-top:2px;">
                ${escapeHtml(teacherName)}
              </div>
              <div style="font-size:10.5px; font-weight:600; color:${pal.subInk}; margin-top:3px; line-height:1.3;">
                ${escapeHtml(monthLabel)} · ${escapeHtml(semesterLabelText)} · ${th ? 'ออกรายงาน ' : 'Issued '}${escapeHtml(issuedDate)}
              </div>
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
              <div style="min-width:74px; text-align:center; background:${pal.skyBg}; border:1px solid ${pal.skyBorder}; border-radius:12px; padding:6px 10px 7px; box-sizing:border-box;">
                <div style="font-size:15px; font-weight:700; color:${pal.skyInk}; line-height:1.15; font-variant-numeric:tabular-nums;">${weekdayCount}</div>
                <div style="font-size:9px; font-weight:600; color:${pal.subInk}; margin-top:2px; line-height:1.2;">${th ? 'วันปกติ' : 'Weekdays'}</div>
              </div>
              <div style="min-width:74px; text-align:center; background:${pal.mintBg}; border:1px solid ${pal.mintBorder}; border-radius:12px; padding:6px 10px 7px; box-sizing:border-box;">
                <div style="font-size:15px; font-weight:700; color:${pal.mintInk}; line-height:1.15; font-variant-numeric:tabular-nums;">${specialCount > 0 ? specialCount : `${filledCount}/${sorted.length}`}</div>
                <div style="font-size:9px; font-weight:600; color:${pal.subInk}; margin-top:2px; line-height:1.2;">${specialCount > 0 ? (th ? 'งานพิเศษ' : 'Special') : th ? 'กรอกแล้ว' : 'Filled'}</div>
              </div>
            </div>
          </div>

          <div style="display:flex; align-items:center; gap:14px; background:${pal.stripBg}; border:1px solid ${pal.stripBorder}; border-radius:12px; padding:7px 14px 8px; margin-bottom:9px; box-sizing:border-box; font-size:10.5px; line-height:1.3;">
            <div style="display:flex; align-items:center; gap:6px; min-width:0;">
              <span style="font-weight:700; color:${pal.kickerCol}; white-space:nowrap;">${th ? 'ผู้กรอกข้อมูล:' : 'Submitted By:'}</span>
              <span style="font-weight:700; color:${pal.titleInk};">${escapeHtml(submitterName || teacherName)}</span>
            </div>
            <div style="width:1px; height:14px; background:${pal.stripDiv}; flex-shrink:0;"></div>
            <div style="display:flex; align-items:center; gap:6px; flex:1; min-width:0;">
              <span style="font-weight:700; color:${pal.kickerCol}; white-space:nowrap;">${th ? 'ตำแหน่ง:' : 'Position:'}</span>
              <span style="font-weight:600; color:${pal.subInk};">${escapeHtml(position || (th ? 'ครูชาวต่างชาติ' : 'Foreign Teacher'))}</span>
            </div>
          </div>
        `
        : `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; background:${pal.headBg}; border:1px solid ${pal.headBorder}; border-radius:14px; padding:9px 16px 10px; margin-bottom:10px; box-sizing:border-box;">
            <div style="font-size:13px; font-weight:700; color:${pal.titleInk}; line-height:1.25;">
              ${escapeHtml(teacherName)} · ${escapeHtml(monthLabel)}
            </div>
            <div style="font-size:10px; font-weight:600; color:${pal.subInk}; line-height:1.25;">
              ${th ? 'แบบรายงานการปฏิบัติงานประจำเดือน (ต่อ)' : 'Monthly Work Log (cont.)'}
            </div>
          </div>
        `;

    let tableHtml = '';
    if (chunk !== null) {
      const rowsHtml =
        chunk.length === 0
          ? `<div style="padding:18px; text-align:center; color:${pal.mutedInk}; font-size:11px;">${th ? 'ยังไม่มีรายการบันทึกการทำงาน' : 'No work log entries recorded'}</div>`
          : chunk
              .map((entry, idx) => {
                const num = rowOffset + idx + 1;
                const isSpecial = entry.dayType === 'special';
                const rowBg = isSpecial ? '#FFFBEB' : idx % 2 === 1 ? pal.rowAltBg : '#FFFFFF';
                const borderBottom = idx === chunk.length - 1 ? 'none' : `1px solid ${pal.cellBorder}`;
                return `
                  <div style="display:flex; align-items:stretch; background:${rowBg}; border-bottom:${borderBottom}; min-height:25px; box-sizing:border-box;">
                    <div style="width:6%; flex-shrink:0; border-right:1px solid ${pal.cellBorder}; padding:3px 4px 5px; display:flex; align-items:center; justify-content:center; text-align:center; font-size:10px; font-weight:700; color:${pal.subInk}; line-height:1.28; font-variant-numeric:tabular-nums; box-sizing:border-box;">
                      ${num}
                    </div>
                    <div style="width:19%; flex-shrink:0; border-right:1px solid ${pal.cellBorder}; padding:3px 7px 5px; display:flex; align-items:center; justify-content:center; gap:4px; text-align:center; font-size:10px; font-weight:700; color:${pal.titleInk}; line-height:1.28; white-space:nowrap; box-sizing:border-box;">
                      <span>${escapeHtml(formatDateDisplay(entry.date, th))}</span>
                      ${isSpecial ? `<span style="padding:0 4px 1px; border-radius:4px; background:#FEF3C7; color:#B45309; font-size:8.5px; font-weight:700; line-height:1.3;">${th ? 'พิเศษ' : 'Special'}</span>` : ''}
                    </div>
                    <div style="width:14%; flex-shrink:0; border-right:1px solid ${pal.cellBorder}; padding:3px 5px 5px; display:flex; align-items:center; justify-content:center; text-align:center; font-size:9.8px; font-weight:500; color:${pal.subInk}; line-height:1.28; white-space:nowrap; font-variant-numeric:tabular-nums; box-sizing:border-box;">
                      ${escapeHtml(entry.timeRange || '—')}
                    </div>
                    <div style="width:43%; flex-shrink:0; border-right:1px solid ${pal.cellBorder}; padding:3px 8px 5px; display:flex; align-items:center; justify-content:flex-start; text-align:left; font-size:10px; font-weight:500; color:${pal.ink}; line-height:1.32; word-break:break-word; box-sizing:border-box;">
                      <span>${escapeHtml(entry.details || '—').replace(/\n/g, '<br/>')}</span>
                    </div>
                    <div style="width:18%; flex-shrink:0; padding:3px 8px 5px; display:flex; align-items:center; justify-content:flex-start; text-align:left; font-size:9.8px; font-weight:500; color:${pal.subInk}; line-height:1.3; word-break:break-word; box-sizing:border-box;">
                      <span>${escapeHtml(entry.remark || '—').replace(/\n/g, '<br/>')}</span>
                    </div>
                  </div>
                `;
              })
              .join('');

      rowOffset += chunk.length;

      tableHtml = `
        <div style="border:1px solid ${pal.cardBorder}; border-radius:14px; overflow:hidden; background:#FFFFFF;">
          <div style="display:flex; align-items:stretch; background:${pal.thBg}; color:${pal.thInk}; border-bottom:1px solid ${pal.thBorder}; min-height:28px; box-sizing:border-box;">
            <div style="width:6%; flex-shrink:0; border-right:1px solid ${pal.thBorder}; padding:5px 4px 6px; display:flex; align-items:center; justify-content:center; text-align:center; font-size:10.5px; font-weight:700; line-height:1.25; box-sizing:border-box;">
              ${th ? 'ที่' : 'No.'}
            </div>
            <div style="width:19%; flex-shrink:0; border-right:1px solid ${pal.thBorder}; padding:5px 7px 6px; display:flex; align-items:center; justify-content:center; text-align:center; font-size:10.5px; font-weight:700; line-height:1.25; box-sizing:border-box;">
              ${th ? 'วัน / วันที่' : 'Date & Day'}
            </div>
            <div style="width:14%; flex-shrink:0; border-right:1px solid ${pal.thBorder}; padding:5px 5px 6px; display:flex; align-items:center; justify-content:center; text-align:center; font-size:10.5px; font-weight:700; line-height:1.25; box-sizing:border-box;">
              ${th ? 'เวลา' : 'Time'}
            </div>
            <div style="width:43%; flex-shrink:0; border-right:1px solid ${pal.thBorder}; padding:5px 8px 6px; display:flex; align-items:center; justify-content:flex-start; text-align:left; font-size:10.5px; font-weight:700; line-height:1.25; box-sizing:border-box;">
              ${th ? 'รายละเอียดงานที่ปฏิบัติ' : 'Work Details'}
            </div>
            <div style="width:18%; flex-shrink:0; padding:5px 8px 6px; display:flex; align-items:center; justify-content:flex-start; text-align:left; font-size:10.5px; font-weight:700; line-height:1.25; box-sizing:border-box;">
              ${th ? 'หมายเหตุ' : 'Remarks'}
            </div>
          </div>
          ${rowsHtml}
        </div>
      `;
    }

    const footerHtml = `
      <div style="position:absolute; left:34px; right:34px; bottom:14px; padding-top:7px; border-top:1px solid ${pal.headBorder}; display:flex; justify-content:space-between; align-items:center; gap:12px; font-size:8.8px; font-weight:600; color:${pal.mutedInk}; line-height:1.3;">
        <span>WorkLoop · ${th ? 'แบบรายงานการปฏิบัติงานประจำเดือนครูชาวต่างชาติ' : 'Foreign Teacher Monthly Work Log'}</span>
        <span style="white-space:nowrap;">${escapeHtml(semesterLabelText)} · ${escapeHtml(issuedDate)} · ${th ? `หน้า ${p + 1}/${totalPages}` : `Page ${p + 1}/${totalPages}`}</span>
      </div>
    `;

    pageEl.innerHTML = `
      <div>
        ${headerHtml}
        ${tableHtml}
        ${showSigHere ? renderSignatureBlock() : ''}
      </div>
      ${footerHtml}
    `;
    pages.push(pageEl);
  }

  return pages;
}

function buildMonthlyWorkLogDocHtml(args: {
  teacherName: string;
  submitterName: string;
  position: string;
  monthKey: string;
  semesterLabelText: string;
  entries: WorkLogEntry[];
  certifier1Name: string;
  certifier1Role: string;
  certifier2Name: string;
  certifier2Role: string;
  certifier3Name: string;
  certifier3Role: string;
  th: boolean;
}): string {
  const {
    teacherName,
    submitterName,
    position,
    monthKey,
    semesterLabelText,
    entries,
    certifier1Name,
    certifier1Role,
    certifier2Name,
    certifier2Role,
    certifier3Name,
    certifier3Role,
    th,
  } = args;

  const pal = getWorkLogPdfPalette(loadSavedReportTemplate());
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  const monthLabel = formatMonthLabel(monthKey, th);
  const weekdayCount = sorted.filter((e) => e.dayType === 'weekday').length;
  const specialCount = sorted.filter((e) => e.dayType === 'special').length;

  const rowsHtml =
    sorted.length === 0
      ? `<tr><td colspan="5" style="text-align:center; padding:12px; color:${pal.mutedInk}; vertical-align:middle;">${th ? 'ยังไม่มีรายการบันทึกการทำงาน' : 'No work log entries recorded'}</td></tr>`
      : sorted
          .map((e, i) => {
            const isSpec = e.dayType === 'special';
            const bg = isSpec ? '#fffbeb' : i % 2 === 1 ? pal.rowAltBg : '#ffffff';
            const tag = isSpec ? (th ? ' [งานพิเศษ]' : ' [Special]') : '';
            return `<tr style="background:${bg};">
              <td style="border:1px solid ${pal.cellBorder}; padding:6px; text-align:center; vertical-align:middle;">${i + 1}</td>
              <td style="border:1px solid ${pal.cellBorder}; padding:6px; text-align:center; vertical-align:middle; white-space:nowrap; font-weight:bold;">${escapeHtml(formatDateDisplay(e.date, th))}${tag}</td>
              <td style="border:1px solid ${pal.cellBorder}; padding:6px; text-align:center; vertical-align:middle; white-space:nowrap;">${escapeHtml(e.timeRange || '—')}</td>
              <td style="border:1px solid ${pal.cellBorder}; padding:6px 8px; vertical-align:middle;">${escapeHtml(e.details || '—').replace(/\n/g, '<br/>')}</td>
              <td style="border:1px solid ${pal.cellBorder}; padding:6px 8px; vertical-align:middle;">${escapeHtml(e.remark || '—').replace(/\n/g, '<br/>')}</td>
            </tr>`;
          })
          .join('');

  const sigCell = (label: string, name: string, role: string) => `
    <td style="width:25%; border:1px solid ${pal.cardBorder}; background:${pal.sigSubBg}; padding:10px 6px; text-align:center; vertical-align:middle;">
      <div style="font-weight:bold; color:${pal.thInk}; margin-bottom:24px; font-size:11pt;">${label}</div>
      <div style="font-size:11pt;">${th ? 'ลงชื่อ' : 'Signed'} ..........................</div>
      <div style="font-weight:bold; margin-top:5px; font-size:11pt;">( ${escapeHtml(name || '........................')} )</div>
      <div style="font-size:10pt; color:${pal.subInk}; margin-top:2px;">${escapeHtml(role)}</div>
      <div style="font-size:9.5pt; color:${pal.mutedInk}; margin-top:3px;">${th ? 'วันที่ ..... / ........ / ........' : 'Date ..... / ........ / ........'}</div>
    </td>
  `;

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(teacherName)} - ${escapeHtml(monthLabel)}</title>
<style>
  @page { size: A4 portrait; margin: 1.4cm; }
  body { font-family: "Sarabun", "TH Sarabun New", "Noto Sans Thai", Arial, sans-serif; font-size: 12pt; color: ${pal.ink}; line-height: 1.35; }
  .banner { background: ${pal.headBg}; border: 1px solid ${pal.headBorder}; padding: 10px 14px; margin-bottom: 10px; }
  .kicker { font-size: 11pt; font-weight: bold; color: ${pal.kickerCol}; }
  h1 { font-size: 17pt; margin: 2px 0; color: ${pal.titleInk}; }
  .meta { font-size: 11pt; color: ${pal.subInk}; }
  table.log { width: 100%; border-collapse: collapse; font-size: 11pt; }
  table.log th { background: ${pal.thBg}; color: ${pal.thInk}; border: 1px solid ${pal.thBorder}; padding: 7px 6px; vertical-align: middle; }
  table.sigs { width: 100%; border-collapse: separate; border-spacing: 6px; margin-top: 14px; }
</style>
</head>
<body>
  <div class="banner">
    <div class="kicker">${th ? 'แบบรายงานการปฏิบัติงานประจำเดือนครูชาวต่างชาติ' : 'Foreign Teacher Monthly Work Log'}</div>
    <h1>${escapeHtml(teacherName)}</h1>
    <div class="meta">
      <strong>${th ? 'ผู้กรอกข้อมูล' : 'Submitted By'}:</strong> ${escapeHtml(submitterName || teacherName)} &nbsp;|&nbsp;
      <strong>${th ? 'ตำแหน่ง' : 'Position'}:</strong> ${escapeHtml(position || (th ? 'ครูชาวต่างชาติ' : 'Foreign Teacher'))}<br/>
      <strong>${th ? 'ประจำเดือน' : 'Month'}:</strong> ${escapeHtml(monthLabel)} (${escapeHtml(semesterLabelText)}) &nbsp;|&nbsp;
      ${th ? `วันปกติ ${weekdayCount} วัน · งานพิเศษ ${specialCount} รายการ` : `${weekdayCount} weekdays · ${specialCount} special duties`}
    </div>
  </div>
  <table class="log">
    <thead>
      <tr>
        <th style="width:6%; text-align:center;">${th ? 'ที่' : 'No.'}</th>
        <th style="width:19%; text-align:center;">${th ? 'วัน / วันที่' : 'Date & Day'}</th>
        <th style="width:14%; text-align:center;">${th ? 'เวลา' : 'Time'}</th>
        <th style="width:43%; text-align:left;">${th ? 'รายละเอียดงานที่ปฏิบัติ' : 'Work Details'}</th>
        <th style="width:18%; text-align:left;">${th ? 'หมายเหตุ' : 'Remarks'}</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <table class="sigs">
    <tr>
      ${sigCell(th ? 'ผู้กรอกข้อมูล' : 'Submitted By', submitterName || teacherName, position || (th ? 'ครูชาวต่างชาติ' : 'Foreign Teacher'))}
      ${sigCell(th ? 'ผู้รับรองคนที่ 1' : 'Certifier 1', certifier1Name, certifier1Role || (th ? 'ผู้รับรองคนที่ 1' : 'Certifier 1'))}
      ${sigCell(th ? 'ผู้รับรองคนที่ 2' : 'Certifier 2', certifier2Name, certifier2Role || (th ? 'ผู้รับรองคนที่ 2' : 'Certifier 2'))}
      ${sigCell(th ? 'ผู้รับรองคนที่ 3' : 'Certifier 3', certifier3Name, certifier3Role || (th ? 'ผู้รับรองคนที่ 3' : 'Certifier 3'))}
    </tr>
  </table>
</body>
</html>`;
}

export default function MonthlyWorkLogPanel({
  reports,
  scheduleData,
  semesterId,
  semesterLabelText,
  lang,
  theme,
  user,
  accessToken,
  onNotify,
  initialTeacherKey,
  initialMonthKey,
}: MonthlyWorkLogPanelProps) {
  const th = lang === 'th';
  const dark = theme === 'dark';
  const admin = isAdminEmail(user?.email);
  const safeSemesterId = SEMESTER_PATTERN.test(semesterId) ? semesterId : '2569-1';

  const [monthKey, setMonthKey] = useState<string>(() =>
    initialMonthKey && MONTH_PATTERN.test(initialMonthKey) ? initialMonthKey : currentMonthKey()
  );
  const [selectedTeacherKey, setSelectedTeacherKey] = useState<string>('');
  const [customTeacherName, setCustomTeacherName] = useState<string>('');
  const [logsByTeacher, setLogsByTeacher] = useState<Record<string, MonthlyWorkLogRecord>>({});

  // Editable form state for current selected teacher + month
  const [submitterName, setSubmitterName] = useState<string>('');
  const [position, setPosition] = useState<string>('');
  const [status, setStatus] = useState<'draft' | 'submitted' | 'verified'>('draft');
  const [entries, setEntries] = useState<WorkLogEntry[]>([]);
  const [certifiers, setCertifiers] = useState<DefaultCertifiers>(() => loadDefaultCertifiers(th));
  const [externalDocUrl, setExternalDocUrl] = useState<string>('');

  // Shared Google Sheet / Docs / Form link (Firestore worklog_settings/default)
  const [sharedDocUrl, setSharedDocUrl] = useState<string>('');
  const [sharedDocLabel, setSharedDocLabel] = useState<string>('');
  const [savingSharedLink, setSavingSharedLink] = useState<boolean>(false);

  // Shareable self-entry link controls
  const [shareScope, setShareScope] = useState<'teacher' | 'all'>('teacher');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Quick daily entry bar state
  const todayIso = useMemo(() => todayIsoDate(), []);
  const todayMonth = todayIso.slice(0, 7);
  const [quickTime, setQuickTime] = useState<string>('08:00 - 16:30');
  const [quickDetails, setQuickDetails] = useState<string>('');
  const [quickRemark, setQuickRemark] = useState<string>('');

  const [saving, setSaving] = useState(false);
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const appliedInitialTeacherRef = useRef(false);

  // Merge foreign teacher options from reports + any existing logs in this month
  const teacherOptions = useMemo(() => {
    const map = new Map<string, string>();
    reports.forEach((r) => map.set(r.key, r.name));
    (Object.values(logsByTeacher) as MonthlyWorkLogRecord[]).forEach((log) => {
      if (!map.has(log.teacherKey)) map.set(log.teacherKey, log.teacherName);
    });
    return Array.from(map.entries())
      .map(([key, name]) => ({ key, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [reports, logsByTeacher]);

  // Select deep-linked teacher first, otherwise default to first teacher
  useEffect(() => {
    if (teacherOptions.length === 0) return;
    if (initialTeacherKey && !appliedInitialTeacherRef.current) {
      const targetSlug = sanitizeSlug(initialTeacherKey);
      const matched = teacherOptions.find(
        (t) =>
          t.key === initialTeacherKey ||
          t.key.toLowerCase() === initialTeacherKey.toLowerCase() ||
          sanitizeSlug(t.key) === targetSlug
      );
      if (matched) {
        appliedInitialTeacherRef.current = true;
        setSelectedTeacherKey(matched.key);
        return;
      }
    }
    if (!selectedTeacherKey) {
      setSelectedTeacherKey(teacherOptions[0].key);
    }
  }, [selectedTeacherKey, teacherOptions, initialTeacherKey]);

  // Live Firestore listener for shared Google Sheet/Docs link settings
  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(
      doc(db, 'worklog_settings', 'default'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { sharedDocUrl?: string; sharedDocLabel?: string };
          setSharedDocUrl(typeof data.sharedDocUrl === 'string' ? data.sharedDocUrl : '');
          setSharedDocLabel(typeof data.sharedDocLabel === 'string' ? data.sharedDocLabel : '');
        } else {
          setSharedDocUrl('');
          setSharedDocLabel('');
        }
      },
      (err) => {
        console.error('worklog_settings listener error:', err);
        try {
          handleFirestoreError(err, OperationType.GET, 'worklog_settings/default');
        } catch {
          // handled gracefully
        }
      }
    );
    return () => unsub();
  }, [user]);

  // Live Firestore listener for selected month
  useEffect(() => {
    if (!user || !MONTH_PATTERN.test(monthKey)) return;
    const q = query(
      collection(db, 'monthly_work_logs'),
      where('monthKey', '==', monthKey),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const next: Record<string, MonthlyWorkLogRecord> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as Omit<MonthlyWorkLogRecord, 'id'>;
          if (data?.teacherKey) {
            next[data.teacherKey] = { id: d.id, ...data };
          }
        });
        setLogsByTeacher(next);
      },
      (err) => {
        console.error('monthly_work_logs listener error:', err);
        try {
          handleFirestoreError(err, OperationType.LIST, 'monthly_work_logs');
        } catch {
          // handled gracefully
        }
      }
    );
    return () => unsub();
  }, [user, monthKey]);

  const activeTeacherName = useMemo(() => {
    if (selectedTeacherKey === '__custom__') return cleanForeignName(customTeacherName).trim();
    return teacherOptions.find((t) => t.key === selectedTeacherKey)?.name || '';
  }, [selectedTeacherKey, customTeacherName, teacherOptions]);

  const activeTeacherKey = useMemo(() => {
    if (selectedTeacherKey === '__custom__') {
      const cleaned = cleanForeignName(customTeacherName).trim();
      return cleaned ? nameKey(cleaned) || sanitizeSlug(cleaned) : '';
    }
    return selectedTeacherKey;
  }, [selectedTeacherKey, customTeacherName]);

  const existingRecord = activeTeacherKey ? logsByTeacher[activeTeacherKey] : undefined;

  // Populate editor whenever teacher or month or existing record changes
  useEffect(() => {
    if (!activeTeacherKey) return;
    if (existingRecord) {
      setSubmitterName(existingRecord.submitterName || existingRecord.teacherName);
      setPosition(existingRecord.position || (th ? 'ครูชาวต่างชาติ' : 'Foreign Teacher'));
      setStatus(existingRecord.status || 'draft');
      setEntries(mergeWithMonthWeekdays(monthKey, Array.isArray(existingRecord.entries) ? existingRecord.entries : []));
      setExternalDocUrl(existingRecord.externalDocUrl || '');
      setCertifiers({
        certifier1Name: existingRecord.certifier1Name || '',
        certifier1Role: existingRecord.certifier1Role || (th ? 'หัวหน้ากลุ่มสาระการเรียนรู้ภาษาต่างประเทศ' : 'Head of Foreign Languages Dept.'),
        certifier2Name: existingRecord.certifier2Name || '',
        certifier2Role: existingRecord.certifier2Role || (th ? 'รองผู้อำนวยการกลุ่มบริหารวิชาการ' : 'Deputy Director of Academic Affairs'),
        certifier3Name: existingRecord.certifier3Name || '',
        certifier3Role: existingRecord.certifier3Role || (th ? 'ผู้อำนวยการโรงเรียน' : 'School Director'),
      });
    } else {
      const defCerts = loadDefaultCertifiers(th);
      setSubmitterName(activeTeacherName || user?.displayName || '');
      setPosition(th ? 'ครูชาวต่างชาติ · กลุ่มสาระการเรียนรู้ภาษาต่างประเทศ' : 'Foreign Teacher · Foreign Languages Dept.');
      setStatus('draft');
      setEntries(generateMonthWeekdays(monthKey));
      setExternalDocUrl('');
      setCertifiers(defCerts);
    }
  }, [activeTeacherKey, monthKey, existingRecord?.id]);

  // Sync quick daily entry inputs with today's row (including when edited in table or auto-filled from timetable)
  const todayEntry = useMemo(() => entries.find((e) => e.date === todayIso), [entries, todayIso]);
  useEffect(() => {
    if (todayEntry) {
      setQuickTime(todayEntry.timeRange || '08:00 - 16:30');
      setQuickDetails(todayEntry.details || '');
      setQuickRemark(todayEntry.remark || '');
    } else {
      setQuickTime('08:00 - 16:30');
      setQuickDetails('');
      setQuickRemark('');
    }
  }, [activeTeacherKey, monthKey, existingRecord?.id, todayIso, todayEntry?.timeRange, todayEntry?.details, todayEntry?.remark]);

  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const base = `${window.location.origin}${window.location.pathname}`;
    const params = new URLSearchParams();
    params.set('view', 'worklog');
    if (shareScope === 'teacher' && activeTeacherKey) {
      params.set('teacher', activeTeacherKey);
    }
    return `${base}?${params.toString()}`;
  }, [shareScope, activeTeacherKey]);

  const copyToClipboard = async (text: string, key: string, labelTh: string, labelEn: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
      onNotify?.(th ? labelTh : labelEn);
    } catch {
      onNotify?.(th ? 'ไม่สามารถคัดลอกได้ กรุณาคัดลอกจากช่องข้อความ' : 'Copy failed — please copy from the input box');
    }
  };

  const handleSaveSharedDocLink = async () => {
    if (!admin || !user?.uid) return;
    const trimmedUrl = sharedDocUrl.trim();
    if (trimmedUrl && !isValidHttpsUrl(trimmedUrl)) {
      onNotify?.(th ? 'กรุณาใส่ลิงก์ที่ขึ้นต้นด้วย https:// และไม่มีเว้นวรรค' : 'Please enter a valid https:// URL without spaces');
      return;
    }
    setSavingSharedLink(true);
    try {
      await setDoc(doc(db, 'worklog_settings', 'default'), {
        sharedDocUrl: trimmedUrl.slice(0, 500),
        sharedDocLabel: sharedDocLabel.trim().slice(0, 120),
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
      onNotify?.(th ? 'บันทึกลิงก์ Google Sheet / Docs กลางเรียบร้อยแล้ว' : 'Shared Google Sheet / Docs link saved');
    } catch (err) {
      console.error('Failed saving shared worklog link:', err);
      try {
        handleFirestoreError(err, OperationType.WRITE, 'worklog_settings/default');
      } catch {
        // handled gracefully
      }
      onNotify?.(th ? 'บันทึกลิงก์กลางไม่สำเร็จ' : 'Could not save shared link');
    } finally {
      setSavingSharedLink(false);
    }
  };

  const handleFillTodayFromSchedule = () => {
    if (!activeTeacherKey) return;
    const dow = getWeekdayIndex(todayIso);
    const dutiesByDow = parseScheduleDutiesByWeekday(scheduleData?.values || [], activeTeacherKey);
    const duty = dutiesByDow[dow];
    if (!duty) {
      onNotify?.(
        th
          ? 'ไม่พบคาบสอนของครูท่านนี้ในวันนี้ตามตารางสอน'
          : 'No scheduled classes found for this teacher today'
      );
      return;
    }
    setQuickDetails(duty.summary);
    onNotify?.(th ? 'ดึงคาบสอนวันนี้จากตารางสอนแล้ว' : "Loaded today's classes from timetable");
  };

  // Actions on table rows
  const handleGenerateWeekdays = () => {
    const generated = generateMonthWeekdays(monthKey);
    const byDate = new Map<string, WorkLogEntry>(entries.map((e) => [e.date, e]));
    const merged: WorkLogEntry[] = generated.map((g) => byDate.get(g.date) || g);
    // Keep any extra special rows (weekends / extra duties)
    const genDates = new Set(generated.map((g) => g.date));
    entries.forEach((e) => {
      if (!genDates.has(e.date)) merged.push(e);
    });
    merged.sort((a, b) => a.date.localeCompare(b.date));
    setEntries(merged.slice(0, 45));
    onNotify?.(th ? 'สร้างแถววันจันทร์–ศุกร์ทั้งเดือนแล้ว' : 'Generated all Mon–Fri dates for the month');
  };

  const handleAutoFillFromSchedule = () => {
    if (!activeTeacherKey) return;
    const dutiesByDow = parseScheduleDutiesByWeekday(scheduleData?.values || [], activeTeacherKey);
    if (Object.keys(dutiesByDow).length === 0) {
      onNotify?.(th ? 'ไม่พบตารางสอนของครูท่านนี้ในภาคเรียนนี้' : 'No timetable found for this teacher this semester');
      return;
    }
    const baseRows = entries.length > 0 ? entries : generateMonthWeekdays(monthKey);
    let filledCount = 0;
    const updated = baseRows.map((row) => {
      if (row.dayType === 'special') return row;
      const dow = getWeekdayIndex(row.date);
      const duty = dutiesByDow[dow];
      if (!duty) return row;
      filledCount++;
      return {
        ...row,
        details: row.details.trim() ? row.details : duty.summary,
      };
    });
    setEntries(updated);
    onNotify?.(
      th
        ? `ดึงตารางสอนลงในรายละเอียดงานแล้ว (${filledCount} วัน)`
        : `Auto-filled timetable details into ${filledCount} weekday rows`
    );
  };

  const handleAddRow = (dayType: 'weekday' | 'special') => {
    if (entries.length >= 45) {
      onNotify?.(th ? 'เพิ่มได้สูงสุด 45 รายการต่อเดือน' : 'Maximum 45 rows per month');
      return;
    }
    const defaultDate = `${monthKey}-01`;
    const lastDate = entries.length > 0 ? entries[entries.length - 1].date : defaultDate;
    setEntries((prev) => [
      ...prev,
      {
        id: `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        date: DATE_PATTERN.test(lastDate) ? lastDate : defaultDate,
        dayType,
        timeRange: dayType === 'special' ? '08:30 - 15:30' : '08:00 - 16:30',
        details: '',
        remark: dayType === 'special' ? (th ? 'งานพิเศษ / กิจกรรมเสริม' : 'Special Duty / Event') : '',
      },
    ]);
  };

  const handleUpdateRow = (id: string, patch: Partial<WorkLogEntry>) => {
    setEntries((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, ...patch };
        if (patch.date && DATE_PATTERN.test(patch.date)) {
          const dow = getWeekdayIndex(patch.date);
          if (dow === 0 || dow === 6) next.dayType = 'special';
        }
        return next;
      })
    );
  };

  const handleRemoveRow = (id: string) => {
    setEntries((prev) => prev.filter((r) => r.id !== id));
  };

  const handleSave = async (
    targetStatus?: 'draft' | 'submitted' | 'verified',
    overrideEntries?: WorkLogEntry[],
    customNotify?: { th: string; en: string }
  ) => {
    if (!user?.uid) return;
    if (!activeTeacherKey || !activeTeacherName) {
      onNotify?.(th ? 'กรุณาเลือกหรือระบุชื่อครูต่างชาติ' : 'Please select or enter a teacher name');
      return;
    }
    const trimmedExtUrl = admin
      ? externalDocUrl.trim()
      : (existingRecord?.externalDocUrl || '').trim();
    if (admin && trimmedExtUrl && !isValidHttpsUrl(trimmedExtUrl)) {
      onNotify?.(
        th
          ? 'ลิงก์ Google Sheet / Docs ของครูต้องขึ้นต้นด้วย https:// และไม่มีเว้นวรรค'
          : 'Google Sheet / Docs link must start with https:// and contain no spaces'
      );
      return;
    }

    const finalStatus = targetStatus || status;
    const docId = makeWorkLogDocId(monthKey, activeTeacherKey);
    const sourceEntries = overrideEntries ?? entries;
    // Compact storage: omit empty weekday placeholder rows when persisting to Firestore (~70-85% smaller docs)
    const cleanedEntries: WorkLogEntry[] = compactEntriesForCloud(sourceEntries, monthKey);

    saveDefaultCertifiers(certifiers);
    setSaving(true);
    try {
      const mutableFields = {
        semesterId: safeSemesterId,
        teacherName: activeTeacherName.slice(0, 120),
        submitterName: (submitterName.trim() || activeTeacherName).slice(0, 120),
        position: position.trim().slice(0, 120),
        status: finalStatus,
        entries: cleanedEntries,
        certifier1Name: certifiers.certifier1Name.trim().slice(0, 120),
        certifier1Role: certifiers.certifier1Role.trim().slice(0, 120),
        certifier2Name: certifiers.certifier2Name.trim().slice(0, 120),
        certifier2Role: certifiers.certifier2Role.trim().slice(0, 120),
        certifier3Name: certifiers.certifier3Name.trim().slice(0, 120),
        certifier3Role: certifiers.certifier3Role.trim().slice(0, 120),
        externalDocUrl: trimmedExtUrl.slice(0, 500),
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      };

      if (existingRecord && existingRecord.id === docId) {
        await updateDoc(doc(db, 'monthly_work_logs', docId), mutableFields);
      } else {
        await setDoc(doc(db, 'monthly_work_logs', docId), {
          ...mutableFields,
          monthKey,
          teacherKey: activeTeacherKey.slice(0, 120),
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });
      }
      setStatus(finalStatus);
      // Non-blocking auto-backup to linked Google Sheet (only filled entries)
      if (accessToken && cleanedEntries.length > 0) {
        const ts = formatBackupTimestamp();
        const backupRows = cleanedEntries.map((entry) => [
          ts,
          safeSemesterId,
          monthKey,
          activeTeacherName,
          entry.date,
          entry.dayType === 'special' ? 'Special/Weekend' : 'Weekday',
          entry.timeRange || '',
          entry.details || '',
          entry.remark || '',
          mutableFields.submitterName,
          finalStatus,
        ]);
        void appendBackupRows(accessToken, 'monthly_work_logs', backupRows);
      }
      onNotify?.(
        customNotify
          ? th
            ? customNotify.th
            : customNotify.en
          : finalStatus === 'verified'
          ? th
            ? 'รับรองบันทึกการทำงานประจำเดือนแล้ว'
            : 'Monthly work log verified'
          : finalStatus === 'submitted'
          ? th
            ? 'ส่งบันทึกการทำงานประจำเดือนเรียบร้อยแล้ว'
            : 'Monthly work log submitted'
          : th
          ? 'บันทึกฉบับร่างเรียบร้อยแล้ว'
          : 'Draft saved'
      );
    } catch (err) {
      console.error('Failed saving monthly work log:', err);
      try {
        handleFirestoreError(err, OperationType.WRITE, `monthly_work_logs/${docId}`);
      } catch {
        // handled gracefully
      }
      onNotify?.(th ? 'บันทึกไม่สำเร็จ (ตรวจสอบสิทธิ์หรือลองใหม่อีกครั้ง)' : 'Could not save work log');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickSaveToday = async () => {
    if (!canEditExisting || !activeTeacherKey) return;
    if (!quickDetails.trim()) {
      onNotify?.(th ? 'กรุณากรอกรายละเอียดงานของวันนี้ก่อนบันทึก' : "Please enter today's work details before saving");
      return;
    }
    const dow = getWeekdayIndex(todayIso);
    const isWeekend = dow === 0 || dow === 6;
    const baseEntries = entries.length > 0 ? entries : generateMonthWeekdays(monthKey);
    const existsIdx = baseEntries.findIndex((e) => e.date === todayIso);
    let nextEntries: WorkLogEntry[];
    if (existsIdx >= 0) {
      nextEntries = baseEntries.map((row, idx) =>
        idx === existsIdx
          ? {
              ...row,
              timeRange: quickTime.trim() || '08:00 - 16:30',
              details: quickDetails.trim(),
              remark: quickRemark.trim(),
            }
          : row
      );
    } else {
      nextEntries = [
        ...baseEntries,
        {
          id: `row_${todayIso}`,
          date: todayIso,
          dayType: isWeekend ? 'special' : 'weekday',
          timeRange: quickTime.trim() || '08:00 - 16:30',
          details: quickDetails.trim(),
          remark: quickRemark.trim(),
        },
      ]
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 45);
    }
    setEntries(nextEntries);
    await handleSave(undefined, nextEntries, {
      th: `บันทึกงานวันนี้ (${formatDateDisplay(todayIso, true)}) เรียบร้อยแล้ว`,
      en: `Saved today's work log (${formatDateDisplay(todayIso, false)})`,
    });
  };

  const handleDeleteLog = async () => {
    if (!existingRecord) return;
    setSaving(true);
    try {
      await deleteDoc(doc(db, 'monthly_work_logs', existingRecord.id));
      setEntries(generateMonthWeekdays(monthKey));
      setStatus('draft');
      onNotify?.(th ? 'ลบบันทึกเดือนนี้แล้ว' : 'Monthly work log deleted');
    } catch (err) {
      console.error('Failed deleting work log:', err);
      onNotify?.(th ? 'ลบไม่สำเร็จ (เฉพาะผู้สร้างหรือแอดมิน)' : 'Delete failed (creator or admin only)');
    } finally {
      setSaving(false);
    }
  };

  // Direct sync of filled work-log rows into the linked Google Sheet (keeps primary archive in Sheets, not Firestore)
  const targetGoogleSheetId = useMemo(
    () => extractGoogleSheetId(externalDocUrl) || extractGoogleSheetId(sharedDocUrl),
    [externalDocUrl, sharedDocUrl]
  );

  const handleSyncToGoogleSheet = async () => {
    if (!admin) {
      onNotify?.(th ? 'เฉพาะครูแอดมินเท่านั้นที่ส่งข้อมูลเข้า Google Sheet ได้' : 'Only admin teachers can sync to Google Sheets');
      return;
    }
    if (!accessToken) {
      onNotify?.(th ? 'กรุณาเข้าสู่ระบบด้วยบัญชี Google ใหม่เพื่อส่งข้อมูลเข้า Google Sheet' : 'Please sign in with Google to sync directly to Google Sheets');
      return;
    }
    if (!targetGoogleSheetId) {
      onNotify?.(
        th
          ? 'กรุณาแปะลิงก์ Google Sheet (docs.google.com/spreadsheets/d/...) ก่อนกดส่งข้อมูล'
          : 'Please paste a Google Sheet link first before syncing'
      );
      return;
    }
    const filledRows = compactEntriesForCloud(entries, monthKey);
    if (filledRows.length === 0) {
      onNotify?.(th ? 'ยังไม่มีรายการงานที่กรอกสำหรับส่งเข้า Google Sheet' : 'No filled work log rows to sync yet');
      return;
    }
    setSyncingSheet(true);
    try {
      const syncedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const payload: string[][] = filledRows.map((row) => [
        monthKey,
        activeTeacherName,
        row.date,
        row.dayType === 'special' ? (th ? 'งานพิเศษ' : 'Special') : th ? 'ปกติ' : 'Weekday',
        row.timeRange,
        row.details,
        row.remark,
        submitterName.trim() || activeTeacherName,
        status,
        syncedAt,
      ]);
      const ok = await appendSpreadsheetData(accessToken, targetGoogleSheetId, 'A:J', payload);
      if (ok) {
        onNotify?.(
          th
            ? `ส่งข้อมูล ${filledRows.length} รายการเข้า Google Sheet เรียบร้อยแล้ว`
            : `Appended ${filledRows.length} rows directly to Google Sheet`
        );
      } else {
        onNotify?.(
          th
            ? 'ส่งเข้า Google Sheet ไม่สำเร็จ (ตรวจสอบว่าบัญชีนี้มีสิทธิ์แก้ไขชีตดังกล่าว)'
            : 'Could not append to Google Sheet (check edit permission on that sheet)'
        );
      }
    } finally {
      setSyncingSheet(false);
    }
  };

  const handleExportPdf = async () => {
    if (!activeTeacherName) {
      onNotify?.(th ? 'กรุณาเลือกชื่อครูต่างชาติก่อนส่งออก PDF' : 'Please select a teacher before exporting PDF');
      return;
    }
    setExportingPdf(true);
    try {
      const pages = buildMonthlyWorkLogPdfPages({
        teacherName: activeTeacherName,
        submitterName: submitterName.trim() || activeTeacherName,
        position: position.trim() || (th ? 'ครูชาวต่างชาติ' : 'Foreign Teacher'),
        monthKey,
        semesterLabelText,
        entries,
        ...certifiers,
        th,
      });
      const { blob, preview } = await elementsToPdfBlob(pages, { orientation: 'portrait', scale: 2 });
      let previewBlob: Blob | undefined;
      try {
        previewBlob = preview ? await (await fetch(preview)).blob() : undefined;
      } catch {
        previewBlob = undefined;
      }
      const safeName = activeTeacherName.replace(/[^0-9A-Za-z]+/g, '_');
      requestExport({
        filename: `WorkLog_${safeName}_${monthKey}.pdf`,
        blob,
        previewImage: previewBlob,
        title: th
          ? `แบบฟอร์มบันทึกการทำงานประจำเดือน (${formatMonthLabel(monthKey, true)})`
          : `Monthly Work Log (${formatMonthLabel(monthKey, false)})`,
      });
    } catch (err) {
      console.error('Work log PDF export failed:', err);
      reportExportError(String((err as any)?.message || err));
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportSheet = () => {
    if (!activeTeacherName) {
      onNotify?.(th ? 'กรุณาเลือกชื่อครูต่างชาติก่อนดาวน์โหลด Sheets' : 'Please select a teacher before exporting Sheets');
      return;
    }
    try {
      const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
      const monthLabel = formatMonthLabel(monthKey, th);
      const rows: unknown[][] = [
        [th ? 'แบบรายงานการปฏิบัติงานประจำเดือนครูชาวต่างชาติ' : 'Monthly Foreign Teacher Work Log'],
        [th ? 'ครูต่างชาติ' : 'Foreign Teacher', activeTeacherName, th ? 'ประจำเดือน' : 'Month', monthLabel, semesterLabelText],
        [th ? 'ผู้กรอกข้อมูล' : 'Submitted By', submitterName.trim() || activeTeacherName, th ? 'ตำแหน่ง' : 'Position', position.trim() || (th ? 'ครูชาวต่างชาติ' : 'Foreign Teacher')],
        [],
        [
          th ? 'ที่' : 'No.',
          th ? 'วัน / วันที่' : 'Date & Day',
          th ? 'ประเภทวัน' : 'Day Type',
          th ? 'เวลา' : 'Time',
          th ? 'รายละเอียดงานที่ปฏิบัติ' : 'Work Details',
          th ? 'หมายเหตุ' : 'Remarks',
        ],
        ...sorted.map((e, idx) => [
          idx + 1,
          formatDateDisplay(e.date, th),
          e.dayType === 'special' ? (th ? 'งานพิเศษ' : 'Special') : th ? 'วันปกติ (จ.-ศ.)' : 'Weekday',
          e.timeRange || '',
          e.details || '',
          e.remark || '',
        ]),
        [],
        [th ? 'ผู้ลงชื่อ / ผู้รับรอง' : 'Signatures', th ? 'ชื่อ-สกุล' : 'Full Name', th ? 'ตำแหน่ง' : 'Position / Role'],
        [th ? 'ผู้กรอกข้อมูล / ผู้รายงาน' : 'Submitted By', submitterName.trim() || activeTeacherName, position.trim() || (th ? 'ครูชาวต่างชาติ' : 'Foreign Teacher')],
        [th ? 'ผู้รับรองคนที่ 1' : 'Certifier 1', certifiers.certifier1Name, certifiers.certifier1Role],
        [th ? 'ผู้รับรองคนที่ 2' : 'Certifier 2', certifiers.certifier2Name, certifiers.certifier2Role],
        [th ? 'ผู้รับรองคนที่ 3' : 'Certifier 3', certifiers.certifier3Name, certifiers.certifier3Role],
      ];
      const blob = rowsToXlsxBlob(rows, `WorkLog_${monthKey}`);
      const safeName = activeTeacherName.replace(/[^0-9A-Za-z]+/g, '_');
      requestExport({
        filename: `WorkLog_${safeName}_${monthKey}.xlsx`,
        blob,
        previewRows: rows.slice(4, 24),
        title: th
          ? `ไฟล์ตารางงานประจำเดือน Excel / Google Sheets (${monthLabel})`
          : `Monthly Work Log Spreadsheet (${monthLabel})`,
        note: th
          ? 'เปิดใช้งานได้ทั้ง Microsoft Excel และอัปโหลดเข้า Google Sheets ได้ทันที'
          : 'Opens directly in Microsoft Excel and Google Sheets',
      });
    } catch (err) {
      console.error('Work log Sheet export failed:', err);
      reportExportError(String((err as any)?.message || err));
    }
  };

  const handleExportDoc = () => {
    if (!activeTeacherName) {
      onNotify?.(th ? 'กรุณาเลือกชื่อครูต่างชาติก่อนดาวน์โหลด Docs' : 'Please select a teacher before exporting Docs');
      return;
    }
    try {
      const html = buildMonthlyWorkLogDocHtml({
        teacherName: activeTeacherName,
        submitterName: submitterName.trim() || activeTeacherName,
        position: position.trim() || (th ? 'ครูชาวต่างชาติ' : 'Foreign Teacher'),
        monthKey,
        semesterLabelText,
        entries,
        ...certifiers,
        th,
      });
      const blob = new Blob(['\uFEFF' + html], { type: 'application/msword;charset=utf-8' });
      const safeName = activeTeacherName.replace(/[^0-9A-Za-z]+/g, '_');
      const monthLabel = formatMonthLabel(monthKey, th);
      const previewRows: unknown[][] = [
        [th ? 'วัน / วันที่' : 'Date', th ? 'เวลา' : 'Time', th ? 'รายละเอียดงาน' : 'Work Details', th ? 'หมายเหตุ' : 'Remarks'],
        ...[...entries]
          .sort((a, b) => a.date.localeCompare(b.date))
          .slice(0, 12)
          .map((e) => [formatDateDisplay(e.date, th), e.timeRange || '—', e.details || '—', e.remark || '—']),
      ];
      requestExport({
        filename: `WorkLog_${safeName}_${monthKey}.doc`,
        blob,
        previewRows,
        title: th
          ? `ไฟล์เอกสาร Word / Google Docs (${monthLabel})`
          : `Monthly Work Log Document (${monthLabel})`,
        note: th
          ? 'เปิดแก้ไขต่อได้ทั้งใน Microsoft Word และ Google Docs พร้อมตารางและช่องลงชื่อครบ 4 คน'
          : 'Editable in Microsoft Word and Google Docs with full table and 4-person signature block',
      });
    } catch (err) {
      console.error('Work log Doc export failed:', err);
      reportExportError(String((err as any)?.message || err));
    }
  };

  const canEditExisting = !existingRecord || admin || existingRecord.createdBy === user?.uid;
  const weekdayCount = entries.filter((e) => e.dayType === 'weekday').length;
  const specialCount = entries.filter((e) => e.dayType === 'special').length;
  const filledCount = entries.filter((e) => e.details.trim().length > 0).length;

  const cardCls = dark
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white border-slate-100 text-slate-900 shadow-sm shadow-slate-200/20';
  const subCls = dark ? 'text-slate-400' : 'text-slate-500';

  const statusMeta = (st?: 'draft' | 'submitted' | 'verified') => {
    if (st === 'verified') {
      return {
        label: th ? 'รับรอง' : 'Verified',
        cls: dark ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-700',
      };
    }
    if (st === 'submitted') {
      return {
        label: th ? 'ส่งแล้ว' : 'Sent',
        cls: dark ? 'bg-sky-950/60 border-sky-700 text-sky-300' : 'bg-sky-50 border-sky-200 text-sky-700',
      };
    }
    if (st === 'draft') {
      return {
        label: th ? 'ร่าง' : 'Draft',
        cls: dark ? 'bg-amber-950/60 border-amber-700 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-700',
      };
    }
    return {
      label: th ? 'ยังไม่เริ่ม' : 'Empty',
      cls: dark ? 'bg-slate-800 border-slate-700 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-500',
    };
  };

  const buildWorkLogHistoryFromRecords = (records: MonthlyWorkLogRecord[]): HistoryRecord[] => {
    const out: HistoryRecord[] = [];
    records.forEach((log) => {
      const stLabel =
        log.status === 'verified'
          ? th
            ? 'รับรองแล้ว'
            : 'Verified'
          : log.status === 'submitted'
          ? th
            ? 'ส่งแล้ว'
            : 'Submitted'
          : th
          ? 'ฉบับร่าง'
          : 'Draft';
      const list = Array.isArray(log.entries) ? log.entries : [];
      list.forEach((entry, idx) => {
        if (!entry.details?.trim() && !entry.remark?.trim() && entry.dayType !== 'special') return;
        const dayTypeText = entry.dayType === 'special' ? (th ? 'วันหยุด/พิเศษ' : 'Special') : th ? 'วันทำการ' : 'Weekday';
        out.push({
          id: `${log.id}_${entry.id || idx}`,
          date: entry.date || `${log.monthKey}-01`,
          semester: log.semesterId,
          person: log.teacherName,
          status: log.status,
          statusLabel: stLabel,
          title: `${log.teacherName} — ${entry.details || (th ? 'บันทึกงาน' : 'Work entry')}`,
          detail: entry.remark || '',
          columns: [
            { label: th ? 'เดือน' : 'Month', value: log.monthKey },
            { label: th ? 'เวลา' : 'Time', value: entry.timeRange || '—' },
            { label: th ? 'ประเภทวัน' : 'Type', value: dayTypeText },
            { label: th ? 'ผู้บันทึก' : 'Submitter', value: log.submitterName || log.teacherName },
          ],
          backupRowWithoutTimestamp: [
            log.semesterId || '',
            log.monthKey || '',
            log.teacherName || '',
            entry.date || '',
            entry.dayType === 'special' ? 'Special/Weekend' : 'Weekday',
            entry.timeRange || '',
            entry.details || '',
            entry.remark || '',
            log.submitterName || log.teacherName || '',
            log.status || 'draft',
          ],
        });
      });
    });
    return out.sort((a, b) => b.date.localeCompare(a.date));
  };

  const worklogHistoryRecords = useMemo(
    () => buildWorkLogHistoryFromRecords(Object.values(logsByTeacher) as MonthlyWorkLogRecord[]),
    [logsByTeacher, th]
  );

  const loadAllWorklogHistory = async (): Promise<HistoryRecord[]> => {
    try {
      const snap = await getDocs(
        query(collection(db, 'monthly_work_logs'), where('monthKey', '>=', '2000-01'), limit(300))
      );
      const allLogs: MonthlyWorkLogRecord[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<MonthlyWorkLogRecord, 'id'>),
      }));
      return buildWorkLogHistoryFromRecords(allLogs);
    } catch (err) {
      console.error('Failed loading full worklog history:', err);
      return worklogHistoryRecords;
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <SectionBackupHistoryBar
        sectionKey="monthly_work_logs"
        records={worklogHistoryRecords}
        loadAllHistory={loadAllWorklogHistory}
        accessToken={accessToken}
        user={user}
        lang={lang}
        theme={theme}
        onNotify={onNotify}
      />
      {/* Monthly Submission Overview Strip */}
      <div className={cn('rounded-2xl sm:rounded-[2rem] border p-3.5 sm:p-5', cardCls)}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-purple-100/70 dark:border-slate-800">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div
              className={cn(
                'w-9 h-9 rounded-xl flex items-center justify-center shrink-0',
                dark ? 'bg-indigo-500/15 text-indigo-300' : 'bg-indigo-50 text-indigo-600'
              )}
            >
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black leading-tight">
                {th ? 'บันทึกการทำงานรายเดือน' : 'Monthly Work Log'}
              </h3>
              <p className={cn('text-[11px] font-semibold mt-0.5 truncate', subCls)}>
                {th
                  ? 'กรอกได้ทุกวัน · ส่งออก Docs, Sheets, PDF'
                  : 'Daily self-entry · Export Docs, Sheets & PDF'}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0 w-full md:w-auto">
            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <Calendar className={cn('w-3.5 h-3.5 shrink-0', subCls)} />
              <input
                type="month"
                value={monthKey}
                onChange={(e) => {
                  if (MONTH_PATTERN.test(e.target.value)) setMonthKey(e.target.value);
                }}
                className={cn(
                  'h-9 px-3 rounded-xl border text-xs font-black outline-none flex-1 sm:flex-initial',
                  dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-purple-50/50 border-purple-200 text-purple-900'
                )}
              />
            </div>

            <div className="grid grid-cols-3 sm:flex items-center gap-1.5 w-full sm:w-auto">
              <button
                type="button"
                disabled={!activeTeacherName}
                onClick={handleExportDoc}
                className="h-9 px-2.5 sm:px-3 rounded-xl text-xs font-black bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                title={th ? 'ดาวน์โหลดเป็นไฟล์ Word / Google Docs (.doc)' : 'Download as Word / Google Docs (.doc)'}
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span>Docs</span>
              </button>

              <button
                type="button"
                disabled={!activeTeacherName}
                onClick={handleExportSheet}
                className="h-9 px-2.5 sm:px-3 rounded-xl text-xs font-black bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                title={th ? 'ดาวน์โหลดเป็นไฟล์ Excel / Google Sheets (.xlsx)' : 'Download as Excel / Google Sheets (.xlsx)'}
              >
                <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                <span>Sheets</span>
              </button>

              <button
                type="button"
                disabled={exportingPdf || !activeTeacherName}
                onClick={handleExportPdf}
                className="h-9 px-2.5 sm:px-3 rounded-xl text-xs font-black bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                title={th ? 'ดาวน์โหลดเป็นไฟล์ PDF พร้อมลงชื่อ' : 'Download as A4 PDF Form'}
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>{exportingPdf ? (th ? 'สร้าง...' : '...') : 'PDF'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Teacher Status Chips for Selected Month */}
        {teacherOptions.length > 0 && (
          <div className="mt-3">
            <div className={cn('text-[11px] font-black mb-2 flex items-center justify-between gap-2', subCls)}>
              <span className="truncate">
                {th
                  ? `รายชื่อ · ${formatMonthLabel(monthKey, true)}`
                  : `${formatMonthLabel(monthKey, false)} · Teachers`}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <span className="tabular-nums">
                  {Object.values(logsByTeacher).filter((l: any) => l.status === 'submitted' || l.status === 'verified').length} / {teacherOptions.length}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedTeacherKey('__custom__')}
                  className={cn(
                    'px-2 py-0.5 rounded-lg border border-dashed text-[10.5px] font-black inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors',
                    selectedTeacherKey === '__custom__'
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : dark
                      ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                      : 'border-purple-200 text-purple-600 hover:bg-purple-50'
                  )}
                >
                  <Plus className="w-3 h-3 shrink-0" />
                  <span>{th ? 'ชื่ออื่น' : 'Other'}</span>
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {teacherOptions.map((t) => {
                const rec = logsByTeacher[t.key];
                const meta = statusMeta(rec?.status);
                const isActive = selectedTeacherKey === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setSelectedTeacherKey(t.key)}
                    title={t.name}
                    className={cn(
                      'w-full px-3 py-2 rounded-xl border text-[11px] font-black flex items-center justify-between gap-2 cursor-pointer transition-all min-w-0',
                      isActive
                        ? dark
                          ? 'bg-indigo-600 text-white border-indigo-500'
                          : 'bg-indigo-600 text-white border-indigo-600'
                        : dark
                        ? 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-indigo-500/60'
                        : 'bg-slate-50/70 border-slate-200 text-slate-700 hover:border-indigo-300'
                    )}
                  >
                    <span className="truncate">{t.name}</span>
                    <span
                      className={cn(
                        'px-1.5 py-0.5 rounded-md text-[9.5px] font-black border whitespace-nowrap shrink-0',
                        isActive ? 'bg-white/20 text-white border-white/25' : meta.cls
                      )}
                    >
                      {meta.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Shareable Self-Entry Link Card */}
      <div className={cn('rounded-2xl sm:rounded-[2rem] border p-3.5 sm:p-4 flex flex-col gap-2.5', cardCls)}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={cn(
                'w-8 h-8 rounded-xl flex items-center justify-center shrink-0',
                dark ? 'bg-purple-500/15 text-purple-300' : 'bg-purple-50 text-purple-600'
              )}
            >
              <Share2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h4 className="text-xs font-black leading-tight">
                {th ? 'ลิงก์ให้ครูกรอกเอง' : 'Self-Entry Link'}
              </h4>
              <p className={cn('text-[10.5px] font-semibold truncate', subCls)}>
                {th
                  ? 'ส่งครั้งเดียว ใช้กรอกซ้ำได้ทุกวันทุกเดือน'
                  : 'Reusable daily link · opens current month'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:inline-flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShareScope('teacher')}
              className={cn(
                'px-2.5 py-1.5 sm:py-1 rounded-xl text-[11px] font-black border cursor-pointer transition-colors truncate',
                shareScope === 'teacher'
                  ? 'bg-purple-600 text-white border-purple-600'
                  : dark
                  ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                  : 'border-purple-200 text-purple-700 hover:bg-purple-50'
              )}
              title={activeTeacherName || ''}
            >
              {th
                ? `เฉพาะ: ${activeTeacherName ? activeTeacherName.split(' ')[0] : 'ครูที่เลือก'}`
                : `Personal${activeTeacherName ? `: ${activeTeacherName.split(' ').slice(0, 2).join(' ')}` : ''}`}
            </button>
            <button
              type="button"
              onClick={() => setShareScope('all')}
              className={cn(
                'px-2.5 py-1.5 sm:py-1 rounded-xl text-[11px] font-black border cursor-pointer transition-colors whitespace-nowrap',
                shareScope === 'all'
                  ? 'bg-purple-600 text-white border-purple-600'
                  : dark
                  ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                  : 'border-purple-200 text-purple-700 hover:bg-purple-50'
              )}
            >
              {th ? 'ลิงก์รวมทุกครู' : 'All Teachers'}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <input
            type="text"
            readOnly
            value={shareUrl}
            onClick={(e) => (e.currentTarget as HTMLInputElement).select()}
            className={cn(
              'flex-1 min-w-0 h-9 px-3 rounded-xl border text-[11px] font-bold outline-none',
              dark ? 'bg-slate-950 border-slate-700 text-slate-200' : 'bg-purple-50/40 border-purple-200 text-slate-700'
            )}
          />
          <button
            type="button"
            onClick={() =>
              copyToClipboard(
                shareUrl,
                'share-link',
                'คัดลอกลิงก์สำหรับแชร์ให้ครูแล้ว',
                'Self-entry link copied!'
              )
            }
            className={cn(
              'h-9 px-3 rounded-xl text-xs font-black inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors whitespace-nowrap',
              copiedKey === 'share-link'
                ? 'bg-emerald-600 text-white'
                : 'bg-indigo-600 text-white hover:bg-indigo-700'
            )}
          >
            {copiedKey === 'share-link' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedKey === 'share-link' ? (th ? 'คัดลอกแล้ว' : 'Copied') : th ? 'คัดลอก' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {/* Main Editable Form Card */}
      <div className={cn('rounded-2xl sm:rounded-[2rem] border p-3.5 sm:p-5 flex flex-col gap-3.5 sm:gap-4', cardCls)}>
        {/* Quick Daily Entry Bar ("Log Today's Work") */}
        {canEditExisting && activeTeacherKey && (
          <div
            className={cn(
              'rounded-2xl border p-3 sm:p-3.5 flex flex-col gap-2.5',
              dark ? 'bg-indigo-950/25 border-indigo-800/60' : 'bg-indigo-50/55 border-indigo-200/80'
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Zap className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                <span className="text-xs font-black tabular-nums truncate">
                  {th
                    ? `วันนี้ · ${formatDateDisplay(todayIso, true)}`
                    : `Today · ${formatDateDisplay(todayIso, false)}`}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {monthKey !== todayMonth && (
                  <button
                    type="button"
                    onClick={() => setMonthKey(todayMonth)}
                    className="px-2.5 py-1 rounded-xl text-[11px] font-black bg-amber-500 text-white hover:bg-amber-600 cursor-pointer whitespace-nowrap"
                  >
                    {th ? 'เดือนนี้' : 'Current Month'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleFillTodayFromSchedule}
                  title={th ? 'ดึงคาบสอนวันนี้จากตารางสอน' : "Fill today's classes from timetable"}
                  className={cn(
                    'px-2.5 py-1 rounded-xl text-[11px] font-black border inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap',
                    dark
                      ? 'border-teal-700/60 bg-teal-950/40 text-teal-200 hover:bg-teal-900/50'
                      : 'border-teal-200 bg-white text-teal-700 hover:bg-teal-50'
                  )}
                >
                  <Sparkles className="w-3 h-3 shrink-0" />
                  <span>{th ? 'ดึงตารางสอน' : 'From Timetable'}</span>
                </button>
              </div>
            </div>

            {monthKey === todayMonth ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-[106px_minmax(0,1fr)_138px_auto] gap-2 items-center">
                <input
                  type="text"
                  maxLength={40}
                  value={quickTime}
                  onChange={(e) => setQuickTime(e.target.value)}
                  placeholder="08:00 - 16:30"
                  className={cn(
                    'h-9 px-2.5 rounded-xl border text-[11px] font-bold text-center tabular-nums outline-none',
                    dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-white border-indigo-200 text-slate-800'
                  )}
                />
                <input
                  type="text"
                  maxLength={400}
                  value={quickDetails}
                  onChange={(e) => setQuickDetails(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !saving) {
                      e.preventDefault();
                      handleQuickSaveToday();
                    }
                  }}
                  placeholder={th ? 'งานที่ทำวันนี้...' : 'Work done today...'}
                  className={cn(
                    'sm:col-span-2 md:col-span-1 h-9 px-3 rounded-xl border text-[11px] font-semibold outline-none min-w-0',
                    dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-white border-indigo-200 text-slate-800'
                  )}
                />
                <input
                  type="text"
                  maxLength={200}
                  value={quickRemark}
                  onChange={(e) => setQuickRemark(e.target.value)}
                  placeholder={th ? 'หมายเหตุ' : 'Remark'}
                  className={cn(
                    'h-9 px-3 rounded-xl border text-[11px] font-semibold outline-none min-w-0',
                    dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-white border-indigo-200 text-slate-800'
                  )}
                />
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleQuickSaveToday}
                  className="h-9 px-3.5 rounded-xl text-xs font-black bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{saving ? (th ? 'บันทึก...' : 'Saving...') : th ? 'บันทึก' : 'Save'}</span>
                </button>
              </div>
            ) : (
              <p className={cn('text-[11px] font-semibold', subCls)}>
                {th
                  ? `กำลังดูเดือน ${formatMonthLabel(monthKey, true)} — กด "เดือนนี้" เพื่อบันทึกงานวันนี้`
                  : `Viewing ${formatMonthLabel(monthKey, false)} — click "Current Month" to log today.`}
              </p>
            )}
          </div>
        )}

        {/* Submitter & Metadata Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
          {selectedTeacherKey === '__custom__' ? (
            <div className="min-w-0">
              <label className="block text-[11px] font-black mb-1 truncate">{th ? 'ชื่อครูต่างชาติ *' : 'Teacher Name *'}</label>
              <input
                type="text"
                maxLength={120}
                value={customTeacherName}
                onChange={(e) => setCustomTeacherName(e.target.value)}
                placeholder="e.g. Mr. John Smith"
                className={cn(
                  'w-full h-9 px-3 rounded-xl border text-xs font-bold outline-none',
                  dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-slate-50/70 border-slate-200 text-slate-800 focus:bg-white'
                )}
              />
            </div>
          ) : (
            <div className="min-w-0">
              <label className="block text-[11px] font-black mb-1 truncate">{th ? 'ครูต่างชาติ' : 'Teacher'}</label>
              <div
                className={cn(
                  'h-9 px-3 rounded-xl border text-xs font-black flex items-center justify-between gap-2',
                  dark ? 'bg-slate-950/60 border-slate-800 text-slate-100' : 'bg-purple-50/50 border-purple-100 text-purple-900'
                )}
              >
                <span className="truncate">{activeTeacherName || '—'}</span>
                <span className={cn('px-1.5 py-0.5 rounded-md text-[9.5px] font-black border whitespace-nowrap shrink-0', statusMeta(existingRecord?.status).cls)}>
                  {statusMeta(existingRecord?.status).label}
                </span>
              </div>
            </div>
          )}

          <div className="min-w-0">
            <label className="block text-[11px] font-black mb-1 truncate">{th ? 'ผู้กรอก' : 'Submitted By'}</label>
            <input
              type="text"
              maxLength={120}
              disabled={!canEditExisting}
              value={submitterName}
              onChange={(e) => setSubmitterName(e.target.value)}
              placeholder={th ? 'ชื่อผู้กรอก...' : 'Submitter name...'}
              className={cn(
                'w-full h-9 px-3 rounded-xl border text-xs font-bold outline-none',
                dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-slate-50/70 border-slate-200 text-slate-800 focus:bg-white'
              )}
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-black mb-1 truncate">{th ? 'ตำแหน่ง' : 'Position'}</label>
            <input
              type="text"
              maxLength={120}
              disabled={!canEditExisting}
              value={position}
              onChange={(e) => setPosition(e.target.value)}
              className={cn(
                'w-full h-9 px-3 rounded-xl border text-xs font-bold outline-none',
                dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-slate-50/70 border-slate-200 text-slate-800 focus:bg-white'
              )}
            />
          </div>
        </div>

        {/* Table Toolbar (Auto-fill + Add Weekday / Special Duty) */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-2 pt-0.5">
          <div className="flex flex-nowrap items-center gap-1 sm:gap-1.5 w-full sm:w-auto">
            <button
              type="button"
              disabled={!canEditExisting}
              onClick={handleGenerateWeekdays}
              title={th ? 'สร้างวันจันทร์–ศุกร์ทั้งเดือน' : 'Generate Mon–Fri rows for this month'}
              className={cn(
                'flex-auto sm:flex-none px-1.5 sm:px-2.5 py-1.5 rounded-xl text-[10.5px] sm:text-[11px] font-black border inline-flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer transition-colors disabled:opacity-40 whitespace-nowrap',
                dark
                  ? 'border-indigo-700/60 bg-indigo-950/40 text-indigo-200 hover:bg-indigo-900/50'
                  : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
              )}
            >
              <CalendarPlus className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span>{th ? 'จ.–ศ.' : 'Mon–Fri'}</span>
            </button>

            <button
              type="button"
              disabled={!canEditExisting}
              onClick={handleAutoFillFromSchedule}
              title={th ? 'ดึงตารางสอนลงช่องงานอัตโนมัติ' : 'Auto-fill work details from timetable'}
              className={cn(
                'flex-auto sm:flex-none px-1.5 sm:px-2.5 py-1.5 rounded-xl text-[10.5px] sm:text-[11px] font-black border inline-flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer transition-colors disabled:opacity-40 whitespace-nowrap',
                dark
                  ? 'border-teal-700/60 bg-teal-950/40 text-teal-200 hover:bg-teal-900/50'
                  : 'border-teal-200 bg-teal-50 text-teal-700 hover:bg-teal-100'
              )}
            >
              <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span>{th ? 'ดึงตาราง' : 'Auto-fill'}</span>
            </button>

            <button
              type="button"
              disabled={!canEditExisting}
              onClick={() => handleAddRow('special')}
              title={th ? 'เพิ่มงานพิเศษ / เสาร์-อาทิตย์' : 'Add special duty / weekend row'}
              className={cn(
                'flex-auto sm:flex-none px-1.5 sm:px-2.5 py-1.5 rounded-xl text-[10.5px] sm:text-[11px] font-black border inline-flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer transition-colors disabled:opacity-40 whitespace-nowrap',
                dark
                  ? 'border-amber-700/60 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50'
                  : 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100'
              )}
            >
              <Plus className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span>{th ? 'งานพิเศษ' : 'Special'}</span>
            </button>

            <button
              type="button"
              disabled={!canEditExisting}
              onClick={() => handleAddRow('weekday')}
              title={th ? 'เพิ่มแถววันทำงาน' : 'Add weekday row'}
              className={cn(
                'flex-auto sm:flex-none px-1.5 sm:px-2.5 py-1.5 rounded-xl text-[10.5px] sm:text-[11px] font-black border inline-flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer transition-colors disabled:opacity-40 whitespace-nowrap',
                dark
                  ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              )}
            >
              <Plus className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span>{th ? 'เพิ่มแถว' : 'Row'}</span>
            </button>
          </div>

          <span className={cn('text-[11px] font-bold tabular-nums whitespace-nowrap', subCls)}>
            {th
              ? `กรอกแล้ว ${filledCount}/${entries.length}${specialCount > 0 ? ` · พิเศษ ${specialCount}` : ''}`
              : `${filledCount}/${entries.length} filled${specialCount > 0 ? ` · ${specialCount} special` : ''}`}
          </span>
        </div>

        {/* Daily Work Log Table */}
        <div className={cn('rounded-2xl border overflow-hidden', dark ? 'border-slate-800' : 'border-purple-100')}>
          <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
            <table className="w-full text-xs min-w-[860px]">
              <thead className="sticky top-0 z-10">
                <tr className={dark ? 'bg-slate-800 text-slate-200' : 'bg-purple-50 text-purple-900'}>
                  <th className="w-10 text-center font-black py-2.5 px-2">#</th>
                  <th className="w-44 text-left font-black py-2.5 px-2">{th ? 'วัน / วันที่' : 'Date & Day'}</th>
                  <th className="w-32 text-center font-black py-2.5 px-2">{th ? 'เวลา' : 'Time'}</th>
                  <th className="text-left font-black py-2.5 px-2">{th ? 'รายละเอียดงานที่ทำ (จ.–ศ. / งานพิเศษ)' : 'Work Details'}</th>
                  <th className="w-44 text-left font-black py-2.5 px-2">{th ? 'หมายเหตุ' : 'Remarks'}</th>
                  <th className="w-12 text-center font-black py-2.5 px-2"></th>
                </tr>
              </thead>
              <tbody>
                {entries.length === 0 ? (
                  <tr>
                    <td colSpan={6} className={cn('py-10 text-center text-xs font-bold', subCls)}>
                      {th ? 'กดปุ่ม "สร้างวัน จ.–ศ. ทั้งเดือน" หรือ "เพิ่มแถว" เพื่อเริ่มบันทึกการทำงาน' : 'Click "Generate Mon–Fri" or "Add Row" to start logging'}
                    </td>
                  </tr>
                ) : (
                  entries.map((row, idx) => {
                    const dow = getWeekdayIndex(row.date);
                    const dayShort = dow >= 0 ? (th ? WEEKDAY_TH[dow] : WEEKDAY_EN[dow]) : '';
                    const isSpecial = row.dayType === 'special';
                    return (
                      <tr
                        key={row.id}
                        className={cn(
                          'border-t transition-colors',
                          isSpecial
                            ? dark
                              ? 'bg-amber-950/15 border-slate-800'
                              : 'bg-amber-50/40 border-amber-100/80'
                            : dark
                            ? 'border-slate-800 hover:bg-slate-800/30'
                            : 'border-slate-100 hover:bg-purple-50/25'
                        )}
                      >
                        <td className={cn('text-center font-black px-2 py-2 align-top pt-3 tabular-nums', subCls)}>{idx + 1}</td>
                        <td className="px-2 py-2 align-top">
                          <div className="flex flex-col gap-1">
                            <input
                              type="date"
                              disabled={!canEditExisting}
                              value={row.date}
                              onChange={(e) => handleUpdateRow(row.id, { date: e.target.value })}
                              className={cn(
                                'w-full h-8 px-2 rounded-lg border text-[11px] font-bold outline-none',
                                dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
                              )}
                            />
                            <div className="flex items-center gap-1">
                              {dayShort && (
                                <span
                                  className={cn(
                                    'px-1.5 py-0.5 rounded text-[9.5px] font-black',
                                    dark ? 'bg-slate-800 text-slate-300' : 'bg-purple-50 text-purple-700'
                                  )}
                                >
                                  {dayShort}
                                </span>
                              )}
                              <button
                                type="button"
                                disabled={!canEditExisting}
                                onClick={() =>
                                  handleUpdateRow(row.id, {
                                    dayType: isSpecial ? 'weekday' : 'special',
                                  })
                                }
                                className={cn(
                                  'px-1.5 py-0.5 rounded text-[9.5px] font-black border cursor-pointer',
                                  isSpecial
                                    ? dark
                                      ? 'bg-amber-950/70 border-amber-700 text-amber-300'
                                      : 'bg-amber-100 border-amber-300 text-amber-800'
                                    : dark
                                    ? 'border-slate-700 text-slate-400 hover:text-slate-200'
                                    : 'border-slate-200 text-slate-500 hover:bg-slate-100'
                                )}
                                title={th ? 'คลิกเพื่อสลับเป็นงานปกติ / งานพิเศษ' : 'Click to toggle Weekday / Special'}
                              >
                                {isSpecial ? (th ? 'งานพิเศษ' : 'Special') : th ? 'วันปกติ' : 'Weekday'}
                              </button>
                            </div>
                          </div>
                        </td>
                        <td className="px-2 py-2 align-top">
                          <input
                            type="text"
                            maxLength={40}
                            disabled={!canEditExisting}
                            value={row.timeRange}
                            onChange={(e) => handleUpdateRow(row.id, { timeRange: e.target.value })}
                            placeholder="08:00 - 16:30"
                            className={cn(
                              'w-full h-8 px-2 rounded-lg border text-[11px] font-bold text-center outline-none',
                              dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
                            )}
                          />
                        </td>
                        <td className="px-2 py-2 align-top">
                          <textarea
                            rows={2}
                            maxLength={400}
                            disabled={!canEditExisting}
                            value={row.details}
                            onChange={(e) => handleUpdateRow(row.id, { details: e.target.value })}
                            placeholder={
                              isSpecial
                                ? th
                                  ? 'เช่น คุมกิจกรรมค่ายภาษาอังกฤษ / งานวันวิชาการ...'
                                  : 'e.g. English Camp / Special school event...'
                                : th
                                ? 'เช่น สอนคาบ 2,4,6 เตรียมสื่อการสอน ตรวจแบบฝึกหัด...'
                                : 'e.g. Taught periods 2,4,6 · Lesson prep & grading...'
                            }
                            className={cn(
                              'w-full px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold outline-none resize-y leading-snug',
                              dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
                            )}
                          />
                        </td>
                        <td className="px-2 py-2 align-top">
                          <input
                            type="text"
                            maxLength={200}
                            disabled={!canEditExisting}
                            value={row.remark}
                            onChange={(e) => handleUpdateRow(row.id, { remark: e.target.value })}
                            placeholder={th ? 'หมายเหตุ...' : 'Remark...'}
                            className={cn(
                              'w-full h-8 px-2 rounded-lg border text-[11px] font-semibold outline-none',
                              dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
                            )}
                          />
                        </td>
                        <td className="px-2 py-2 text-center align-top pt-2.5">
                          {canEditExisting && (
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(row.id)}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                              title={th ? 'ลบแถวนี้' : 'Remove row'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Submitter + 3 Certifiers Signature Section */}
        <div
          className={cn(
            'rounded-2xl border p-4',
            dark ? 'bg-slate-950/60 border-slate-800' : 'bg-purple-50/40 border-purple-100'
          )}
        >
          <div className="flex items-center gap-2 text-xs font-black mb-3">
            <PenLine className="w-4 h-4 text-purple-500" />
            <span>{th ? 'ส่วนลงชื่อผู้กรอกข้อมูล และรายชื่อผู้รับรอง 3 คน (แสดงท้ายเอกสาร PDF)' : 'Submitter & 3 Certifiers (Printed on Official PDF)'}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Submitter preview box */}
            <div className={cn('rounded-xl border p-3 flex flex-col gap-1.5', dark ? 'bg-slate-900 border-slate-800' : 'bg-white border-purple-100')}>
              <div className="text-[10px] font-black text-purple-600 dark:text-purple-300 flex items-center gap-1">
                <UserCheck className="w-3 h-3" />
                <span>{th ? 'ผู้กรอกข้อมูล / ผู้รายงาน' : 'Submitted By'}</span>
              </div>
              <div className="text-xs font-black truncate">{submitterName || activeTeacherName || '—'}</div>
              <div className={cn('text-[10.5px] font-semibold truncate', subCls)}>{position || (th ? 'ครูชาวต่างชาติ' : 'Foreign Teacher')}</div>
            </div>

            {/* 3 Certifiers */}
            {([1, 2, 3] as const).map((idx) => {
              const nameKeyField = `certifier${idx}Name` as keyof DefaultCertifiers;
              const roleKeyField = `certifier${idx}Role` as keyof DefaultCertifiers;
              return (
                <div
                  key={idx}
                  className={cn('rounded-xl border p-3 flex flex-col gap-1.5', dark ? 'bg-slate-900 border-slate-800' : 'bg-white border-purple-100')}
                >
                  <div className="text-[10px] font-black text-teal-600 dark:text-teal-300 flex items-center gap-1">
                    <Users className="w-3 h-3" />
                    <span>{th ? `ผู้รับรองคนที่ ${idx}` : `Certifier ${idx}`}</span>
                  </div>
                  <input
                    type="text"
                    maxLength={120}
                    disabled={!canEditExisting}
                    value={certifiers[nameKeyField]}
                    onChange={(e) => setCertifiers((prev) => ({ ...prev, [nameKeyField]: e.target.value }))}
                    placeholder={th ? `ชื่อ-สกุล ผู้รับรองคนที่ ${idx}` : `Certifier ${idx} full name`}
                    className={cn(
                      'w-full h-8 px-2.5 rounded-lg border text-[11px] font-bold outline-none',
                      dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-slate-50/70 border-slate-200 text-slate-800 focus:bg-white'
                    )}
                  />
                  <input
                    type="text"
                    maxLength={120}
                    disabled={!canEditExisting}
                    value={certifiers[roleKeyField]}
                    onChange={(e) => setCertifiers((prev) => ({ ...prev, [roleKeyField]: e.target.value }))}
                    placeholder={th ? 'ตำแหน่งผู้รับรอง' : 'Title / Role'}
                    className={cn(
                      'w-full h-7 px-2.5 rounded-lg border text-[10.5px] font-semibold outline-none',
                      dark ? 'bg-slate-950 border-slate-700 text-slate-300' : 'bg-slate-50/70 border-slate-200 text-slate-600 focus:bg-white'
                    )}
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Action Bar */}
        <div className="flex flex-nowrap items-center justify-between gap-1.5 sm:gap-2 pt-1">
          {existingRecord && canEditExisting ? (
            <button
              type="button"
              disabled={saving}
              onClick={handleDeleteLog}
              title={th ? 'ลบบันทึกเดือนนี้' : 'Delete Month Log'}
              aria-label={th ? 'ลบบันทึกเดือนนี้' : 'Delete Month Log'}
              className={cn(
                'h-9 px-2.5 sm:px-3 rounded-xl text-xs font-black border inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0',
                dark ? 'border-rose-800/70 text-rose-300 hover:bg-rose-950/50' : 'border-rose-200 text-rose-600 hover:bg-rose-50'
              )}
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{th ? 'ลบเดือนนี้' : 'Delete'}</span>
            </button>
          ) : (
            <div className="hidden sm:block" />
          )}

          <div className="flex flex-nowrap items-center gap-1.5 sm:gap-2 flex-1 sm:flex-initial justify-end min-w-0">
            {canEditExisting && (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave('draft')}
                  title={th ? 'บันทึกฉบับร่าง' : 'Save Draft'}
                  className={cn(
                    'flex-1 sm:flex-none h-9 px-2 sm:px-3.5 rounded-xl text-[11px] sm:text-xs font-black border inline-flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap',
                    dark ? 'border-slate-700 text-slate-200 hover:bg-slate-800' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  )}
                >
                  <Save className="w-3.5 h-3.5 shrink-0" />
                  <span className="sm:hidden">{th ? 'ร่าง' : 'Draft'}</span>
                  <span className="hidden sm:inline">{th ? 'ฉบับร่าง' : 'Save Draft'}</span>
                </button>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave('submitted')}
                  title={th ? 'ส่งรายงานประจำเดือน' : 'Submit Monthly Log'}
                  className="flex-1 sm:flex-none h-9 px-2.5 sm:px-4 rounded-xl text-[11px] sm:text-xs font-black bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 inline-flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5 shrink-0" />
                  <span>{saving ? (th ? 'บันทึก...' : 'Saving...') : th ? 'ส่งรายงาน' : 'Submit'}</span>
                </button>
              </>
            )}

            {admin && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave('verified')}
                title={th ? 'รับรองรายงาน (แอดมิน)' : 'Verify Monthly Log (Admin)'}
                className="flex-1 sm:flex-none h-9 px-2.5 sm:px-4 rounded-xl text-[11px] sm:text-xs font-black bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{th ? 'รับรอง' : 'Verify'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Section: External Google Sheet / Docs / Form Links (Admin-Editable Only) */}
      <div className={cn('rounded-2xl sm:rounded-[2rem] border p-3.5 sm:p-5 flex flex-col gap-3', cardCls)}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={cn(
                'w-8 h-8 rounded-xl flex items-center justify-center shrink-0',
                dark ? 'bg-teal-500/15 text-teal-300' : 'bg-teal-50 text-teal-600'
              )}
            >
              <Link2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h4 className="text-xs font-black leading-tight">
                {th ? 'ลิงก์ Google Sheet / Docs' : 'Google Sheet / Docs Links'}
              </h4>
              <p className={cn('text-[10.5px] font-semibold truncate', subCls)}>
                {th
                  ? 'แนบลิงก์ไฟล์ครูหรือชีตกลางของกลุ่มสาระ'
                  : 'Attach teacher or shared department links'}
              </p>
            </div>
          </div>

          <span
            className={cn(
              'px-2 py-0.5 rounded-lg border text-[10px] font-black inline-flex items-center gap-1 whitespace-nowrap shrink-0',
              dark
                ? 'bg-purple-950/50 border-purple-800/70 text-purple-300'
                : 'bg-purple-50 border-purple-200 text-purple-700'
            )}
          >
            <ShieldCheck className="w-3 h-3 shrink-0" />
            <span>{th ? 'เฉพาะแอดมิน' : 'Admin Only'}</span>
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {/* 1. Per-teacher monthly link */}
          <div className="flex flex-col gap-1">
            <label className="text-[10.5px] font-black truncate">
              {th
                ? `ลิงก์เอกสาร · ${activeTeacherName || 'ครูที่เลือก'} (${formatMonthLabel(monthKey, true)})`
                : `Teacher Link · ${activeTeacherName || 'Selected'} (${formatMonthLabel(monthKey, false)})`}
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="url"
                maxLength={500}
                readOnly={!admin}
                value={externalDocUrl}
                onChange={(e) => {
                  if (admin) setExternalDocUrl(e.target.value);
                }}
                placeholder={
                  admin
                    ? 'https://docs.google.com/spreadsheets/d/...'
                    : th
                    ? 'ยังไม่ได้ตั้งค่าลิงก์เอกสาร'
                    : 'Not configured yet'
                }
                className={cn(
                  'flex-1 min-w-0 h-8 px-2.5 rounded-xl border text-[11px] font-semibold outline-none',
                  !admin && 'opacity-80 cursor-default',
                  dark
                    ? 'bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-500'
                    : 'bg-slate-50/70 border-slate-200 text-slate-800 placeholder:text-slate-400 focus:bg-white'
                )}
              />
              {admin && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    handleSave(undefined, undefined, {
                      th: 'บันทึกลิงก์ Google Sheet / Docs ของครูแล้ว',
                      en: 'Teacher document link saved',
                    })
                  }
                  className="h-8 px-2.5 rounded-xl text-[11px] font-black bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50 inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
                >
                  <Save className="w-3 h-3 shrink-0" />
                  <span>{th ? 'บันทึก' : 'Save'}</span>
                </button>
              )}
              {isValidHttpsUrl(externalDocUrl) && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(
                        externalDocUrl.trim(),
                        'teacher-doc',
                        'คัดลอกลิงก์เอกสารครูแล้ว',
                        'Teacher doc link copied'
                      )
                    }
                    className={cn(
                      'h-8 px-2 rounded-xl border text-[11px] font-black inline-flex items-center justify-center shrink-0 cursor-pointer',
                      dark ? 'border-slate-700 text-slate-200 hover:bg-slate-800' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    )}
                    title={th ? 'คัดลอกลิงก์' : 'Copy link'}
                  >
                    {copiedKey === 'teacher-doc' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                  <a
                    href={externalDocUrl.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(
                      'h-8 px-2.5 rounded-xl border text-[11px] font-black inline-flex items-center gap-1 shrink-0 whitespace-nowrap',
                      dark
                        ? 'border-teal-700/60 bg-teal-950/40 text-teal-300 hover:bg-teal-900/50'
                        : 'border-teal-200 bg-teal-50 text-teal-700 hover:bg-teal-100'
                    )}
                  >
                    <ExternalLink className="w-3 h-3 shrink-0" />
                    <span>{th ? 'เปิด' : 'Open'}</span>
                  </a>
                </>
              )}
            </div>
          </div>

          {/* 2. Shared department Google Sheet / Docs / Form link */}
          <div className="flex flex-col gap-1">
            <label className="text-[10.5px] font-black truncate">
              {th ? 'ลิงก์ Google Sheet / Form กลาง' : 'Shared Department Sheet / Form'}
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="url"
                maxLength={500}
                readOnly={!admin}
                value={sharedDocUrl}
                onChange={(e) => {
                  if (admin) setSharedDocUrl(e.target.value);
                }}
                placeholder={
                  admin
                    ? 'https://docs.google.com/spreadsheets/d/...'
                    : th
                    ? 'ยังไม่ได้ตั้งค่าลิงก์กลาง'
                    : 'Not configured yet'
                }
                className={cn(
                  'flex-1 min-w-0 h-8 px-2.5 rounded-xl border text-[11px] font-semibold outline-none',
                  !admin && 'opacity-80 cursor-default',
                  dark
                    ? 'bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-500'
                    : 'bg-slate-50/70 border-slate-200 text-slate-800 placeholder:text-slate-400 focus:bg-white'
                )}
              />
              {admin && (
                <button
                  type="button"
                  disabled={savingSharedLink}
                  onClick={handleSaveSharedDocLink}
                  className="h-8 px-2.5 rounded-xl text-[11px] font-black bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-50 inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
                >
                  <Save className="w-3 h-3 shrink-0" />
                  <span>{savingSharedLink ? '...' : th ? 'บันทึก' : 'Save'}</span>
                </button>
              )}
              {isValidHttpsUrl(sharedDocUrl) && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(
                        sharedDocUrl.trim(),
                        'shared-doc',
                        'คัดลอกลิงก์กลางแล้ว',
                        'Shared link copied'
                      )
                    }
                    className={cn(
                      'h-8 px-2 rounded-xl border text-[11px] font-black inline-flex items-center justify-center shrink-0 cursor-pointer',
                      dark ? 'border-slate-700 text-slate-200 hover:bg-slate-800' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    )}
                    title={th ? 'คัดลอกลิงก์' : 'Copy link'}
                  >
                    {copiedKey === 'shared-doc' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                  <a
                    href={sharedDocUrl.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(
                      'h-8 px-2.5 rounded-xl border text-[11px] font-black inline-flex items-center gap-1 shrink-0 whitespace-nowrap',
                      dark
                        ? 'border-purple-700/60 bg-purple-950/40 text-purple-300 hover:bg-purple-900/50'
                        : 'border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100'
                    )}
                  >
                    <ExternalLink className="w-3 h-3 shrink-0" />
                    <span>{th ? 'เปิด' : 'Open'}</span>
                  </a>
                </>
              )}
            </div>
          </div>
        </div>

        {/* 3. Direct Append to Linked Google Sheet (Admin Only) */}
        {admin && (
          <div className="pt-2 border-t border-purple-100/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <span className={cn('text-[10.5px] font-semibold', subCls)}>
              {th
                ? 'เก็บเฉพาะวันที่กรอกบนคลาวด์ และส่งสำรองเข้า Google Sheet ได้ทันที'
                : 'Stores filled days in cloud · sync directly to linked Google Sheet'}
            </span>
            <button
              type="button"
              disabled={syncingSheet || !targetGoogleSheetId || !accessToken}
              onClick={handleSyncToGoogleSheet}
              className="h-8 px-3 rounded-xl text-[11px] font-black bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-45 inline-flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
              title={
                !targetGoogleSheetId
                  ? th
                    ? 'แปะลิงก์ Google Sheet ด้านบนก่อนใช้งานปุ่มนี้'
                    : 'Paste a Google Sheet URL above to enable direct sync'
                  : th
                  ? 'ส่งแถวที่กรอกแล้วทั้งหมดไปต่อท้ายใน Google Sheet ทันที'
                  : 'Append filled rows directly to the linked Google Sheet'
              }
            >
              <UploadCloud className="w-3.5 h-3.5 shrink-0" />
              <span>
                {syncingSheet
                  ? th
                    ? 'กำลังส่ง...'
                    : 'Syncing...'
                  : th
                  ? 'ส่งเข้า Google Sheet'
                  : 'Sync to Google Sheet'}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
