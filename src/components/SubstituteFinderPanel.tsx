import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  FileSpreadsheet,
  History,
  Lock,
  MapPin,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
  X,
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
import { onAuthStateChanged } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { requestExport, rowsToXlsxBlob } from '../lib/exporter';
import { isAdminEmail } from '../constants/access';
import { cn } from '../lib/utils';
import SectionBackupHistoryBar, { type HistoryRecord } from './SectionBackupHistoryBar';
import { appendBackupRows, formatBackupTimestamp } from '../lib/backupSheetService';

export interface SubScheduleItem {
  day: string;
  period: string;
  timeRange: string;
  subject: string;
  subjectCode: string;
  teacher: string;
  room: string;
  classLevel: string;
}

interface SubstituteAssignmentRecord {
  id: string;
  semesterId: string;
  date: string;
  day: string;
  period: string;
  timeRange: string;
  absentTeacher: string;
  substituteTeacher: string;
  subjectCode: string;
  subject: string;
  classLevel: string;
  room: string;
  reason: string;
  notes: string;
  status: 'assigned' | 'completed' | 'cancelled';
  createdBy: string;
  createdByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

interface CandidateScore {
  teacher: string;
  isForeign: boolean;
  score: number;
  dailyLoad: number;
  pastSubCount: number;
  tags: { th: string; en: string; tone: 'emerald' | 'sky' | 'purple' | 'amber' | 'slate' }[];
}

interface SubstituteFinderPanelProps {
  scheduleItems: SubScheduleItem[];
  semesterId: string;
  lang: 'th' | 'en';
  theme: 'light' | 'dark';
  accessToken?: string | null;
  user?: any;
}

const SEMESTER_PATTERN = /^[0-9]{4}-[1-9]$/;
const DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

const DAY_INDEX_TO_TH: Record<number, string> = {
  1: 'จันทร์',
  2: 'อังคาร',
  3: 'พุธ',
  4: 'พฤหัสบดี',
  5: 'ศุกร์',
  6: 'เสาร์',
  0: 'อาทิตย์',
};

const DAY_INDEX_TO_EN: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  0: 'Sunday',
};

const LEAVE_REASONS: { id: string; th: string; en: string }[] = [
  { id: 'sick', th: 'ลาป่วย', en: 'Sick Leave' },
  { id: 'personal', th: 'ลากิจ', en: 'Personal Leave' },
  { id: 'official', th: 'ไปราชการ', en: 'Official Duty' },
  { id: 'training', th: 'อบรม / สัมมนา', en: 'Training / Seminar' },
  { id: 'other', th: 'อื่นๆ', en: 'Other' },
];

function getWeekdayIndex(dayRaw: string): number {
  const s = (dayRaw || '').trim().toLowerCase();
  if (s.includes('จันทร์') || s.startsWith('mon')) return 1;
  if (s.includes('อังคาร') || s.startsWith('tue')) return 2;
  if (s.includes('พุธ') || s.startsWith('wed')) return 3;
  if (s.includes('พฤหัส') || s.startsWith('thu')) return 4;
  if (s.includes('ศุกร์') || s.startsWith('fri')) return 5;
  if (s.includes('เสาร์') || s.startsWith('sat')) return 6;
  if (s.includes('อาทิตย์') || s.startsWith('sun')) return 0;
  return -1;
}

function getDateWeekdayIndex(isoDate: string): number {
  if (!DATE_PATTERN.test(isoDate)) return -1;
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
}

function defaultSchoolDateIso(): string {
  const d = new Date();
  const dow = d.getDay();
  if (dow === 6) d.setDate(d.getDate() + 2);
  else if (dow === 0) d.setDate(d.getDate() + 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function isForeignTeacherName(name: string): boolean {
  const t = (name || '').trim();
  if (!t) return false;
  if (/^(mr\.?|ms\.?|miss|mrs\.?|dr\.?|teacher|tr\.?)\s/i.test(t)) return true;
  const thaiChars = (t.match(/[\u0E00-\u0E7F]/g) || []).length;
  const latinChars = (t.match(/[A-Za-z]/g) || []).length;
  return latinChars > thaiChars;
}

function extractGradePrefix(classLevel: string): string {
  const m = (classLevel || '').match(/(\d+)\s*\//);
  return m ? m[1] : '';
}

function normalizeClassKey(classLevel: string): string {
  const m = (classLevel || '').match(/(\d+)\s*\/\s*(\d+)/);
  return m ? `${m[1]}/${m[2]}` : (classLevel || '').trim().toLowerCase();
}

function extractSubjectPrefix(code: string): string {
  const clean = (code || '').trim().toUpperCase();
  const m = clean.match(/^([A-Z\u0E00-\u0E7F]+)/);
  return m ? m[1] : '';
}

function sanitizeIdPart(raw: string): string {
  const ascii = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
  if (ascii) return ascii;
  let hash = 0;
  for (let i = 0; i < raw.length; i++) {
    hash = ((hash << 5) - hash + raw.charCodeAt(i)) | 0;
  }
  return 'u' + Math.abs(hash).toString(36);
}

function makeAssignmentDocId(semesterId: string, date: string, absentTeacher: string, period: string): string {
  const safeSem = SEMESTER_PATTERN.test(semesterId) ? semesterId : '2569-1';
  const safeDate = date.replace(/[^0-9]/g, '');
  const safeP = period.replace(/[^a-zA-Z0-9]/g, '') || '0';
  return `sub_${safeSem}_${safeDate}_p${safeP}_${sanitizeIdPart(absentTeacher)}`.slice(0, 120);
}

function formatThaiOrEnDate(isoDate: string, th: boolean): string {
  if (!DATE_PATTERN.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(th ? 'th-TH' : 'en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default function SubstituteFinderPanel({
  scheduleItems,
  semesterId,
  lang,
  theme,
  accessToken,
  user: propUser,
}: SubstituteFinderPanelProps) {
  const th = lang === 'th';
  const dark = theme === 'dark';
  const safeSemesterId = SEMESTER_PATTERN.test(semesterId) ? semesterId : '2569-1';
  const [currentUser, setCurrentUser] = useState(() => auth.currentUser);
  useEffect(() => onAuthStateChanged(auth, (u) => setCurrentUser(u)), []);
  const admin = isAdminEmail(currentUser?.email);

  const [mode, setMode] = useState<'finder' | 'history'>('finder');
  const [teacherTypeFilter, setTeacherTypeFilter] = useState<'all' | 'foreign' | 'thai'>('all');
  const [candidateTypeFilter, setCandidateTypeFilter] = useState<'all' | 'foreign' | 'thai'>('all');
  const [selectedAbsentTeacher, setSelectedAbsentTeacher] = useState<string>('');
  const [leaveDate, setLeaveDate] = useState<string>(() => defaultSchoolDateIso());
  const [leaveReason, setLeaveReason] = useState<string>('sick');
  const [leaveNotes, setLeaveNotes] = useState<string>('');
  const [expandedPeriods, setExpandedPeriods] = useState<Record<string, boolean>>({});
  const [customSubInputs, setCustomSubInputs] = useState<Record<string, string>>({});
  const [historySearch, setHistorySearch] = useState<string>('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'all' | 'assigned' | 'completed' | 'cancelled'>('all');

  const [assignments, setAssignments] = useState<SubstituteAssignmentRecord[]>([]);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 2800);
  };

  // Subscribe to substitute_assignments for this semester
  useEffect(() => {
    if (!currentUser) return;
    const q = query(
      collection(db, 'substitute_assignments'),
      where('semesterId', '==', safeSemesterId),
      limit(200)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: SubstituteAssignmentRecord[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SubstituteAssignmentRecord, 'id'>) }))
          .sort((a, b) => {
            if (a.date !== b.date) return b.date.localeCompare(a.date);
            return Number(a.period) - Number(b.period);
          });
        setAssignments(list);
      },
      (err) => {
        console.error('substitute_assignments listener error:', err);
        try {
          handleFirestoreError(err, OperationType.LIST, 'substitute_assignments');
        } catch {
          // handled gracefully
        }
      }
    );
    return () => unsub();
  }, [currentUser, safeSemesterId]);

  // All teachers from the actual schedule (both Foreign & Thai)
  const allTeachers = useMemo(() => {
    const set = new Set<string>();
    scheduleItems.forEach((it) => {
      const name = (it.teacher || '').trim();
      if (name && name !== 'Unassigned' && name !== '-') set.add(name);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [scheduleItems]);

  const filteredAbsentTeachers = useMemo(() => {
    return allTeachers.filter((name) => {
      const isF = isForeignTeacherName(name);
      if (teacherTypeFilter === 'foreign') return isF;
      if (teacherTypeFilter === 'thai') return !isF;
      return true;
    });
  }, [allTeachers, teacherTypeFilter]);

  // Pre-select first teacher if none selected
  useEffect(() => {
    if (!selectedAbsentTeacher && filteredAbsentTeachers.length > 0) {
      setSelectedAbsentTeacher(filteredAbsentTeachers[0]);
    } else if (selectedAbsentTeacher && !allTeachers.includes(selectedAbsentTeacher) && filteredAbsentTeachers.length > 0) {
      setSelectedAbsentTeacher(filteredAbsentTeachers[0]);
    }
  }, [filteredAbsentTeachers, allTeachers, selectedAbsentTeacher]);

  // Precompute teacher metadata (subjects, classes, grades, daily loads)
  const teacherProfiles = useMemo(() => {
    const map = new Map<
      string,
      {
        isForeign: boolean;
        subjects: Set<string>;
        subjectCodes: Set<string>;
        subjectPrefixes: Set<string>;
        classes: Set<string>;
        grades: Set<string>;
        busyByDayPeriod: Set<string>;
        periodsPerDay: Map<number, number>;
      }
    >();
    const ensure = (name: string) => {
      let p = map.get(name);
      if (!p) {
        p = {
          isForeign: isForeignTeacherName(name),
          subjects: new Set(),
          subjectCodes: new Set(),
          subjectPrefixes: new Set(),
          classes: new Set(),
          grades: new Set(),
          busyByDayPeriod: new Set(),
          periodsPerDay: new Map(),
        };
        map.set(name, p);
      }
      return p;
    };

    scheduleItems.forEach((it) => {
      const name = (it.teacher || '').trim();
      if (!name || name === 'Unassigned' || name === '-') return;
      const p = ensure(name);
      const dayIdx = getWeekdayIndex(it.day);
      const periodStr = String(it.period || '').trim();
      if (dayIdx >= 0 && periodStr) {
        const slotKey = `${dayIdx}:${periodStr}`;
        if (!p.busyByDayPeriod.has(slotKey)) {
          p.busyByDayPeriod.add(slotKey);
          p.periodsPerDay.set(dayIdx, (p.periodsPerDay.get(dayIdx) || 0) + 1);
        }
      }
      if (it.subject) p.subjects.add(it.subject.trim().toLowerCase());
      if (it.subjectCode) {
        p.subjectCodes.add(it.subjectCode.trim().toUpperCase());
        const pref = extractSubjectPrefix(it.subjectCode);
        if (pref) p.subjectPrefixes.add(pref);
      }
      const ck = normalizeClassKey(it.classLevel);
      if (ck) p.classes.add(ck);
      const gp = extractGradePrefix(it.classLevel);
      if (gp) p.grades.add(gp);
    });
    return map;
  }, [scheduleItems]);

  // Past substitute counts per teacher (excluding cancelled) for fair rotation
  const pastSubCountMap = useMemo(() => {
    const counts = new Map<string, number>();
    assignments.forEach((a) => {
      if (a.status === 'cancelled') return;
      counts.set(a.substituteTeacher, (counts.get(a.substituteTeacher) || 0) + 1);
    });
    return counts;
  }, [assignments]);

  const leaveWeekdayIdx = getDateWeekdayIndex(leaveDate);
  const isWeekend = leaveWeekdayIdx === 0 || leaveWeekdayIdx === 6;

  // Absent teacher's classes on the selected date's weekday
  const absentPeriods = useMemo(() => {
    if (!selectedAbsentTeacher || leaveWeekdayIdx < 1 || leaveWeekdayIdx > 5) return [];
    const seen = new Set<string>();
    return scheduleItems
      .filter((it) => it.teacher === selectedAbsentTeacher && getWeekdayIndex(it.day) === leaveWeekdayIdx)
      .filter((it) => {
        const k = `${it.period}|${it.classLevel}|${it.subjectCode}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .sort((a, b) => Number(a.period) - Number(b.period));
  }, [scheduleItems, selectedAbsentTeacher, leaveWeekdayIdx]);

  // Map existing assignments for this date + absent teacher by period
  const existingForDateByPeriod = useMemo(() => {
    const map = new Map<string, SubstituteAssignmentRecord>();
    assignments.forEach((a) => {
      if (a.date === leaveDate && a.absentTeacher === selectedAbsentTeacher && a.status !== 'cancelled') {
        map.set(String(a.period), a);
      }
    });
    return map;
  }, [assignments, leaveDate, selectedAbsentTeacher]);

  // Teachers already booked as substitutes for OTHER teachers on this exact date & period
  const subBookedOnDatePeriod = useMemo(() => {
    const map = new Map<string, Set<string>>();
    assignments.forEach((a) => {
      if (a.date !== leaveDate || a.status === 'cancelled') return;
      const pKey = String(a.period);
      if (!map.has(pKey)) map.set(pKey, new Set());
      map.get(pKey)!.add(`${a.substituteTeacher}||${a.absentTeacher}`);
    });
    return map;
  }, [assignments, leaveDate]);

  // Compute ranked free candidates for a given period
  const getRankedCandidates = (item: SubScheduleItem): CandidateScore[] => {
    const periodStr = String(item.period || '').trim();
    const slotKey = `${leaveWeekdayIdx}:${periodStr}`;
    const absentIsForeign = isForeignTeacherName(selectedAbsentTeacher);
    const targetClass = normalizeClassKey(item.classLevel);
    const targetGrade = extractGradePrefix(item.classLevel);
    const targetCode = (item.subjectCode || '').trim().toUpperCase();
    const targetPrefix = extractSubjectPrefix(item.subjectCode);
    const targetSubject = (item.subject || '').trim().toLowerCase();
    const bookedSet = subBookedOnDatePeriod.get(periodStr);

    const candidates: CandidateScore[] = [];

    allTeachers.forEach((teacher) => {
      if (teacher === selectedAbsentTeacher) return;
      const profile = teacherProfiles.get(teacher);
      if (!profile) return;

      // Filter by candidate type toggle
      if (candidateTypeFilter === 'foreign' && !profile.isForeign) return;
      if (candidateTypeFilter === 'thai' && profile.isForeign) return;

      // Must be FREE in the regular timetable at this day & period
      if (profile.busyByDayPeriod.has(slotKey)) return;

      // Must NOT already be substituting for a DIFFERENT absent teacher on the same date & period
      if (bookedSet) {
        let busyWithOther = false;
        bookedSet.forEach((entry) => {
          const [subT, absT] = entry.split('||');
          if (subT === teacher && absT !== selectedAbsentTeacher) busyWithOther = true;
        });
        if (busyWithOther) return;
      }

      let score = 0;
      const tags: CandidateScore['tags'] = [];

      // 1. Teaches the exact same class (knows the students!)
      if (targetClass && profile.classes.has(targetClass)) {
        score += 35;
        tags.push({
          th: `สอนห้อง ${item.classLevel}`,
          en: `Teaches ${item.classLevel}`,
          tone: 'emerald',
        });
      } else if (targetGrade && profile.grades.has(targetGrade)) {
        score += 15;
        tags.push({
          th: `สอนระดับ ม.${targetGrade}`,
          en: `Teaches M.${targetGrade}`,
          tone: 'sky',
        });
      }

      // 2. Teaches same subject / course code
      const sameCode = Boolean(targetCode && profile.subjectCodes.has(targetCode));
      const sameSubj = Boolean(targetSubject && targetSubject !== '-' && profile.subjects.has(targetSubject));
      if (sameCode || sameSubj) {
        score += 35;
        tags.push({
          th: 'สอนวิชาเดียวกัน',
          en: 'Same Subject',
          tone: 'purple',
        });
      } else if (targetPrefix && profile.subjectPrefixes.has(targetPrefix)) {
        score += 10;
        tags.push({
          th: 'กลุ่มวิชาเดียวกัน',
          en: 'Same Dept',
          tone: 'purple',
        });
      }

      // 3. Same teacher group (Foreign ↔ Foreign or Thai ↔ Thai)
      if (profile.isForeign === absentIsForeign) {
        score += 20;
        tags.push({
          th: profile.isForeign ? 'ครูต่างชาติ' : 'ครูไทย',
          en: profile.isForeign ? 'Foreign Teacher' : 'Thai Teacher',
          tone: 'sky',
        });
      } else {
        tags.push({
          th: profile.isForeign ? 'ครูต่างชาติ' : 'ครูไทย',
          en: profile.isForeign ? 'Foreign Teacher' : 'Thai Teacher',
          tone: 'slate',
        });
      }

      // 4. Daily workload on that weekday
      const dailyLoad = profile.periodsPerDay.get(leaveWeekdayIdx) || 0;
      if (dailyLoad > 0) {
        score += 8; // already on campus teaching today
      }
      if (dailyLoad <= 2) score += 12;
      else if (dailyLoad <= 4) score += 6;

      // 5. Fair rotation (fewer past substitute periods this semester)
      const pastSubCount = pastSubCountMap.get(teacher) || 0;
      score += Math.max(0, 12 - pastSubCount * 3);

      candidates.push({
        teacher,
        isForeign: profile.isForeign,
        score,
        dailyLoad,
        pastSubCount,
        tags,
      });
    });

    return candidates.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.dailyLoad !== b.dailyLoad) return a.dailyLoad - b.dailyLoad;
      if (a.pastSubCount !== b.pastSubCount) return a.pastSubCount - b.pastSubCount;
      return a.teacher.localeCompare(b.teacher, 'th');
    });
  };

  // Assign a substitute teacher for a specific period
  const handleAssignSubstitute = async (item: SubScheduleItem, substituteName: string) => {
    const cleanSub = substituteName.trim().slice(0, 120);
    if (!cleanSub || !currentUser?.uid || !DATE_PATTERN.test(leaveDate)) return;
    const docId = makeAssignmentDocId(safeSemesterId, leaveDate, selectedAbsentTeacher, String(item.period));
    const existingById = assignments.find((a) => a.id === docId);
    if (existingById && !admin && existingById.createdBy !== currentUser.uid) {
      showToast(
        th
          ? 'คาบนี้ถูกบันทึกโดยผู้ใช้อื่น (เฉพาะผู้บันทึกหรือแอดมินจึงจะแก้ไขได้)'
          : 'This period was assigned by another user (creator or admin only)'
      );
      return;
    }
    const reasonObj = LEAVE_REASONS.find((r) => r.id === leaveReason);
    const reasonText = reasonObj ? (th ? reasonObj.th : reasonObj.en) : leaveReason;

    setSavingId(docId);
    try {
      if (existingById) {
        await updateDoc(doc(db, 'substitute_assignments', docId), {
          substituteTeacher: cleanSub,
          reason: reasonText.slice(0, 60),
          notes: leaveNotes.trim().slice(0, 500),
          status: 'assigned',
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'substitute_assignments', docId), {
          semesterId: safeSemesterId,
          date: leaveDate,
          day: (DAY_INDEX_TO_TH[leaveWeekdayIdx] || item.day || '').slice(0, 32),
          period: String(item.period || '').slice(0, 16),
          timeRange: (item.timeRange || '').slice(0, 40),
          absentTeacher: selectedAbsentTeacher.slice(0, 120),
          substituteTeacher: cleanSub,
          subjectCode: (item.subjectCode || '').slice(0, 40),
          subject: (item.subject || '').slice(0, 120),
          classLevel: (item.classLevel || '').slice(0, 40),
          room: (item.room || '').slice(0, 60),
          reason: reasonText.slice(0, 60),
          notes: leaveNotes.trim().slice(0, 500),
          status: 'assigned',
          createdBy: currentUser.uid,
          createdByName: (currentUser.displayName || currentUser.email || 'Coordinator').slice(0, 120),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if (accessToken) {
        void appendBackupRows(accessToken, 'substitute_assignments', [
          [
            formatBackupTimestamp(),
            safeSemesterId,
            leaveDate,
            (DAY_INDEX_TO_TH[leaveWeekdayIdx] || item.day || '').slice(0, 32),
            String(item.period || ''),
            item.timeRange || '',
            selectedAbsentTeacher,
            cleanSub,
            item.subjectCode || '',
            item.subject || '',
            item.classLevel || '',
            item.room || '',
            reasonText,
            'assigned',
            leaveNotes.trim(),
          ],
        ]);
      }
      showToast(
        th
          ? `จัด ${cleanSub} สอนแทนคาบ ${item.period} แล้ว`
          : `Assigned ${cleanSub} for Period ${item.period}`
      );
    } catch (err) {
      console.error('Failed to assign substitute:', err);
      try {
        handleFirestoreError(err, OperationType.WRITE, `substitute_assignments/${docId}`);
      } catch {
        // surfaced cleanly
      }
      showToast(th ? 'บันทึกการสอนแทนไม่สำเร็จ' : 'Could not save substitute assignment');
    } finally {
      setSavingId(null);
    }
  };

  const handleUpdateStatus = async (rec: SubstituteAssignmentRecord, status: 'assigned' | 'completed' | 'cancelled') => {
    setSavingId(rec.id);
    try {
      await updateDoc(doc(db, 'substitute_assignments', rec.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      if (accessToken) {
        void appendBackupRows(accessToken, 'substitute_assignments', [
          [
            formatBackupTimestamp(),
            rec.semesterId || safeSemesterId,
            rec.date,
            rec.day || '',
            rec.period || '',
            rec.timeRange || '',
            rec.absentTeacher || '',
            rec.substituteTeacher || '',
            rec.subjectCode || '',
            rec.subject || '',
            rec.classLevel || '',
            rec.room || '',
            rec.reason || '',
            status,
            rec.notes || '',
          ],
        ]);
      }
      showToast(th ? 'อัปเดตสถานะแล้ว' : 'Status updated');
    } catch (err) {
      console.error('Failed updating substitute status:', err);
      showToast(th ? 'อัปเดตสถานะไม่สำเร็จ (เฉพาะผู้บันทึกหรือแอดมิน)' : 'Update failed (creator or admin only)');
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteAssignment = async (rec: SubstituteAssignmentRecord) => {
    setSavingId(rec.id);
    try {
      await deleteDoc(doc(db, 'substitute_assignments', rec.id));
      showToast(th ? 'ลบรายการสอนแทนแล้ว' : 'Assignment removed');
    } catch (err) {
      console.error('Failed deleting substitute assignment:', err);
      showToast(th ? 'ลบไม่สำเร็จ (เฉพาะผู้บันทึกหรือแอดมิน)' : 'Delete failed (creator or admin only)');
    } finally {
      setSavingId(null);
    }
  };

  const handleCopyDayNotice = async () => {
    const dayAssigned = absentPeriods
      .map((item) => ({ item, rec: existingForDateByPeriod.get(String(item.period)) }))
      .filter((x) => Boolean(x.rec));

    if (dayAssigned.length === 0) {
      showToast(th ? 'ยังไม่ได้เลือกครูสอนแทนในวันนี้' : 'No substitutes assigned yet for this date');
      return;
    }

    const reasonObj = LEAVE_REASONS.find((r) => r.id === leaveReason);
    const reasonTxt = reasonObj ? (th ? reasonObj.th : reasonObj.en) : leaveReason;
    const header = th
      ? `📋 แจ้งจัดครูสอนแทน\nวันที่: ${formatThaiOrEnDate(leaveDate, true)}\nครูผู้ลา: ${selectedAbsentTeacher} (${reasonTxt})`
      : `📋 Substitute Teaching Notice\nDate: ${formatThaiOrEnDate(leaveDate, false)}\nAbsent Teacher: ${selectedAbsentTeacher} (${reasonTxt})`;

    const lines = dayAssigned.map(({ item, rec }) =>
      th
        ? `• คาบ ${item.period} (${item.timeRange || '-'}) | ชั้น ${item.classLevel} ห้อง ${item.room || '-'} | วิชา ${item.subjectCode} ${item.subject}\n  → ครูสอนแทน: ${rec!.substituteTeacher}`
        : `• Period ${item.period} (${item.timeRange || '-'}) | Class ${item.classLevel} Room ${item.room || '-'} | ${item.subjectCode} ${item.subject}\n  → Substitute: ${rec!.substituteTeacher}`
    );

    const footer = leaveNotes.trim() ? `\n${th ? 'หมายเหตุ' : 'Note'}: ${leaveNotes.trim()}` : '';
    const noticeText = `${header}\n\n${lines.join('\n')}${footer}`;
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(noticeText);
      showToast(th ? 'คัดลอกข้อความแจ้งสอนแทนแล้ว (วางส่งใน LINE ได้ทันที)' : 'Substitute notice copied to clipboard');
    } catch {
      showToast(th ? 'ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาตรวจสอบสิทธิ์คลิปบอร์ด' : 'Clipboard copy blocked by browser');
    }
  };

  // Export substitute history to Excel/Google Sheets (.xlsx) to archive off cloud
  const [confirmArchiveClean, setConfirmArchiveClean] = useState(false);
  const [cleaningArchive, setCleaningArchive] = useState(false);

  const handleExportHistorySheet = () => {
    const source = filteredHistory.length > 0 ? filteredHistory : assignments;
    if (source.length === 0) {
      showToast(th ? 'ยังไม่มีประวัติการสอนแทนสำหรับส่งออก' : 'No substitute history to export');
      return;
    }
    const header = th
      ? ['วันที่', 'วัน', 'คาบ', 'เวลา', 'ครูที่ลาหยุด', 'เหตุผล', 'ครูเข้าสอนแทน', 'ชั้น', 'ห้อง', 'รหัสวิชา', 'วิชา', 'สถานะ', 'หมายเหตุ', 'ผู้บันทึก']
      : ['Date', 'Day', 'Period', 'Time', 'Absent Teacher', 'Reason', 'Substitute Teacher', 'Class', 'Room', 'Subject Code', 'Subject', 'Status', 'Notes', 'Recorded By'];
    const rows: (string | number)[][] = [
      header,
      ...source.map((r) => [
        r.date,
        r.day,
        r.period,
        r.timeRange,
        r.absentTeacher,
        r.reason,
        r.substituteTeacher,
        r.classLevel,
        r.room,
        r.subjectCode,
        r.subject,
        r.status === 'completed'
          ? th
            ? 'สอนแทนแล้ว'
            : 'Completed'
          : r.status === 'cancelled'
          ? th
            ? 'ยกเลิก'
            : 'Cancelled'
          : th
          ? 'มอบหมายแล้ว'
          : 'Assigned',
        r.notes,
        r.createdByName,
      ]),
    ];
    const blob = rowsToXlsxBlob(rows, `SubHistory_${safeSemesterId}`);
    requestExport({
      filename: `substitute_history_${safeSemesterId}_${new Date().toISOString().slice(0, 10)}.xlsx`,
      blob,
      title: th ? 'ส่งออกประวัติการสอนแทน (Sheets / Excel)' : 'Export Substitute History (Sheets / Excel)',
    });
    showToast(th ? 'สร้างไฟล์ชีต (.xlsx) สำหรับเก็บสำรองแล้ว' : 'Created Sheets (.xlsx) archive file');
  };

  const archivableCount = useMemo(
    () => assignments.filter((a) => a.status === 'completed' || a.status === 'cancelled').length,
    [assignments]
  );

  const handleCleanupArchived = async () => {
    if (!admin) return;
    const targets = assignments.filter((a) => a.status === 'completed' || a.status === 'cancelled');
    if (targets.length === 0) return;
    setCleaningArchive(true);
    try {
      await Promise.all(targets.map((rec) => deleteDoc(doc(db, 'substitute_assignments', rec.id))));
      setConfirmArchiveClean(false);
      showToast(
        th
          ? `ล้างรายการที่เสร็จสิ้น/ยกเลิกออกจากคลาวด์แล้ว (${targets.length} รายการ)`
          : `Cleared ${targets.length} completed/cancelled records from cloud`
      );
    } catch (err) {
      console.error('Failed cleaning archived substitute assignments:', err);
      showToast(th ? 'ล้างข้อมูลบางรายการไม่สำเร็จ' : 'Could not clear archived records');
    } finally {
      setCleaningArchive(false);
    }
  };

  // Filtered history list
  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return assignments.filter((a) => {
      if (historyStatusFilter !== 'all' && a.status !== historyStatusFilter) return false;
      if (
        q &&
        !a.absentTeacher.toLowerCase().includes(q) &&
        !a.substituteTeacher.toLowerCase().includes(q) &&
        !a.classLevel.toLowerCase().includes(q) &&
        !a.date.includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [assignments, historySearch, historyStatusFilter]);

  const topSubstitutes = useMemo(() => {
    return Array.from(pastSubCountMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }, [pastSubCountMap]);

  const cardCls = dark
    ? 'bg-slate-900/90 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200/80 text-slate-900 shadow-sm';
  const subCls = dark ? 'text-slate-400' : 'text-slate-500';

  const jumpToNextWeekday = () => {
    const [y, m, d] = leaveDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    while (dt.getDay() === 0 || dt.getDay() === 6) dt.setDate(dt.getDate() + 1);
    const pad = (n: number) => String(n).padStart(2, '0');
    setLeaveDate(`${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`);
  };

  const tagToneCls = (tone: CandidateScore['tags'][number]['tone']) => {
    if (tone === 'emerald') return dark ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-700';
    if (tone === 'purple') return dark ? 'bg-purple-950/60 border-purple-700/60 text-purple-300' : 'bg-purple-50 border-purple-200 text-purple-700';
    if (tone === 'sky') return dark ? 'bg-sky-950/60 border-sky-700/60 text-sky-300' : 'bg-sky-50 border-sky-200 text-sky-700';
    if (tone === 'amber') return dark ? 'bg-amber-950/60 border-amber-700/60 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-700';
    return dark ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-slate-100 border-slate-200 text-slate-600';
  };

  const mapSubAssignmentToHistory = (r: SubstituteAssignmentRecord): HistoryRecord => {
    const statusLabel =
      r.status === 'completed'
        ? th
          ? 'สอนแทนแล้ว'
          : 'Completed'
        : r.status === 'cancelled'
        ? th
          ? 'ยกเลิก'
          : 'Cancelled'
        : th
        ? 'มอบหมายแล้ว'
        : 'Assigned';
    return {
      id: r.id,
      date: r.date || '',
      semester: r.semesterId,
      person: r.absentTeacher || r.substituteTeacher,
      status: r.status,
      statusLabel,
      title: `${r.absentTeacher} → ${r.substituteTeacher} (${th ? 'คาบ' : 'P'}${r.period})`,
      detail: [r.reason, r.notes].filter(Boolean).join(' · '),
      columns: [
        { label: th ? 'ครูสอนแทน' : 'Substitute', value: r.substituteTeacher || '—' },
        { label: th ? 'ชั้น/ห้อง' : 'Class/Room', value: [r.classLevel, r.room].filter(Boolean).join(' · ') || '—' },
        { label: th ? 'วิชา' : 'Subject', value: [r.subjectCode, r.subject].filter(Boolean).join(' ') || '—' },
        { label: th ? 'เวลา' : 'Time', value: r.timeRange || '—' },
      ],
      backupRowWithoutTimestamp: [
        r.semesterId || '',
        r.date || '',
        r.day || '',
        r.period || '',
        r.timeRange || '',
        r.absentTeacher || '',
        r.substituteTeacher || '',
        r.subjectCode || '',
        r.subject || '',
        r.classLevel || '',
        r.room || '',
        r.reason || '',
        r.status || 'assigned',
        r.notes || '',
      ],
    };
  };

  const subHistoryRecords = useMemo(
    () => assignments.map(mapSubAssignmentToHistory),
    [assignments, th]
  );

  const loadAllSubHistory = async (): Promise<HistoryRecord[]> => {
    try {
      const snap = await getDocs(
        query(collection(db, 'substitute_assignments'), where('semesterId', '>=', '2500-1'), limit(300))
      );
      return snap.docs
        .map((d) => mapSubAssignmentToHistory({ id: d.id, ...(d.data() as Omit<SubstituteAssignmentRecord, 'id'>) }))
        .sort((a, b) => b.date.localeCompare(a.date));
    } catch (err) {
      console.error('Failed loading full substitute history:', err);
      return subHistoryRecords;
    }
  };

  return (
    <div className="flex flex-col gap-3.5 sm:gap-5 text-left pb-8">
      <SectionBackupHistoryBar
        sectionKey="substitute_assignments"
        records={subHistoryRecords}
        loadAllHistory={loadAllSubHistory}
        accessToken={accessToken}
        user={propUser || currentUser}
        lang={lang}
        theme={theme}
        onNotify={showToast}
      />
      {/* Header Banner */}
      <div className={cn('p-4 sm:p-6 rounded-2xl sm:rounded-[2rem] border flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 sm:gap-4', cardCls)}>
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={cn(
              'w-10 h-10 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl flex items-center justify-center shrink-0',
              dark ? 'bg-teal-500/15 text-teal-300' : 'bg-teal-50 text-teal-600'
            )}
          >
            <UserCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h4 className="text-sm sm:text-lg font-black leading-tight">
              {th ? 'จัดหาครูสอนแทน' : 'Substitute Finder'}
            </h4>
            <p className={cn('text-[11px] sm:text-xs font-semibold mt-0.5 truncate', subCls)}>
              {th
                ? 'ดึงคาบสอนจริงและเรียงครูที่ว่างอัตโนมัติ (ครูไทย/ต่างชาติ)'
                : 'Pulls classes & ranks free teachers (Thai & Foreign)'}
            </p>
          </div>
        </div>

        {/* Mode Switcher */}
        <div
          className={cn(
            'grid grid-cols-2 sm:inline-flex items-center p-1 rounded-xl sm:rounded-2xl border w-full sm:w-auto',
            dark ? 'bg-slate-950 border-slate-800' : 'bg-slate-100/80 border-slate-200/80'
          )}
        >
          <button
            type="button"
            onClick={() => setMode('finder')}
            className={cn(
              'px-3 py-2 rounded-lg sm:rounded-xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all whitespace-nowrap',
              mode === 'finder'
                ? dark
                  ? 'bg-teal-600 text-white'
                  : 'bg-white text-teal-700 shadow-xs border border-teal-100'
                : subCls
            )}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>{th ? 'หาครูแทน' : 'Find Sub'}</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('history')}
            className={cn(
              'px-3 py-2 rounded-lg sm:rounded-xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all whitespace-nowrap',
              mode === 'history'
                ? dark
                  ? 'bg-purple-600 text-white'
                  : 'bg-white text-purple-700 shadow-xs border border-purple-100'
                : subCls
            )}
          >
            <History className="w-3.5 h-3.5 shrink-0" />
            <span>{th ? 'ประวัติ' : 'History'}</span>
            {assignments.length > 0 && (
              <span
                className={cn(
                  'px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums',
                  mode === 'history' && dark ? 'bg-white/20 text-white' : 'bg-purple-500 text-white'
                )}
              >
                {assignments.filter((a) => a.status !== 'cancelled').length}
              </span>
            )}
          </button>
        </div>
      </div>

      {toastMsg && (
        <div
          className={cn(
            'px-4 py-2.5 rounded-2xl border text-xs font-black flex items-center gap-2',
            dark ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-200' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          )}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* ===================== MODE 1: FINDER ===================== */}
      {mode === 'finder' && (
        <>
          {/* Selection Form Card */}
          <div className={cn('p-3.5 sm:p-5 rounded-2xl sm:rounded-[2rem] border', cardCls)}>
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3.5">
              {/* Absent Teacher Picker */}
              <div className="flex flex-col gap-1.5 col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-black opacity-80 whitespace-nowrap">
                    {th ? '1. ครูผู้ลา' : '1. Absent Teacher'}
                  </label>
                  <div className="inline-flex items-center gap-1 shrink-0">
                    {(['all', 'foreign', 'thai'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTeacherTypeFilter(t)}
                        className={cn(
                          'px-2 py-0.5 rounded-lg text-[10px] font-black border cursor-pointer transition-colors whitespace-nowrap',
                          teacherTypeFilter === t
                            ? 'bg-teal-600 text-white border-teal-600'
                            : dark
                            ? 'border-slate-700 text-slate-400 hover:text-slate-200'
                            : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                        )}
                      >
                        {t === 'all' ? (th ? 'ทั้งหมด' : 'All') : t === 'foreign' ? (th ? 'ต่างชาติ' : 'Foreign') : th ? 'ไทย' : 'Thai'}
                      </button>
                    ))}
                  </div>
                </div>
                <select
                  value={selectedAbsentTeacher}
                  onChange={(e) => setSelectedAbsentTeacher(e.target.value)}
                  className={cn(
                    'w-full h-10 px-3 rounded-xl border text-xs font-bold outline-none',
                    dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-slate-50/70 border-slate-200 text-slate-800 focus:bg-white focus:border-teal-400'
                  )}
                >
                  {filteredAbsentTeachers.map((name) => (
                    <option key={name} value={name}>
                      {name} {isForeignTeacherName(name) ? (th ? '(ต่างชาติ)' : '(Foreign)') : th ? '(ไทย)' : '(Thai)'}
                    </option>
                  ))}
                </select>
              </div>

              {/* Leave Date */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-black opacity-80 whitespace-nowrap">
                  {th ? '2. วันที่ลา' : '2. Leave Date'}
                </label>
                <div className="relative">
                  <input
                    type="date"
                    value={leaveDate}
                    onChange={(e) => setLeaveDate(e.target.value)}
                    className={cn(
                      'w-full h-10 px-2.5 sm:px-3 rounded-xl border text-xs font-bold outline-none',
                      dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-slate-50/70 border-slate-200 text-slate-800 focus:bg-white focus:border-teal-400'
                    )}
                  />
                </div>
              </div>

              {/* Leave Reason */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-black opacity-80 whitespace-nowrap">
                  {th ? '3. เหตุผล' : '3. Reason'}
                </label>
                <select
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  className={cn(
                    'w-full h-10 px-2.5 sm:px-3 rounded-xl border text-xs font-bold outline-none',
                    dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-slate-50/70 border-slate-200 text-slate-800 focus:bg-white focus:border-teal-400'
                  )}
                >
                  {LEAVE_REASONS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {th ? r.th : r.en}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Optional Note + Candidate Filter + Copy Notice Bar */}
            <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <input
                type="text"
                maxLength={500}
                value={leaveNotes}
                onChange={(e) => setLeaveNotes(e.target.value)}
                placeholder={th ? 'โน้ตฝากงาน (เช่น ใบงานอยู่บนโต๊ะ...)' : 'Note (e.g. worksheets on desk...)'}
                className={cn(
                  'w-full sm:flex-1 h-9 px-3 rounded-xl border text-xs font-semibold outline-none',
                  dark ? 'bg-slate-950 border-slate-700 text-slate-200' : 'bg-slate-50/60 border-slate-200 text-slate-700 focus:bg-white'
                )}
              />

              <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                <div className="inline-flex items-center gap-1">
                  <span className={cn('text-[11px] font-black mr-0.5 hidden sm:inline', subCls)}>
                    {th ? 'กรอง:' : 'Filter:'}
                  </span>
                  {(['all', 'foreign', 'thai'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setCandidateTypeFilter(t)}
                      className={cn(
                        'px-2.5 py-1.5 rounded-xl text-[11px] font-black border cursor-pointer transition-colors whitespace-nowrap',
                        candidateTypeFilter === t
                          ? 'bg-purple-600 text-white border-purple-600'
                          : dark
                          ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      )}
                    >
                      {t === 'all' ? (th ? 'ทุกคน' : 'All') : t === 'foreign' ? (th ? 'ต่างชาติ' : 'Foreign') : th ? 'ไทย' : 'Thai'}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleCopyDayNotice}
                  className={cn(
                    'h-9 px-3 rounded-xl text-xs font-black border inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors shrink-0 whitespace-nowrap',
                    dark
                      ? 'border-teal-700/60 bg-teal-950/40 text-teal-200 hover:bg-teal-900/50'
                      : 'border-teal-200 bg-teal-50 text-teal-700 hover:bg-teal-100'
                  )}
                >
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                  <span>{th ? 'คัดลอกแจ้ง' : 'Copy'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Weekend / Empty State OR Period Cards */}
          {isWeekend ? (
            <div className={cn('p-8 rounded-[2rem] border text-center flex flex-col items-center gap-3', cardCls)}>
              <Calendar className="w-9 h-9 text-amber-500" />
              <div className="text-sm font-black">
                {th
                  ? `วันที่เลือกตรงกับวัน${DAY_INDEX_TO_TH[leaveWeekdayIdx]} (วันหยุดสุดสัปดาห์)`
                  : `Selected date is ${DAY_INDEX_TO_EN[leaveWeekdayIdx]} (Weekend)`}
              </div>
              <button
                type="button"
                onClick={jumpToNextWeekday}
                className="px-4 py-2 rounded-xl text-xs font-black bg-teal-600 text-white hover:bg-teal-700 cursor-pointer"
              >
                {th ? 'ข้ามไปยังวันจันทร์ถัดไป' : 'Jump to Next Monday'}
              </button>
            </div>
          ) : absentPeriods.length === 0 ? (
            <div className={cn('p-8 rounded-[2rem] border text-center flex flex-col items-center gap-2', cardCls)}>
              <CheckCircle2 className="w-9 h-9 text-emerald-500" />
              <div className="text-sm font-black">
                {th
                  ? `${selectedAbsentTeacher} ไม่มีคาบสอนในวัน${DAY_INDEX_TO_TH[leaveWeekdayIdx]}`
                  : `${selectedAbsentTeacher} has no scheduled classes on ${DAY_INDEX_TO_EN[leaveWeekdayIdx]}`}
              </div>
              <p className={cn('text-xs font-semibold', subCls)}>
                {th ? 'ไม่จำเป็นต้องจัดครูสอนแทนในวันนี้' : 'No substitute coverage needed on this day'}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {/* Summary Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex flex-wrap items-center gap-2 text-xs font-black">
                  <UserMinus className="w-4 h-4 text-rose-500" />
                  <span>
                    {th
                      ? `คาบสอนของ ${selectedAbsentTeacher} วัน${DAY_INDEX_TO_TH[leaveWeekdayIdx]} (${formatThaiOrEnDate(leaveDate, true)})`
                      : `${selectedAbsentTeacher}'s classes on ${DAY_INDEX_TO_EN[leaveWeekdayIdx]} (${formatThaiOrEnDate(leaveDate, false)})`}
                  </span>
                </div>
                <span
                  className={cn(
                    'px-3 py-1 rounded-full text-[11px] font-black border',
                    dark ? 'bg-teal-950/50 border-teal-800 text-teal-300' : 'bg-teal-50 border-teal-200 text-teal-700'
                  )}
                >
                  {th
                    ? `จัดสอนแทนแล้ว ${Array.from(existingForDateByPeriod.values()).length} / ${absentPeriods.length} คาบ`
                    : `Assigned ${Array.from(existingForDateByPeriod.values()).length} / ${absentPeriods.length} periods`}
                </span>
              </div>

              {/* Each Period Card */}
              {absentPeriods.map((item) => {
                const pKey = String(item.period);
                const assignedRec = existingForDateByPeriod.get(pKey);
                const candidates = getRankedCandidates(item);
                const isExpanded = !!expandedPeriods[pKey];
                const visibleCandidates = isExpanded ? candidates : candidates.slice(0, 6);
                const customVal = customSubInputs[pKey] || '';
                const docId = makeAssignmentDocId(safeSemesterId, leaveDate, selectedAbsentTeacher, pKey);
                const isBusy = savingId === docId || (assignedRec && savingId === assignedRec.id);

                return (
                  <div
                    key={`${pKey}-${item.classLevel}-${item.subjectCode}`}
                    className={cn(
                      'rounded-[1.75rem] border p-4 sm:p-5 transition-all',
                      assignedRec
                        ? dark
                          ? 'bg-emerald-950/15 border-emerald-800/70'
                          : 'bg-emerald-50/25 border-emerald-200'
                        : cardCls
                    )}
                  >
                    {/* Period Info Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-100 dark:border-slate-800">
                      <div className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1">
                        <div
                          className={cn(
                            'w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl flex flex-col items-center justify-center shrink-0 font-black border',
                            assignedRec
                              ? dark
                                ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300'
                                : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                              : dark
                              ? 'bg-pink-950/50 border-pink-800 text-pink-300'
                              : 'bg-pink-50 border-pink-200 text-pink-700'
                          )}
                        >
                          <span className="text-[8.5px] uppercase opacity-75">{th ? 'คาบ' : 'P.'}</span>
                          <span className="text-sm sm:text-base leading-none tabular-nums">{item.period}</span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                              <span className="text-xs sm:text-sm font-black truncate">
                                {item.subjectCode ? `${item.subjectCode} · ` : ''}
                                {item.subject || (th ? 'ไม่ระบุวิชา' : 'Subject')}
                              </span>
                              <span
                                className={cn(
                                  'text-[11px] font-black whitespace-nowrap',
                                  dark ? 'text-purple-300' : 'text-purple-600'
                                )}
                              >
                                ({item.classLevel})
                              </span>
                            </div>
                            {!assignedRec && (
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded-lg text-[10px] font-black border whitespace-nowrap shrink-0 sm:hidden',
                                  dark ? 'bg-amber-950/50 border-amber-800/60 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-700'
                                )}
                              >
                                {th ? 'รอสอนแทน' : 'Needs Sub'}
                              </span>
                            )}
                          </div>
                          <div className={cn('flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1 text-[11px] font-semibold', subCls)}>
                            <span className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
                              <Clock className="w-3 h-3 shrink-0" />
                              {item.timeRange || '-'}
                            </span>
                            <span className="inline-flex items-center gap-1 whitespace-nowrap">
                              <MapPin className="w-3 h-3 shrink-0" />
                              {th ? `ห้อง ${item.room || '-'}` : `Rm ${item.room || '-'}`}
                            </span>
                            <span className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
                              <Users className="w-3 h-3 shrink-0" />
                              {th ? `ว่าง ${candidates.length} คน` : `${candidates.length} free`}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Assigned Box or Desktop Status */}
                      {assignedRec ? (
                        <div
                          className={cn(
                            'px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl sm:rounded-2xl border flex items-center justify-between sm:justify-start gap-2 shrink-0',
                            dark
                              ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-200'
                              : 'bg-white border-emerald-300 text-emerald-800 shadow-2xs'
                          )}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                            <div className="text-left min-w-0">
                              <div className="text-[9.5px] font-bold opacity-75">{th ? 'ผู้สอนแทน' : 'Substitute'}</div>
                              <div className="text-xs font-black truncate">{assignedRec.substituteTeacher}</div>
                            </div>
                          </div>
                          {admin || assignedRec.createdBy === currentUser?.uid ? (
                            <button
                              type="button"
                              disabled={!!isBusy}
                              onClick={() => handleDeleteAssignment(assignedRec)}
                              className="p-1.5 rounded-lg hover:bg-rose-500/15 text-rose-500 cursor-pointer shrink-0"
                              title={th ? 'ยกเลิกผู้สอนแทนคาบนี้' : 'Remove assignment'}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <span
                              className="p-1 rounded-lg opacity-60 shrink-0"
                              title={
                                th
                                  ? `บันทึกโดย ${assignedRec.createdByName || 'ผู้ใช้อื่น'} (เฉพาะผู้บันทึกหรือแอดมินจึงแก้ไขได้)`
                                  : `Assigned by ${assignedRec.createdByName || 'another user'}`
                              }
                            >
                              <Lock className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </div>
                      ) : (
                        <span
                          className={cn(
                            'hidden sm:inline-flex px-2.5 py-1 rounded-lg text-[11px] font-black border whitespace-nowrap shrink-0',
                            dark ? 'bg-amber-950/50 border-amber-800/60 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-700'
                          )}
                        >
                          {th ? 'รอสอนแทน' : 'Needs Sub'}
                        </span>
                      )}
                    </div>

                    {/* Ranked Candidates Grid */}
                    <div className="mt-3">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className={cn('text-[11px] font-black flex items-center gap-1.5 min-w-0 truncate', subCls)}>
                          <Sparkles className="w-3.5 h-3.5 text-teal-500 shrink-0" />
                          <span className="truncate">
                            {th ? 'ครูว่าง (แตะเพื่อเลือก)' : 'Free teachers · tap to assign'}
                          </span>
                        </span>
                        {candidates.length > 6 && (
                          <button
                            type="button"
                            onClick={() => setExpandedPeriods((prev) => ({ ...prev, [pKey]: !prev[pKey] }))}
                            className="text-[11px] font-black text-purple-600 dark:text-purple-300 inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <span>
                              {isExpanded
                                ? th
                                  ? 'ย่อ'
                                  : 'Less'
                                : th
                                ? `ทั้งหมด (${candidates.length})`
                                : `All (${candidates.length})`}
                            </span>
                            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>
                        )}
                      </div>

                      {candidates.length === 0 ? (
                        <div className={cn('p-4 rounded-xl border text-xs font-bold flex items-center gap-2', subCls, dark ? 'border-slate-800' : 'border-slate-200')}>
                          <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
                          <span>
                            {th
                              ? 'ไม่พบครูที่ว่างตามตัวกรองนี้ (ลองเปลี่ยนตัวกรองเป็น "ทุกคน" หรือกรอกชื่อครูสอนแทนด้านล่าง)'
                              : 'No free teachers match this filter (try switching filter to "All" or enter a name below)'}
                          </span>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {visibleCandidates.map((cand, idx) => {
                            const isSelected = assignedRec?.substituteTeacher === cand.teacher;
                            const canEditPeriod = !assignedRec || admin || assignedRec.createdBy === currentUser?.uid;
                            return (
                              <button
                                key={cand.teacher}
                                type="button"
                                disabled={!!isBusy || !canEditPeriod}
                                onClick={() => handleAssignSubstitute(item, cand.teacher)}
                                className={cn(
                                  'p-3 rounded-2xl border text-left transition-all flex flex-col gap-1.5 relative group',
                                  canEditPeriod ? 'cursor-pointer active:scale-[0.99]' : 'cursor-not-allowed opacity-70',
                                  isSelected
                                    ? dark
                                      ? 'bg-emerald-950/60 border-emerald-500 ring-1 ring-emerald-500'
                                      : 'bg-emerald-50 border-emerald-400 ring-1 ring-emerald-400'
                                    : dark
                                    ? 'bg-slate-950/60 border-slate-800 hover:border-teal-500/70 hover:bg-slate-900'
                                    : 'bg-white border-slate-200/90 hover:border-teal-400 hover:bg-teal-50/20'
                                )}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span
                                      className={cn(
                                        'w-5 h-5 rounded-full text-[10px] font-black flex items-center justify-center shrink-0',
                                        idx === 0
                                          ? 'bg-teal-600 text-white'
                                          : idx < 3
                                          ? dark
                                            ? 'bg-purple-900 text-purple-200'
                                            : 'bg-purple-100 text-purple-700'
                                          : dark
                                          ? 'bg-slate-800 text-slate-400'
                                          : 'bg-slate-100 text-slate-500'
                                      )}
                                    >
                                      {idx + 1}
                                    </span>
                                    <span className="text-xs font-black truncate">{cand.teacher}</span>
                                  </div>
                                  {isSelected ? (
                                    <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                                  ) : (
                                    idx === 0 && (
                                      <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-teal-600 text-white shrink-0">
                                        {th ? 'แนะนำ' : 'Best'}
                                      </span>
                                    )
                                  )}
                                </div>

                                <div className="flex flex-wrap gap-1">
                                  {cand.tags.slice(0, 3).map((tg, i) => (
                                    <span
                                      key={i}
                                      className={cn('px-1.5 py-0.5 rounded-md text-[9.5px] font-bold border', tagToneCls(tg.tone))}
                                    >
                                      {th ? tg.th : tg.en}
                                    </span>
                                  ))}
                                </div>

                                <div className={cn('text-[10px] font-semibold flex items-center justify-between pt-0.5', subCls)}>
                                  <span>{th ? `วันนี้มี ${cand.dailyLoad} คาบ` : `${cand.dailyLoad} periods today`}</span>
                                  <span>{th ? `แทนแล้ว ${cand.pastSubCount} ครั้ง` : `${cand.pastSubCount} subs`}</span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Custom / Unlisted Substitute Input */}
                      {(!assignedRec || admin || assignedRec.createdBy === currentUser?.uid) && (
                        <div className="mt-3 flex items-center gap-2">
                          <input
                            type="text"
                            maxLength={120}
                            value={customVal}
                            onChange={(e) => setCustomSubInputs((prev) => ({ ...prev, [pKey]: e.target.value }))}
                            placeholder={th ? 'หรือพิมพ์ชื่อครูสอนแทนอื่น...' : 'Or type another substitute name...'}
                            className={cn(
                              'flex-1 max-w-xs h-8 px-3 rounded-xl border text-[11px] font-semibold outline-none',
                              dark ? 'bg-slate-950 border-slate-700 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-700 focus:bg-white'
                            )}
                          />
                          <button
                            type="button"
                            disabled={!customVal.trim() || !!isBusy}
                            onClick={() => {
                              handleAssignSubstitute(item, customVal);
                              setCustomSubInputs((prev) => ({ ...prev, [pKey]: '' }));
                            }}
                            className="h-8 px-3 rounded-xl text-[11px] font-black bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-40 cursor-pointer"
                          >
                            {th ? 'เลือกชื่อนี้' : 'Assign'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ===================== MODE 2: HISTORY ===================== */}
      {mode === 'history' && (
        <div className="flex flex-col gap-4">
          {/* History KPI & Fairness Strip */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <div className={cn('rounded-2xl border p-4 flex items-center justify-between', cardCls)}>
              <div>
                <div className={cn('text-[11px] font-black', subCls)}>{th ? 'จำนวนคาบสอนแทนทั้งหมด (เทอมนี้)' : 'Total Substitute Periods'}</div>
                <div className="text-2xl font-black text-purple-600 dark:text-purple-400 mt-1 tabular-nums">
                  {assignments.filter((a) => a.status !== 'cancelled').length}
                </div>
              </div>
              <History className="w-7 h-7 text-purple-400 opacity-70" />
            </div>

            <div className={cn('rounded-2xl border p-4 flex items-center justify-between', cardCls)}>
              <div>
                <div className={cn('text-[11px] font-black', subCls)}>{th ? 'สอนแทนเสร็จสิ้นแล้ว' : 'Completed'}</div>
                <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                  {assignments.filter((a) => a.status === 'completed').length}
                </div>
              </div>
              <CheckCircle2 className="w-7 h-7 text-emerald-400 opacity-70" />
            </div>

            <div className={cn('rounded-2xl border p-4', cardCls)}>
              <div className={cn('text-[11px] font-black flex items-center gap-1.5 mb-1.5', subCls)}>
                <Award className="w-3.5 h-3.5 text-amber-500" />
                <span>{th ? 'สถิติผู้เข้าสอนแทน (เพื่อเกลี่ยภาระงาน)' : 'Substitute Count (Fair Rotation)'}</span>
              </div>
              {topSubstitutes.length === 0 ? (
                <div className={cn('text-xs font-semibold', subCls)}>{th ? 'ยังไม่มีประวัติในภาคเรียนนี้' : 'No history yet this semester'}</div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {topSubstitutes.map(([name, cnt]) => (
                    <span
                      key={name}
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[10px] font-black border',
                        dark ? 'bg-slate-800 border-slate-700 text-slate-200' : 'bg-purple-50 border-purple-200 text-purple-700'
                      )}
                    >
                      {name} · {cnt}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* History Table Card */}
          <div className={cn('rounded-[2rem] border overflow-hidden', cardCls)}>
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-xs">
                <Search className={cn('w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2', subCls)} />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder={th ? 'ค้นหาชื่อครู / ห้อง / วันที่...' : 'Search teacher, class, date...'}
                  className={cn(
                    'w-full h-9 pl-8 pr-3 rounded-xl border text-xs font-bold outline-none',
                    dark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-slate-50 border-slate-200 text-slate-800 focus:bg-white'
                  )}
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'assigned', 'completed', 'cancelled'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setHistoryStatusFilter(st)}
                    className={cn(
                      'px-2.5 py-1 rounded-xl text-[11px] font-black border cursor-pointer transition-colors',
                      historyStatusFilter === st
                        ? 'bg-purple-600 text-white border-purple-600'
                        : dark
                        ? 'border-slate-700 text-slate-300'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    )}
                  >
                    {st === 'all'
                      ? th
                        ? 'ทั้งหมด'
                        : 'All'
                      : st === 'assigned'
                      ? th
                        ? 'มอบหมายแล้ว'
                        : 'Assigned'
                      : st === 'completed'
                      ? th
                        ? 'เสร็จสิ้น'
                        : 'Completed'
                      : th
                      ? 'ยกเลิก'
                      : 'Cancelled'}
                  </button>
                ))}

                <button
                  type="button"
                  disabled={assignments.length === 0}
                  onClick={handleExportHistorySheet}
                  className="px-2.5 py-1 rounded-xl text-[11px] font-black bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer ml-1"
                  title={th ? 'ส่งออกประวัติเก็บลงไฟล์ Excel / Google Sheets เพื่อลดพื้นที่คลาวด์' : 'Export history to Sheets (.xlsx) to save cloud storage'}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>{th ? 'ส่งออก Sheets' : 'Export Sheets'}</span>
                </button>

                {admin && archivableCount > 0 && (
                  confirmArchiveClean ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={cleaningArchive}
                        onClick={handleCleanupArchived}
                        className="px-2.5 py-1 rounded-xl text-[11px] font-black bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                      >
                        {cleaningArchive
                          ? th
                            ? 'กำลังล้าง...'
                            : 'Clearing...'
                          : th
                          ? `ยืนยันล้าง (${archivableCount})`
                          : `Confirm Clear (${archivableCount})`}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmArchiveClean(false)}
                        className={cn(
                          'px-2 py-1 rounded-xl text-[11px] font-black border cursor-pointer',
                          dark ? 'border-slate-700 text-slate-300' : 'border-slate-200 text-slate-600'
                        )}
                      >
                        {th ? 'ยกเลิก' : 'Cancel'}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmArchiveClean(true)}
                      className={cn(
                        'px-2.5 py-1 rounded-xl text-[11px] font-black border inline-flex items-center gap-1 cursor-pointer',
                        dark
                          ? 'border-rose-800/60 text-rose-300 hover:bg-rose-950/50'
                          : 'border-rose-200 text-rose-600 hover:bg-rose-50'
                      )}
                      title={th ? 'ล้างรายการที่เสร็จ/ยกเลิกออกจากคลาวด์หลังส่งออกเป็นชีตแล้ว' : 'Clear completed/cancelled items after exporting to Sheets'}
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{th ? `ล้างรายการเก่า (${archivableCount})` : `Clear Old (${archivableCount})`}</span>
                    </button>
                  )
                )}
              </div>
            </div>

            {filteredHistory.length === 0 ? (
              <div className="p-10 text-center">
                <History className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                <p className={cn('text-xs font-bold', subCls)}>
                  {th ? 'ยังไม่มีประวัติการสอนแทนที่ตรงกับเงื่อนไข' : 'No substitute history records yet'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs min-w-[820px]">
                  <thead>
                    <tr className={dark ? 'bg-slate-800 text-slate-300' : 'bg-purple-50 text-purple-900'}>
                      <th className="text-left font-black pl-5 pr-3 py-2.5">{th ? 'วันที่ / คาบ' : 'Date / Period'}</th>
                      <th className="text-left font-black px-3 py-2.5">{th ? 'ครูที่ลาหยุด' : 'Absent Teacher'}</th>
                      <th className="text-left font-black px-3 py-2.5">{th ? 'ครูเข้าสอนแทน' : 'Substitute'}</th>
                      <th className="text-center font-black px-3 py-2.5">{th ? 'ชั้น / ห้อง / วิชา' : 'Class / Subject'}</th>
                      <th className="text-center font-black px-3 py-2.5">{th ? 'สถานะ' : 'Status'}</th>
                      <th className="text-center font-black pl-3 pr-5 py-2.5">{th ? 'จัดการ' : 'Action'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredHistory.map((rec) => {
                      const canModify = admin || rec.createdBy === currentUser?.uid;
                      const isBusy = savingId === rec.id;
                      return (
                        <tr
                          key={rec.id}
                          className={cn(
                            'border-t transition-colors',
                            dark ? 'border-slate-800 hover:bg-slate-800/40' : 'border-slate-100 hover:bg-purple-50/40'
                          )}
                        >
                          <td className="pl-5 pr-3 py-2.5 whitespace-nowrap">
                            <div className="font-black">{formatThaiOrEnDate(rec.date, th)}</div>
                            <div className={cn('text-[10px] font-bold', subCls)}>
                              {th ? `คาบ ${rec.period}` : `Period ${rec.period}`} {rec.timeRange ? `· ${rec.timeRange}` : ''}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-black">{rec.absentTeacher}</div>
                            {rec.reason && <div className={cn('text-[10px] font-semibold', subCls)}>{rec.reason}</div>}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-black text-teal-600 dark:text-teal-300">{rec.substituteTeacher}</div>
                            {rec.notes && <div className={cn('text-[10px] font-semibold truncate max-w-[180px]', subCls)}>{rec.notes}</div>}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <div className="font-black">
                              {rec.classLevel} {rec.room ? `· ${rec.room}` : ''}
                            </div>
                            <div className={cn('text-[10px] font-semibold', subCls)}>
                              {[rec.subjectCode, rec.subject].filter(Boolean).join(' ')}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <span
                              className={cn(
                                'px-2.5 py-0.5 rounded-full text-[10px] font-black border whitespace-nowrap',
                                rec.status === 'completed'
                                  ? dark
                                    ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300'
                                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                  : rec.status === 'cancelled'
                                  ? dark
                                    ? 'bg-slate-800 border-slate-700 text-slate-400'
                                    : 'bg-slate-100 border-slate-200 text-slate-500'
                                  : dark
                                  ? 'bg-sky-950/60 border-sky-700 text-sky-300'
                                  : 'bg-sky-50 border-sky-200 text-sky-700'
                              )}
                            >
                              {rec.status === 'completed'
                                ? th
                                  ? 'สอนแทนแล้ว'
                                  : 'Completed'
                                : rec.status === 'cancelled'
                                ? th
                                  ? 'ยกเลิก'
                                  : 'Cancelled'
                                : th
                                ? 'มอบหมายแล้ว'
                                : 'Assigned'}
                            </span>
                          </td>
                          <td className="pl-3 pr-5 py-2.5 text-center">
                            {canModify ? (
                              <div className="inline-flex items-center justify-center gap-1.5">
                                {rec.status !== 'completed' && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleUpdateStatus(rec, 'completed')}
                                    className={cn(
                                      'px-2 py-1 rounded-lg text-[10px] font-black border cursor-pointer',
                                      dark
                                        ? 'border-emerald-700/70 text-emerald-300 hover:bg-emerald-950/50'
                                        : 'border-emerald-300 text-emerald-700 hover:bg-emerald-50'
                                    )}
                                  >
                                    {th ? 'เสร็จสิ้น' : 'Done'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleDeleteAssignment(rec)}
                                  className={cn(
                                    'p-1.5 rounded-lg border cursor-pointer',
                                    dark
                                      ? 'border-rose-800/60 text-rose-300 hover:bg-rose-950/50'
                                      : 'border-rose-200 text-rose-600 hover:bg-rose-50'
                                  )}
                                  title={th ? 'ลบรายการ' : 'Delete'}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <span className={cn('text-[10px] font-semibold', subCls)}>—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
