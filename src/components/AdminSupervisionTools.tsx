import React, { useEffect, useMemo, useState } from 'react';
import {
  ClipboardCheck,
  CalendarClock,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Plus,
  Trash2,
  Send,
  Shield,
  Sparkles,
  Check,
  X,
  ExternalLink,
  Calendar,
  Users,
  Target,
  Play,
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
import { cn } from '../lib/utils';
import { isAdminEmail } from '../constants/access';
import { appendSpreadsheetData } from '../services/sheetsService';
import { MiniDatePicker } from './FloatingBubbles';
import { cleanForeignName, nameKey, parseRating } from './ReportPanel';
import SectionBackupHistoryBar, { type HistoryRecord } from './SectionBackupHistoryBar';
import { appendBackupRows, formatBackupTimestamp } from '../lib/backupSheetService';

export interface QuickEvalPrefill {
  teacherName: string;
  date?: string;
  period?: string;
  classroom?: string;
  subject?: string;
  planId?: string;
}

interface QuickEvalRecord {
  id: string;
  semesterId: string;
  date: string;
  period: string;
  teacherName: string;
  classroom: string;
  subject: string;
  evaluatorName: string;
  ratings: Record<string, string>;
  avgScore: number;
  comment: string;
  evidenceUrl?: string;
  syncedToSheet: boolean;
  createdBy: string;
  createdAt?: any;
}

interface SupervisionPlanRecord {
  id: string;
  semesterId: string;
  teacherKey: string;
  teacherName: string;
  targetDate: string;
  day: string;
  period: string;
  timeSlot: string;
  classroom: string;
  room: string;
  subject: string;
  supervisorName: string;
  notes: string;
  status: 'planned' | 'completed' | 'cancelled';
  createdBy: string;
  createdAt?: any;
  updatedAt?: any;
}

interface ScheduleSlot {
  teacherKey: string;
  teacherName: string;
  day: string;
  period: string;
  timeSlot: string;
  classroom: string;
  room: string;
  subject: string;
}

const RATING_LEVELS: { th: string; en: string; shortEn: string; value: number; activeCls: string }[] = [
  { th: 'ดีมาก', en: 'Excellent', shortEn: '5', value: 5, activeCls: 'bg-emerald-600 text-white border-emerald-600' },
  { th: 'ดี', en: 'Good', shortEn: '4', value: 4, activeCls: 'bg-sky-600 text-white border-sky-600' },
  { th: 'พอใช้', en: 'Fair', shortEn: '3', value: 3, activeCls: 'bg-amber-500 text-white border-amber-500' },
  { th: 'ควรปรับปรุง', en: 'Needs work', shortEn: '2', value: 2, activeCls: 'bg-orange-500 text-white border-orange-500' },
  { th: 'ควรปรับปรุงอย่างเร่งด่วน', en: 'Urgent', shortEn: '1', value: 1, activeCls: 'bg-rose-600 text-white border-rose-600' },
];

const DEFAULT_CRITERIA = [
  'เนื้อหาสาระที่นำเสนอมีความถูกต้องตามหลักวิชา',
  'การจัดกิจกรรมที่สอดคล้องกับวัตถุประสงค์ของบทเรียน',
  'การใช้สื่อการสอนที่เหมาะสมกับนักเรียน',
  'การปรับวิธีการสอนให้เข้ากับระดับภาษาของนักเรียน',
  'ความสามารถในการควบคุมชั้นเรียน',
];

const str = (v: unknown) => String(v ?? '').trim();

const todayIso = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const safeSemesterId = (id?: string) => (id && /^[0-9]{4}-[1-9]$/.test(id) ? id : '2569-1');

const makeDocId = (prefix: string) => {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
};

const isSafeHttpsUrl = (url: string) => {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !/\s/.test(url) && url.length <= 500;
  } catch {
    return false;
  }
};

function parseScheduleSlots(scheduleData: { values?: any[][] } | null): ScheduleSlot[] {
  const values = scheduleData?.values;
  if (!values || values.length < 2) return [];
  const headers = (values[0] || []).map(str);
  const nameI = headers.findIndex((h) => /ชื่อ-?สกุล|ชื่อครู|teacher|name/i.test(h));
  const typeI = headers.findIndex((h) => /ประเภท|type/i.test(h));
  const dayI = headers.findIndex((h) => /^วัน|day/i.test(h));
  const periodI = headers.findIndex((h) => /คาบ|period/i.test(h));
  const timeI = headers.findIndex((h) => /เวลา|time/i.test(h));
  const classI = headers.findIndex((h) => /^(ชั้น|ระดับชั้น|class)/i.test(h));
  const roomI = headers.findIndex((h) => /ห้อง|room/i.test(h));
  const subjI = headers.findIndex((h) => /ชื่อวิชา|วิชา|subject/i.test(h));
  if (nameI === -1) return [];

  const slots: ScheduleSlot[] = [];
  for (const row of values.slice(1)) {
    const rawName = str(row?.[nameI]);
    if (!rawName || /[\u0E00-\u0E7F]/.test(rawName)) continue; // foreign teachers only
    const type = typeI === -1 ? '' : str(row?.[typeI]);
    if (type && type !== 'สอน') continue;
    const key = nameKey(rawName);
    if (!key) continue;
    slots.push({
      teacherKey: key,
      teacherName: cleanForeignName(rawName),
      day: dayI !== -1 ? str(row?.[dayI]) : '',
      period: periodI !== -1 ? str(row?.[periodI]) : '',
      timeSlot: timeI !== -1 ? str(row?.[timeI]) : '',
      classroom: classI !== -1 ? str(row?.[classI]) : '',
      room: roomI !== -1 ? str(row?.[roomI]) : '',
      subject: subjI !== -1 ? str(row?.[subjI]) : '',
    });
  }
  return slots;
}

function extractRatingCriteria(teacherData: { values?: any[][] } | null): { header: string; label: string; colIdx: number }[] {
  const values = teacherData?.values;
  if (!values || values.length < 1) {
    return DEFAULT_CRITERIA.map((label, i) => ({ header: label, label, colIdx: i }));
  }
  const headers = (values[0] || []).map(str);
  const rows = values.slice(1);
  const found: { header: string; label: string; colIdx: number }[] = [];

  headers.forEach((h, idx) => {
    const bracket = h.match(/\[([^\]]+)\]\s*$/);
    if (bracket) {
      if (rows.length === 0 || rows.some((r) => parseRating(r?.[idx]) !== null)) {
        found.push({ header: h, label: bracket[1].trim(), colIdx: idx });
      }
      return;
    }
    if (rows.length > 0 && rows.some((r) => parseRating(r?.[idx]) !== null)) {
      found.push({ header: h, label: h, colIdx: idx });
    }
  });

  if (found.length > 0) return found;
  return DEFAULT_CRITERIA.map((label, i) => ({ header: label, label, colIdx: i }));
}

function extractTeacherNames(teacherData: { values?: any[][] } | null, slots: ScheduleSlot[]): { key: string; name: string }[] {
  const map = new Map<string, string>();
  for (const s of slots) {
    if (s.teacherKey && (!map.has(s.teacherKey) || s.teacherName.length > (map.get(s.teacherKey)?.length || 0))) {
      map.set(s.teacherKey, s.teacherName);
    }
  }
  const values = teacherData?.values;
  if (values && values.length >= 2) {
    const headers = (values[0] || []).map(str);
    let fgn = headers.findIndex((h) => /ต่างชาติ|foreign/i.test(h));
    if (fgn === -1) fgn = 2;
    for (const r of values.slice(1)) {
      const raw = str(r?.[fgn]);
      const clean = cleanForeignName(raw);
      const key = nameKey(raw);
      if (key && clean && (!map.has(key) || clean.length > (map.get(key)?.length || 0))) {
        map.set(key, clean);
      }
    }
  }
  return Array.from(map.entries())
    .map(([key, name]) => ({ key, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/* ============================================================================
 * 1. ADMIN QUICK EVALUATION FORM (Locked to Admin Mode)
 * ========================================================================== */

export function AdminQuickEvaluationForm({
  teacherData,
  scheduleData,
  semesterId,
  teacherSheetId,
  accessToken,
  onSyncedToSheet,
  theme,
  lang,
  user,
  prefill,
  onClearPrefill,
}: {
  teacherData: { title?: string; values?: any[][] } | null;
  scheduleData: { values?: any[][] } | null;
  semesterId: string;
  teacherSheetId?: string;
  accessToken?: string | null;
  onSyncedToSheet?: () => void;
  theme: string;
  lang: string;
  user: any;
  prefill?: QuickEvalPrefill | null;
  onClearPrefill?: () => void;
}) {
  const th = lang === 'th';
  const dark = theme === 'dark';
  const isAdmin = isAdminEmail(user?.email);
  const semId = safeSemesterId(semesterId);

  const slots = useMemo(() => parseScheduleSlots(scheduleData), [scheduleData]);
  const teachers = useMemo(() => extractTeacherNames(teacherData, slots), [teacherData, slots]);
  const criteria = useMemo(() => extractRatingCriteria(teacherData), [teacherData]);

  const [teacherName, setTeacherName] = useState('');
  const [date, setDate] = useState(todayIso());
  const [period, setPeriod] = useState('1');
  const [classroom, setClassroom] = useState('');
  const [subject, setSubject] = useState('');
  const [evaluatorName, setEvaluatorName] = useState(str(user?.displayName || user?.email?.split('@')[0] || 'Admin'));
  const [ratings, setRatings] = useState<Record<string, string>>({});
  const [comment, setComment] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [syncToSheet, setSyncToSheet] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [recentEvals, setRecentEvals] = useState<QuickEvalRecord[]>([]);

  // Initialize ratings with default 'ดีมาก' whenever criteria list changes
  useEffect(() => {
    setRatings((prev) => {
      const next: Record<string, string> = {};
      criteria.forEach((c) => {
        next[c.label] = prev[c.label] || 'ดีมาก';
      });
      return next;
    });
  }, [criteria]);

  // Apply prefill when launched from Coverage Planner
  useEffect(() => {
    if (!prefill) return;
    setTeacherName(prefill.teacherName || '');
    if (prefill.date) setDate(prefill.date);
    if (prefill.period) setPeriod(prefill.period);
    if (prefill.classroom) setClassroom(prefill.classroom);
    if (prefill.subject) setSubject(prefill.subject);
    setFeedbackMsg(null);
  }, [prefill]);

  // Listen to admin's recent quick evaluations for this semester
  useEffect(() => {
    if (!isAdmin || !user?.uid) return;
    const path = 'quick_evaluations';
    const q = query(collection(db, path), where('semesterId', '==', semId), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: QuickEvalRecord[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<QuickEvalRecord, 'id'>) }))
          .sort((a, b) => (b.date || '').localeCompare(a.date || '') || String(b.id).localeCompare(String(a.id)));
        setRecentEvals(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return () => unsub();
  }, [isAdmin, user?.uid, semId]);

  const teacherSlots = useMemo(() => {
    const key = nameKey(teacherName);
    if (!key) return [];
    return slots.filter((s) => s.teacherKey === key).slice(0, 12);
  }, [slots, teacherName]);

  const avgScore = useMemo(() => {
    const vals = criteria
      .map((c) => RATING_LEVELS.find((l) => l.th === ratings[c.label])?.value ?? 0)
      .filter((v) => v > 0);
    if (!vals.length) return 0;
    return Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2));
  }, [criteria, ratings]);

  if (!isAdmin) {
    return (
      <div className={cn('rounded-2xl border p-6 text-center', dark ? 'bg-slate-900 border-slate-800 text-slate-300' : 'bg-white border-purple-100 text-slate-600')}>
        <Shield className="w-8 h-8 mx-auto mb-2 text-purple-500" />
        <p className="text-sm font-black">{th ? 'ฟังก์ชันนี้ล็อกไว้สำหรับผู้ดูแลระบบ (Admin) เท่านั้น' : 'This feature is locked to Admin mode only.'}</p>
      </div>
    );
  }

  const handleSetAll = (levelTh: string) => {
    const next: Record<string, string> = {};
    criteria.forEach((c) => {
      next[c.label] = levelTh;
    });
    setRatings(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackMsg(null);
    const cleanTeacher = teacherName.trim().slice(0, 120);
    const cleanEvaluator = evaluatorName.trim().slice(0, 120);
    const cleanUrl = evidenceUrl.trim();
    if (!cleanTeacher) {
      setFeedbackMsg({ kind: 'err', text: th ? 'กรุณาเลือกชื่อครูต่างชาติ' : 'Please select a foreign teacher.' });
      return;
    }
    if (!cleanEvaluator) {
      setFeedbackMsg({ kind: 'err', text: th ? 'กรุณาระบุชื่อผู้นิเทศ' : 'Please enter the supervisor name.' });
      return;
    }
    if (cleanUrl && !isSafeHttpsUrl(cleanUrl)) {
      setFeedbackMsg({ kind: 'err', text: th ? 'ลิงก์ภาพหลักฐานต้องขึ้นต้นด้วย https:// เท่านั้น' : 'Evidence link must be a valid https:// URL.' });
      return;
    }

    setSubmitting(true);
    let syncedToSheet = false;
    try {
      // Optional sync directly into Google Sheets matching the sheet's exact header columns
      if (syncToSheet && accessToken && teacherSheetId && teacherData?.values?.[0]?.length) {
        const headers = teacherData.values[0].map(str);
        const nowStamp = `${date} ${new Date().toTimeString().slice(0, 8)}`;
        const rowOut = headers.map((h) => {
          const lower = h.toLowerCase();
          if (/timestamp|ประทับเวลา/.test(lower)) return nowStamp;
          if (/วันที่|date/.test(lower)) return date;
          if (/ต่างชาติ|foreign/.test(lower)) return cleanTeacher;
          if (/ผู้ประเมิน|ผู้นิเทศ|evaluator|observer/.test(lower)) return cleanEvaluator;
          if (/ชั้นเรียน|ระดับชั้น|ห้องเรียน|classroom|grade/.test(lower)) return classroom.trim().slice(0, 40);
          if (/คาบ|period/.test(lower)) return period.trim().slice(0, 16);
          if (/รายวิชา|ชื่อวิชา|รหัสวิชา|subject|class code/.test(lower)) return subject.trim().slice(0, 120);
          if (/ความเห็น|ข้อเสนอแนะ|comment|feedback/.test(lower)) return comment.trim().slice(0, 2000);
          if (/รูป|ภาพ|หลักฐาน|image|photo|link/.test(lower)) return cleanUrl;
          // Criteria columns
          const matchCrit = criteria.find((c) => c.header === h || h.includes(c.label));
          if (matchCrit) return ratings[matchCrit.label] || 'ดี';
          return '';
        });
        syncedToSheet = await appendSpreadsheetData(accessToken, teacherSheetId, 'Form Responses 1', [rowOut]);
        if (!syncedToSheet) {
          syncedToSheet = await appendSpreadsheetData(accessToken, teacherSheetId, 'A1', [rowOut]);
        }
      }

      const evalId = makeDocId('qeval');
      const payload = {
        semesterId: semId,
        date: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date) ? date : todayIso(),
        period: period.trim().slice(0, 16),
        teacherName: cleanTeacher,
        classroom: classroom.trim().slice(0, 40),
        subject: subject.trim().slice(0, 120),
        evaluatorName: cleanEvaluator,
        ratings,
        avgScore,
        comment: comment.trim().slice(0, 2000),
        evidenceUrl: cleanUrl.slice(0, 500),
        syncedToSheet,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'quick_evaluations', evalId), payload);

      // Non-blocking auto-backup to linked backup Google Sheet
      if (accessToken) {
        void appendBackupRows(accessToken, 'quick_evaluations', [
          [
            formatBackupTimestamp(),
            payload.semesterId,
            payload.date,
            payload.period,
            payload.teacherName,
            payload.classroom,
            payload.subject,
            payload.evaluatorName,
            payload.avgScore.toFixed(2),
            payload.comment,
            payload.syncedToSheet ? 'Yes' : 'No',
          ],
        ]);
      }

      // If launched from a planned supervision slot, mark that plan as completed automatically
      if (prefill?.planId) {
        try {
          await updateDoc(doc(db, 'supervision_plans', prefill.planId), {
            status: 'completed',
            updatedAt: serverTimestamp(),
          });
        } catch (planErr) {
          handleFirestoreError(planErr, OperationType.UPDATE, `supervision_plans/${prefill.planId}`);
        }
        onClearPrefill?.();
      }

      setComment('');
      setEvidenceUrl('');
      setFeedbackMsg({
        kind: 'ok',
        text: syncedToSheet
          ? th
            ? 'บันทึกผลนิเทศลงระบบและส่งเข้า Google Sheets เรียบร้อยแล้ว'
            : 'Evaluation saved and appended to Google Sheets.'
          : th
            ? 'บันทึกผลนิเทศลงระบบเรียบร้อยแล้ว (เก็บในโหมดแอดมิน)'
            : 'Evaluation saved to WorkLoop (Admin database).',
      });
      if (syncedToSheet) onSyncedToSheet?.();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'quick_evaluations');
      setFeedbackMsg({
        kind: 'err',
        text: th ? 'บันทึกไม่สำเร็จ กรุณาตรวจสอบสิทธิ์หรือลองใหม่อีกครั้ง' : 'Could not save evaluation. Please check permissions and retry.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteEval = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'quick_evaluations', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `quick_evaluations/${id}`);
    }
  };

  const cardCls = dark
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white border-purple-100 text-slate-900 shadow-xs';
  const inputCls = cn(
    'w-full px-3 py-2 rounded-xl border text-xs font-bold outline-none transition-colors',
    dark
      ? 'bg-slate-800 border-slate-700 text-slate-100 focus:border-purple-400'
      : 'bg-slate-50 border-slate-200 text-slate-800 focus:border-purple-400 focus:bg-white'
  );

  const mapQuickEvalToHistory = (ev: QuickEvalRecord): HistoryRecord => ({
    id: ev.id,
    date: ev.date || '',
    semester: ev.semesterId,
    person: ev.teacherName,
    status: ev.syncedToSheet ? 'synced' : 'app_only',
    statusLabel: ev.syncedToSheet ? (th ? 'ซิงก์ลงชีตแล้ว' : 'Synced') : th ? 'ในแอป' : 'App Only',
    title: `${ev.teacherName} (${ev.avgScore.toFixed(2)}/5)`,
    detail: ev.comment || '',
    columns: [
      { label: th ? 'คาบ' : 'Period', value: ev.period || '—' },
      { label: th ? 'ห้อง' : 'Class', value: ev.classroom || '—' },
      { label: th ? 'วิชา' : 'Subject', value: ev.subject || '—' },
      { label: th ? 'ผู้นิเทศ' : 'Evaluator', value: ev.evaluatorName || '—' },
    ],
    backupRowWithoutTimestamp: [
      ev.semesterId || '',
      ev.date || '',
      ev.period || '',
      ev.teacherName || '',
      ev.classroom || '',
      ev.subject || '',
      ev.evaluatorName || '',
      ev.avgScore.toFixed(2),
      ev.comment || '',
      ev.syncedToSheet ? 'Yes' : 'No',
    ],
  });

  const quickEvalHistoryRecords = useMemo(
    () => recentEvals.map(mapQuickEvalToHistory),
    [recentEvals, th]
  );

  const loadAllQuickEvalHistory = async (): Promise<HistoryRecord[]> => {
    try {
      const snap = await getDocs(query(collection(db, 'quick_evaluations'), limit(300)));
      return snap.docs
        .map((d) => mapQuickEvalToHistory({ id: d.id, ...(d.data() as Omit<QuickEvalRecord, 'id'>) }))
        .sort((a, b) => b.date.localeCompare(a.date));
    } catch (err) {
      console.error('Failed loading full quick evaluation history:', err);
      return quickEvalHistoryRecords;
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <SectionBackupHistoryBar
        sectionKey="quick_evaluations"
        records={quickEvalHistoryRecords}
        loadAllHistory={loadAllQuickEvalHistory}
        accessToken={accessToken}
        user={user}
        lang={lang === 'en' ? 'en' : 'th'}
        theme={dark ? 'dark' : 'light'}
      />
      <form onSubmit={handleSubmit} className={cn('rounded-2xl sm:rounded-3xl border p-4 sm:p-6 space-y-5', cardCls)}>
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center shrink-0', dark ? 'bg-purple-500/15 text-purple-300' : 'bg-purple-100 text-purple-700')}>
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-black">{th ? 'บันทึกผลนิเทศในแอปโดยตรง' : 'Quick In-App Evaluation'}</h3>
                <span className={cn('px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider', dark ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30' : 'bg-amber-50 text-amber-700 border border-amber-200')}>
                  {th ? 'ล็อกโหมดแอดมิน' : 'Admin Locked'}
                </span>
              </div>
              <p className={cn('text-[11px] font-semibold mt-0.5', dark ? 'text-slate-400' : 'text-slate-500')}>
                {th ? 'เลือกครู เลือกคาบจากตารางสอน แล้วแตะให้คะแนนได้ทันทีจากมือถือ' : 'Pick a teacher, auto-fill from their schedule, and score right from mobile.'}
              </p>
            </div>
          </div>

          <div className={cn('px-3 py-1.5 rounded-xl border text-xs font-black flex items-center gap-1.5', dark ? 'bg-slate-800 border-slate-700 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-700')}>
            <span>{th ? 'เฉลี่ย' : 'Avg'}</span>
            <span className="text-base">{avgScore.toFixed(2)}</span>
            <span className="text-[10px] opacity-70">/ 5</span>
          </div>
        </div>

        {prefill && (
          <div className={cn('px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center justify-between gap-2', dark ? 'bg-indigo-950/40 border-indigo-700/50 text-indigo-200' : 'bg-indigo-50 border-indigo-200 text-indigo-800')}>
            <span>{th ? `ดึงข้อมูลจากแผนนิเทศ: ${prefill.teacherName}` : `Pre-filled from plan: ${prefill.teacherName}`}</span>
            <button type="button" onClick={onClearPrefill} className="p-1 rounded-lg hover:bg-black/10 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Basic Info Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">{th ? 'ครูต่างชาติผู้ถูกนิเทศ *' : 'Foreign Teacher *'}</label>
            <select value={teacherName} onChange={(e) => setTeacherName(e.target.value)} className={inputCls} required>
              <option value="">{th ? '-- เลือกครูต่างชาติ --' : '-- Select Teacher --'}</option>
              {teachers.map((t) => (
                <option key={t.key} value={t.name}>{t.name}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">{th ? 'วันที่นิเทศ' : 'Observation Date'}</label>
            <MiniDatePicker dark={dark} lang={lang} value={date} onChange={setDate} className={inputCls} />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">{th ? 'คาบที่' : 'Period'}</label>
              <select value={period} onChange={(e) => setPeriod(e.target.value)} className={inputCls}>
                {Array.from({ length: 10 }, (_, i) => String(i + 1)).map((p) => (
                  <option key={p} value={p}>{th ? `คาบ ${p}` : `P${p}`}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">{th ? 'ชั้นเรียน' : 'Class'}</label>
              <input value={classroom} onChange={(e) => setClassroom(e.target.value)} maxLength={40} placeholder="ม.1/1" className={inputCls} />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">{th ? 'รายวิชา' : 'Subject'}</label>
            <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={120} placeholder="English Communication" className={inputCls} />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">{th ? 'ผู้นิเทศ *' : 'Supervisor *'}</label>
            <input value={evaluatorName} onChange={(e) => setEvaluatorName(e.target.value)} maxLength={120} className={inputCls} required />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">{th ? 'ลิงก์ภาพหลักฐาน (ถ้ามี)' : 'Evidence Image URL (Optional)'}</label>
            <input value={evidenceUrl} onChange={(e) => setEvidenceUrl(e.target.value)} maxLength={500} placeholder="https://drive.google.com/..." className={inputCls} />
          </div>
        </div>

        {/* Smart Schedule Quick-Fill Chips */}
        {teacherSlots.length > 0 && (
          <div className="space-y-1.5">
            <span className="text-[10px] font-black uppercase tracking-wider text-purple-500 flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              {th ? 'แตะเลือกคาบจากตารางสอนจริงของครูท่านนี้' : 'Tap to auto-fill from teacher schedule'}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {teacherSlots.map((s, idx) => (
                <button
                  key={`${s.day}-${s.period}-${idx}`}
                  type="button"
                  onClick={() => {
                    if (s.period) setPeriod(s.period.replace(/\D/g, '') || s.period);
                    if (s.classroom) setClassroom(s.classroom);
                    if (s.subject) setSubject(s.subject);
                  }}
                  className={cn(
                    'px-2.5 py-1 rounded-xl border text-[10px] font-bold transition-colors cursor-pointer',
                    dark
                      ? 'bg-slate-800 border-slate-700 text-slate-200 hover:border-purple-400'
                      : 'bg-purple-50/70 border-purple-200 text-purple-800 hover:bg-purple-100'
                  )}
                >
                  {s.day} · {th ? `คาบ ${s.period}` : `P${s.period}`} · {s.classroom || s.room} {s.subject ? `(${s.subject})` : ''}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Criteria Rating Matrix */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-300">
              {th ? `เกณฑ์การประเมิน (${criteria.length} ด้าน)` : `Evaluation Criteria (${criteria.length})`}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleSetAll('ดีมาก')}
                className={cn('px-2.5 py-1 rounded-lg text-[10px] font-black border cursor-pointer', dark ? 'bg-emerald-950/40 border-emerald-700/50 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-700')}
              >
                {th ? 'ดีมากทั้งหมด' : 'All Excellent'}
              </button>
              <button
                type="button"
                onClick={() => handleSetAll('ดี')}
                className={cn('px-2.5 py-1 rounded-lg text-[10px] font-black border cursor-pointer', dark ? 'bg-sky-950/40 border-sky-700/50 text-sky-300' : 'bg-sky-50 border-sky-200 text-sky-700')}
              >
                {th ? 'ดีทั้งหมด' : 'All Good'}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {criteria.map((c, idx) => (
              <div
                key={c.label}
                className={cn(
                  'p-3 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5',
                  dark ? 'bg-slate-950/40 border-slate-800' : 'bg-slate-50/70 border-slate-100'
                )}
              >
                <span className="text-xs font-bold leading-snug">
                  <span className="text-purple-500 font-black mr-1.5">{idx + 1}.</span>
                  {c.label}
                </span>
                <div className="grid grid-cols-5 sm:flex items-center gap-1 shrink-0">
                  {RATING_LEVELS.map((lvl) => {
                    const active = ratings[c.label] === lvl.th;
                    return (
                      <button
                        key={lvl.value}
                        type="button"
                        onClick={() => setRatings((prev) => ({ ...prev, [c.label]: lvl.th }))}
                        className={cn(
                          'px-2 py-1.5 rounded-xl border text-[10px] font-black transition-colors cursor-pointer whitespace-nowrap text-center',
                          active
                            ? lvl.activeCls
                            : dark
                              ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                        )}
                        title={th ? lvl.th : lvl.en}
                      >
                        <span className="hidden sm:inline">{th ? (lvl.value === 1 ? 'เร่งด่วน' : lvl.th) : lvl.en}</span>
                        <span className="sm:hidden">{lvl.value}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Comments */}
        <div className="flex flex-col gap-1">
          <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            {th ? 'ข้อคิดเห็น / จุดเด่น / ข้อเสนอแนะเพิ่มเติม' : 'Observation Notes & Recommendations'}
          </label>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={2000}
            rows={3}
            placeholder={th ? 'บันทึกจุดเด่น กิจกรรมที่ทำได้ดี หรือสิ่งที่ควรเสริมในคาบถัดไป...' : 'Note strengths, classroom engagement, or follow-up tips...'}
            className={cn(inputCls, 'resize-y')}
          />
        </div>

        {/* Footer Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <label className="flex items-center gap-2 text-xs font-bold cursor-pointer select-none">
            <input
              type="checkbox"
              checked={syncToSheet}
              onChange={(e) => setSyncToSheet(e.target.checked)}
              className="w-4 h-4 accent-purple-600"
            />
            <span>{th ? 'ส่งแถวข้อมูลลง Google Sheets อัตโนมัติด้วย' : 'Also append row to Google Sheets'}</span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
          >
            <Send className="w-3.5 h-3.5" />
            {submitting ? (th ? 'กำลังบันทึก...' : 'Saving...') : th ? 'บันทึกผลนิเทศ' : 'Save Evaluation'}
          </button>
        </div>

        {feedbackMsg && (
          <div
            className={cn(
              'p-3 rounded-xl border text-xs font-bold flex items-center gap-2',
              feedbackMsg.kind === 'ok'
                ? dark
                  ? 'bg-emerald-950/40 border-emerald-700/50 text-emerald-300'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : dark
                  ? 'bg-rose-950/40 border-rose-700/50 text-rose-300'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
            )}
          >
            {feedbackMsg.kind === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            <span>{feedbackMsg.text}</span>
          </div>
        )}
      </form>

      {/* Recent App Evaluations List */}
      <div className={cn('rounded-2xl sm:rounded-3xl border p-4 sm:p-6 space-y-3', cardCls)}>
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs sm:text-sm font-black uppercase tracking-wider">
            {th ? `บันทึกนิเทศผ่านแอป (${recentEvals.length} รายการ)` : `Recent App Evaluations (${recentEvals.length})`}
          </h4>
        </div>
        {recentEvals.length === 0 ? (
          <p className="text-xs font-semibold text-slate-400">{th ? 'ยังไม่มีรายการที่บันทึกจากฟอร์มในแอปสำหรับภาคเรียนนี้' : 'No in-app evaluations recorded for this semester yet.'}</p>
        ) : (
          <div className="space-y-2">
            {recentEvals.map((ev) => (
              <div
                key={ev.id}
                className={cn(
                  'p-3 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2',
                  dark ? 'bg-slate-950/40 border-slate-800' : 'bg-slate-50/70 border-slate-100'
                )}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-black">{ev.teacherName}</span>
                    <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-black', dark ? 'bg-emerald-950/50 text-emerald-300' : 'bg-emerald-100 text-emerald-700')}>
                      {ev.avgScore.toFixed(2)} / 5
                    </span>
                    <span className={cn('px-2 py-0.5 rounded-full text-[9px] font-black', ev.syncedToSheet ? (dark ? 'bg-indigo-950/50 text-indigo-300' : 'bg-indigo-50 text-indigo-700') : dark ? 'bg-slate-800 text-slate-400' : 'bg-slate-200/70 text-slate-600')}>
                      {ev.syncedToSheet ? (th ? 'ซิงก์ลงชีตแล้ว' : 'Synced to Sheet') : th ? 'เก็บในแอป' : 'App Only'}
                    </span>
                  </div>
                  <p className="text-[11px] font-semibold text-slate-400">
                    {ev.date} · {th ? `คาบ ${ev.period}` : `P${ev.period}`} {ev.classroom ? `· ${ev.classroom}` : ''} {ev.subject ? `· ${ev.subject}` : ''} · {ev.evaluatorName}
                  </p>
                  {ev.comment && <p className="text-xs font-medium opacity-90 line-clamp-2">{ev.comment}</p>}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {ev.evidenceUrl && isSafeHttpsUrl(ev.evidenceUrl) && (
                    <a
                      href={ev.evidenceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn('p-2 rounded-xl border text-xs', dark ? 'border-slate-700 text-slate-300 hover:text-white' : 'border-slate-200 text-slate-600 hover:text-purple-600')}
                      title={th ? 'เปิดภาพหลักฐาน' : 'Open evidence'}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDeleteEval(ev.id)}
                    className={cn('p-2 rounded-xl border cursor-pointer', dark ? 'border-slate-700 text-rose-400 hover:bg-rose-950/40' : 'border-slate-200 text-rose-500 hover:bg-rose-50')}
                    title={th ? 'ลบรายการ' : 'Delete'}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. ADMIN SUPERVISION COVERAGE & PLANNER (Locked to Admin Mode)
 * ========================================================================== */

export function AdminSupervisionCoveragePlanner({
  teacherData,
  scheduleData,
  normalizeDate,
  semesterId,
  theme,
  lang,
  user,
  accessToken,
  onStartQuickEval,
}: {
  teacherData: { values?: any[][] } | null;
  scheduleData: { values?: any[][] } | null;
  normalizeDate: (s: string) => string;
  semesterId: string;
  theme: string;
  lang: string;
  user: any;
  accessToken?: string | null;
  onStartQuickEval?: (prefill: QuickEvalPrefill) => void;
}) {
  const th = lang === 'th';
  const dark = theme === 'dark';
  const isAdmin = isAdminEmail(user?.email);
  const semId = safeSemesterId(semesterId);

  const [scope, setScope] = useState<'month' | 'semester'>('month');
  const [targetCount, setTargetCount] = useState<number>(2);
  const [statusFilter, setStatusFilter] = useState<'all' | 'unobserved' | 'below' | 'covered'>('all');
  const [plans, setPlans] = useState<SupervisionPlanRecord[]>([]);
  const [appEvals, setAppEvals] = useState<QuickEvalRecord[]>([]);

  // Planner composer state
  const [planningTeacher, setPlanningTeacher] = useState<{ key: string; name: string } | null>(null);
  const [planDate, setPlanDate] = useState(todayIso());
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number>(0);
  const [supervisorName, setSupervisorName] = useState(str(user?.displayName || user?.email?.split('@')[0] || 'Admin'));
  const [planNotes, setPlanNotes] = useState('');
  const [savingPlan, setSavingPlan] = useState(false);

  const slots = useMemo(() => parseScheduleSlots(scheduleData), [scheduleData]);
  const teachers = useMemo(() => extractTeacherNames(teacherData, slots), [teacherData, slots]);

  // Listen to supervision plans & app-only evaluations (admin-only collections)
  useEffect(() => {
    if (!isAdmin || !user?.uid) return;
    const unsubPlans = onSnapshot(
      query(collection(db, 'supervision_plans'), where('semesterId', '==', semId), limit(80)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SupervisionPlanRecord, 'id'>) }))
          .sort((a, b) => (a.targetDate || '').localeCompare(b.targetDate || ''));
        setPlans(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'supervision_plans')
    );

    const unsubEvals = onSnapshot(
      query(collection(db, 'quick_evaluations'), where('semesterId', '==', semId), limit(100)),
      (snap) => {
        setAppEvals(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<QuickEvalRecord, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'quick_evaluations')
    );

    return () => {
      unsubPlans();
      unsubEvals();
    };
  }, [isAdmin, user?.uid, semId]);

  const currentMonthPrefix = todayIso().slice(0, 7);

  // Compute coverage per teacher from Sheet rows + non-synced App Evaluations
  const coverageList = useMemo(() => {
    const counts = new Map<string, { count: number; lastDate: string }>();
    const bump = (key: string, isoDate: string) => {
      if (!key) return;
      if (scope === 'month' && isoDate && !isoDate.startsWith(currentMonthPrefix)) return;
      const prev = counts.get(key) || { count: 0, lastDate: '' };
      prev.count += 1;
      if (isoDate && isoDate > prev.lastDate) prev.lastDate = isoDate;
      counts.set(key, prev);
    };

    const values = teacherData?.values;
    if (values && values.length >= 2) {
      const headers = (values[0] || []).map(str);
      let fgn = headers.findIndex((h) => /ต่างชาติ|foreign/i.test(h));
      if (fgn === -1) fgn = 2;
      let dateCol = headers.findIndex((h) => /วันที่ประเมิน/.test(h));
      if (dateCol === -1) dateCol = headers.findIndex((h) => /วันที่|date|timestamp|ประทับเวลา/i.test(h));
      for (const row of values.slice(1)) {
        const key = nameKey(str(row?.[fgn]));
        const rawDate = dateCol !== -1 ? str(row?.[dateCol]) : '';
        let iso = '';
        try {
          iso = rawDate ? normalizeDate(rawDate).slice(0, 10) : '';
        } catch {
          iso = '';
        }
        bump(key, iso);
      }
    }

    // Include app-only evaluations not already appended to sheet
    for (const ev of appEvals) {
      if (ev.syncedToSheet) continue;
      bump(nameKey(ev.teacherName), ev.date);
    }

    return teachers
      .map((t) => {
        const stat = counts.get(t.key) || { count: 0, lastDate: '' };
        const teacherPlans = plans.filter((p) => p.teacherKey === t.key && p.status === 'planned');
        const status: 'unobserved' | 'below' | 'covered' =
          stat.count === 0 ? 'unobserved' : stat.count < targetCount ? 'below' : 'covered';
        return {
          ...t,
          count: stat.count,
          lastDate: stat.lastDate,
          status,
          plannedCount: teacherPlans.length,
          slotCount: slots.filter((s) => s.teacherKey === t.key).length,
        };
      })
      .sort((a, b) => a.count - b.count || a.name.localeCompare(b.name));
  }, [teachers, teacherData, appEvals, plans, slots, scope, currentMonthPrefix, targetCount, normalizeDate]);

  const kpis = useMemo(() => {
    const total = coverageList.length;
    const covered = coverageList.filter((x) => x.status === 'covered').length;
    const below = coverageList.filter((x) => x.status === 'below').length;
    const unobserved = coverageList.filter((x) => x.status === 'unobserved').length;
    return { total, covered, below, unobserved };
  }, [coverageList]);

  const filteredCoverage = useMemo(
    () => (statusFilter === 'all' ? coverageList : coverageList.filter((x) => x.status === statusFilter)),
    [coverageList, statusFilter]
  );

  const planningSlots = useMemo(() => {
    if (!planningTeacher) return [];
    return slots.filter((s) => s.teacherKey === planningTeacher.key);
  }, [slots, planningTeacher]);

  if (!isAdmin) {
    return (
      <div className={cn('rounded-2xl border p-6 text-center', dark ? 'bg-slate-900 border-slate-800 text-slate-300' : 'bg-white border-purple-100 text-slate-600')}>
        <Shield className="w-8 h-8 mx-auto mb-2 text-purple-500" />
        <p className="text-sm font-black">{th ? 'ฟังก์ชันนี้ล็อกไว้สำหรับผู้ดูแลระบบ (Admin) เท่านั้น' : 'This feature is locked to Admin mode only.'}</p>
      </div>
    );
  }

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planningTeacher || savingPlan) return;
    setSavingPlan(true);
    try {
      const picked = planningSlots[selectedSlotIdx];
      const planId = makeDocId('plan');
      const planPayload = {
        semesterId: semId,
        teacherKey: planningTeacher.key.slice(0, 120),
        teacherName: planningTeacher.name.slice(0, 120),
        targetDate: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(planDate) ? planDate : todayIso(),
        day: (picked?.day || '').slice(0, 32),
        period: (picked?.period || '1').slice(0, 16),
        timeSlot: (picked?.timeSlot || '').slice(0, 40),
        classroom: (picked?.classroom || '').slice(0, 40),
        room: (picked?.room || '').slice(0, 60),
        subject: (picked?.subject || '').slice(0, 120),
        supervisorName: (supervisorName.trim() || 'Admin').slice(0, 120),
        notes: planNotes.trim().slice(0, 500),
        status: 'planned' as const,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'supervision_plans', planId), planPayload);
      if (accessToken) {
        void appendBackupRows(accessToken, 'supervision_plans', [
          [
            formatBackupTimestamp(),
            planPayload.semesterId,
            planPayload.targetDate,
            planPayload.day,
            planPayload.period,
            planPayload.timeSlot,
            planPayload.teacherName,
            planPayload.classroom,
            planPayload.room,
            planPayload.subject,
            planPayload.supervisorName,
            planPayload.status,
            planPayload.notes,
          ],
        ]);
      }
      setPlanningTeacher(null);
      setPlanNotes('');
      setSelectedSlotIdx(0);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'supervision_plans');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleUpdatePlanStatus = async (planId: string, status: 'completed' | 'planned' | 'cancelled') => {
    try {
      await updateDoc(doc(db, 'supervision_plans', planId), {
        status,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `supervision_plans/${planId}`);
    }
  };

  const handleDeletePlan = async (planId: string) => {
    try {
      await deleteDoc(doc(db, 'supervision_plans', planId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `supervision_plans/${planId}`);
    }
  };

  const mapPlanToHistory = (p: SupervisionPlanRecord): HistoryRecord => ({
    id: p.id,
    date: p.targetDate || '',
    semester: p.semesterId,
    person: p.teacherName,
    status: p.status,
    statusLabel:
      p.status === 'completed'
        ? th
          ? 'นิเทศแล้ว'
          : 'Completed'
        : p.status === 'cancelled'
        ? th
          ? 'ยกเลิก'
          : 'Cancelled'
        : th
        ? 'นัดไว้แล้ว'
        : 'Planned',
    title: `${p.teacherName} (${th ? 'คาบ' : 'P'}${p.period || '-'})`,
    detail: p.notes || '',
    columns: [
      { label: th ? 'วัน/เวลา' : 'Day/Time', value: [p.day, p.timeSlot].filter(Boolean).join(' · ') || '—' },
      { label: th ? 'ชั้น/ห้อง' : 'Class/Room', value: [p.classroom, p.room].filter(Boolean).join(' · ') || '—' },
      { label: th ? 'วิชา' : 'Subject', value: p.subject || '—' },
      { label: th ? 'ผู้นิเทศ' : 'Supervisor', value: p.supervisorName || '—' },
    ],
    backupRowWithoutTimestamp: [
      p.semesterId || '',
      p.targetDate || '',
      p.day || '',
      p.period || '',
      p.timeSlot || '',
      p.teacherName || '',
      p.classroom || '',
      p.room || '',
      p.subject || '',
      p.supervisorName || '',
      p.status || 'planned',
      p.notes || '',
    ],
  });

  const planHistoryRecords = plans.map(mapPlanToHistory);

  const loadAllPlanHistory = async (): Promise<HistoryRecord[]> => {
    try {
      const snap = await getDocs(query(collection(db, 'supervision_plans'), limit(300)));
      return snap.docs
        .map((d) => mapPlanToHistory({ id: d.id, ...(d.data() as Omit<SupervisionPlanRecord, 'id'>) }))
        .sort((a, b) => b.date.localeCompare(a.date));
    } catch (err) {
      console.error('Failed loading full supervision plan history:', err);
      return planHistoryRecords;
    }
  };

  const cardCls = dark
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white border-purple-100 text-slate-900 shadow-xs';

  return (
    <div className="flex flex-col gap-4">
      <SectionBackupHistoryBar
        sectionKey="supervision_plans"
        records={planHistoryRecords}
        loadAllHistory={loadAllPlanHistory}
        accessToken={accessToken}
        user={user}
        lang={lang === 'en' ? 'en' : 'th'}
        theme={dark ? 'dark' : 'light'}
      />
      {/* Header & Controls */}
      <div className={cn('rounded-2xl sm:rounded-3xl border p-4 sm:p-6 space-y-4', cardCls)}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center shrink-0', dark ? 'bg-teal-500/15 text-teal-300' : 'bg-teal-50 text-teal-600')}>
              <CalendarClock className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-black">{th ? 'ติดตามความครอบคลุม & นัดหมายนิเทศ' : 'Supervision Coverage & Planner'}</h3>
                <span className={cn('px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider', dark ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30' : 'bg-amber-50 text-amber-700 border border-amber-200')}>
                  {th ? 'ล็อกโหมดแอดมิน' : 'Admin Locked'}
                </span>
              </div>
              <p className={cn('text-[11px] font-semibold mt-0.5', dark ? 'text-slate-400' : 'text-slate-500')}>
                {th ? 'ตรวจดูว่าครูคนไหนยังไม่ได้นิเทศ และนัดหมายคาบนิเทศจากตารางสอนจริงได้ทันที' : 'Spot unobserved teachers and book real teaching slots for supervision.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className={cn('flex p-0.5 rounded-xl border', dark ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200')}>
              {(['month', 'semester'] as const).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => {
                    setScope(sc);
                    setTargetCount(sc === 'month' ? 2 : 4);
                  }}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-[11px] font-black transition-colors cursor-pointer',
                    scope === sc
                      ? 'bg-purple-600 text-white'
                      : dark
                        ? 'text-slate-400 hover:text-white'
                        : 'text-slate-600 hover:text-purple-700'
                  )}
                >
                  {sc === 'month' ? (th ? 'เดือนนี้' : 'This Month') : th ? 'ทั้งภาคเรียน' : 'Full Semester'}
                </button>
              ))}
            </div>

            <div className={cn('flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-black', dark ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-200')}>
              <Target className="w-3.5 h-3.5 text-purple-500" />
              <span>{th ? 'เป้า:' : 'Target:'}</span>
              <select
                value={targetCount}
                onChange={(e) => setTargetCount(Number(e.target.value))}
                className="bg-transparent outline-none cursor-pointer font-black"
              >
                {[1, 2, 3, 4, 5, 6, 8].map((n) => (
                  <option key={n} value={n}>{n} {th ? 'ครั้ง' : 'x'}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* 4 KPI Bento Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {[
            { k: 'all' as const, label: th ? 'ครูต่างชาติทั้งหมด' : 'Total Teachers', val: kpis.total, icon: Users, cls: dark ? 'bg-slate-800/70 border-slate-700 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-800' },
            { k: 'covered' as const, label: th ? 'นิเทศครบเกณฑ์' : 'Covered', val: kpis.covered, icon: CheckCircle2, cls: dark ? 'bg-emerald-950/40 border-emerald-700/50 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-700' },
            { k: 'below' as const, label: th ? 'ต่ำกว่าเกณฑ์' : 'Below Target', val: kpis.below, icon: Clock, cls: dark ? 'bg-amber-950/40 border-amber-700/50 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-700' },
            { k: 'unobserved' as const, label: th ? 'ยังไม่นิเทศ (0 ครั้ง)' : 'Not Observed', val: kpis.unobserved, icon: AlertTriangle, cls: dark ? 'bg-rose-950/40 border-rose-700/50 text-rose-300' : 'bg-rose-50 border-rose-200 text-rose-700' },
          ].map((item) => {
            const Icon = item.icon;
            const active = statusFilter === item.k;
            return (
              <button
                key={item.k}
                type="button"
                onClick={() => setStatusFilter(item.k)}
                className={cn(
                  'p-3 rounded-2xl border text-left transition-all cursor-pointer',
                  item.cls,
                  active && 'ring-2 ring-purple-500/60'
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider opacity-80">{item.label}</span>
                  <Icon className="w-4 h-4 opacity-80" />
                </div>
                <div className="text-2xl font-black mt-1">{item.val}</div>
              </button>
            );
          })}
        </div>

        {/* Teacher Coverage List */}
        <div className="space-y-2">
          {filteredCoverage.length === 0 ? (
            <p className="text-xs font-semibold text-slate-400 py-4 text-center">{th ? 'ไม่พบรายชื่อครูในหมวดหมู่นี้' : 'No teachers match this filter.'}</p>
          ) : (
            filteredCoverage.map((row) => {
              const pct = Math.min(100, Math.round((row.count / Math.max(1, targetCount)) * 100));
              const badge =
                row.status === 'covered'
                  ? { txt: th ? 'ครบเกณฑ์' : 'Covered', cls: dark ? 'bg-emerald-950/60 text-emerald-300 border-emerald-700/60' : 'bg-emerald-50 text-emerald-700 border-emerald-200' }
                  : row.status === 'below'
                    ? { txt: th ? 'ต่ำกว่าเกณฑ์' : 'Follow-up', cls: dark ? 'bg-amber-950/60 text-amber-300 border-amber-700/60' : 'bg-amber-50 text-amber-700 border-amber-200' }
                    : { txt: th ? 'ยังไม่นิเทศ' : 'Not Observed', cls: dark ? 'bg-rose-950/60 text-rose-300 border-rose-700/60' : 'bg-rose-50 text-rose-700 border-rose-200' };

              return (
                <div
                  key={row.key}
                  className={cn(
                    'p-3 sm:p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3',
                    dark ? 'bg-slate-950/40 border-slate-800' : 'bg-slate-50/70 border-slate-100'
                  )}
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs sm:text-sm font-black truncate">{row.name}</span>
                      <span className={cn('px-2 py-0.5 rounded-full border text-[9px] font-black uppercase tracking-wider', badge.cls)}>
                        {badge.txt}
                      </span>
                      {row.plannedCount > 0 && (
                        <span className={cn('px-2 py-0.5 rounded-full text-[9px] font-black', dark ? 'bg-indigo-950/50 text-indigo-300' : 'bg-indigo-50 text-indigo-700')}>
                          {th ? `นัดไว้ ${row.plannedCount} คาบ` : `${row.plannedCount} planned`}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <div className={cn('flex-1 max-w-[180px] h-2 rounded-full overflow-hidden', dark ? 'bg-slate-800' : 'bg-slate-200')}>
                        <div
                          className={cn('h-full rounded-full transition-all', row.status === 'covered' ? 'bg-emerald-500' : row.status === 'below' ? 'bg-amber-500' : 'bg-rose-400')}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-black">
                        {row.count} / {targetCount} {th ? 'ครั้ง' : ''}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-400">
                        {row.lastDate ? (th ? `ล่าสุด ${row.lastDate}` : `Last: ${row.lastDate}`) : th ? 'ยังไม่มีประวัตินิเทศ' : 'No records yet'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPlanningTeacher({ key: row.key, name: row.name });
                        setSelectedSlotIdx(0);
                        setPlanDate(todayIso());
                        setPlanNotes('');
                      }}
                      className={cn(
                        'px-3 py-1.5 rounded-xl border text-[11px] font-black flex items-center gap-1 cursor-pointer transition-colors',
                        dark ? 'bg-slate-800 border-slate-700 text-indigo-300 hover:bg-slate-700' : 'bg-white border-indigo-200 text-indigo-700 hover:bg-indigo-50'
                      )}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {th ? 'นัดคาบ' : 'Plan Slot'}
                    </button>
                    {onStartQuickEval && (
                      <button
                        type="button"
                        onClick={() => onStartQuickEval({ teacherName: row.name, date: todayIso() })}
                        className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-black flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Play className="w-3 h-3" />
                        {th ? 'นิเทศเลย' : 'Evaluate'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Inline Schedule Slot Booking Panel */}
      {planningTeacher && (
        <form onSubmit={handleSavePlan} className={cn('rounded-2xl sm:rounded-3xl border-2 border-indigo-400/60 p-4 sm:p-6 space-y-4', cardCls)}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-black flex items-center gap-2">
                <Calendar className="w-4 h-4 text-indigo-500" />
                {th ? `นัดหมายคาบนิเทศ: ${planningTeacher.name}` : `Schedule Supervision: ${planningTeacher.name}`}
              </h4>
              <p className="text-[11px] font-semibold text-slate-400">
                {th ? 'เลือกคาบสอนจริงจากตารางสอนของครูเพื่อบันทึกแผนนิเทศ' : 'Pick a real slot from this teacher’s schedule.'}
              </p>
            </div>
            <button type="button" onClick={() => setPlanningTeacher(null)} className="p-1.5 rounded-xl hover:bg-slate-200/50 dark:hover:bg-slate-800 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          {planningSlots.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-44 overflow-y-auto custom-scrollbar pr-1">
              {planningSlots.map((slot, i) => (
                <button
                  key={`${slot.day}-${slot.period}-${i}`}
                  type="button"
                  onClick={() => setSelectedSlotIdx(i)}
                  className={cn(
                    'p-2.5 rounded-xl border text-left transition-colors cursor-pointer',
                    selectedSlotIdx === i
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : dark
                        ? 'bg-slate-800 border-slate-700 text-slate-200 hover:border-indigo-400'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-indigo-50'
                  )}
                >
                  <div className="text-xs font-black">{slot.day} · {th ? `คาบ ${slot.period}` : `Period ${slot.period}`}</div>
                  <div className="text-[10px] font-semibold opacity-80 truncate">
                    {slot.classroom || slot.room} {slot.subject ? `· ${slot.subject}` : ''}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs font-semibold text-amber-500">{th ? 'ไม่พบคาบสอนในตารางของครูท่านนี้ (สามารถนัดหมายตามวันที่ได้)' : 'No schedule slots found for this teacher (you can still book by date).'}</p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">{th ? 'วันที่จะเข้านิเทศ' : 'Target Date'}</label>
              <MiniDatePicker
                dark={dark}
                lang={lang}
                value={planDate}
                onChange={setPlanDate}
                className={cn('w-full px-3 py-2 rounded-xl border text-xs font-bold', dark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-slate-50 border-slate-200 text-slate-800')}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">{th ? 'ผู้นิเทศที่รับผิดชอบ' : 'Assigned Supervisor'}</label>
              <input
                value={supervisorName}
                onChange={(e) => setSupervisorName(e.target.value)}
                maxLength={120}
                className={cn('w-full px-3 py-2 rounded-xl border text-xs font-bold outline-none', dark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-slate-50 border-slate-200 text-slate-800')}
                required
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">{th ? 'หมายเหตุ (ถ้ามี)' : 'Notes'}</label>
              <input
                value={planNotes}
                onChange={(e) => setPlanNotes(e.target.value)}
                maxLength={500}
                placeholder={th ? 'เช่น โฟกัสสื่อการสอน...' : 'e.g. Focus on speaking activities...'}
                className={cn('w-full px-3 py-2 rounded-xl border text-xs font-bold outline-none', dark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-slate-50 border-slate-200 text-slate-800')}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPlanningTeacher(null)} className={cn('px-4 py-2 rounded-xl border text-xs font-black cursor-pointer', dark ? 'border-slate-700 text-slate-300' : 'border-slate-200 text-slate-600')}>
              {th ? 'ยกเลิก' : 'Cancel'}
            </button>
            <button type="submit" disabled={savingPlan} className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black cursor-pointer disabled:opacity-50">
              {savingPlan ? (th ? 'กำลังบันทึก...' : 'Saving...') : th ? 'บันทึกแผนนิเทศ' : 'Save Plan'}
            </button>
          </div>
        </form>
      )}

      {/* Planned Supervision Queue */}
      <div className={cn('rounded-2xl sm:rounded-3xl border p-4 sm:p-6 space-y-3', cardCls)}>
        <h4 className="text-xs sm:text-sm font-black uppercase tracking-wider">
          {th ? `รายการนัดหมายนิเทศ (${plans.length} รายการ)` : `Scheduled Supervision Plans (${plans.length})`}
        </h4>
        {plans.length === 0 ? (
          <p className="text-xs font-semibold text-slate-400">{th ? 'ยังไม่มีการนัดหมายคาบนิเทศ กดปุ่ม "นัดคาบ" ที่ชื่อครูด้านบนได้เลยครับ' : 'No supervision plans yet. Click "Plan Slot" next to any teacher above.'}</p>
        ) : (
          <div className="space-y-2">
            {plans.map((p) => (
              <div
                key={p.id}
                className={cn(
                  'p-3 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5',
                  dark ? 'bg-slate-950/40 border-slate-800' : 'bg-slate-50/70 border-slate-100',
                  p.status === 'completed' && 'opacity-70'
                )}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-black">{p.teacherName}</span>
                    <span className={cn(
                      'px-2 py-0.5 rounded-full text-[9px] font-black uppercase',
                      p.status === 'completed'
                        ? dark ? 'bg-emerald-950/50 text-emerald-300' : 'bg-emerald-100 text-emerald-700'
                        : dark ? 'bg-indigo-950/50 text-indigo-300' : 'bg-indigo-100 text-indigo-700'
                    )}>
                      {p.status === 'completed' ? (th ? 'นิเทศแล้ว' : 'Completed') : th ? 'รอนิเทศ' : 'Planned'}
                    </span>
                  </div>
                  <p className="text-[11px] font-semibold text-slate-400">
                    {p.targetDate} {p.day ? `(${p.day})` : ''} · {th ? `คาบ ${p.period}` : `P${p.period}`} {p.classroom ? `· ${p.classroom}` : ''} {p.subject ? `· ${p.subject}` : ''} · {p.supervisorName}
                  </p>
                  {p.notes && <p className="text-xs font-medium opacity-85">{p.notes}</p>}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {p.status !== 'completed' && onStartQuickEval && (
                    <button
                      type="button"
                      onClick={() =>
                        onStartQuickEval({
                          teacherName: p.teacherName,
                          date: p.targetDate,
                          period: p.period.replace(/\D/g, '') || p.period,
                          classroom: p.classroom,
                          subject: p.subject,
                          planId: p.id,
                        })
                      }
                      className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-black flex items-center gap-1 cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      {th ? 'เริ่มนิเทศ' : 'Evaluate'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleUpdatePlanStatus(p.id, p.status === 'completed' ? 'planned' : 'completed')}
                    className={cn('p-1.5 rounded-xl border cursor-pointer', dark ? 'border-slate-700 text-emerald-300 hover:bg-emerald-950/40' : 'border-slate-200 text-emerald-600 hover:bg-emerald-50')}
                    title={p.status === 'completed' ? (th ? 'เปลี่ยนกลับเป็นรอนิเทศ' : 'Reopen') : th ? 'ทำเครื่องหมายว่านิเทศแล้ว' : 'Mark completed'}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePlan(p.id)}
                    className={cn('p-1.5 rounded-xl border cursor-pointer', dark ? 'border-slate-700 text-rose-400 hover:bg-rose-950/40' : 'border-slate-200 text-rose-500 hover:bg-rose-50')}
                    title={th ? 'ลบแผน' : 'Delete plan'}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
