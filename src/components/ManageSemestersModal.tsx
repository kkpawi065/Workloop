import React, { useState, useEffect, useId } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, 
  Plus, 
  Edit3, 
  Check, 
  CheckCircle2, 
  AlertCircle, 
  Loader2, 
  Calendar, 
  Layers, 
  FileSpreadsheet, 
  Folder, 
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  ArrowLeft
} from 'lucide-react';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { 
  Semester, 
  BUILT_IN_SEMESTERS, 
  LEGACY_SEMESTER_ID, 
  semesterLabel, 
  isValidSheetId,
  isValidEvaluationFormUrl,
  isValidHttpsUrl
} from '../constants/semesters';
import { fetchSpreadsheetData } from '../services/sheetsService';

export function parseSpreadsheetInput(raw: string): { sheetId: string; gid?: string } {
  const trimmed = (raw || '').trim();
  if (!trimmed) return { sheetId: '' };

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{20,100})/);
  const sheetId = urlMatch ? urlMatch[1] : trimmed;

  const gidMatch = trimmed.match(/[?#&]gid=([0-9]+)/);
  const gid = gidMatch ? gidMatch[1] : undefined;

  return { sheetId, gid };
}

export function parseDriveFolderInput(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const folderMatch = trimmed.match(/\/folders\/([A-Za-z0-9_-]{20,100})/);
  return folderMatch ? folderMatch[1] : trimmed;
}

interface ManageSemestersModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme: 'light' | 'dark';
  lang: 'th' | 'en';
  accessToken: string;
  semesters: Semester[];
  user: any;
  onSelectSemester?: (id: string) => void;
  selectedSemesterId?: string;
  startInEditId?: string | null;
}

export default function ManageSemestersModal({
  isOpen,
  onClose,
  theme,
  lang,
  accessToken,
  semesters,
  user,
  onSelectSemester,
  selectedSemesterId,
  startInEditId
}: ManageSemestersModalProps) {
  const [view, setView] = useState<'list' | 'form'>('list');
  const [editingSemesterId, setEditingSemesterId] = useState<string | null>(null);

  // Form states
  const [year, setYear] = useState<number>(() => new Date().getFullYear() + 543);
  const [term, setTerm] = useState<number>(1);
  const [teacherSheetInput, setTeacherSheetInput] = useState('');
  const [studentSheetInput, setStudentSheetInput] = useState('');
  const [studentGidInput, setStudentGidInput] = useState('');
  const [scheduleSheetInput, setScheduleSheetInput] = useState('');
  const [scheduleGidInput, setScheduleGidInput] = useState('');
  const [folderInput, setFolderInput] = useState('');
  const [teacherFolderInput, setTeacherFolderInput] = useState('');
  const [evalFormInput, setEvalFormInput] = useState('');
  const [studentFormInput, setStudentFormInput] = useState('');
  const [attendanceInput, setAttendanceInput] = useState('');
  const [extraLinksInput, setExtraLinksInput] = useState<{ label: string; url: string }[]>([]);

  // Parsed states preview
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState('');

  // Test connection state
  const [testStatus, setTestStatus] = useState<{
    teacher?: 'testing' | 'success' | 'error';
    student?: 'testing' | 'success' | 'error';
    schedule?: 'testing' | 'success' | 'error';
    teacherError?: string;
    studentError?: string;
    scheduleError?: string;
    message?: string;
  }>({});

  const titleId = useId();

  // Reset form or populate for edit
  const resetForm = () => {
    setYear(new Date().getFullYear() + 543);
    setTerm(1);
    setTeacherSheetInput('');
    setStudentSheetInput('');
    setStudentGidInput('');
    setScheduleSheetInput('');
    setScheduleGidInput('');
    setFolderInput('');
    setTeacherFolderInput('');
    setEvalFormInput('');
    setStudentFormInput('');
    setAttendanceInput('');
    setExtraLinksInput([]);
    setErrors({});
    setTestStatus({});
    setEditingSemesterId(null);
  };

  const startEdit = (sem: Semester) => {
    setEditingSemesterId(sem.id);
    setYear(sem.year);
    setTerm(sem.term);
    setTeacherSheetInput(sem.teacherSheetId);
    setStudentSheetInput(sem.studentSheetId);
    setStudentGidInput(sem.studentGid || '');
    setScheduleSheetInput(sem.scheduleSheetId);
    setScheduleGidInput(sem.scheduleGid || '');
    setFolderInput(sem.studentImagesFolderId || '');
    setTeacherFolderInput(sem.teacherImagesFolderId || '');
    setEvalFormInput(sem.evaluationFormUrl || '');
    setStudentFormInput(sem.studentFormUrl || '');
    setAttendanceInput(sem.attendanceUrl || '');
    setExtraLinksInput((sem.extraLinks || []).map(x => ({ label: x.label, url: x.url })));
    setErrors({});
    setTestStatus({});
    setView('form');
  };

  // Open straight into the edit form of a given semester (used by the Manage menu)
  useEffect(() => {
    if (!isOpen || !startInEditId) return;
    const sem = semesters.find(x => x.id === startInEditId);
    if (sem) startEdit(sem);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, startInEditId]);

  // Esc key closes modal
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Handle URL parsing on paste or blur
  const handleTeacherBlur = () => {
    const { sheetId } = parseSpreadsheetInput(teacherSheetInput);
    if (sheetId && sheetId !== teacherSheetInput) {
      setTeacherSheetInput(sheetId);
    }
  };

  const handleStudentBlur = () => {
    const { sheetId, gid } = parseSpreadsheetInput(studentSheetInput);
    if (sheetId && sheetId !== studentSheetInput) {
      setStudentSheetInput(sheetId);
    }
    if (gid && !studentGidInput) {
      setStudentGidInput(gid);
    }
  };

  const handleScheduleBlur = () => {
    const { sheetId, gid } = parseSpreadsheetInput(scheduleSheetInput);
    if (sheetId && sheetId !== scheduleSheetInput) {
      setScheduleSheetInput(sheetId);
    }
    if (gid && !scheduleGidInput) {
      setScheduleGidInput(gid);
    }
  };

  const handleFolderBlur = () => {
    const parsed = parseDriveFolderInput(folderInput);
    if (parsed && parsed !== folderInput) {
      setFolderInput(parsed);
    }
  };

  // Test connections to sheets
  const handleTestConnection = async () => {
    const { sheetId: tId } = parseSpreadsheetInput(teacherSheetInput);
    const { sheetId: sId, gid: sGidAuto } = parseSpreadsheetInput(studentSheetInput);
    const sGid = studentGidInput || sGidAuto;
    const { sheetId: scId, gid: scGidAuto } = parseSpreadsheetInput(scheduleSheetInput);
    const scGid = scheduleGidInput || scGidAuto;

    const newErrors: Record<string, string> = {};
    if (!isValidSheetId(tId)) newErrors.teacher = lang === 'th' ? 'รหัสชีตไม่ถูกต้อง' : 'Invalid Sheet ID';
    if (!isValidSheetId(sId)) newErrors.student = lang === 'th' ? 'รหัสชีตไม่ถูกต้อง' : 'Invalid Sheet ID';
    if (!isValidSheetId(scId)) newErrors.schedule = lang === 'th' ? 'รหัสชีตไม่ถูกต้อง' : 'Invalid Sheet ID';

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    setTestStatus({ teacher: 'testing', student: 'testing', schedule: 'testing', message: '' });

    const semId = `${year}-${term}`;

    try {
      const [tRes, sRes, scRes] = await Promise.all([
        fetchSpreadsheetData(accessToken, tId, undefined, true, 'teacher', semId),
        fetchSpreadsheetData(accessToken, sId, sGid || undefined, true, 'student', semId),
        fetchSpreadsheetData(accessToken, scId, scGid || undefined, true, 'schedule', semId),
      ]);

      const tOk = !!tRes && !tRes.error && tRes.values && tRes.values.length > 0;
      const sOk = !!sRes && !sRes.error && sRes.values && sRes.values.length > 0;
      const scOk = !!scRes && !scRes.error && scRes.values && scRes.values.length > 0;

      setTestStatus({
        teacher: tOk ? 'success' : 'error',
        student: sOk ? 'success' : 'error',
        schedule: scOk ? 'success' : 'error',
        teacherError: !tOk ? (tRes?.error || (lang === 'th' ? 'ไม่พบข้อมูล' : 'Failed to fetch')) : undefined,
        studentError: !sOk ? (sRes?.error || (lang === 'th' ? 'ไม่พบข้อมูล' : 'Failed to fetch')) : undefined,
        scheduleError: !scOk ? (scRes?.error || (lang === 'th' ? 'ไม่พบข้อมูล' : 'Failed to fetch')) : undefined,
        message: tOk && sOk && scOk 
          ? (lang === 'th' ? 'เชื่อมต่อตารางทั้ง 3 สำเร็จเรียบร้อย!' : 'All 3 sheets connected successfully!')
          : (lang === 'th' ? 'บางตารางไม่สามารถเชื่อมต่อได้ ตรวจสอบสิทธิ์การเข้าถึง' : 'One or more sheets failed. Check permissions.')
      });
    } catch (err: any) {
      setTestStatus({
        teacher: 'error',
        student: 'error',
        schedule: 'error',
        teacherError: err.message,
        studentError: err.message,
        scheduleError: err.message,
        message: err.message || (lang === 'th' ? 'เกิดข้อผิดพลาดในการทดสอบ' : 'Error testing connection')
      });
    }
  };

  // Submit Save
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setSaveSuccessMsg('');

    const newErrors: Record<string, string> = {};

    if (!year || year < 2500 || year > 2650) {
      newErrors.year = lang === 'th' ? 'ปีการศึกษาต้องอยู่ระหว่าง 2500 - 2650' : 'Academic year must be 2500 - 2650';
    }
    if (!term || ![1, 2].includes(term)) {
      newErrors.term = lang === 'th' ? 'ภาคเรียนต้องเป็น 1 หรือ 2' : 'Term must be 1 or 2';
    }

    const { sheetId: tId } = parseSpreadsheetInput(teacherSheetInput);
    const { sheetId: sId, gid: sGidAuto } = parseSpreadsheetInput(studentSheetInput);
    const sGid = (studentGidInput || sGidAuto || '').trim();
    const { sheetId: scId, gid: scGidAuto } = parseSpreadsheetInput(scheduleSheetInput);
    const scGid = (scheduleGidInput || scGidAuto || '').trim();
    const fId = parseDriveFolderInput(folderInput);
    const tfId = parseDriveFolderInput(teacherFolderInput);

    if (!isValidSheetId(tId)) {
      newErrors.teacher = lang === 'th' ? 'ลิงก์หรือรหัส Google Sheet ครูไม่ถูกต้อง' : 'Invalid Teacher Sheet ID';
    }
    if (!isValidSheetId(sId)) {
      newErrors.student = lang === 'th' ? 'ลิงก์หรือรหัส Google Sheet นักเรียนไม่ถูกต้อง' : 'Invalid Student Sheet ID';
    }
    if (!isValidSheetId(scId)) {
      newErrors.schedule = lang === 'th' ? 'ลิงก์หรือรหัส Google Sheet ตารางสอนไม่ถูกต้อง' : 'Invalid Schedule Sheet ID';
    }
    if (fId && !/^[A-Za-z0-9_-]{20,100}$/.test(fId)) {
      newErrors.folder = lang === 'th' ? 'รหัสโฟลเดอร์ Drive ไม่ถูกต้อง' : 'Invalid Drive Folder ID';
    }
    if (tfId && !/^[A-Za-z0-9_-]{20,100}$/.test(tfId)) {
      newErrors.teacherFolder = lang === 'th' ? 'รหัสโฟลเดอร์ Drive ไม่ถูกต้อง' : 'Invalid Drive Folder ID';
    }

    const evalUrl = evalFormInput.trim();
    if (evalUrl && !isValidEvaluationFormUrl(evalUrl)) {
      newErrors.evalForm = lang === 'th' ? 'ลิงก์ต้องเป็น https ของ Google Forms (docs.google.com/forms/... หรือ forms.gle/...)' : 'Must be an https Google Forms link (docs.google.com/forms/... or forms.gle/...)';
    }

    const studentFormUrl = studentFormInput.trim();
    if (studentFormUrl && !isValidEvaluationFormUrl(studentFormUrl)) {
      newErrors.studentForm = lang === 'th' ? 'ลิงก์ต้องเป็น https ของ Google Forms' : 'Must be an https Google Forms link';
    }
    const attendanceUrl = attendanceInput.trim();
    if (attendanceUrl && !isValidHttpsUrl(attendanceUrl)) {
      newErrors.attendance = lang === 'th' ? 'ลิงก์ต้องขึ้นต้นด้วย https://' : 'Link must start with https://';
    }
    const extraLinks = extraLinksInput
      .map(x => ({ label: x.label.trim(), url: x.url.trim() }))
      .filter(x => x.label || x.url);
    if (extraLinks.some(x => !x.label || !isValidHttpsUrl(x.url))) {
      newErrors.extra = lang === 'th' ? 'ลิงก์เพิ่มเติมต้องมีทั้งชื่อและลิงก์ https://' : 'Each extra link needs a name and an https:// link';
    }

    const targetId = `${year}-${term}`;
    if (!editingSemesterId && targetId === LEGACY_SEMESTER_ID) {
      newErrors.year = lang === 'th' ? 'ภาคเรียน 2569-1 มีอยู่ในระบบเป็นค่าเริ่มต้นแล้ว' : 'Semester 2569-1 is a built-in semester';
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    setIsSaving(true);
    try {
      const payload: any = {
        year: Number(year),
        term: Number(term),
        teacherSheetId: tId,
        studentSheetId: sId,
        scheduleSheetId: scId,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid
      };

      if (sGid) payload.studentGid = sGid;
      if (scGid) payload.scheduleGid = scGid;
      if (fId) payload.studentImagesFolderId = fId;
      if (tfId) payload.teacherImagesFolderId = tfId;
      if (evalUrl) payload.evaluationFormUrl = evalUrl;
      if (studentFormUrl) payload.studentFormUrl = studentFormUrl;
      if (attendanceUrl) payload.attendanceUrl = attendanceUrl;
      if (extraLinks.length > 0) payload.extraLinks = extraLinks;

      await setDoc(doc(db, 'semesters', targetId), payload);

      setSaveSuccessMsg(
        lang === 'th' 
          ? `บันทึกข้อมูล ${semesterLabel({ term, year }, 'th')} เรียบร้อยแล้ว` 
          : `Saved ${semesterLabel({ term, year }, 'en')} successfully`
      );

      if (onSelectSemester) {
        onSelectSemester(targetId);
      }

      setTimeout(() => {
        resetForm();
        setView('list');
      }, 900);
    } catch (err: any) {
      console.error('Error saving semester to Firestore:', err);
      setErrors({ form: err.message || (lang === 'th' ? 'บันทึกไม่สำเร็จ' : 'Failed to save') });
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div 
      className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-6 bg-slate-950/70 backdrop-blur-md overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 15 }}
        transition={{ duration: 0.2 }}
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden border flex flex-col max-h-[92vh] ${
          theme === 'dark' 
            ? 'bg-slate-900 border-slate-800 text-slate-100' 
            : 'bg-white border-purple-100 text-slate-900'
        }`}
      >
        {/* Header */}
        <div className={`p-5 sm:p-6 border-b flex items-center justify-between shrink-0 ${
          theme === 'dark' ? 'border-slate-800 bg-slate-900/60' : 'border-purple-50 bg-purple-50/30'
        }`}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-purple-600/10 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h2 id={titleId} className="text-lg sm:text-xl font-black tracking-tight">
                {lang === 'th' ? 'จัดการภาคเรียนการศึกษา' : 'Manage Semesters'}
              </h2>
              <p className="text-[11px] font-bold text-slate-400 dark:text-slate-500">
                {lang === 'th' ? 'กำหนดค่าชีตข้อมูลและโฟลเดอร์ไดรฟ์แยกตามเทอม' : 'Configure Google Sheets and Drive per semester'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-10 h-10 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer min-w-[44px] min-h-[44px]"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-6">
          {view === 'list' ? (
            /* List View */
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-black uppercase tracking-wider text-slate-400">
                  {lang === 'th' ? `ภาคเรียนทั้งหมด (${semesters.length})` : `All Semesters (${semesters.length})`}
                </span>
                <button
                  onClick={() => {
                    resetForm();
                    setView('form');
                  }}
                  className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-black text-xs flex items-center gap-2 shadow-sm transition-all cursor-pointer min-h-[44px] active:scale-95"
                >
                  <Plus className="w-4 h-4" />
                  {lang === 'th' ? 'เพิ่มภาคเรียนใหม่' : 'Add Semester'}
                </button>
              </div>

              <div className="space-y-3">
                {semesters.map((sem) => {
                  const isBuiltIn = sem.id === LEGACY_SEMESTER_ID;
                  const isSelected = sem.id === selectedSemesterId;

                  return (
                    <div
                      key={sem.id}
                      className={`p-4 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                        isSelected
                          ? (theme === 'dark' ? 'bg-purple-950/20 border-purple-500/40' : 'bg-purple-50/70 border-purple-200')
                          : (theme === 'dark' ? 'bg-slate-950/40 border-slate-800 hover:border-slate-700' : 'bg-slate-50/60 border-slate-200/80 hover:border-slate-300')
                      }`}
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-black text-slate-900 dark:text-slate-100">
                            {semesterLabel(sem, lang)}
                          </span>
                          {isBuiltIn ? (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                              {lang === 'th' ? 'ค่าเริ่มต้นระบบ' : 'Built-in'}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                              {lang === 'th' ? 'กำหนดเอง' : 'Custom'}
                            </span>
                          )}
                          {isSelected && (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-purple-600 text-white">
                              {lang === 'th' ? 'กำลังใช้งาน' : 'Active'}
                            </span>
                          )}
                        </div>

                        <div className="text-[10px] font-mono text-slate-400 space-y-0.5 truncate">
                          <p className="truncate">Teacher: {sem.teacherSheetId}</p>
                          <p className="truncate">Student: {sem.studentSheetId} {sem.studentGid ? `(gid: ${sem.studentGid})` : ''}</p>
                          <p className="truncate">Schedule: {sem.scheduleSheetId} {sem.scheduleGid ? `(gid: ${sem.scheduleGid})` : ''}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {onSelectSemester && !isSelected && (
                          <button
                            onClick={() => onSelectSemester(sem.id)}
                            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-black hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer min-h-[44px]"
                          >
                            {lang === 'th' ? 'สลับมาใช้' : 'Switch to'}
                          </button>
                        )}
                        <button
                          onClick={() => startEdit(sem)}
                          disabled={isBuiltIn}
                          title={isBuiltIn ? (lang === 'th' ? 'ภาคเรียนเริ่มต้นไม่สามารถแก้ไขได้' : 'Built-in semester cannot be edited') : ''}
                          className={`p-2.5 rounded-xl border flex items-center justify-center transition-all min-w-[44px] min-h-[44px] ${
                            isBuiltIn
                              ? 'opacity-30 cursor-not-allowed border-slate-200 dark:border-slate-800 text-slate-400'
                              : 'cursor-pointer hover:bg-purple-50 dark:hover:bg-purple-950/40 border-purple-200 dark:border-purple-800 text-purple-600 dark:text-purple-400'
                          }`}
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            /* Create / Edit Form */
            <form onSubmit={handleSave} className="space-y-5">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setView('list');
                  }}
                  className="text-xs font-black text-purple-600 dark:text-purple-400 flex items-center gap-1.5 hover:underline cursor-pointer min-h-[44px]"
                >
                  <ArrowLeft className="w-4 h-4" />
                  {lang === 'th' ? 'กลับไปหน้ารายการ' : 'Back to list'}
                </button>
                <span className="text-xs font-black text-slate-400">
                  {editingSemesterId 
                    ? (lang === 'th' ? `แก้ไขภาคเรียน ${editingSemesterId}` : `Edit Semester ${editingSemesterId}`)
                    : (lang === 'th' ? 'เพิ่มภาคเรียนใหม่' : 'Create New Semester')}
                </span>
              </div>

              {errors.form && (
                <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errors.form}</span>
                </div>
              )}

              {saveSuccessMsg && (
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{saveSuccessMsg}</span>
                </div>
              )}

              {/* Year & Term */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    {lang === 'th' ? 'ปีการศึกษา (พ.ศ.)' : 'Academic Year (B.E.)'} *
                  </label>
                  <input
                    type="number"
                    value={year}
                    onChange={(e) => setYear(parseInt(e.target.value, 10) || 0)}
                    disabled={!!editingSemesterId}
                    min={2500}
                    max={2650}
                    required
                    className={`w-full px-3.5 py-2.5 rounded-xl border font-bold text-sm outline-none transition-all min-h-[44px] ${
                      errors.year ? 'border-red-500' : 'border-slate-200 dark:border-slate-700'
                    } ${theme === 'dark' ? 'bg-slate-950 text-white' : 'bg-white text-slate-900'} ${
                      editingSemesterId ? 'opacity-60 cursor-not-allowed' : ''
                    }`}
                  />
                  {errors.year && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.year}</p>}
                </div>

                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    {lang === 'th' ? 'ภาคเรียน (เทอม)' : 'Term'} *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[1, 2].map((tVal) => (
                      <button
                        key={tVal}
                        type="button"
                        disabled={!!editingSemesterId}
                        onClick={() => setTerm(tVal)}
                        className={`py-2 rounded-xl text-xs font-black border transition-all cursor-pointer min-h-[44px] ${
                          term === tVal
                            ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                            : (theme === 'dark' ? 'bg-slate-950 border-slate-700 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-700')
                        } ${editingSemesterId ? 'opacity-60 cursor-not-allowed' : ''}`}
                      >
                        {lang === 'th' ? `เทอม ${tVal}` : `Term ${tVal}`}
                      </button>
                    ))}
                  </div>
                  {errors.term && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.term}</p>}
                </div>
              </div>

              {/* Teacher Sheet */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {lang === 'th' ? 'Google Sheet แบบฟอร์มกำกับติดตามครูต่างชาติ' : 'Teacher Monitoring Google Sheet'} *
                  </label>
                  {testStatus.teacher && (
                    <span className="text-[10px] font-bold">
                      {testStatus.teacher === 'testing' && <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-600" />}
                      {testStatus.teacher === 'success' && <span className="text-emerald-500 flex items-center gap-1"><Check className="w-3 h-3" /> OK</span>}
                      {testStatus.teacher === 'error' && <span className="text-red-500">{testStatus.teacherError ? `Failed: ${testStatus.teacherError}` : 'Failed'}</span>}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  placeholder="https://docs.google.com/spreadsheets/d/... or Sheet ID"
                  value={teacherSheetInput}
                  onChange={(e) => setTeacherSheetInput(e.target.value)}
                  onBlur={handleTeacherBlur}
                  required
                  className={`w-full px-3.5 py-2.5 rounded-xl border font-mono text-xs outline-none transition-all min-h-[44px] ${
                    errors.teacher ? 'border-red-500' : 'border-slate-200 dark:border-slate-700'
                  } ${theme === 'dark' ? 'bg-slate-950 text-white' : 'bg-white text-slate-900'}`}
                />
                {errors.teacher && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.teacher}</p>}
              </div>

              {/* Student Sheet & GID */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {lang === 'th' ? 'Google Sheet ผลประเมินโดยผู้เรียน' : 'Student Feedback Google Sheet'} *
                    </label>
                    {testStatus.student && (
                      <span className="text-[10px] font-bold">
                        {testStatus.student === 'testing' && <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-600" />}
                        {testStatus.student === 'success' && <span className="text-emerald-500 flex items-center gap-1"><Check className="w-3 h-3" /> OK</span>}
                        {testStatus.student === 'error' && <span className="text-red-500">{testStatus.studentError ? `Failed: ${testStatus.studentError}` : 'Failed'}</span>}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    placeholder="https://docs.google.com/spreadsheets/d/... or Sheet ID"
                    value={studentSheetInput}
                    onChange={(e) => setStudentSheetInput(e.target.value)}
                    onBlur={handleStudentBlur}
                    required
                    className={`w-full px-3.5 py-2.5 rounded-xl border font-mono text-xs outline-none transition-all min-h-[44px] ${
                      errors.student ? 'border-red-500' : 'border-slate-200 dark:border-slate-700'
                    } ${theme === 'dark' ? 'bg-slate-950 text-white' : 'bg-white text-slate-900'}`}
                  />
                  {errors.student && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.student}</p>}
                </div>
                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    gid {lang === 'th' ? '(ถ้ามี)' : '(optional)'}
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 959993909"
                    value={studentGidInput}
                    onChange={(e) => setStudentGidInput(e.target.value)}
                    className={`w-full px-3.5 py-2.5 rounded-xl border font-mono text-xs outline-none transition-all min-h-[44px] border-slate-200 dark:border-slate-700 ${
                      theme === 'dark' ? 'bg-slate-950 text-white' : 'bg-white text-slate-900'
                    }`}
                  />
                </div>
              </div>

              {/* Schedule Sheet & GID */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {lang === 'th' ? 'Google Sheet ตารางสอน' : 'Schedule Timetable Google Sheet'} *
                    </label>
                    {testStatus.schedule && (
                      <span className="text-[10px] font-bold">
                        {testStatus.schedule === 'testing' && <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-600" />}
                        {testStatus.schedule === 'success' && <span className="text-emerald-500 flex items-center gap-1"><Check className="w-3 h-3" /> OK</span>}
                        {testStatus.schedule === 'error' && <span className="text-red-500">{testStatus.scheduleError ? `Failed: ${testStatus.scheduleError}` : 'Failed'}</span>}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    placeholder="https://docs.google.com/spreadsheets/d/... or Sheet ID"
                    value={scheduleSheetInput}
                    onChange={(e) => setScheduleSheetInput(e.target.value)}
                    onBlur={handleScheduleBlur}
                    required
                    className={`w-full px-3.5 py-2.5 rounded-xl border font-mono text-xs outline-none transition-all min-h-[44px] ${
                      errors.schedule ? 'border-red-500' : 'border-slate-200 dark:border-slate-700'
                    } ${theme === 'dark' ? 'bg-slate-950 text-white' : 'bg-white text-slate-900'}`}
                  />
                  {errors.schedule && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.schedule}</p>}
                </div>
                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    gid {lang === 'th' ? '(ถ้ามี)' : '(optional)'}
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 1950881023"
                    value={scheduleGidInput}
                    onChange={(e) => setScheduleGidInput(e.target.value)}
                    className={`w-full px-3.5 py-2.5 rounded-xl border font-mono text-xs outline-none transition-all min-h-[44px] border-slate-200 dark:border-slate-700 ${
                      theme === 'dark' ? 'bg-slate-950 text-white' : 'bg-white text-slate-900'
                    }`}
                  />
                </div>
              </div>

              {/* Teacher Images Folder */}
              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  {lang === 'th' ? 'Google Drive โฟลเดอร์รูปภาพการสังเกตการสอน (ชีทครู) (ถ้ามี)' : 'Drive Teacher Observation Images Folder (Optional)'}
                </label>
                <input
                  type="text"
                  placeholder="https://drive.google.com/drive/folders/... or Folder ID"
                  value={teacherFolderInput}
                  onChange={(e) => setTeacherFolderInput(e.target.value)}
                  onBlur={() => {
                    const parsed = parseDriveFolderInput(teacherFolderInput);
                    if (parsed && parsed !== teacherFolderInput) setTeacherFolderInput(parsed);
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl border font-mono text-xs outline-none transition-all min-h-[44px] ${
                    errors.teacherFolder ? 'border-red-500' : 'border-slate-200 dark:border-slate-700'
                  } ${theme === 'dark' ? 'bg-slate-950 text-white' : 'bg-white text-slate-900'}`}
                />
                {errors.teacherFolder && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.teacherFolder}</p>}
              </div>

              {/* Student Images Folder */}
              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  {lang === 'th' ? 'Google Drive โฟลเดอร์รูปภาพผู้เรียน (ถ้ามี)' : 'Drive Student Images Folder (Optional)'}
                </label>
                <input
                  type="text"
                  placeholder="https://drive.google.com/drive/folders/... or Folder ID"
                  value={folderInput}
                  onChange={(e) => setFolderInput(e.target.value)}
                  onBlur={handleFolderBlur}
                  className={`w-full px-3.5 py-2.5 rounded-xl border font-mono text-xs outline-none transition-all min-h-[44px] ${
                    errors.folder ? 'border-red-500' : 'border-slate-200 dark:border-slate-700'
                  } ${theme === 'dark' ? 'bg-slate-950 text-white' : 'bg-white text-slate-900'}`}
                />
                {errors.folder && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.folder}</p>}
              </div>

              {/* Evaluation Form link */}
              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  {lang === 'th' ? 'ลิงก์แบบประเมินครู (Google Form) ของภาคเรียนนี้' : 'Teacher Evaluation Form link (Google Form) for this semester'}
                </label>
                <input
                  type="url"
                  placeholder="https://docs.google.com/forms/d/e/.../viewform"
                  value={evalFormInput}
                  onChange={(e) => setEvalFormInput(e.target.value)}
                  className={'w-full px-3.5 py-2.5 rounded-xl border font-mono text-xs outline-none transition-all min-h-[44px] ' + (errors.evalForm ? 'border-red-500' : 'border-slate-200 dark:border-slate-700') + ' ' + (theme === 'dark' ? 'bg-slate-950 text-white' : 'bg-white text-slate-900')}
                />
                <p className="text-[10px] text-slate-400 font-bold mt-1">
                  {lang === 'th' ? 'ใช้ลิงก์ผู้ตอบ (ปุ่มส่ง > ลิงก์) ไม่ใช่ลิงก์แก้ไข หากเว้นว่างจะใช้ลิงก์เดิมของระบบ' : 'Use the responder link (Send > link), not the edit link. If empty, the system default link is used.'}
                </p>
                {errors.evalForm && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.evalForm}</p>}
              </div>


              {/* Student Evaluation Form link */}
              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  {lang === 'th' ? 'ลิงก์แบบประเมินนักเรียน (Google Form) ของภาคเรียนนี้' : 'Student Evaluation Form link (Google Form) for this semester'}
                </label>
                <input
                  type="url"
                  placeholder="https://docs.google.com/forms/d/e/.../viewform"
                  value={studentFormInput}
                  onChange={(e) => setStudentFormInput(e.target.value)}
                  className={'w-full px-3.5 py-2.5 rounded-xl border font-mono text-xs outline-none transition-all min-h-[44px] ' + (errors.studentForm ? 'border-red-500' : 'border-slate-200 dark:border-slate-700') + ' ' + (theme === 'dark' ? 'bg-slate-950 text-white' : 'bg-white text-slate-900')}
                />
                {errors.studentForm && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.studentForm}</p>}
              </div>

              {/* Attendance system link */}
              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  {lang === 'th' ? 'ลิงก์ระบบเช็คชื่อ' : 'Attendance system link'}
                </label>
                <input
                  type="url"
                  placeholder="https://jvservice.jv.ac.th/login"
                  value={attendanceInput}
                  onChange={(e) => setAttendanceInput(e.target.value)}
                  className={'w-full px-3.5 py-2.5 rounded-xl border font-mono text-xs outline-none transition-all min-h-[44px] ' + (errors.attendance ? 'border-red-500' : 'border-slate-200 dark:border-slate-700') + ' ' + (theme === 'dark' ? 'bg-slate-950 text-white' : 'bg-white text-slate-900')}
                />
                <p className="text-[10px] text-slate-400 font-bold mt-1">
                  {lang === 'th' ? 'หากเว้นว่างจะใช้ลิงก์ระบบเช็คชื่อเดิมของโรงเรียน' : 'If empty, the default school attendance link is used.'}
                </p>
                {errors.attendance && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.attendance}</p>}
              </div>

              {/* Extra links */}
              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  {lang === 'th' ? 'ลิงก์เพิ่มเติมที่จำเป็น' : 'Other essential links'}
                </label>
                <div className="space-y-2">
                  {extraLinksInput.map((x, i) => (
                    <div key={i} className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        placeholder={lang === 'th' ? 'ชื่อลิงก์' : 'Link name'}
                        value={x.label}
                        onChange={(e) => setExtraLinksInput(arr => arr.map((it, k) => k === i ? { ...it, label: e.target.value } : it))}
                        className={'sm:w-2/5 px-3.5 py-2.5 rounded-xl border text-xs outline-none min-h-[44px] border-slate-200 dark:border-slate-700 ' + (theme === 'dark' ? 'bg-slate-950 text-white' : 'bg-white text-slate-900')}
                      />
                      <input
                        type="url"
                        placeholder="https://..."
                        value={x.url}
                        onChange={(e) => setExtraLinksInput(arr => arr.map((it, k) => k === i ? { ...it, url: e.target.value } : it))}
                        className={'flex-1 px-3.5 py-2.5 rounded-xl border font-mono text-xs outline-none min-h-[44px] border-slate-200 dark:border-slate-700 ' + (theme === 'dark' ? 'bg-slate-950 text-white' : 'bg-white text-slate-900')}
                      />
                      <button
                        type="button"
                        aria-label={lang === 'th' ? 'ลบลิงก์' : 'Remove link'}
                        onClick={() => setExtraLinksInput(arr => arr.filter((_, k) => k !== i))}
                        className="px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-red-500 min-h-[44px] self-start sm:self-auto"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setExtraLinksInput(arr => arr.length >= 20 ? arr : [...arr, { label: '', url: '' }])}
                  className="mt-2 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 text-[11px] font-bold text-slate-500 dark:text-slate-400 hover:text-purple-600"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {lang === 'th' ? 'เพิ่มลิงก์' : 'Add link'}
                </button>
                {errors.extra && <p className="text-[10px] text-red-500 font-bold mt-1">{errors.extra}</p>}
              </div>

              {/* Test Message */}
              {testStatus.message && (
                <div className={`p-3 rounded-xl text-xs font-bold ${
                  testStatus.teacher === 'success' && testStatus.student === 'success' && testStatus.schedule === 'success'
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                    : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                }`}>
                  {testStatus.message}
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row items-center gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleTestConnection}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-purple-200 dark:border-purple-800 text-purple-600 dark:text-purple-400 font-black text-xs flex items-center justify-center gap-2 hover:bg-purple-50 dark:hover:bg-purple-950/40 transition-all cursor-pointer min-h-[44px]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {lang === 'th' ? 'ทดสอบการเชื่อมต่อชีต' : 'Test Connection'}
                </button>

                <div className="flex-1" />

                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setView('list');
                  }}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 font-black text-xs hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer min-h-[44px]"
                >
                  {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
                </button>

                <button
                  type="submit"
                  disabled={isSaving}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-black text-xs flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer min-h-[44px] active:scale-95 disabled:opacity-50"
                >
                  {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  {lang === 'th' ? 'บันทึกภาคเรียน' : 'Save Semester'}
                </button>
              </div>
            </form>
          )}
        </div>
      </motion.div>
    </div>
  );
}
