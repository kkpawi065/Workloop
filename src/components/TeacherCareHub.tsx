import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit3,
  FileCheck2,
  HeartHandshake,
  Lock,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  ArrowUpRight,
  MessageSquare,
  FileSpreadsheet,
  Save,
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
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { cn } from '../lib/utils';
import { isAdminEmail } from '../constants/access';
import {
  buildReports,
  cleanForeignName,
  LOW_TEACHER_N,
  nameKey,
  type TeacherReport,
} from './ReportPanel';
import MonthlyWorkLogPanel from './MonthlyWorkLogPanel';
import SectionBackupHistoryBar, { type HistoryRecord } from './SectionBackupHistoryBar';
import { appendBackupRows, formatBackupTimestamp } from '../lib/backupSheetService';

type CareSubTab = 'alerts' | 'worklog' | 'submissions' | 'compliance';
type SubmissionStatus = 'pending' | 'revision' | 'submitted' | 'approved';
type DeliverableKey = 'syllabus' | 'lessonPlan' | 'midtermExam' | 'finalExam' | 'grades' | 'teachingLog';

interface ComplianceRecord {
  id: string;
  teacherKey: string;
  teacherName: string;
  nationality: string;
  passportExpiry: string;
  visaExpiry: string;
  workPermitExpiry: string;
  teachingPermitExpiry: string;
  contractEnd: string;
  notes: string;
  updatedBy: string;
  updatedAt?: unknown;
}

interface AcademicSubmissionRecord {
  id: string;
  semesterId: string;
  teacherKey: string;
  teacherName: string;
  syllabus: SubmissionStatus;
  lessonPlan: SubmissionStatus;
  midtermExam: SubmissionStatus;
  finalExam: SubmissionStatus;
  grades: SubmissionStatus;
  teachingLog: SubmissionStatus;
  notes: string;
  updatedBy: string;
  updatedAt?: unknown;
}

interface TeacherCareHubProps {
  teacherData: { values?: any[][] } | null;
  studentData: { values?: any[][] } | null;
  scheduleData: { values?: any[][] } | null;
  normalizeDate?: (s: string) => string;
  semesterId: string;
  semesterLabelText: string;
  lang: 'th' | 'en';
  theme: 'light' | 'dark';
  user: any;
  accessToken?: string | null;
  onOpenReportCenter?: () => void;
  initialSubTab?: CareSubTab;
  initialTeacherKey?: string;
  initialMonthKey?: string;
}

const DELIVERABLES: { key: DeliverableKey; th: string; shortTh: string; en: string; shortEn: string }[] = [
  { key: 'syllabus', th: 'โครงสร้างรายวิชา', shortTh: 'โครงสร้างฯ', en: 'Course Syllabus', shortEn: 'Syllabus' },
  { key: 'lessonPlan', th: 'แผนการสอน', shortTh: 'แผนการสอน', en: 'Lesson Plans', shortEn: 'Lesson Plan' },
  { key: 'midtermExam', th: 'ข้อสอบกลางภาค', shortTh: 'กลางภาค', en: 'Midterm Exam', shortEn: 'Midterm' },
  { key: 'finalExam', th: 'ข้อสอบปลายภาค', shortTh: 'ปลายภาค', en: 'Final Exam', shortEn: 'Final Exam' },
  { key: 'grades', th: 'ส่งเกรด/คะแนน', shortTh: 'เกรด/คะแนน', en: 'Grade Sheet', shortEn: 'Grades' },
  { key: 'teachingLog', th: 'บันทึกหลังสอน', shortTh: 'หลังสอน', en: 'Teaching Log', shortEn: 'Log' },
];

const COMPLIANCE_FIELDS: {
  key: 'passportExpiry' | 'visaExpiry' | 'workPermitExpiry' | 'teachingPermitExpiry' | 'contractEnd';
  th: string;
  shortTh: string;
  en: string;
  shortEn: string;
}[] = [
  { key: 'passportExpiry', th: 'หนังสือเดินทาง (Passport)', shortTh: 'Passport', en: 'Passport Expiry', shortEn: 'Passport' },
  { key: 'visaExpiry', th: 'วีซ่า Non-B', shortTh: 'วีซ่า Non-B', en: 'Non-B Visa', shortEn: 'Non-B Visa' },
  { key: 'workPermitExpiry', th: 'ใบอนุญาตทำงาน (Work Permit)', shortTh: 'Work Permit', en: 'Work Permit', shortEn: 'Work Permit' },
  { key: 'teachingPermitExpiry', th: 'ใบอนุญาตคุรุสภา', shortTh: 'คุรุสภา', en: 'Teaching Permit', shortEn: 'Khurusapha' },
  { key: 'contractEnd', th: 'วันสิ้นสุดสัญญาจ้าง', shortTh: 'สัญญาจ้าง', en: 'Contract End', shortEn: 'Contract' },
];

const STATUS_CYCLE: SubmissionStatus[] = ['pending', 'submitted', 'approved', 'revision'];

const DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const SEMESTER_PATTERN = /^[0-9]{4}-[1-9]$/;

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

function makeComplianceDocId(teacherKey: string): string {
  return `comp_${sanitizeSlug(teacherKey)}`.slice(0, 120);
}

function makeSubmissionDocId(semesterId: string, teacherKey: string): string {
  const safeSem = SEMESTER_PATTERN.test(semesterId) ? semesterId : '2569-1';
  return `sub_${safeSem}_${sanitizeSlug(teacherKey)}`.slice(0, 120);
}

function normalizeIsoDate(v: string): string {
  const trimmed = (v || '').trim();
  return DATE_PATTERN.test(trimmed) ? trimmed : '';
}

function calcDaysUntil(isoDate: string): number | null {
  if (!DATE_PATTERN.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function formatDateShort(isoDate: string): string {
  if (!DATE_PATTERN.test(isoDate)) return '—';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

type ExpiryTone = 'empty' | 'expired' | 'urgent' | 'soon' | 'upcoming' | 'valid';

function getExpiryTone(days: number | null): ExpiryTone {
  if (days === null) return 'empty';
  if (days < 0) return 'expired';
  if (days <= 30) return 'urgent';
  if (days <= 60) return 'soon';
  if (days <= 90) return 'upcoming';
  return 'valid';
}

interface TeacherAlertItem {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  category: 'score' | 'criterion' | 'gap' | 'coverage' | 'document';
  titleTh: string;
  titleEn: string;
  detailTh: string;
  detailEn: string;
}

interface TeacherRiskCard {
  report: TeacherReport;
  alerts: TeacherAlertItem[];
  highest: 'critical' | 'warning' | 'ok';
}

export default function TeacherCareHub({
  teacherData,
  studentData,
  scheduleData,
  normalizeDate,
  semesterId,
  semesterLabelText,
  lang,
  theme,
  user,
  accessToken,
  onOpenReportCenter,
  initialSubTab,
  initialTeacherKey,
  initialMonthKey,
}: TeacherCareHubProps) {
  const th = lang === 'th';
  const dark = theme === 'dark';
  const admin = isAdminEmail(user?.email);
  const safeSemesterId = SEMESTER_PATTERN.test(semesterId) ? semesterId : '2569-1';

  const [subTab, setSubTab] = useState<CareSubTab>(initialSubTab || 'alerts');
  const [searchTerm, setSearchTerm] = useState('');
  const [alertFilter, setAlertFilter] = useState<'all' | 'critical' | 'warning' | 'ok'>('all');
  const [complianceFilter, setComplianceFilter] = useState<'all' | 'expired' | 'urgent' | 'soon' | 'upcoming'>('all');

  const [complianceDocs, setComplianceDocs] = useState<Record<string, ComplianceRecord>>({});
  const [submissionDocs, setSubmissionDocs] = useState<Record<string, AcademicSubmissionRecord>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Clear unsaved note drafts when switching semesters so notes don't leak across terms
  useEffect(() => {
    setNoteDrafts({});
  }, [safeSemesterId]);

  // Compliance editor modal
  const [editingComp, setEditingComp] = useState<{
    isNew?: boolean;
    teacherKey: string;
    teacherName: string;
    nationality: string;
    passportExpiry: string;
    visaExpiry: string;
    workPermitExpiry: string;
    teachingPermitExpiry: string;
    contractEnd: string;
    notes: string;
  } | null>(null);

  // Submission full editor modal
  const [editingSub, setEditingSub] = useState<{
    teacherKey: string;
    teacherName: string;
    syllabus: SubmissionStatus;
    lessonPlan: SubmissionStatus;
    midtermExam: SubmissionStatus;
    finalExam: SubmissionStatus;
    grades: SubmissionStatus;
    teachingLog: SubmissionStatus;
    notes: string;
  } | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2600);
  };

  // Build unified foreign teacher list & scores from ReportPanel engine
  const reports = useMemo(
    () =>
      buildReports({
        teacherValues: teacherData?.values || [],
        studentValues: studentData?.values || [],
        scheduleValues: scheduleData?.values || [],
        normalizeDate,
      }),
    [teacherData?.values, studentData?.values, scheduleData?.values, normalizeDate]
  );

  // Live Firestore: academic_submissions for current semester (school users can read)
  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, 'academic_submissions'),
      where('semesterId', '==', safeSemesterId),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const next: Record<string, AcademicSubmissionRecord> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as Omit<AcademicSubmissionRecord, 'id'>;
          if (data?.teacherKey) {
            next[data.teacherKey] = { id: d.id, ...data };
          }
        });
        setSubmissionDocs(next);
      },
      (err) => {
        console.error('academic_submissions listener error:', err);
        try {
          handleFirestoreError(err, OperationType.LIST, 'academic_submissions');
        } catch {
          // handled gracefully in UI
        }
      }
    );
    return () => unsub();
  }, [user, safeSemesterId]);

  // Live Firestore: teacher_compliance (STRICTLY admin only)
  useEffect(() => {
    if (!user || !admin) {
      setComplianceDocs({});
      return;
    }
    const q = query(collection(db, 'teacher_compliance'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const next: Record<string, ComplianceRecord> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as Omit<ComplianceRecord, 'id'>;
          if (data?.teacherKey) {
            next[data.teacherKey] = { id: d.id, ...data };
          }
        });
        setComplianceDocs(next);
      },
      (err) => {
        console.error('teacher_compliance listener error:', err);
        try {
          handleFirestoreError(err, OperationType.LIST, 'teacher_compliance');
        } catch {
          // handled gracefully in UI
        }
      }
    );
    return () => unsub();
  }, [user, admin]);

  // Merge teachers from sheets + any manually added compliance entries
  const complianceRows = useMemo(() => {
    const map = new Map<string, { teacherKey: string; teacherName: string; record?: ComplianceRecord }>();
    reports.forEach((r) => {
      map.set(r.key, {
        teacherKey: r.key,
        teacherName: r.name,
        record: complianceDocs[r.key],
      });
    });
    (Object.values(complianceDocs) as ComplianceRecord[]).forEach((rec) => {
      if (!map.has(rec.teacherKey)) {
        map.set(rec.teacherKey, {
          teacherKey: rec.teacherKey,
          teacherName: rec.teacherName,
          record: rec,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.teacherName.localeCompare(b.teacherName));
  }, [reports, complianceDocs]);

  // Compliance expiry stats (admin only)
  const complianceStats = useMemo(() => {
    let expired = 0;
    let urgent = 0;
    let soon = 0;
    let upcoming = 0;
    let valid = 0;
    complianceRows.forEach(({ record }) => {
      if (!record) return;
      COMPLIANCE_FIELDS.forEach((f) => {
        const days = calcDaysUntil(record[f.key]);
        const tone = getExpiryTone(days);
        if (tone === 'expired') expired++;
        else if (tone === 'urgent') urgent++;
        else if (tone === 'soon') soon++;
        else if (tone === 'upcoming') upcoming++;
        else if (tone === 'valid') valid++;
      });
    });
    return { expired, urgent, soon, upcoming, valid, attention: expired + urgent + soon };
  }, [complianceRows]);

  // Early Warning engine
  const riskCards: TeacherRiskCard[] = useMemo(() => {
    return reports
      .map((report) => {
        const alerts: TeacherAlertItem[] = [];
        const tAvg = report.teacher.overall;
        const sAvg = report.student.overall;

        // 1. Overall observation score below threshold
        if (tAvg !== null && tAvg < 3.5) {
          const isCrit = tAvg < 3.0;
          alerts.push({
            id: 'low-obs',
            severity: isCrit ? 'critical' : 'warning',
            category: 'score',
            titleTh: isCrit ? 'คะแนนนิเทศต่ำกว่า 3.00' : 'คะแนนนิเทศต่ำกว่าเกณฑ์ (3.50)',
            titleEn: isCrit ? 'Observation score below 3.00' : 'Observation score below 3.50',
            detailTh: `เฉลี่ย ${tAvg.toFixed(2)}/5 จาก ${report.teacher.n} ครั้ง ควรเข้าพูดคุยและวางแผนพัฒนา`,
            detailEn: `Avg ${tAvg.toFixed(2)}/5 across ${report.teacher.n} observations — coaching recommended`,
          });
        }

        // 2. Overall student feedback below threshold
        if (sAvg !== null && sAvg < 3.5) {
          const isCrit = sAvg < 3.0;
          alerts.push({
            id: 'low-stu',
            severity: isCrit ? 'critical' : 'warning',
            category: 'score',
            titleTh: isCrit ? 'ผลประเมินจากผู้เรียนต่ำกว่า 3.00' : 'ผลประเมินผู้เรียนต่ำกว่าเกณฑ์ (3.50)',
            titleEn: isCrit ? 'Student feedback below 3.00' : 'Student feedback below 3.50',
            detailTh: `เฉลี่ย ${sAvg.toFixed(2)}/5 จาก ${report.student.n} คน ควรตรวจสอบข้อเสนอแนะผู้เรียน`,
            detailEn: `Avg ${sAvg.toFixed(2)}/5 from ${report.student.n} responses — review student comments`,
          });
        }

        // 3. Weak individual criteria (< 3.50)
        const weakCriteria = [
          ...report.teacher.criteria
            .filter((c) => c.avg !== null && c.avg < 3.5)
            .map((c) => ({ src: th ? 'นิเทศ' : 'Obs', name: c.name, avg: c.avg! })),
          ...report.student.criteria
            .filter((c) => c.avg !== null && c.avg < 3.5)
            .map((c) => ({ src: th ? 'ผู้เรียน' : 'Student', name: c.name, avg: c.avg! })),
        ].sort((a, b) => a.avg - b.avg);

        if (weakCriteria.length > 0) {
          const topList = weakCriteria
            .slice(0, 2)
            .map((w) => `${w.name} (${w.avg.toFixed(2)})`)
            .join(' · ');
          const extra = weakCriteria.length > 2 ? (th ? ` และอีก ${weakCriteria.length - 2} เกณฑ์` : ` +${weakCriteria.length - 2} more`) : '';
          alerts.push({
            id: 'weak-crit',
            severity: weakCriteria[0].avg < 3.0 ? 'critical' : 'warning',
            category: 'criterion',
            titleTh: `พบเกณฑ์ย่อยต่ำกว่า 3.50 (${weakCriteria.length} ข้อ)`,
            titleEn: `${weakCriteria.length} criterion score(s) below 3.50`,
            detailTh: topList + extra,
            detailEn: topList + extra,
          });
        }

        // 4. Observation vs Student perception gap (>= 0.70)
        if (tAvg !== null && sAvg !== null && Math.abs(tAvg - sAvg) >= 0.7) {
          const diff = Math.abs(tAvg - sAvg);
          const higher = tAvg > sAvg ? (th ? 'ครูนิเทศสูงกว่าผู้เรียน' : 'Observation higher than students') : (th ? 'ผู้เรียนสูงกว่าครูนิเทศ' : 'Students higher than observation');
          alerts.push({
            id: 'score-gap',
            severity: diff >= 1.0 ? 'warning' : 'info',
            category: 'gap',
            titleTh: `คะแนนนิเทศกับผู้เรียนต่างกัน ${diff.toFixed(2)}`,
            titleEn: `Observation vs. student gap (${diff.toFixed(2)} pts)`,
            detailTh: `นิเทศ ${tAvg.toFixed(2)} vs ผู้เรียน ${sAvg.toFixed(2)} (${higher})`,
            detailEn: `Obs ${tAvg.toFixed(2)} vs Students ${sAvg.toFixed(2)} (${higher})`,
          });
        }

        // 5. Low observation count this semester
        if (report.teacher.n === 0) {
          alerts.push({
            id: 'no-obs',
            severity: 'warning',
            category: 'coverage',
            titleTh: 'ยังไม่มีบันทึกการนิเทศในเทอมนี้',
            titleEn: 'No classroom observations recorded yet',
            detailTh: 'ควรจัดตารางเข้านิเทศครั้งแรกเพื่อติดตามการสอน',
            detailEn: 'Schedule an initial classroom visit this semester',
          });
        } else if (report.teacher.n < LOW_TEACHER_N) {
          alerts.push({
            id: 'low-cov',
            severity: 'info',
            category: 'coverage',
            titleTh: `นิเทศแล้ว ${report.teacher.n} ครั้ง (ต่ำกว่าเกณฑ์ขั้นต่ำ ${LOW_TEACHER_N} ครั้ง)`,
            titleEn: `Only ${report.teacher.n} observation(s) (target ${LOW_TEACHER_N}+)`,
            detailTh: 'เพิ่มการนิเทศอีกเล็กน้อยเพื่อให้ค่าเฉลี่ยแม่นยำขึ้น',
            detailEn: 'Add follow-up observations for reliable averages',
          });
        }

        // 6. Admin-only: expiring Visa / Work Permit / Contract within <= 60 days
        if (admin) {
          const rec = complianceDocs[report.key];
          if (rec) {
            const expiringItems: { labelTh: string; labelEn: string; days: number }[] = [];
            COMPLIANCE_FIELDS.forEach((f) => {
              const days = calcDaysUntil(rec[f.key]);
              if (days !== null && days <= 60) {
                expiringItems.push({ labelTh: f.shortTh, labelEn: f.shortEn, days });
              }
            });
            if (expiringItems.length > 0) {
              expiringItems.sort((a, b) => a.days - b.days);
              const worst = expiringItems[0].days;
              alerts.push({
                id: 'doc-exp',
                severity: worst <= 30 ? 'critical' : 'warning',
                category: 'document',
                titleTh: worst < 0 ? 'มีเอกสารหมดอายุแล้ว' : `เอกสารใกล้หมดอายุ (${expiringItems.length} รายการ)`,
                titleEn: worst < 0 ? 'Expired teacher document(s)' : `${expiringItems.length} document(s) expiring soon`,
                detailTh: expiringItems
                  .map((it) => `${it.labelTh}: ${it.days < 0 ? `หมดอายุ ${Math.abs(it.days)} วัน` : `อีก ${it.days} วัน`}`)
                  .join(' · '),
                detailEn: expiringItems
                  .map((it) => `${it.labelEn}: ${it.days < 0 ? `${Math.abs(it.days)}d overdue` : `${it.days}d left`}`)
                  .join(' · '),
              });
            }
          }
        }

        const hasCrit = alerts.some((a) => a.severity === 'critical');
        const hasWarn = alerts.some((a) => a.severity === 'warning');
        const highest: 'critical' | 'warning' | 'ok' = hasCrit ? 'critical' : hasWarn ? 'warning' : 'ok';

        return { report, alerts, highest };
      })
      .sort((a, b) => {
        const rank = { critical: 0, warning: 1, ok: 2 };
        if (rank[a.highest] !== rank[b.highest]) return rank[a.highest] - rank[b.highest];
        return b.alerts.length - a.alerts.length || a.report.name.localeCompare(b.report.name);
      });
  }, [reports, admin, complianceDocs, th]);

  const alertCounts = useMemo(() => {
    let critical = 0;
    let warning = 0;
    let ok = 0;
    riskCards.forEach((c) => {
      if (c.highest === 'critical') critical++;
      else if (c.highest === 'warning') warning++;
      else ok++;
    });
    return { critical, warning, ok, total: riskCards.length };
  }, [riskCards]);

  // Academic submission stats
  const submissionStats = useMemo(() => {
    const totalSlots = reports.length * DELIVERABLES.length;
    let doneSlots = 0;
    let revisionSlots = 0;
    let pendingSlots = 0;
    let completedTeachers = 0;

    reports.forEach((r) => {
      const rec = submissionDocs[r.key];
      let teacherDone = 0;
      DELIVERABLES.forEach((d) => {
        const st: SubmissionStatus = rec ? rec[d.key] : 'pending';
        if (st === 'submitted' || st === 'approved') {
          doneSlots++;
          teacherDone++;
        } else if (st === 'revision') {
          revisionSlots++;
        } else {
          pendingSlots++;
        }
      });
      if (teacherDone === DELIVERABLES.length && DELIVERABLES.length > 0) completedTeachers++;
    });

    const pct = totalSlots > 0 ? Math.round((doneSlots / totalSlots) * 100) : 0;
    return { totalSlots, doneSlots, revisionSlots, pendingSlots, completedTeachers, pct };
  }, [reports, submissionDocs]);

  // Actions: Cycle single academic deliverable status (admin only)
  const handleCycleSubmission = async (report: TeacherReport, field: DeliverableKey) => {
    if (!admin || !user?.uid) return;
    const existing = submissionDocs[report.key];
    const currentStatus: SubmissionStatus = existing ? existing[field] : 'pending';
    const nextStatus = STATUS_CYCLE[(STATUS_CYCLE.indexOf(currentStatus) + 1) % STATUS_CYCLE.length];
    const docId = makeSubmissionDocId(safeSemesterId, report.key);
    const keyToken = `${report.key}:${field}`;
    setSavingKey(keyToken);
    try {
      const payload = {
        semesterId: safeSemesterId,
        teacherKey: report.key.slice(0, 120),
        teacherName: report.name.slice(0, 120),
        syllabus: existing?.syllabus || 'pending',
        lessonPlan: existing?.lessonPlan || 'pending',
        midtermExam: existing?.midtermExam || 'pending',
        finalExam: existing?.finalExam || 'pending',
        grades: existing?.grades || 'pending',
        teachingLog: existing?.teachingLog || 'pending',
        [field]: nextStatus,
        notes: (existing?.notes || '').slice(0, 500),
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'academic_submissions', docId), payload);
      if (accessToken) {
        void appendBackupRows(accessToken, 'academic_submissions', [
          [
            formatBackupTimestamp(),
            payload.semesterId,
            payload.teacherName,
            String(payload.syllabus),
            String(payload.lessonPlan),
            String(payload.midtermExam),
            String(payload.finalExam),
            String(payload.grades),
            String(payload.teachingLog),
            payload.notes,
          ],
        ]);
      }
    } catch (err) {
      console.error('Failed to update academic submission:', err);
      try {
        handleFirestoreError(err, OperationType.WRITE, `academic_submissions/${docId}`);
      } catch {
        // surfaced cleanly
      }
      showToast(th ? 'บันทึกสถานะไม่สำเร็จ' : 'Could not save status');
    } finally {
      setSavingKey(null);
    }
  };

  const handleSaveSubmissionModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admin || !user?.uid || !editingSub) return;
    const docId = makeSubmissionDocId(safeSemesterId, editingSub.teacherKey);
    setSavingKey('modal-sub');
    try {
      const payload = {
        semesterId: safeSemesterId,
        teacherKey: editingSub.teacherKey.slice(0, 120),
        teacherName: editingSub.teacherName.slice(0, 120),
        syllabus: editingSub.syllabus,
        lessonPlan: editingSub.lessonPlan,
        midtermExam: editingSub.midtermExam,
        finalExam: editingSub.finalExam,
        grades: editingSub.grades,
        teachingLog: editingSub.teachingLog,
        notes: editingSub.notes.trim().slice(0, 500),
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'academic_submissions', docId), payload);
      if (accessToken) {
        void appendBackupRows(accessToken, 'academic_submissions', [
          [
            formatBackupTimestamp(),
            payload.semesterId,
            payload.teacherName,
            payload.syllabus,
            payload.lessonPlan,
            payload.midtermExam,
            payload.finalExam,
            payload.grades,
            payload.teachingLog,
            payload.notes,
          ],
        ]);
      }
      setEditingSub(null);
      showToast(th ? 'บันทึกเช็กลิสต์เอกสารแล้ว' : 'Submission checklist saved');
    } catch (err) {
      console.error('Failed saving academic submission modal:', err);
      try {
        handleFirestoreError(err, OperationType.WRITE, `academic_submissions/${docId}`);
      } catch {
        // handled
      }
      showToast(th ? 'บันทึกไม่สำเร็จ กรุณาลองใหม่' : 'Save failed, please retry');
    } finally {
      setSavingKey(null);
    }
  };

  // Actions: Save inline note directly inside a Teacher Card (admin only)
  const handleSaveSubmissionNote = async (report: TeacherReport, nextNote: string) => {
    if (!admin || !user?.uid) return;
    const existing = submissionDocs[report.key];
    const docId = makeSubmissionDocId(safeSemesterId, report.key);
    const trimmed = nextNote.trim().slice(0, 500);
    setSavingKey(`note:${report.key}`);
    try {
      const payload = {
        semesterId: safeSemesterId,
        teacherKey: report.key.slice(0, 120),
        teacherName: report.name.slice(0, 120),
        syllabus: existing?.syllabus || 'pending',
        lessonPlan: existing?.lessonPlan || 'pending',
        midtermExam: existing?.midtermExam || 'pending',
        finalExam: existing?.finalExam || 'pending',
        grades: existing?.grades || 'pending',
        teachingLog: existing?.teachingLog || 'pending',
        notes: trimmed,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'academic_submissions', docId), payload);
      if (accessToken) {
        void appendBackupRows(accessToken, 'academic_submissions', [
          [
            formatBackupTimestamp(),
            payload.semesterId,
            payload.teacherName,
            payload.syllabus,
            payload.lessonPlan,
            payload.midtermExam,
            payload.finalExam,
            payload.grades,
            payload.teachingLog,
            payload.notes,
          ],
        ]);
      }
      setNoteDrafts((prev) => {
        const copy = { ...prev };
        delete copy[report.key];
        return copy;
      });
      showToast(th ? 'บันทึกโน้ตแล้ว' : 'Note saved');
    } catch (err) {
      console.error('Failed saving submission note:', err);
      try {
        handleFirestoreError(err, OperationType.WRITE, `academic_submissions/${docId}`);
      } catch {
        // surfaced cleanly
      }
      showToast(th ? 'บันทึกโน้ตไม่สำเร็จ' : 'Could not save note');
    } finally {
      setSavingKey(null);
    }
  };

  // Actions: Save / Delete teacher compliance record (admin only)
  const handleSaveCompliance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admin || !user?.uid || !editingComp) return;
    const cleanedName = cleanForeignName(editingComp.teacherName).trim();
    if (!cleanedName) {
      showToast(th ? 'กรุณาระบุชื่อครูต่างชาติ' : 'Please enter the teacher name');
      return;
    }
    const tKey = editingComp.isNew ? (nameKey(cleanedName) || sanitizeSlug(cleanedName)) : editingComp.teacherKey;
    const docId = makeComplianceDocId(tKey);
    setSavingKey('modal-comp');
    try {
      const payload = {
        teacherKey: tKey.slice(0, 120),
        teacherName: cleanedName.slice(0, 120),
        nationality: editingComp.nationality.trim().slice(0, 60),
        passportExpiry: normalizeIsoDate(editingComp.passportExpiry),
        visaExpiry: normalizeIsoDate(editingComp.visaExpiry),
        workPermitExpiry: normalizeIsoDate(editingComp.workPermitExpiry),
        teachingPermitExpiry: normalizeIsoDate(editingComp.teachingPermitExpiry),
        contractEnd: normalizeIsoDate(editingComp.contractEnd),
        notes: editingComp.notes.trim().slice(0, 500),
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'teacher_compliance', docId), payload);
      if (accessToken) {
        void appendBackupRows(accessToken, 'teacher_compliance', [
          [
            formatBackupTimestamp(),
            payload.teacherName,
            payload.nationality,
            payload.passportExpiry,
            payload.visaExpiry,
            payload.workPermitExpiry,
            payload.teachingPermitExpiry,
            payload.contractEnd,
            payload.notes,
          ],
        ]);
      }
      setEditingComp(null);
      showToast(th ? 'บันทึกวันหมดอายุเอกสารเรียบร้อยแล้ว' : 'Document dates saved');
    } catch (err) {
      console.error('Failed saving compliance:', err);
      try {
        handleFirestoreError(err, OperationType.WRITE, `teacher_compliance/${docId}`);
      } catch {
        // handled
      }
      showToast(th ? 'บันทึกไม่สำเร็จ กรุณาลองใหม่' : 'Could not save record');
    } finally {
      setSavingKey(null);
    }
  };

  const handleDeleteCompliance = async (teacherKey: string) => {
    if (!admin) return;
    const rec = complianceDocs[teacherKey];
    if (!rec) return;
    setSavingKey(`del-${teacherKey}`);
    try {
      await deleteDoc(doc(db, 'teacher_compliance', rec.id));
      setEditingComp(null);
      showToast(th ? 'ลบข้อมูลเอกสารแล้ว' : 'Compliance record removed');
    } catch (err) {
      console.error('Delete compliance failed:', err);
      showToast(th ? 'ลบข้อมูลไม่สำเร็จ' : 'Could not delete record');
    } finally {
      setSavingKey(null);
    }
  };

  const formatSubStatusLabel = (s: SubmissionStatus) => {
    if (s === 'approved') return th ? 'ตรวจผ่าน' : 'Approved';
    if (s === 'submitted') return th ? 'ส่งแล้ว' : 'Submitted';
    if (s === 'revision') return th ? 'รอแก้ไข' : 'Revision';
    return th ? 'ยังไม่ส่ง' : 'Pending';
  };

  const mapSubmissionToHistory = (rec: AcademicSubmissionRecord): HistoryRecord => {
    const doneCount = DELIVERABLES.filter(
      (d) => rec[d.key] === 'submitted' || rec[d.key] === 'approved'
    ).length;
    const hasRevision = DELIVERABLES.some((d) => rec[d.key] === 'revision');
    const overallStatus =
      doneCount === DELIVERABLES.length ? 'complete' : hasRevision ? 'revision' : doneCount > 0 ? 'in_progress' : 'pending';
    const overallLabel =
      overallStatus === 'complete'
        ? th
          ? 'ครบทุกข้อ'
          : 'Complete'
        : overallStatus === 'revision'
        ? th
          ? 'รอแก้ไข'
          : 'Revision'
        : overallStatus === 'in_progress'
        ? th
          ? `ส่งแล้ว ${doneCount}/${DELIVERABLES.length}`
          : `${doneCount}/${DELIVERABLES.length} done`
        : th
        ? 'ยังไม่ส่ง'
        : 'Pending';
    let dateStr = '';
    const upd: any = rec.updatedAt;
    if (upd && typeof upd.toDate === 'function') {
      const dt = upd.toDate() as Date;
      dateStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    } else {
      dateStr = new Date().toISOString().slice(0, 10);
    }
    return {
      id: rec.id,
      date: dateStr,
      semester: rec.semesterId,
      person: rec.teacherName,
      status: overallStatus,
      statusLabel: overallLabel,
      title: `${rec.teacherName} (${doneCount}/${DELIVERABLES.length})`,
      detail: rec.notes || '',
      columns: DELIVERABLES.map((d) => ({
        label: th ? d.shortTh : d.shortEn,
        value: formatSubStatusLabel(rec[d.key] || 'pending'),
      })),
      backupRowWithoutTimestamp: [
        rec.semesterId || '',
        rec.teacherName || '',
        rec.syllabus || 'pending',
        rec.lessonPlan || 'pending',
        rec.midtermExam || 'pending',
        rec.finalExam || 'pending',
        rec.grades || 'pending',
        rec.teachingLog || 'pending',
        rec.notes || '',
      ],
    };
  };

  const submissionHistoryRecords = useMemo(
    () => (Object.values(submissionDocs) as AcademicSubmissionRecord[]).map(mapSubmissionToHistory),
    [submissionDocs, th]
  );

  const loadAllSubmissionHistory = async (): Promise<HistoryRecord[]> => {
    try {
      const snap = await getDocs(
        query(collection(db, 'academic_submissions'), where('semesterId', '>=', '2500-1'), limit(300))
      );
      return snap.docs.map((d) =>
        mapSubmissionToHistory({ id: d.id, ...(d.data() as Omit<AcademicSubmissionRecord, 'id'>) })
      );
    } catch (err) {
      console.error('Failed loading full academic submission history:', err);
      return submissionHistoryRecords;
    }
  };

  const complianceHistoryRecords = useMemo<HistoryRecord[]>(() => {
    return (Object.values(complianceDocs) as ComplianceRecord[]).map((rec) => {
      const dates = COMPLIANCE_FIELDS.map((f) => rec[f.key]).filter(Boolean);
      const nearestDate = dates.sort()[0] || '';
      const tones = COMPLIANCE_FIELDS.map((f) => getExpiryTone(calcDaysUntil(rec[f.key])));
      const status = tones.includes('expired')
        ? 'expired'
        : tones.includes('urgent')
        ? 'urgent'
        : tones.includes('soon')
        ? 'soon'
        : 'valid';
      const statusLabel =
        status === 'expired'
          ? th
            ? 'หมดอายุแล้ว'
            : 'Expired'
          : status === 'urgent'
          ? th
            ? 'เร่งด่วน (≤30 วัน)'
            : 'Urgent (≤30d)'
          : status === 'soon'
          ? th
            ? 'ใกล้หมดอายุ'
            : 'Soon'
          : th
          ? 'ปกติ'
          : 'Valid';
      return {
        id: rec.id,
        date: nearestDate || new Date().toISOString().slice(0, 10),
        person: rec.teacherName,
        status,
        statusLabel,
        title: `${rec.teacherName}${rec.nationality ? ` (${rec.nationality})` : ''}`,
        detail: rec.notes || '',
        columns: [
          { label: 'Passport', value: rec.passportExpiry || '—' },
          { label: 'Non-B Visa', value: rec.visaExpiry || '—' },
          { label: 'Work Permit', value: rec.workPermitExpiry || '—' },
          { label: th ? 'คุรุสภา' : 'Teaching Permit', value: rec.teachingPermitExpiry || '—' },
          { label: th ? 'สัญญาจ้าง' : 'Contract End', value: rec.contractEnd || '—' },
        ],
        backupRowWithoutTimestamp: [
          rec.teacherName || '',
          rec.nationality || '',
          rec.passportExpiry || '',
          rec.visaExpiry || '',
          rec.workPermitExpiry || '',
          rec.teachingPermitExpiry || '',
          rec.contractEnd || '',
          rec.notes || '',
        ],
      };
    });
  }, [complianceDocs, th]);

  // Filtered lists
  const queryLower = searchTerm.trim().toLowerCase();

  const filteredRiskCards = useMemo(() => {
    return riskCards.filter((c) => {
      if (alertFilter !== 'all' && c.highest !== alertFilter) return false;
      if (queryLower && !c.report.name.toLowerCase().includes(queryLower)) return false;
      return true;
    });
  }, [riskCards, alertFilter, queryLower]);

  const filteredSubmissionReports = useMemo(() => {
    if (!queryLower) return reports;
    return reports.filter((r) => r.name.toLowerCase().includes(queryLower));
  }, [reports, queryLower]);

  const filteredComplianceRows = useMemo(() => {
    return complianceRows.filter(({ teacherName, record }) => {
      if (queryLower && !teacherName.toLowerCase().includes(queryLower)) return false;
      if (complianceFilter === 'all') return true;
      if (!record) return false;
      return COMPLIANCE_FIELDS.some((f) => {
        const tone = getExpiryTone(calcDaysUntil(record[f.key]));
        if (complianceFilter === 'expired') return tone === 'expired';
        if (complianceFilter === 'urgent') return tone === 'expired' || tone === 'urgent';
        if (complianceFilter === 'soon') return tone === 'expired' || tone === 'urgent' || tone === 'soon';
        if (complianceFilter === 'upcoming') return tone !== 'empty' && tone !== 'valid';
        return true;
      });
    });
  }, [complianceRows, queryLower, complianceFilter]);

  const cardCls = dark
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white border-slate-100 text-slate-900 shadow-sm shadow-slate-200/20';
  const subCls = dark ? 'text-slate-400' : 'text-slate-500';

  const statusBadge = (status: SubmissionStatus) => {
    if (status === 'approved') {
      return {
        label: th ? 'ตรวจผ่าน' : 'Approved',
        cls: dark
          ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300'
          : 'bg-emerald-50 border-emerald-200 text-emerald-700',
      };
    }
    if (status === 'submitted') {
      return {
        label: th ? 'ส่งแล้ว' : 'Submitted',
        cls: dark
          ? 'bg-sky-950/60 border-sky-700/60 text-sky-300'
          : 'bg-sky-50 border-sky-200 text-sky-700',
      };
    }
    if (status === 'revision') {
      return {
        label: th ? 'รอแก้ไข' : 'Revision',
        cls: dark
          ? 'bg-amber-950/60 border-amber-700/60 text-amber-300'
          : 'bg-amber-50 border-amber-200 text-amber-700',
      };
    }
    return {
      label: th ? 'ยังไม่ส่ง' : 'Pending',
      cls: dark
        ? 'bg-slate-800/80 border-slate-700 text-slate-400'
        : 'bg-slate-50 border-slate-200 text-slate-500',
    };
  };

  const renderExpiryChip = (isoDate: string) => {
    const days = calcDaysUntil(isoDate);
    const tone = getExpiryTone(days);
    if (tone === 'empty' || days === null) {
      return <span className={cn('text-[11px] font-semibold', dark ? 'text-slate-600' : 'text-slate-300')}>—</span>;
    }
    const toneCls =
      tone === 'expired'
        ? dark
          ? 'bg-rose-950/70 border-rose-700/70 text-rose-300'
          : 'bg-rose-50 border-rose-200 text-rose-700'
        : tone === 'urgent'
        ? dark
          ? 'bg-orange-950/70 border-orange-700/70 text-orange-300'
          : 'bg-orange-50 border-orange-200 text-orange-700'
        : tone === 'soon'
        ? dark
          ? 'bg-amber-950/60 border-amber-700/60 text-amber-300'
          : 'bg-amber-50 border-amber-200 text-amber-700'
        : tone === 'upcoming'
        ? dark
          ? 'bg-sky-950/60 border-sky-700/60 text-sky-300'
          : 'bg-sky-50 border-sky-200 text-sky-700'
        : dark
        ? 'bg-emerald-950/50 border-emerald-800/60 text-emerald-300'
        : 'bg-emerald-50 border-emerald-200 text-emerald-700';

    const countdownLabel =
      days < 0
        ? th
          ? `เลย ${Math.abs(days)} วัน`
          : `${Math.abs(days)}d over`
        : days === 0
        ? th
          ? 'วันนี้'
          : 'Today'
        : th
        ? `${days} วัน`
        : `${days}d left`;

    return (
      <div className="inline-flex flex-col items-center gap-0.5">
        <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-black border whitespace-nowrap', toneCls)}>
          {countdownLabel}
        </span>
        <span className={cn('text-[10px] font-semibold tabular-nums', subCls)}>{formatDateShort(isoDate)}</span>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-3.5 sm:gap-4 pb-10">
      {/* Header & Navigation Card */}
      <div className={cn('rounded-2xl sm:rounded-[2rem] border p-3.5 sm:p-5', cardCls)}>
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={cn(
                'w-10 h-10 rounded-xl sm:rounded-2xl flex items-center justify-center shrink-0',
                dark ? 'bg-rose-500/15 text-rose-300' : 'bg-rose-50 text-rose-500'
              )}
            >
              <HeartHandshake className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-black leading-tight">
                  {th ? 'ดูแลครูต่างชาติ' : 'Teacher Care'}
                </h2>
                <span
                  className={cn(
                    'text-[10px] font-black px-2 py-0.5 rounded-md border whitespace-nowrap shrink-0',
                    dark
                      ? 'bg-purple-950/50 border-purple-800/60 text-purple-200'
                      : 'bg-purple-50 border-purple-200 text-purple-700'
                  )}
                >
                  {semesterLabelText}
                </span>
              </div>
              <p className={cn('text-[11px] sm:text-xs font-semibold mt-0.5 truncate', subCls)}>
                {th
                  ? 'แจ้งเตือน · บันทึกงาน · เอกสาร · วีซ่า'
                  : 'Alerts, work logs, checklists & permits'}
              </p>
            </div>
          </div>

          {/* Search box */}
          <div className="relative w-full md:w-56 lg:w-64 shrink-0">
            <Search className={cn('w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2', subCls)} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={th ? 'ค้นหาชื่อครู...' : 'Search teacher...'}
              className={cn(
                'w-full h-9 pl-8 pr-8 rounded-xl border text-xs font-bold outline-none transition-colors',
                dark
                  ? 'bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:border-purple-500'
                  : 'bg-purple-50/40 border-purple-100 text-slate-800 placeholder:text-slate-400 focus:border-purple-300 focus:bg-white'
              )}
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className={cn('absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer', subCls)}
                aria-label="Clear"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* 4 Sub-tabs (2x2 on mobile, single row on iPad+) */}
        <div
          className={cn(
            'mt-3 p-1 sm:p-1.5 rounded-xl sm:rounded-2xl grid grid-cols-2 md:grid-cols-4 gap-1 sm:gap-1.5',
            dark ? 'bg-slate-950/80 border border-slate-800' : 'bg-purple-50/70 border border-purple-100'
          )}
        >
          <button
            type="button"
            onClick={() => setSubTab('alerts')}
            className={cn(
              'flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg sm:rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap',
              subTab === 'alerts'
                ? dark
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'bg-white text-rose-700 shadow-sm border border-rose-200'
                : dark
                ? 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                : 'text-slate-600 hover:text-rose-700 hover:bg-white/60'
            )}
          >
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>{th ? 'แจ้งเตือน' : 'Alerts'}</span>
            {alertCounts.critical + alertCounts.warning > 0 && (
              <span
                className={cn(
                  'px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums',
                  subTab === 'alerts' && dark
                    ? 'bg-white/20 text-white'
                    : alertCounts.critical > 0
                    ? 'bg-rose-500 text-white'
                    : 'bg-amber-500 text-white'
                )}
              >
                {alertCounts.critical + alertCounts.warning}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSubTab('worklog')}
            className={cn(
              'flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg sm:rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap',
              subTab === 'worklog'
                ? dark
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white text-indigo-700 shadow-sm border border-indigo-200'
                : dark
                ? 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                : 'text-slate-600 hover:text-indigo-700 hover:bg-white/60'
            )}
          >
            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
            <span>{th ? 'บันทึกงาน' : 'Work Log'}</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('submissions')}
            className={cn(
              'flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg sm:rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap',
              subTab === 'submissions'
                ? dark
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'bg-white text-teal-700 shadow-sm border border-teal-200'
                : dark
                ? 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                : 'text-slate-600 hover:text-teal-700 hover:bg-white/60'
            )}
          >
            <ClipboardList className="w-3.5 h-3.5 shrink-0" />
            <span>{th ? 'ส่งเอกสาร' : 'Checklist'}</span>
            <span
              className={cn(
                'px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums',
                subTab === 'submissions' && dark
                  ? 'bg-white/20 text-white'
                  : dark
                  ? 'bg-teal-950 text-teal-300'
                  : 'bg-teal-50 text-teal-700'
              )}
            >
              {submissionStats.pct}%
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('compliance')}
            className={cn(
              'flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg sm:rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap',
              subTab === 'compliance'
                ? dark
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'bg-white text-purple-700 shadow-sm border border-purple-200'
                : dark
                ? 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                : 'text-slate-600 hover:text-purple-700 hover:bg-white/60'
            )}
          >
            {admin ? <CalendarClock className="w-3.5 h-3.5 shrink-0" /> : <Lock className="w-3.5 h-3.5 shrink-0" />}
            <span>{th ? 'วีซ่า/สัญญา' : 'Permits'}</span>
            {admin && complianceStats.attention > 0 && (
              <span
                className={cn(
                  'px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums',
                  subTab === 'compliance' && dark
                    ? 'bg-white/20 text-white'
                    : complianceStats.expired + complianceStats.urgent > 0
                    ? 'bg-rose-500 text-white'
                    : 'bg-amber-500 text-white'
                )}
              >
                {complianceStats.attention}
              </span>
            )}
          </button>
        </div>

        {toastMsg && (
          <div
            className={cn(
              'mt-3 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 border',
              dark
                ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-200'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            )}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}
      </div>

      {/* ===================== SUB-TAB 1: EARLY WARNING ALERTS ===================== */}
      {subTab === 'worklog' && (
        <MonthlyWorkLogPanel
          reports={reports}
          scheduleData={scheduleData}
          semesterId={safeSemesterId}
          semesterLabelText={semesterLabelText}
          lang={lang}
          theme={theme}
          user={user}
          accessToken={accessToken}
          onNotify={showToast}
          initialTeacherKey={initialTeacherKey}
          initialMonthKey={initialMonthKey}
        />
      )}

      {subTab === 'alerts' && (
        <div className="flex flex-col gap-3.5 sm:gap-4">
          {/* KPI strip: 2x2 on phone, single row of 4 on iPad (sm/md) & desktop */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
            {[
              {
                key: 'critical' as const,
                label: th ? 'เร่งด่วน' : 'Critical',
                value: alertCounts.critical,
                icon: ShieldAlert,
                tone: dark ? 'bg-rose-950/40 border-rose-800/60 text-rose-300' : 'bg-rose-50/70 border-rose-200 text-rose-700',
              },
              {
                key: 'warning' as const,
                label: th ? 'เฝ้าระวัง' : 'Watchlist',
                value: alertCounts.warning,
                icon: AlertTriangle,
                tone: dark ? 'bg-amber-950/40 border-amber-800/60 text-amber-300' : 'bg-amber-50/70 border-amber-200 text-amber-700',
              },
              {
                key: 'ok' as const,
                label: th ? 'ปกติ' : 'On Track',
                value: alertCounts.ok,
                icon: ShieldCheck,
                tone: dark ? 'bg-emerald-950/40 border-emerald-800/60 text-emerald-300' : 'bg-emerald-50/70 border-emerald-200 text-emerald-700',
              },
              {
                key: 'all' as const,
                label: th ? 'ทั้งหมด' : 'Total',
                value: alertCounts.total,
                icon: Sparkles,
                tone: dark ? 'bg-purple-950/40 border-purple-800/60 text-purple-200' : 'bg-purple-50/70 border-purple-200 text-purple-700',
              },
            ].map((stat) => {
              const Icon = stat.icon;
              const active = alertFilter === stat.key;
              return (
                <button
                  key={stat.key}
                  type="button"
                  onClick={() => setAlertFilter(stat.key)}
                  className={cn(
                    'rounded-2xl border p-3 sm:p-3.5 text-left transition-all cursor-pointer',
                    stat.tone,
                    active && 'ring-2 ring-purple-400'
                  )}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[11px] font-black whitespace-nowrap truncate">{stat.label}</span>
                    <Icon className="w-4 h-4 opacity-80 shrink-0" />
                  </div>
                  <div className="mt-1 sm:mt-1.5 text-xl sm:text-2xl font-black tabular-nums">{stat.value}</div>
                </button>
              );
            })}
          </div>

          {/* Risk cards list */}
          <div className={cn('rounded-2xl sm:rounded-[2rem] border p-3.5 sm:p-5', cardCls)}>
            <div className="flex items-start sm:items-center justify-between gap-2.5 pb-3 mb-3 border-b border-purple-100/70 dark:border-slate-800">
              <div className="min-w-0">
                <h3 className="text-xs sm:text-sm font-black leading-tight">
                  {th ? 'แจ้งเตือนความเสี่ยงอัตโนมัติ' : 'Early Warning'}
                </h3>
                <p className={cn('text-[11px] font-semibold mt-0.5 truncate', subCls)}>
                  {th
                    ? 'คะแนน <3.50 · ช่องว่าง ≥0.70 · จำนวนครั้งนิเทศ'
                    : 'Scores <3.50 · gaps ≥0.70 · visit count'}
                </p>
              </div>
              {onOpenReportCenter && (
                <button
                  type="button"
                  onClick={onOpenReportCenter}
                  className={cn(
                    'px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] font-black border inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0',
                    dark
                      ? 'border-purple-700/60 text-purple-200 hover:bg-purple-950/50'
                      : 'border-purple-200 text-purple-700 hover:bg-purple-50'
                  )}
                >
                  <span>{th ? 'รายงานผล' : 'Reports'}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              )}
            </div>

            {filteredRiskCards.length === 0 ? (
              <div className="py-10 text-center">
                <ShieldCheck className="w-8 h-8 mx-auto text-emerald-500 mb-2" />
                <p className="text-xs font-black">
                  {th ? 'ไม่พบรายการที่ตรงกับตัวกรอง' : 'No teachers match this filter'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {filteredRiskCards.map(({ report, alerts, highest }) => {
                  const borderTone =
                    highest === 'critical'
                      ? dark
                        ? 'border-rose-800/70 bg-rose-950/20'
                        : 'border-rose-200 bg-rose-50/35'
                      : highest === 'warning'
                      ? dark
                        ? 'border-amber-800/60 bg-amber-950/15'
                        : 'border-amber-200 bg-amber-50/35'
                      : dark
                      ? 'border-slate-800 bg-slate-900/50'
                      : 'border-slate-200/80 bg-slate-50/40';

                  const pillTone =
                    highest === 'critical'
                      ? 'bg-rose-500 text-white'
                      : highest === 'warning'
                      ? 'bg-amber-500 text-white'
                      : 'bg-emerald-500 text-white';

                  return (
                    <div key={report.key} className={cn('rounded-2xl border p-4 flex flex-col gap-3', borderTone)}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs sm:text-sm font-black truncate">{report.name}</span>
                            <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-black', pillTone)}>
                              {highest === 'critical'
                                ? th
                                  ? 'เร่งด่วน'
                                  : 'Critical'
                                : highest === 'warning'
                                ? th
                                  ? 'เฝ้าระวัง'
                                  : 'Watch'
                                : th
                                ? 'ปกติ'
                                : 'On Track'}
                            </span>
                          </div>
                          <div className={cn('flex flex-wrap items-center gap-2 mt-1 text-[11px] font-bold', subCls)}>
                            <span>
                              {th ? 'นิเทศ' : 'Obs'}:{' '}
                              <strong className={dark ? 'text-slate-100' : 'text-slate-800'}>
                                {report.teacher.overall !== null ? report.teacher.overall.toFixed(2) : '—'}
                              </strong>{' '}
                              (n={report.teacher.n})
                            </span>
                            <span>·</span>
                            <span>
                              {th ? 'ผู้เรียน' : 'Students'}:{' '}
                              <strong className={dark ? 'text-slate-100' : 'text-slate-800'}>
                                {report.student.overall !== null ? report.student.overall.toFixed(2) : '—'}
                              </strong>{' '}
                              (n={report.student.n})
                            </span>
                            {report.schedule && (
                              <>
                                <span>·</span>
                                <span>
                                  {report.schedule.periods} {th ? 'คาบ/สัปดาห์' : 'periods/wk'}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {alerts.length === 0 ? (
                        <div
                          className={cn(
                            'rounded-xl px-3 py-2 text-[11px] font-bold flex items-center gap-2',
                            dark ? 'bg-emerald-950/40 text-emerald-300' : 'bg-emerald-50 text-emerald-700'
                          )}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {th
                              ? 'คะแนนทุกด้านอยู่ในเกณฑ์ดีและมีการนิเทศตามแผน'
                              : 'All scores and supervision coverage are healthy'}
                          </span>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          {alerts.map((al) => (
                            <div
                              key={al.id}
                              className={cn(
                                'rounded-xl px-3 py-2 border text-[11px]',
                                al.severity === 'critical'
                                  ? dark
                                    ? 'bg-rose-950/60 border-rose-800/60 text-rose-200'
                                    : 'bg-white border-rose-200 text-rose-800'
                                  : al.severity === 'warning'
                                  ? dark
                                    ? 'bg-amber-950/40 border-amber-800/50 text-amber-200'
                                    : 'bg-white border-amber-200 text-amber-900'
                                  : dark
                                  ? 'bg-slate-800/70 border-slate-700 text-slate-200'
                                  : 'bg-white border-slate-200 text-slate-700'
                              )}
                            >
                              <div className="font-black flex items-center gap-1.5">
                                {al.severity === 'critical' ? (
                                  <ShieldAlert className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                                ) : al.severity === 'warning' ? (
                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                ) : (
                                  <Clock className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                                )}
                                <span>{th ? al.titleTh : al.titleEn}</span>
                              </div>
                              <p className="mt-0.5 text-[10.5px] opacity-85 leading-snug">
                                {th ? al.detailTh : al.detailEn}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================== SUB-TAB 2: ACADEMIC SUBMISSIONS ===================== */}
      {subTab === 'submissions' && (
        <div className="flex flex-col gap-3.5 sm:gap-4">
          {/* Submission KPI strip: 2x2 on phone, single row of 4 on iPad & desktop */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
            <div className={cn('rounded-2xl border p-3 sm:p-3.5', cardCls)}>
              <span className={cn('text-[11px] font-black whitespace-nowrap', subCls)}>{th ? 'ภาพรวม' : 'Overall'}</span>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="text-xl sm:text-2xl font-black text-teal-600 dark:text-teal-400 tabular-nums">{submissionStats.pct}%</span>
                <span className={cn('text-[10.5px] font-bold tabular-nums', subCls)}>
                  ({submissionStats.doneSlots}/{submissionStats.totalSlots})
                </span>
              </div>
              <div className={cn('mt-2 h-1.5 rounded-full overflow-hidden', dark ? 'bg-slate-800' : 'bg-slate-100')}>
                <div className="h-full bg-teal-500 rounded-full transition-all" style={{ width: `${submissionStats.pct}%` }} />
              </div>
            </div>

            <div className={cn('rounded-2xl border p-3 sm:p-3.5', cardCls)}>
              <span className={cn('text-[11px] font-black whitespace-nowrap', subCls)}>{th ? 'ครบทุกข้อ' : 'Complete'}</span>
              <div className="mt-1 text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                {submissionStats.completedTeachers}{' '}
                <span className={cn('text-xs font-bold', subCls)}>/ {reports.length}</span>
              </div>
            </div>

            <div className={cn('rounded-2xl border p-3 sm:p-3.5', cardCls)}>
              <span className={cn('text-[11px] font-black whitespace-nowrap', subCls)}>{th ? 'รอแก้ไข' : 'Revision'}</span>
              <div className="mt-1 text-xl sm:text-2xl font-black text-amber-600 dark:text-amber-400 tabular-nums">
                {submissionStats.revisionSlots}
              </div>
            </div>

            <div className={cn('rounded-2xl border p-3 sm:p-3.5', cardCls)}>
              <span className={cn('text-[11px] font-black whitespace-nowrap', subCls)}>{th ? 'ยังไม่ส่ง' : 'Pending'}</span>
              <div className="mt-1 text-xl sm:text-2xl font-black text-slate-600 dark:text-slate-300 tabular-nums">
                {submissionStats.pendingSlots}
              </div>
            </div>
          </div>

          <SectionBackupHistoryBar
            sectionKey="academic_submissions"
            records={submissionHistoryRecords}
            loadAllHistory={loadAllSubmissionHistory}
            accessToken={accessToken}
            user={user}
            lang={lang}
            theme={theme}
            onNotify={showToast}
          />

          {/* Teacher Cards Checklist Grid (No horizontal scroll) */}
          <div className={cn('rounded-2xl sm:rounded-[2rem] border overflow-hidden', cardCls)}>
            <div
              className={cn(
                'px-3.5 sm:px-5 py-3 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-2',
                dark ? 'border-slate-800 bg-slate-900/60' : 'border-purple-100 bg-purple-50/30'
              )}
            >
              <div className="flex items-center gap-2 text-xs sm:text-sm font-black">
                <FileCheck2 className="w-4 h-4 text-teal-500 shrink-0" />
                <span>{th ? 'เช็กลิสต์เอกสารวิชาการ' : 'Academic Checklist'}</span>
              </div>
              <span className={cn('text-[11px] font-semibold', subCls)}>
                {admin
                  ? th
                    ? 'แตะการ์ดเพื่อสลับสถานะ'
                    : 'Tap tile to cycle status'
                  : th
                  ? 'ดูข้อมูล (แก้ไขเฉพาะแอดมิน)'
                  : 'View only (Admin edits)'}
              </span>
            </div>

            {filteredSubmissionReports.length === 0 ? (
              <p className={cn('p-6 text-xs font-semibold text-center', subCls)}>
                {th ? 'ไม่พบรายชื่อครูต่างชาติ' : 'No foreign teachers found'}
              </p>
            ) : (
              <div className="p-4 sm:p-5 grid grid-cols-1 xl:grid-cols-2 gap-4">
                {filteredSubmissionReports.map((r) => {
                  const rec = submissionDocs[r.key];
                  const doneCount = DELIVERABLES.filter((d) => {
                    const st = rec ? rec[d.key] : 'pending';
                    return st === 'submitted' || st === 'approved';
                  }).length;
                  const revisionCount = DELIVERABLES.filter((d) => (rec ? rec[d.key] : 'pending') === 'revision').length;
                  const pct = Math.round((doneCount / DELIVERABLES.length) * 100);
                  const isComplete = doneCount === DELIVERABLES.length;

                  const savedNote = rec?.notes || '';
                  const draftNote = Object.prototype.hasOwnProperty.call(noteDrafts, r.key)
                    ? noteDrafts[r.key]
                    : savedNote;
                  const noteDirty = draftNote.trim() !== savedNote.trim();
                  const isSavingNote = savingKey === `note:${r.key}`;

                  return (
                    <div
                      key={r.key}
                      className={cn(
                        'rounded-2xl border p-4 flex flex-col gap-3.5 transition-colors',
                        isComplete
                          ? dark
                            ? 'bg-emerald-950/15 border-emerald-800/60'
                            : 'bg-emerald-50/30 border-emerald-200/90'
                          : dark
                          ? 'bg-slate-950/50 border-slate-800'
                          : 'bg-purple-50/25 border-purple-100/90'
                      )}
                    >
                      {/* Card Header: Name + Progress Bar */}
                      <div className="flex flex-col gap-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex items-center gap-2 flex-wrap">
                            <h4 className="text-xs sm:text-sm font-black truncate">{r.name}</h4>
                            {isComplete && (
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded-full text-[10px] font-black border inline-flex items-center gap-1',
                                  dark
                                    ? 'bg-emerald-950/70 border-emerald-700 text-emerald-300'
                                    : 'bg-emerald-100 border-emerald-200 text-emerald-700'
                                )}
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>{th ? 'ครบทุกหัวข้อ' : 'Complete'}</span>
                              </span>
                            )}
                            {revisionCount > 0 && (
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded-full text-[10px] font-black border inline-flex items-center gap-1',
                                  dark
                                    ? 'bg-amber-950/70 border-amber-700 text-amber-300'
                                    : 'bg-amber-100 border-amber-200 text-amber-800'
                                )}
                              >
                                <AlertTriangle className="w-3 h-3" />
                                <span>{th ? `รอแก้ไข ${revisionCount}` : `${revisionCount} Revision`}</span>
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={cn(
                                'px-2.5 py-0.5 rounded-full text-[11px] font-black tabular-nums border',
                                isComplete
                                  ? dark
                                    ? 'bg-emerald-950/70 border-emerald-700 text-emerald-300'
                                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                  : dark
                                  ? 'bg-slate-900 border-slate-700 text-teal-300'
                                  : 'bg-white border-purple-200 text-teal-700'
                              )}
                            >
                              {doneCount}/{DELIVERABLES.length}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5">
                          <div className={cn('flex-1 h-2 rounded-full overflow-hidden', dark ? 'bg-slate-800' : 'bg-white/90 border border-purple-100/80')}>
                            <div
                              className={cn(
                                'h-full rounded-full transition-all duration-300',
                                isComplete ? 'bg-emerald-500' : 'bg-teal-500'
                              )}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className={cn('text-[10.5px] font-black tabular-nums w-8 text-right', subCls)}>
                            {pct}%
                          </span>
                        </div>
                      </div>

                      {/* 3x2 Deliverable Checklist Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {DELIVERABLES.map((d) => {
                          const st: SubmissionStatus = rec ? rec[d.key] : 'pending';
                          const badge = statusBadge(st);
                          const isBusy = savingKey === `${r.key}:${d.key}`;
                          const tileTone =
                            st === 'approved'
                              ? dark
                                ? 'bg-emerald-950/40 border-emerald-800/70 hover:border-emerald-600'
                                : 'bg-white border-emerald-200 hover:border-emerald-400'
                              : st === 'submitted'
                              ? dark
                                ? 'bg-sky-950/35 border-sky-800/70 hover:border-sky-600'
                                : 'bg-white border-sky-200 hover:border-sky-400'
                              : st === 'revision'
                              ? dark
                                ? 'bg-amber-950/35 border-amber-800/70 hover:border-amber-600'
                                : 'bg-white border-amber-200 hover:border-amber-400'
                              : dark
                              ? 'bg-slate-900/90 border-slate-800 hover:border-slate-600'
                              : 'bg-white border-slate-200/80 hover:border-purple-300';

                          return (
                            <button
                              key={d.key}
                              type="button"
                              disabled={!admin || isBusy}
                              onClick={() => handleCycleSubmission(r, d.key)}
                              title={th ? `${d.th} — คลิกเพื่อสลับสถานะ` : `${d.en} — click to cycle status`}
                              className={cn(
                                'rounded-xl border px-3 py-2.5 text-left flex flex-col justify-between gap-2 transition-all',
                                tileTone,
                                admin ? 'cursor-pointer active:scale-[0.98]' : 'cursor-default',
                                isBusy && 'opacity-50'
                              )}
                            >
                              <div className="flex items-start justify-between gap-1.5">
                                <span className="text-[11px] font-black leading-tight">
                                  {th ? d.th : d.en}
                                </span>
                                {st === 'approved' || st === 'submitted' ? (
                                  <CheckCircle2
                                    className={cn(
                                      'w-3.5 h-3.5 shrink-0 mt-0.5',
                                      st === 'approved' ? 'text-emerald-500' : 'text-sky-500'
                                    )}
                                  />
                                ) : st === 'revision' ? (
                                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
                                ) : (
                                  <Clock className={cn('w-3.5 h-3.5 shrink-0 mt-0.5 opacity-45', subCls)} />
                                )}
                              </div>
                              <div>
                                <span
                                  className={cn(
                                    'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black border whitespace-nowrap',
                                    badge.cls
                                  )}
                                >
                                  {badge.label}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Inline Note Area */}
                      {admin ? (
                        <div className="flex items-center gap-2 pt-0.5">
                          <div className="relative flex-1 min-w-0">
                            <MessageSquare className={cn('w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none', subCls)} />
                            <input
                              type="text"
                              maxLength={500}
                              value={draftNote}
                              onChange={(e) =>
                                setNoteDrafts((prev) => ({
                                  ...prev,
                                  [r.key]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && noteDirty && !isSavingNote) {
                                  e.preventDefault();
                                  handleSaveSubmissionNote(r, draftNote);
                                }
                              }}
                              placeholder={th ? 'ใส่โน้ต / หมายเหตุสั้นๆ ในการ์ดนี้...' : 'Add a note for this teacher...'}
                              className={cn(
                                'w-full h-8 pl-8 pr-2.5 rounded-xl border text-[11px] font-semibold outline-none transition-colors',
                                dark
                                  ? 'bg-slate-900 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:border-teal-500'
                                  : 'bg-white border-purple-200/80 text-slate-800 placeholder:text-slate-400 focus:border-teal-400'
                              )}
                            />
                          </div>
                          <button
                            type="button"
                            disabled={!noteDirty || isSavingNote}
                            onClick={() => handleSaveSubmissionNote(r, draftNote)}
                            className={cn(
                              'h-8 px-3 rounded-xl text-[11px] font-black inline-flex items-center gap-1 transition-colors shrink-0',
                              noteDirty
                                ? 'bg-teal-600 text-white hover:bg-teal-700 cursor-pointer'
                                : dark
                                ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                                : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                            )}
                          >
                            <Save className="w-3 h-3" />
                            <span>{isSavingNote ? (th ? 'กำลังบันทึก...' : 'Saving...') : th ? 'บันทึกโน้ต' : 'Save'}</span>
                          </button>
                        </div>
                      ) : savedNote ? (
                        <div
                          className={cn(
                            'rounded-xl px-3 py-2 text-[11px] font-semibold flex items-start gap-1.5 border',
                            dark ? 'bg-slate-900 border-slate-800 text-slate-300' : 'bg-white border-purple-100 text-slate-600'
                          )}
                        >
                          <MessageSquare className="w-3.5 h-3.5 shrink-0 mt-0.5 text-teal-500" />
                          <span className="break-words">{savedNote}</span>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================== SUB-TAB 3: VISA, WORK PERMIT & CONTRACT ===================== */}
      {subTab === 'compliance' && (
        <>
          {!admin ? (
            <div className={cn('rounded-[2rem] border p-8 sm:p-10 text-center flex flex-col items-center gap-3', cardCls)}>
              <div
                className={cn(
                  'w-12 h-12 rounded-2xl flex items-center justify-center',
                  dark ? 'bg-purple-500/15 text-purple-300' : 'bg-purple-50 text-purple-600'
                )}
              >
                <Lock className="w-6 h-6" />
              </div>
              <h3 className="text-sm sm:text-base font-black">
                {th ? 'ส่วนนี้สงวนสิทธิ์เฉพาะโหมดแอดมิน' : 'Admin Access Required'}
              </h3>
              <p className={cn('text-xs font-semibold max-w-md leading-relaxed', subCls)}>
                {th
                  ? 'ข้อมูลวันหมดอายุ Passport วีซ่า Non-B ใบอนุญาตทำงาน คุรุสภา และสัญญาจ้างเป็นข้อมูลบุคคลสำคัญ จึงจำกัดการเข้าถึงเฉพาะผู้ดูแลระบบเท่านั้น'
                  : 'Passport, Non-B Visa, Work Permit, Khurusapha permit, and employment contract expiry records are restricted to administrators.'}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3.5 sm:gap-4">
              {/* Expiry countdown filters: full-width top bar + 2x2 on phone (zero orphan!), single row of 5 on iPad/desktop */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 sm:gap-2.5">
                {[
                  {
                    key: 'all' as const,
                    label: th ? 'ครูทั้งหมด' : 'All Teachers',
                    value: complianceRows.length,
                    cls: dark ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-white border-purple-200 text-purple-800',
                  },
                  {
                    key: 'expired' as const,
                    label: th ? 'หมดอายุแล้ว' : 'Expired',
                    value: complianceStats.expired,
                    cls: dark ? 'bg-rose-950/50 border-rose-800/60 text-rose-300' : 'bg-rose-50 border-rose-200 text-rose-700',
                  },
                  {
                    key: 'urgent' as const,
                    label: th ? '≤ 30 วัน' : '≤ 30 Days',
                    value: complianceStats.urgent,
                    cls: dark ? 'bg-orange-950/50 border-orange-800/60 text-orange-300' : 'bg-orange-50 border-orange-200 text-orange-700',
                  },
                  {
                    key: 'soon' as const,
                    label: th ? '≤ 60 วัน' : '≤ 60 Days',
                    value: complianceStats.soon,
                    cls: dark ? 'bg-amber-950/50 border-amber-800/60 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-700',
                  },
                  {
                    key: 'upcoming' as const,
                    label: th ? '≤ 90 วัน' : '≤ 90 Days',
                    value: complianceStats.upcoming,
                    cls: dark ? 'bg-sky-950/50 border-sky-800/60 text-sky-300' : 'bg-sky-50 border-sky-200 text-sky-700',
                  },
                ].map((f, idx) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setComplianceFilter(f.key)}
                    className={cn(
                      'rounded-2xl border p-3 text-left transition-all cursor-pointer',
                      idx === 0 && 'col-span-2 sm:col-span-1 flex items-center justify-between sm:block',
                      f.cls,
                      complianceFilter === f.key && 'ring-2 ring-purple-400'
                    )}
                  >
                    <div className="text-[11px] font-black whitespace-nowrap">{f.label}</div>
                    <div className={cn('text-xl font-black tabular-nums', idx === 0 ? 'sm:mt-1' : 'mt-1')}>{f.value}</div>
                  </button>
                ))}
              </div>

              <SectionBackupHistoryBar
                sectionKey="teacher_compliance"
                records={complianceHistoryRecords}
                accessToken={accessToken}
                user={user}
                lang={lang}
                theme={theme}
                onNotify={showToast}
              />

              {/* Compliance table */}
              <div className={cn('rounded-2xl sm:rounded-[2rem] border overflow-hidden', cardCls)}>
                <div
                  className={cn(
                    'px-3.5 sm:px-5 py-3 border-b flex items-center justify-between gap-2',
                    dark ? 'border-slate-800 bg-slate-900/60' : 'border-purple-100 bg-purple-50/30'
                  )}
                >
                  <div className="flex items-center gap-2 text-xs font-black min-w-0">
                    <CalendarClock className="w-4 h-4 text-purple-500 shrink-0" />
                    <span className="truncate">{th ? 'วันหมดอายุเอกสาร & สัญญา' : 'Expiry Tracker'}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingComp({
                        isNew: true,
                        teacherKey: '',
                        teacherName: '',
                        nationality: '',
                        passportExpiry: '',
                        visaExpiry: '',
                        workPermitExpiry: '',
                        teachingPermitExpiry: '',
                        contractEnd: '',
                        notes: '',
                      })
                    }
                    className="px-3 py-1.5 rounded-xl text-xs font-black bg-purple-600 text-white hover:bg-purple-700 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{th ? 'เพิ่มรายชื่อครู' : 'Add Teacher'}</span>
                  </button>
                </div>

                {filteredComplianceRows.length === 0 ? (
                  <p className={cn('p-6 text-xs font-semibold text-center', subCls)}>
                    {th ? 'ไม่พบรายการเอกสารที่ตรงกับเงื่อนไข' : 'No matching teacher compliance records'}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs table-fixed min-w-[900px]">
                      <colgroup>
                        <col className="w-[22%]" />
                        <col className="w-[13%]" />
                        <col className="w-[13%]" />
                        <col className="w-[13%]" />
                        <col className="w-[13%]" />
                        <col className="w-[13%]" />
                        <col className="w-[13%]" />
                      </colgroup>
                      <thead>
                        <tr className={dark ? 'bg-slate-800 text-slate-300' : 'bg-purple-50 text-purple-900'}>
                          <th className="text-left font-black pl-5 pr-3 py-2.5">{th ? 'ครูต่างชาติ' : 'Foreign Teacher'}</th>
                          {COMPLIANCE_FIELDS.map((f) => (
                            <th key={f.key} className="text-center font-black px-2 py-2.5">
                              {th ? f.shortTh : f.shortEn}
                            </th>
                          ))}
                          <th className="text-center font-black pl-2 pr-5 py-2.5">{th ? 'จัดการ' : 'Action'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredComplianceRows.map(({ teacherKey, teacherName, record }) => (
                          <tr
                            key={teacherKey}
                            className={cn(
                              'border-t transition-colors',
                              dark ? 'border-slate-800 hover:bg-slate-800/40' : 'border-slate-100 hover:bg-purple-50/40'
                            )}
                          >
                            <td className="pl-5 pr-3 py-3">
                              <div className="font-black truncate">{teacherName}</div>
                              {(record?.nationality || record?.notes) && (
                                <div className={cn('text-[10px] font-semibold truncate mt-0.5', subCls)}>
                                  {[record?.nationality, record?.notes].filter(Boolean).join(' · ')}
                                </div>
                              )}
                            </td>
                            {COMPLIANCE_FIELDS.map((f) => (
                              <td key={f.key} className="px-2 py-3 text-center">
                                {renderExpiryChip(record ? record[f.key] : '')}
                              </td>
                            ))}
                            <td className="pl-2 pr-5 py-3 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingComp({
                                    teacherKey,
                                    teacherName,
                                    nationality: record?.nationality || '',
                                    passportExpiry: record?.passportExpiry || '',
                                    visaExpiry: record?.visaExpiry || '',
                                    workPermitExpiry: record?.workPermitExpiry || '',
                                    teachingPermitExpiry: record?.teachingPermitExpiry || '',
                                    contractEnd: record?.contractEnd || '',
                                    notes: record?.notes || '',
                                  })
                                }
                                className={cn(
                                  'px-2.5 py-1.5 rounded-xl text-[11px] font-black border inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap',
                                  dark
                                    ? 'border-purple-700/60 text-purple-200 hover:bg-purple-950/50'
                                    : 'border-purple-300 text-purple-700 hover:bg-purple-50'
                                )}
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>{record ? (th ? 'แก้ไข' : 'Edit') : th ? 'บันทึกวัน' : 'Set Dates'}</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* ===================== MODAL: EDIT COMPLIANCE DATES ===================== */}
      {editingComp && admin && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4"
          onClick={() => setEditingComp(null)}
        >
          <div
            data-popup=""
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'w-full max-w-lg rounded-[1.75rem] border p-5 sm:p-6 shadow-2xl max-h-[90vh] overflow-y-auto',
              dark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-purple-100 text-slate-900'
            )}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm sm:text-base font-black">
                  {editingComp.isNew
                    ? th
                      ? 'เพิ่มข้อมูลเอกสารครูต่างชาติ'
                      : 'Add Teacher Compliance Record'
                    : editingComp.teacherName}
                </h3>
                <p className={cn('text-[11px] font-semibold mt-0.5', subCls)}>
                  {th ? 'กรอกวันหมดอายุที่ต้องการติดตาม (เว้นว่างได้ถ้าไม่มี)' : 'Enter expiry dates to track (leave blank if N/A)'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingComp(null)}
                className={cn('p-1.5 rounded-full cursor-pointer', dark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCompliance} className="flex flex-col gap-3">
              {editingComp.isNew && (
                <div>
                  <label className="block text-[11px] font-black mb-1">{th ? 'ชื่อ-นามสกุลครูต่างชาติ *' : 'Teacher Full Name *'}</label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={editingComp.teacherName}
                    onChange={(e) => setEditingComp({ ...editingComp, teacherName: e.target.value })}
                    placeholder="e.g. Mr. John Smith"
                    className={cn(
                      'w-full h-9 px-3 rounded-xl border text-xs font-bold outline-none',
                      dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-white border-purple-200 text-slate-800'
                    )}
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] font-black mb-1">{th ? 'สัญชาติ (ไม่บังคับ)' : 'Nationality (optional)'}</label>
                <input
                  type="text"
                  maxLength={60}
                  value={editingComp.nationality}
                  onChange={(e) => setEditingComp({ ...editingComp, nationality: e.target.value })}
                  placeholder={th ? 'เช่น Filipino, British, Cameroonian' : 'e.g. Filipino, British'}
                  className={cn(
                    'w-full h-9 px-3 rounded-xl border text-xs font-bold outline-none',
                    dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-white border-purple-200 text-slate-800'
                  )}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {COMPLIANCE_FIELDS.map((f) => (
                  <div key={f.key}>
                    <label className="block text-[11px] font-black mb-1">{th ? f.th : f.en}</label>
                    <input
                      type="date"
                      value={editingComp[f.key]}
                      onChange={(e) => setEditingComp({ ...editingComp, [f.key]: e.target.value })}
                      className={cn(
                        'w-full h-9 px-3 rounded-xl border text-xs font-bold outline-none',
                        dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-white border-purple-200 text-slate-800'
                      )}
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-[11px] font-black mb-1">{th ? 'หมายเหตุ / เลขที่อ้างอิง' : 'Notes / Reference'}</label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={editingComp.notes}
                  onChange={(e) => setEditingComp({ ...editingComp, notes: e.target.value })}
                  placeholder={th ? 'เช่น ยื่นต่อวีซ่า ตม. แล้ว รอรับเล่ม...' : 'e.g. Visa renewal submitted...'}
                  className={cn(
                    'w-full p-3 rounded-xl border text-xs font-semibold outline-none resize-none',
                    dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-white border-purple-200 text-slate-800'
                  )}
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-2">
                {!editingComp.isNew && complianceDocs[editingComp.teacherKey] ? (
                  <button
                    type="button"
                    disabled={savingKey !== null}
                    onClick={() => handleDeleteCompliance(editingComp.teacherKey)}
                    className={cn(
                      'px-3 py-2 rounded-xl text-xs font-black border inline-flex items-center gap-1.5 cursor-pointer',
                      dark
                        ? 'border-rose-800/70 text-rose-300 hover:bg-rose-950/50'
                        : 'border-rose-200 text-rose-600 hover:bg-rose-50'
                    )}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{th ? 'ล้างข้อมูล' : 'Delete'}</span>
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingComp(null)}
                    className={cn(
                      'px-4 py-2 rounded-xl text-xs font-black border cursor-pointer',
                      dark ? 'border-slate-700 text-slate-300' : 'border-slate-200 text-slate-600'
                    )}
                  >
                    {th ? 'ยกเลิก' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={savingKey === 'modal-comp'}
                    className="px-4 py-2 rounded-xl text-xs font-black bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-50 cursor-pointer"
                  >
                    {savingKey === 'modal-comp' ? (th ? 'กำลังบันทึก...' : 'Saving...') : th ? 'บันทึกข้อมูล' : 'Save'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================== MODAL: EDIT SUBMISSION STATUSES & NOTES ===================== */}
      {editingSub && admin && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4"
          onClick={() => setEditingSub(null)}
        >
          <div
            data-popup=""
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'w-full max-w-lg rounded-[1.75rem] border p-5 sm:p-6 shadow-2xl max-h-[90vh] overflow-y-auto',
              dark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-purple-100 text-slate-900'
            )}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm sm:text-base font-black">{editingSub.teacherName}</h3>
                <p className={cn('text-[11px] font-semibold mt-0.5', subCls)}>
                  {th ? `อัปเดตสถานะการส่งเอกสาร (${semesterLabelText})` : `Update academic submissions (${semesterLabelText})`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingSub(null)}
                className={cn('p-1.5 rounded-full cursor-pointer', dark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSubmissionModal} className="flex flex-col gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {DELIVERABLES.map((d) => (
                  <div key={d.key}>
                    <label className="block text-[11px] font-black mb-1">{th ? d.th : d.en}</label>
                    <select
                      value={editingSub[d.key]}
                      onChange={(e) =>
                        setEditingSub({ ...editingSub, [d.key]: e.target.value as SubmissionStatus })
                      }
                      className={cn(
                        'w-full h-9 px-3 rounded-xl border text-xs font-bold outline-none',
                        dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-white border-purple-200 text-slate-800'
                      )}
                    >
                      <option value="pending">{th ? 'ยังไม่ส่ง' : 'Pending'}</option>
                      <option value="submitted">{th ? 'ส่งแล้ว' : 'Submitted'}</option>
                      <option value="approved">{th ? 'ตรวจผ่าน' : 'Approved'}</option>
                      <option value="revision">{th ? 'รอแก้ไข' : 'Needs Revision'}</option>
                    </select>
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-[11px] font-black mb-1">{th ? 'หมายเหตุเพิ่มเติม' : 'Notes'}</label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={editingSub.notes}
                  onChange={(e) => setEditingSub({ ...editingSub, notes: e.target.value })}
                  placeholder={th ? 'เช่น ข้อสอบปลายภาครอแก้ไขตัวเลือกข้อ 12...' : 'e.g. Midterm exam revision requested...'}
                  className={cn(
                    'w-full p-3 rounded-xl border text-xs font-semibold outline-none resize-none',
                    dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-white border-purple-200 text-slate-800'
                  )}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingSub(null)}
                  className={cn(
                    'px-4 py-2 rounded-xl text-xs font-black border cursor-pointer',
                    dark ? 'border-slate-700 text-slate-300' : 'border-slate-200 text-slate-600'
                  )}
                >
                  {th ? 'ยกเลิก' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={savingKey === 'modal-sub'}
                  className="px-4 py-2 rounded-xl text-xs font-black bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50 cursor-pointer"
                >
                  {savingKey === 'modal-sub' ? (th ? 'กำลังบันทึก...' : 'Saving...') : th ? 'บันทึกเช็กลิสต์' : 'Save Checklist'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
