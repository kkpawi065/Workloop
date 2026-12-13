import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  TrendingUp,
  ClipboardCheck,
  CheckCircle2,
  Download,
  BookOpen,
  MessageSquare,
  Send,
  Trash2,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { doc, serverTimestamp, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { isAdminEmail } from '../constants/access';
import { cn } from '../lib/utils';
import type { TeacherReport } from './ReportPanel';
import { nameKey, parseRating, ratingLabel } from './ReportPanel';

export interface ReportSignoffRecord {
  id: string;
  semesterId: string;
  teacherKey: string;
  teacherName: string;
  status: 'acknowledged' | 'action_planned';
  reflection: string;
  actionPlan: string;
  signedByUid: string;
  signedByName: string;
  createdAt?: any;
  updatedAt?: any;
}

type Values = unknown[][] | null | undefined;
const str = (v: unknown) => String(v ?? '').trim();

const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatMonthLabel(ym: string, th: boolean): string {
  const m = ym.match(/^(\d{4})-(\d{2})$/);
  if (!m) return ym;
  const monthIdx = Math.max(0, Math.min(11, parseInt(m[2], 10) - 1));
  const yearNum = parseInt(m[1], 10);
  const shortY = th ? String((yearNum < 2400 ? yearNum + 543 : yearNum) % 100).padStart(2, '0') : String(yearNum % 100).padStart(2, '0');
  return `${(th ? TH_MONTHS : EN_MONTHS)[monthIdx]} ${shortY}`;
}

function sameTeacherKey(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  return (' ' + a + ' ').includes(' ' + b + ' ') || (' ' + b + ' ').includes(' ' + a + ' ');
}

function buildMonthlySeries(
  teacherValues: Values,
  studentValues: Values,
  targetKey: string,
  normalizeDate: (s: string) => string,
  th: boolean
) {
  const buckets = new Map<string, { tSum: number; tCnt: number; sSum: number; sCnt: number }>();

  const scan = (values: Values, kind: 'teacher' | 'student') => {
    if (!values || values.length < 2) return;
    const headers = (values[0] || []).map(str);
    const rows = values.slice(1);
    const ratingCols: number[] = [];
    headers.forEach((h, idx) => {
      if (/\[([^\]]+)\]\s*$/.test(h) && rows.some((r) => parseRating(r?.[idx]) !== null)) {
        ratingCols.push(idx);
      } else if (rows.some((r) => parseRating(r?.[idx]) !== null)) {
        ratingCols.push(idx);
      }
    });
    if (!ratingCols.length) return;

    let fgn = headers.findIndex((h) => /ต่างชาติ|foreign/i.test(h));
    if (fgn === -1) fgn = kind === 'teacher' ? 2 : 4;
    let dateCol = headers.findIndex((h) => /วันที่ประเมิน/.test(h));
    if (dateCol === -1) dateCol = headers.findIndex((h) => /วันที่|date|timestamp|ประทับเวลา/i.test(h));
    if (dateCol === -1) dateCol = 0;

    for (const row of rows) {
      if (!row) continue;
      const k = nameKey(str(row[fgn]));
      if (!sameTeacherKey(k, targetKey)) continue;
      let iso = '';
      try {
        iso = normalizeDate(str(row[dateCol])).slice(0, 10);
      } catch {
        iso = '';
      }
      const ym = iso.slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(ym)) continue;

      const vals = ratingCols.map((idx) => parseRating(row[idx])).filter((v): v is number => v !== null);
      if (!vals.length) continue;
      const rowAvg = vals.reduce((a, b) => a + b, 0) / vals.length;

      const b = buckets.get(ym) || { tSum: 0, tCnt: 0, sSum: 0, sCnt: 0 };
      if (kind === 'teacher') {
        b.tSum += rowAvg;
        b.tCnt += 1;
      } else {
        b.sSum += rowAvg;
        b.sCnt += 1;
      }
      buckets.set(ym, b);
    }
  };

  scan(teacherValues, 'teacher');
  scan(studentValues, 'student');

  return Array.from(buckets.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([ym, b]) => ({
      ym,
      month: formatMonthLabel(ym, th),
      observation: b.tCnt ? Number((b.tSum / b.tCnt).toFixed(2)) : null,
      student: b.sCnt ? Number((b.sSum / b.sCnt).toFixed(2)) : null,
      obsCount: b.tCnt,
      stuCount: b.sCnt,
    }));
}

export function makeSignoffDocId(semesterId: string, teacherKey: string): string {
  const safeSem = /^[0-9]{4}-[1-9]$/.test(semesterId) ? semesterId : '2569-1';
  const slug = teacherKey
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 96) || 'teacher';
  return `${safeSem}_${slug}`;
}

export default function TeacherProgressSignoffModal({
  report,
  initialTab,
  teacherValues,
  studentValues,
  normalizeDate,
  semesterId,
  semesterLabel,
  signoff,
  user,
  dark,
  lang,
  busy,
  onRequestPdf,
  onClose,
}: {
  report: TeacherReport;
  initialTab: 'progress' | 'signoff';
  teacherValues: Values;
  studentValues: Values;
  normalizeDate: (s: string) => string;
  semesterId: string;
  semesterLabel: string;
  signoff?: ReportSignoffRecord;
  user?: any;
  dark: boolean;
  lang: string;
  busy: string | null;
  onRequestPdf: () => void;
  onClose: () => void;
}) {
  const th = lang === 'th';
  const [tab, setTab] = useState<'progress' | 'signoff'>(initialTab);
  const [status, setStatus] = useState<'acknowledged' | 'action_planned'>(signoff?.status || 'acknowledged');
  const [reflection, setReflection] = useState(signoff?.reflection || '');
  const [actionPlan, setActionPlan] = useState(signoff?.actionPlan || '');
  const [signedByName, setSignedByName] = useState(
    signoff?.signedByName || str(user?.displayName || user?.email?.split('@')[0] || '')
  );
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, report.key]);

  useEffect(() => {
    setStatus(signoff?.status || 'acknowledged');
    setReflection(signoff?.reflection || '');
    setActionPlan(signoff?.actionPlan || '');
    setSignedByName(signoff?.signedByName || str(user?.displayName || user?.email?.split('@')[0] || ''));
    setMsg(null);
  }, [signoff, report.key, user]);

  const monthlySeries = useMemo(
    () => buildMonthlySeries(teacherValues, studentValues, report.key, normalizeDate, th),
    [teacherValues, studentValues, report.key, normalizeDate, th]
  );

  const deltaInfo = useMemo(() => {
    const obsPoints = monthlySeries.filter((p) => p.observation !== null);
    if (obsPoints.length < 2) return null;
    const first = obsPoints[0].observation as number;
    const last = obsPoints[obsPoints.length - 1].observation as number;
    return Number((last - first).toFixed(2));
  }, [monthlySeries]);

  const isAdmin = isAdminEmail(user?.email);
  const canEditSignoff = !signoff || (!!user?.uid && (signoff.signedByUid === user.uid || isAdmin));
  const safeSem = /^[0-9]{4}-[1-9]$/.test(semesterId) ? semesterId : '2569-1';

  const handleSaveSignoff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid || !canEditSignoff || saving) return;
    setMsg(null);

    const cleanSigner = signedByName.trim().slice(0, 120);
    if (!cleanSigner) {
      setMsg({ kind: 'err', text: th ? 'กรุณาระบุชื่อผู้รับทราบผล' : 'Please enter your name.' });
      return;
    }

    const finalStatus: 'acknowledged' | 'action_planned' =
      actionPlan.trim().length > 0 ? 'action_planned' : status;

    setSaving(true);
    const docId = makeSignoffDocId(safeSem, report.key);
    const ref = doc(db, 'report_signoffs', docId);
    try {
      if (signoff) {
        await updateDoc(ref, {
          status: finalStatus,
          reflection: reflection.trim().slice(0, 2000),
          actionPlan: actionPlan.trim().slice(0, 1000),
          signedByName: cleanSigner,
          teacherName: report.name.slice(0, 120),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          semesterId: safeSem,
          teacherKey: report.key.slice(0, 120),
          teacherName: report.name.slice(0, 120),
          status: finalStatus,
          reflection: reflection.trim().slice(0, 2000),
          actionPlan: actionPlan.trim().slice(0, 1000),
          signedByUid: user.uid,
          signedByName: cleanSigner,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setMsg({
        kind: 'ok',
        text: th ? 'บันทึกการรับทราบผลและข้อสะท้อนคิดเรียบร้อยแล้ว' : 'Acknowledgement and reflection saved.',
      });
    } catch (err) {
      handleFirestoreError(err, signoff ? OperationType.UPDATE : OperationType.CREATE, `report_signoffs/${docId}`);
      setMsg({
        kind: 'err',
        text: th ? 'ไม่สามารถบันทึกได้ กรุณาตรวจสอบสิทธิ์บัญชีหรือลองใหม่อีกครั้ง' : 'Could not save sign-off. Please try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSignoff = async () => {
    if (!isAdmin || !signoff) return;
    const docId = signoff.id;
    try {
      await deleteDoc(doc(db, 'report_signoffs', docId));
      setReflection('');
      setActionPlan('');
      setStatus('acknowledged');
      setMsg({ kind: 'ok', text: th ? 'รีเซ็ตสถานะการรับทราบเรียบร้อยแล้ว' : 'Sign-off record cleared.' });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `report_signoffs/${docId}`);
    }
  };

  const updatedLabel = useMemo(() => {
    const ts = signoff?.updatedAt;
    if (!ts) return '';
    try {
      const d = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
      return d.toLocaleString(th ? 'th-TH' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });
    } catch {
      return '';
    }
  }, [signoff, th]);

  const modalContent = (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-5 bg-slate-950/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        data-popup=""
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'w-full max-w-3xl max-h-[90vh] rounded-3xl border flex flex-col overflow-hidden',
          dark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-purple-200 text-slate-900'
        )}
      >
        {/* Modal Header */}
        <div className={cn('px-4 sm:px-6 py-4 border-b flex items-center justify-between gap-3 shrink-0', dark ? 'border-slate-800' : 'border-purple-100')}>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-black truncate">{report.name}</h3>
              {signoff ? (
                <span className={cn(
                  'px-2.5 py-0.5 rounded-full text-[10px] font-black inline-flex items-center gap-1',
                  signoff.status === 'action_planned'
                    ? dark ? 'bg-indigo-950/60 text-indigo-300 border border-indigo-700/60' : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                    : dark ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-700/60' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                )}>
                  <CheckCircle2 className="w-3 h-3" />
                  {signoff.status === 'action_planned'
                    ? th ? 'ส่งแผนพัฒนาแล้ว' : 'Plan Sent'
                    : th ? 'รับทราบผลแล้ว' : 'Acknowledged'}
                </span>
              ) : (
                <span className={cn('px-2.5 py-0.5 rounded-full text-[10px] font-black', dark ? 'bg-slate-800 text-slate-400' : 'bg-slate-100 text-slate-500')}>
                  {th ? 'รอครูรับทราบผล' : 'Pending Sign-off'}
                </span>
              )}
            </div>
            <p className={cn('text-[11px] font-semibold mt-0.5 truncate', dark ? 'text-slate-400' : 'text-slate-500')}>
              {semesterLabel}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!!busy}
              onClick={onRequestPdf}
              className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{busy === report.key ? (th ? 'กำลังสร้าง...' : 'Creating...') : 'PDF'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className={cn('p-2 rounded-xl border cursor-pointer', dark ? 'border-slate-700 text-slate-300 hover:bg-slate-800' : 'border-slate-200 text-slate-600 hover:bg-slate-100')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className={cn('px-4 sm:px-6 pt-3 pb-2 border-b flex items-center gap-2 shrink-0', dark ? 'border-slate-800' : 'border-slate-100')}>
          <button
            type="button"
            onClick={() => setTab('progress')}
            className={cn(
              'px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors',
              tab === 'progress'
                ? 'bg-purple-600 text-white'
                : dark
                  ? 'bg-slate-800 text-slate-300 hover:text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-purple-700'
            )}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            {th ? 'โปรไฟล์และกราฟพัฒนาการ' : 'Progress Profile'}
          </button>
          <button
            type="button"
            onClick={() => setTab('signoff')}
            className={cn(
              'px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors',
              tab === 'signoff'
                ? 'bg-teal-600 text-white'
                : dark
                  ? 'bg-slate-800 text-slate-300 hover:text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-teal-700'
            )}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            {th ? 'รับทราบและสะท้อนผล' : 'Feedback & Sign-off'}
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto custom-scrollbar space-y-5 flex-1">
          {tab === 'progress' ? (
            <>
              {/* KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className={cn('p-3 rounded-2xl border', dark ? 'border-slate-800' : 'border-purple-100')}>
                  <span className="text-[10px] font-black uppercase tracking-wider text-purple-500 block">{th ? 'สังเกตการสอน' : 'Observation'}</span>
                  <div className="text-xl font-black mt-0.5">
                    {report.teacher.overall !== null ? report.teacher.overall.toFixed(2) : '-'}
                    <span className="text-[10px] font-bold opacity-60"> / 5</span>
                  </div>
                  <span className="text-[10px] font-semibold opacity-70">{ratingLabel(report.teacher.overall, lang)} · n={report.teacher.n}</span>
                </div>

                <div className={cn('p-3 rounded-2xl border', dark ? 'border-slate-800' : 'border-teal-100')}>
                  <span className="text-[10px] font-black uppercase tracking-wider text-teal-600 dark:text-teal-400 block">{th ? 'ประเมินจากผู้เรียน' : 'Student Score'}</span>
                  <div className="text-xl font-black mt-0.5">
                    {report.student.overall !== null ? report.student.overall.toFixed(2) : '-'}
                    <span className="text-[10px] font-bold opacity-60"> / 5</span>
                  </div>
                  <span className="text-[10px] font-semibold opacity-70">{ratingLabel(report.student.overall, lang)} · n={report.student.n}</span>
                </div>

                <div className={cn('p-3 rounded-2xl border', dark ? 'border-slate-800' : 'border-indigo-100')}>
                  <span className="text-[10px] font-black uppercase tracking-wider text-indigo-500 block">{th ? 'ภาระงานสอน' : 'Teaching Load'}</span>
                  <div className="text-xl font-black mt-0.5">
                    {report.schedule ? report.schedule.periods : '-'}
                    <span className="text-[10px] font-bold opacity-60"> {th ? 'คาบ/สัปดาห์' : 'p/wk'}</span>
                  </div>
                  <span className="text-[10px] font-semibold opacity-70 truncate block">
                    {report.schedule?.classes?.slice(0, 3).join(', ') || (th ? 'ไม่มีข้อมูลตาราง' : 'No schedule')}
                  </span>
                </div>

                <div className={cn('p-3 rounded-2xl border', dark ? 'border-slate-800' : 'border-emerald-100')}>
                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 block">{th ? 'แนวโน้มในเทอม' : 'Term Trend'}</span>
                  <div className="text-xl font-black mt-0.5">
                    {deltaInfo !== null ? (
                      <span className={deltaInfo >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}>
                        {deltaInfo >= 0 ? `+${deltaInfo.toFixed(2)}` : deltaInfo.toFixed(2)}
                      </span>
                    ) : (
                      '-'
                    )}
                  </div>
                  <span className="text-[10px] font-semibold opacity-70">
                    {deltaInfo !== null ? (th ? 'เทียบเดือนแรก–ล่าสุด' : 'First vs latest mo') : th ? 'ต้องมีข้อมูล 2+ เดือน' : 'Need 2+ months'}
                  </span>
                </div>
              </div>

              {/* Monthly Progression Line Chart */}
              <div className={cn('p-4 rounded-2xl border space-y-2', dark ? 'border-slate-800' : 'border-slate-200')}>
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-purple-500" />
                    {th ? 'กราฟแนวโน้มคะแนนรายเดือน (ภายในภาคเรียน)' : 'Monthly Score Progression (Within Semester)'}
                  </h4>
                </div>
                {monthlySeries.length === 0 ? (
                  <p className="text-xs font-semibold opacity-60 py-6 text-center">
                    {th ? 'ยังไม่มีข้อมูลระบุวันที่เพียงพอสำหรับสร้างกราฟรายเดือน' : 'Not enough dated records to plot a monthly trend yet.'}
                  </p>
                ) : (
                  <div className="w-full h-[210px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={monthlySeries} margin={{ top: 10, right: 16, left: -16, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={dark ? '#334155' : '#e2e8f0'} />
                        <XAxis dataKey="month" tick={{ fontSize: 10, fontWeight: 700, fill: dark ? '#cbd5e1' : '#475569' }} />
                        <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tick={{ fontSize: 10, fontWeight: 700, fill: dark ? '#cbd5e1' : '#475569' }} />
                        <Tooltip
                          contentStyle={{
                            borderRadius: 12,
                            fontSize: 11,
                            fontWeight: 700,
                            backgroundColor: dark ? '#0f172a' : '#ffffff',
                            borderColor: dark ? '#334155' : '#e2e8f0',
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: 11, fontWeight: 700 }} />
                        <Line
                          type="monotone"
                          dataKey="observation"
                          name={th ? 'สังเกตการสอน (ครู)' : 'Observation'}
                          stroke="#8b5cf6"
                          strokeWidth={2.5}
                          dot={{ r: 4, fill: '#8b5cf6' }}
                          connectNulls
                        />
                        <Line
                          type="monotone"
                          dataKey="student"
                          name={th ? 'แบบประเมินนักเรียน' : 'Students'}
                          stroke="#0d9488"
                          strokeWidth={2.5}
                          dot={{ r: 4, fill: '#0d9488' }}
                          connectNulls
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              {/* Criteria Breakdown */}
              {report.teacher.criteria.length > 0 && (
                <div className={cn('p-4 rounded-2xl border space-y-2.5', dark ? 'border-slate-800' : 'border-slate-200')}>
                  <h4 className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-indigo-500" />
                    {th ? 'คะแนนเฉลี่ยรายด้าน (สังเกตการสอน)' : 'Criteria Breakdown (Observation)'}
                  </h4>
                  <div className="space-y-2">
                    {report.teacher.criteria.map((c) => {
                      const val = c.avg ?? 0;
                      const pct = Math.min(100, Math.round((val / 5) * 100));
                      const barColor = val >= 4.5 ? 'bg-emerald-500' : val >= 3.5 ? 'bg-sky-500' : val >= 2.5 ? 'bg-amber-500' : 'bg-rose-500';
                      return (
                        <div key={c.name} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                            <span className="truncate">{c.name}</span>
                            <span className="font-black shrink-0">{c.avg !== null ? c.avg.toFixed(2) : '-'}</span>
                          </div>
                          <div className={cn('w-full h-2 rounded-full overflow-hidden', dark ? 'bg-slate-800' : 'bg-slate-200')}>
                            <div className={cn('h-full rounded-full', barColor)} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Recent Comments */}
              {report.teacher.comments.length > 0 && (
                <div className={cn('p-4 rounded-2xl border space-y-2', dark ? 'border-slate-800' : 'border-slate-200')}>
                  <h4 className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-pink-500" />
                    {th ? `ความเห็นล่าสุดจากการนิเทศ (${report.teacher.comments.length})` : `Recent Observation Notes (${report.teacher.comments.length})`}
                  </h4>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto custom-scrollbar pr-1">
                    {report.teacher.comments.slice(0, 8).map((cm, i) => (
                      <div key={i} className={cn('p-2.5 rounded-xl border text-xs', dark ? 'border-slate-800' : 'border-slate-100')}>
                        {cm.date && <span className="text-[10px] font-black text-purple-500 mr-2">{cm.date}</span>}
                        <span className="font-medium">{cm.text}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Feedback & Sign-off Tab */
            <div className="space-y-4">
              {signoff && (
                <div className={cn('p-4 rounded-2xl border space-y-1.5', dark ? 'border-emerald-700/50 bg-emerald-950/20' : 'border-emerald-200 bg-emerald-50/60')}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-black text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {th
                          ? `รับทราบผลแล้วโดย: ${signoff.signedByName}`
                          : `Acknowledged by: ${signoff.signedByName}`}
                      </span>
                    </div>
                    {updatedLabel && <span className="text-[10px] font-semibold opacity-70">{updatedLabel}</span>}
                  </div>
                  {signoff.reflection && (
                    <p className="text-xs font-medium">
                      <span className="font-black">{th ? 'สะท้อนผล: ' : 'Reflection: '}</span>
                      {signoff.reflection}
                    </p>
                  )}
                  {signoff.actionPlan && (
                    <p className="text-xs font-medium">
                      <span className="font-black">{th ? 'แผนพัฒนา: ' : 'Action plan: '}</span>
                      {signoff.actionPlan}
                    </p>
                  )}
                </div>
              )}

              <form onSubmit={handleSaveSignoff} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-black uppercase tracking-wider opacity-70">
                      {th ? 'สถานะการรับทราบ' : 'Sign-off Status'}
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {[
                        { id: 'acknowledged' as const, th: 'รับทราบผล', en: 'Acknowledged' },
                        { id: 'action_planned' as const, th: 'รับทราบ + แผนพัฒนา', en: 'With Action Plan' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={!canEditSignoff}
                          onClick={() => setStatus(opt.id)}
                          className={cn(
                            'py-2 px-2.5 rounded-xl border text-[11px] font-black cursor-pointer transition-colors disabled:opacity-50',
                            status === opt.id
                              ? 'bg-teal-600 text-white border-teal-600'
                              : dark
                                ? 'bg-slate-800 border-slate-700 text-slate-300'
                                : 'bg-white border-slate-200 text-slate-700'
                          )}
                        >
                          {th ? opt.th : opt.en}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-black uppercase tracking-wider opacity-70">
                      {th ? 'ชื่อผู้ลงนามรับทราบ *' : 'Signed By *'}
                    </label>
                    <input
                      value={signedByName}
                      onChange={(e) => setSignedByName(e.target.value)}
                      disabled={!canEditSignoff}
                      maxLength={120}
                      required
                      className={cn(
                        'w-full px-3 py-2 rounded-xl border text-xs font-bold outline-none disabled:opacity-60',
                        dark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
                      )}
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-black uppercase tracking-wider opacity-70">
                    {th ? 'ข้อสะท้อนคิดจากการประเมิน (Teacher Reflection)' : 'Teacher Reflection'}
                  </label>
                  <textarea
                    value={reflection}
                    onChange={(e) => setReflection(e.target.value)}
                    disabled={!canEditSignoff}
                    maxLength={2000}
                    rows={3}
                    placeholder={th ? 'บันทึกความคิดเห็นหรือสิ่งที่ได้เรียนรู้จากผลการนิเทศในภาคเรียนนี้...' : 'Share thoughts or takeaways from this evaluation feedback...'}
                    className={cn(
                      'w-full px-3 py-2 rounded-xl border text-xs font-bold outline-none resize-y disabled:opacity-60',
                      dark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
                    )}
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-black uppercase tracking-wider opacity-70">
                    {th ? 'แนวทางปรับปรุง/พัฒนาในคาบถัดไป (Action Plan)' : 'Next-Step Action Plan'}
                  </label>
                  <textarea
                    value={actionPlan}
                    onChange={(e) => setActionPlan(e.target.value)}
                    disabled={!canEditSignoff}
                    maxLength={1000}
                    rows={2}
                    placeholder={th ? 'เช่น เพิ่มกิจกรรมกลุ่มย่อย, ใช้สื่อภาพประกอบคำศัพท์...' : 'e.g. Add pair-speaking drills, prepare visual vocabulary slides...'}
                    className={cn(
                      'w-full px-3 py-2 rounded-xl border text-xs font-bold outline-none resize-y disabled:opacity-60',
                      dark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
                    )}
                  />
                </div>

                {!canEditSignoff && (
                  <p className="text-[11px] font-bold text-amber-500">
                    {th ? 'รายการนี้ลงนามโดยผู้ใช้งานท่านอื่นแล้ว (เฉพาะผู้ลงนามเดิมหรือแอดมินจึงจะแก้ไขได้)' : 'This record was signed by another user. Only the original signer or Admin can edit it.'}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  {isAdmin && signoff ? (
                    <button
                      type="button"
                      onClick={handleDeleteSignoff}
                      className={cn('px-3 py-2 rounded-xl border text-xs font-black flex items-center gap-1.5 cursor-pointer', dark ? 'border-rose-800 text-rose-400 hover:bg-rose-950/40' : 'border-rose-200 text-rose-600 hover:bg-rose-50')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {th ? 'ล้างการรับทราบ' : 'Reset Sign-off'}
                    </button>
                  ) : (
                    <span />
                  )}

                  {canEditSignoff && (
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-black flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {saving
                        ? th ? 'กำลังบันทึก...' : 'Saving...'
                        : signoff
                          ? th ? 'อัปเดตการรับทราบผล' : 'Update Sign-off'
                          : th ? 'ยืนยันรับทราบผล' : 'Confirm Sign-off'}
                    </button>
                  )}
                </div>

                {msg && (
                  <div
                    className={cn(
                      'p-3 rounded-xl border text-xs font-bold flex items-center gap-2',
                      msg.kind === 'ok'
                        ? dark ? 'bg-emerald-950/40 border-emerald-700/50 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : dark ? 'bg-rose-950/40 border-rose-700/50 text-rose-300' : 'bg-rose-50 border-rose-200 text-rose-700'
                    )}
                  >
                    {msg.kind === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
                    <span>{msg.text}</span>
                  </div>
                )}
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
