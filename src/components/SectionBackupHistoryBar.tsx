import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  CheckCircle2,
  CloudUpload,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Filter,
  History,
  Link2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { isAdminEmail } from '../constants/access';
import { requestExport, rowsToCsvBlob, rowsToXlsxBlob } from '../lib/exporter';
import {
  appendBackupRows,
  BACKUP_SECTIONS,
  buildSpreadsheetUrl,
  createMasterBackupSpreadsheet,
  extractSpreadsheetId,
  fetchBackupTabRows,
  formatBackupTimestamp,
  saveBackupSettings,
  subscribeBackupSettings,
  type BackupSectionKey,
  type BackupSettings,
} from '../lib/backupSheetService';

export interface HistoryRecord {
  id: string;
  /** YYYY-MM-DD (or YYYY-MM) used for date-range & month filtering */
  date: string;
  /** Optional semester label/id e.g. 2569-2 */
  semester?: string;
  /** Primary person / teacher name for person filter */
  person?: string;
  /** Optional status key/label for status filter */
  status?: string;
  /** Human-readable status label */
  statusLabel?: string;
  /** Main title / summary */
  title: string;
  /** Secondary details / note */
  detail?: string;
  /** Extra key-value columns displayed in table & export */
  columns: { label: string; value: string }[];
  /** Row values matching BACKUP_SECTIONS[sectionKey].headers (excluding Backup Timestamp which is prepended automatically) */
  backupRowWithoutTimestamp: string[];
}

interface SectionBackupHistoryBarProps {
  sectionKey: BackupSectionKey;
  records: HistoryRecord[];
  /** Optional async loader that returns ALL historical records across all semesters/months when the History modal opens */
  loadAllHistory?: () => Promise<HistoryRecord[]>;
  accessToken?: string | null;
  user?: any;
  lang: 'th' | 'en';
  theme: 'light' | 'dark';
  compact?: boolean;
  onNotify?: (msg: string) => void;
}

type DatePreset = 'all' | '7d' | '30d' | 'this_month' | 'this_year';

function todayYmd(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function shiftDaysYmd(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function normalizeDatePrefix(raw: string): string {
  const s = String(raw || '').trim();
  const m = s.match(/(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const m2 = s.match(/(\d{4}-\d{2})/);
  if (m2) return `${m2[1]}-01`;
  return '';
}

export default function SectionBackupHistoryBar({
  sectionKey,
  records,
  loadAllHistory,
  accessToken,
  user,
  lang,
  theme,
  compact = false,
  onNotify,
}: SectionBackupHistoryBarProps) {
  const th = lang === 'th';
  const dark = theme === 'dark';
  const admin = isAdminEmail(user?.email);
  const schema = BACKUP_SECTIONS[sectionKey];

  const [backupSettings, setBackupSettings] = useState<BackupSettings | null>(null);
  const [creatingSheet, setCreatingSheet] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkDraft, setLinkDraft] = useState('');
  const [inlineToast, setInlineToast] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Historical Filter Modal state
  const [historyOpen, setHistoryOpen] = useState(false);
  const [sourceMode, setSourceMode] = useState<'app' | 'sheet'>('app');
  const [allAppRecords, setAllAppRecords] = useState<HistoryRecord[] | null>(null);
  const [loadingAppHistory, setLoadingAppHistory] = useState(false);

  const [sheetHeaders, setSheetHeaders] = useState<string[]>(schema.headers);
  const [sheetRows, setSheetRows] = useState<string[][]>([]);
  const [loadingSheetHistory, setLoadingSheetHistory] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  // Filters
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [selectedSemester, setSelectedSemester] = useState<string>('all');
  const [selectedPerson, setSelectedPerson] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const notify = (text: string, tone: 'ok' | 'err' = 'ok') => {
    setInlineToast({ tone, text });
    onNotify?.(text);
    window.setTimeout(() => {
      setInlineToast((cur) => (cur?.text === text ? null : cur));
    }, 4000);
  };

  useEffect(() => {
    const unsub = subscribeBackupSettings((settings) => {
      setBackupSettings(settings);
    });
    return () => unsub();
  }, []);

  // Load full multi-semester/multi-month app history when opening modal
  const refreshAppHistory = async () => {
    if (!loadAllHistory) {
      setAllAppRecords(records);
      return;
    }
    setLoadingAppHistory(true);
    try {
      const loaded = await loadAllHistory();
      setAllAppRecords(loaded);
    } catch (err) {
      console.warn('[HistoryFilter] loadAllHistory failed, falling back to current records:', err);
      setAllAppRecords(records);
    } finally {
      setLoadingAppHistory(false);
    }
  };

  const refreshSheetHistory = async () => {
    if (!backupSettings?.spreadsheetId) {
      setSheetRows([]);
      setSheetError(th ? 'ยังไม่ได้เชื่อมชีตสำรองข้อมูล' : 'No backup Google Sheet linked yet');
      return;
    }
    if (!accessToken) {
      setSheetRows([]);
      setSheetError(th ? 'กรุณาเข้าสู่ระบบด้วย Google ใหม่เพื่ออ่านข้อมูลจากชีตสำรอง' : 'Please sign in with Google to read from the backup sheet');
      return;
    }
    setLoadingSheetHistory(true);
    setSheetError(null);
    try {
      const res = await fetchBackupTabRows(accessToken, sectionKey, backupSettings.spreadsheetId);
      if (res.ok) {
        setSheetHeaders(res.headers.length ? res.headers : schema.headers);
        setSheetRows(res.rows);
      } else {
        setSheetRows([]);
        setSheetError(
          res.error || (th ? 'ไม่สามารถอ่านข้อมูลจากชีตสำรองได้' : 'Could not fetch rows from backup sheet')
        );
      }
    } finally {
      setLoadingSheetHistory(false);
    }
  };

  useEffect(() => {
    if (!historyOpen) return;
    void refreshAppHistory();
    if (sourceMode === 'sheet') {
      void refreshSheetHistory();
    }
  }, [historyOpen]);

  useEffect(() => {
    if (historyOpen && sourceMode === 'sheet') {
      void refreshSheetHistory();
    }
  }, [sourceMode, backupSettings?.spreadsheetId]);

  // Keep fallback synced when records prop updates while modal is open without custom loader
  useEffect(() => {
    if (!loadAllHistory) {
      setAllAppRecords(records);
    }
  }, [records, loadAllHistory]);

  const handleCreateBackupSheet = async () => {
    if (!admin) {
      notify(th ? 'เฉพาะผู้ดูแลระบบเท่านั้นที่สร้างชีตสำรองหลักได้' : 'Only admins can create the master backup sheet', 'err');
      return;
    }
    if (!accessToken) {
      notify(th ? 'กรุณาออกจากระบบแล้วเข้าสู่ระบบด้วย Google ใหม่เพื่อสร้างชีตสำรอง' : 'Please sign in again with Google to create a backup sheet', 'err');
      return;
    }
    setCreatingSheet(true);
    try {
      const res = await createMasterBackupSpreadsheet(accessToken);
      if (res.ok && res.settings) {
        setBackupSettings(res.settings);
        // Immediately back up current section's existing records if any
        if (records.length > 0) {
          const ts = formatBackupTimestamp();
          const payload = records.map((r) => [ts, ...r.backupRowWithoutTimestamp]);
          await appendBackupRows(accessToken, sectionKey, payload, res.settings.spreadsheetId);
          notify(
            th
              ? `สร้างชีตสำรองและบันทึกข้อมูล ${records.length} รายการเรียบร้อยแล้ว`
              : `Created backup sheet and synced ${records.length} records`
          );
        } else {
          notify(th ? 'สร้างชีตสำรองข้อมูล (Google Sheet) เรียบร้อยแล้ว' : 'Created WorkLoop backup Google Sheet');
        }
      } else {
        notify(
          th
            ? 'สร้างชีตสำรองไม่สำเร็จ (ตรวจสอบสิทธิ์ Google Sheets ของบัญชีนี้)'
            : `Could not create backup sheet (${res.error || 'error'})`,
          'err'
        );
      }
    } finally {
      setCreatingSheet(false);
    }
  };

  const handleSaveCustomLink = async () => {
    if (!admin) return;
    const id = extractSpreadsheetId(linkDraft);
    if (!id) {
      notify(th ? 'ลิงก์หรือรหัส Google Sheet ไม่ถูกต้อง' : 'Invalid Google Sheet link or ID', 'err');
      return;
    }
    const ok = await saveBackupSettings({
      spreadsheetId: id,
      spreadsheetUrl: buildSpreadsheetUrl(id),
      title: 'WorkLoop Data Backup',
    });
    if (ok) {
      setShowLinkInput(false);
      setLinkDraft('');
      notify(th ? 'เชื่อมต่อชีตสำรองข้อมูลเรียบร้อยแล้ว' : 'Linked backup Google Sheet');
    } else {
      notify(th ? 'ไม่สามารถบันทึกการตั้งค่าชีตสำรองได้' : 'Failed to save backup sheet link', 'err');
    }
  };

  const handleBackupNow = async () => {
    if (!accessToken) {
      notify(th ? 'กรุณาเข้าสู่ระบบด้วย Google ใหม่เพื่อสำรองข้อมูลลงชีต' : 'Please sign in with Google to back up to Sheets', 'err');
      return;
    }
    if (!backupSettings?.spreadsheetId) {
      await handleCreateBackupSheet();
      return;
    }
    setSyncingNow(true);
    try {
      const targetRecords = loadAllHistory ? await loadAllHistory().catch(() => records) : records;
      if (targetRecords.length === 0) {
        notify(th ? 'ยังไม่มีข้อมูลในส่วนนี้สำหรับสำรองลงชีต' : 'No records in this section to back up yet', 'err');
        return;
      }
      const ts = formatBackupTimestamp();
      const payload = targetRecords.map((r) => [ts, ...r.backupRowWithoutTimestamp]);
      const res = await appendBackupRows(accessToken, sectionKey, payload, backupSettings.spreadsheetId);
      if (res.ok) {
        notify(
          th
            ? `สำรองข้อมูล ${targetRecords.length} รายการลงแท็บ "${schema.tabName}" เรียบร้อย`
            : `Backed up ${targetRecords.length} records to "${schema.tabName}"`
        );
      } else {
        notify(
          th
            ? 'สำรองข้อมูลลงชีตไม่สำเร็จ (ตรวจสอบสิทธิ์แก้ไขชีตสำรอง)'
            : `Backup failed (${res.error || 'permission error'})`,
          'err'
        );
      }
    } finally {
      setSyncingNow(false);
    }
  };

  // Unified records list for filtering (either App Firestore records or Sheet backup rows)
  const activeDataset: HistoryRecord[] = useMemo(() => {
    if (sourceMode === 'app') {
      return allAppRecords ?? records;
    }
    return sheetRows.map((row, idx) => {
      // Find a date-like column (prefer non-timestamp Date/Month column, fallback to col 0)
      const dateColIdx = sheetHeaders.findIndex((h, i) => i > 0 && /date|month|วันที่|เดือน/i.test(h));
      const semColIdx = sheetHeaders.findIndex((h) => /semester|ภาค/i.test(h));
      const personColIdx = sheetHeaders.findIndex((h) => /teacher|person|absent|booked|submitter|ครู|ผู้/i.test(h));
      const statusColIdx = sheetHeaders.findIndex((h) => /status|สถานะ/i.test(h));
      const dateRaw = (dateColIdx >= 0 ? row[dateColIdx] : row[0]) || row[0] || '';
      const cols = sheetHeaders.map((h, i) => ({ label: h, value: String(row[i] ?? '') }));
      const titleParts = [
        personColIdx >= 0 ? row[personColIdx] : row[1],
        row[2] && row[2] !== (personColIdx >= 0 ? row[personColIdx] : row[1]) ? row[2] : '',
      ].filter(Boolean);
      return {
        id: `sheet-${idx}`,
        date: normalizeDatePrefix(dateRaw) || String(dateRaw).slice(0, 10),
        semester: semColIdx >= 0 ? String(row[semColIdx] || '').trim() : undefined,
        person: personColIdx >= 0 ? String(row[personColIdx] || '').trim() : undefined,
        status: statusColIdx >= 0 ? String(row[statusColIdx] || '').trim() : undefined,
        statusLabel: statusColIdx >= 0 ? String(row[statusColIdx] || '').trim() : undefined,
        title: titleParts.join(' · ') || `${schema.tabName} #${idx + 1}`,
        detail: row.slice(3).filter(Boolean).slice(0, 3).join(' · '),
        columns: cols,
        backupRowWithoutTimestamp: row.slice(1),
      };
    });
  }, [sourceMode, allAppRecords, records, sheetRows, sheetHeaders, schema.tabName]);

  // Dynamic filter dropdown options
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    activeDataset.forEach((r) => {
      const m = normalizeDatePrefix(r.date).slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(m)) set.add(m);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [activeDataset]);

  const availableSemesters = useMemo(() => {
    const set = new Set<string>();
    activeDataset.forEach((r) => {
      if (r.semester && r.semester.trim()) set.add(r.semester.trim());
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [activeDataset]);

  const availablePersons = useMemo(() => {
    const set = new Set<string>();
    activeDataset.forEach((r) => {
      if (r.person && r.person.trim()) set.add(r.person.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [activeDataset]);

  const availableStatuses = useMemo(() => {
    const map = new Map<string, string>();
    activeDataset.forEach((r) => {
      if (r.status && r.status.trim()) {
        map.set(r.status.trim(), r.statusLabel || r.status.trim());
      }
    });
    return Array.from(map.entries());
  }, [activeDataset]);

  const filteredRecords = useMemo(() => {
    const today = todayYmd();
    const min7 = shiftDaysYmd(6);
    const min30 = shiftDaysYmd(29);
    const thisMonth = today.slice(0, 7);
    const thisYear = today.slice(0, 4);
    const q = searchQuery.trim().toLowerCase();

    return activeDataset
      .filter((r) => {
        const d = normalizeDatePrefix(r.date);
        if (datePreset === '7d' && (!d || d < min7)) return false;
        if (datePreset === '30d' && (!d || d < min30)) return false;
        if (datePreset === 'this_month' && (!d || !d.startsWith(thisMonth))) return false;
        if (datePreset === 'this_year' && (!d || !d.startsWith(thisYear))) return false;
        if (selectedMonth !== 'all' && (!d || !d.startsWith(selectedMonth))) return false;
        if (dateFrom && (!d || d < dateFrom)) return false;
        if (dateTo && (!d || d > dateTo)) return false;
        if (selectedSemester !== 'all' && (r.semester || '') !== selectedSemester) return false;
        if (selectedPerson !== 'all' && (r.person || '') !== selectedPerson) return false;
        if (selectedStatus !== 'all' && (r.status || '') !== selectedStatus) return false;
        if (q) {
          const hay = [
            r.date,
            r.semester,
            r.person,
            r.status,
            r.statusLabel,
            r.title,
            r.detail,
            ...r.columns.map((c) => c.value),
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const da = normalizeDatePrefix(a.date) || a.date || '';
        const db = normalizeDatePrefix(b.date) || b.date || '';
        return db.localeCompare(da);
      });
  }, [
    activeDataset,
    datePreset,
    selectedMonth,
    dateFrom,
    dateTo,
    selectedSemester,
    selectedPerson,
    selectedStatus,
    searchQuery,
  ]);

  const activeFilterCount =
    (datePreset !== 'all' ? 1 : 0) +
    (selectedMonth !== 'all' ? 1 : 0) +
    (dateFrom ? 1 : 0) +
    (dateTo ? 1 : 0) +
    (selectedSemester !== 'all' ? 1 : 0) +
    (selectedPerson !== 'all' ? 1 : 0) +
    (selectedStatus !== 'all' ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0);

  const resetFilters = () => {
    setDatePreset('all');
    setSelectedMonth('all');
    setDateFrom('');
    setDateTo('');
    setSelectedSemester('all');
    setSelectedPerson('all');
    setSelectedStatus('all');
    setSearchQuery('');
  };

  const handleExportFiltered = (format: 'xlsx' | 'csv') => {
    if (!filteredRecords.length) return;
    const headers =
      sourceMode === 'sheet'
        ? sheetHeaders
        : filteredRecords[0].columns.map((c) => c.label);
    const body = filteredRecords.map((r) => r.columns.map((c) => c.value));
    const rowsOut = [headers, ...body];
    const base = `WorkLoop_${schema.tabName}_History_${todayYmd()}`;
    const title = th ? `ข้อมูลย้อนหลัง: ${schema.labelTh}` : `Historical Records: ${schema.labelEn}`;
    requestExport({
      filename: `${base}.${format}`,
      blob: format === 'xlsx' ? rowsToXlsxBlob(rowsOut, schema.tabName) : rowsToCsvBlob(rowsOut),
      title,
      previewRows: rowsOut,
      note: `${filteredRecords.length} ${th ? 'รายการ' : 'records'}`,
    });
  };

  const tableColumnHeaders = useMemo(() => {
    if (filteredRecords.length > 0) {
      return filteredRecords[0].columns.map((c) => c.label);
    }
    return sourceMode === 'sheet' ? sheetHeaders : schema.headers.slice(1);
  }, [filteredRecords, sourceMode, sheetHeaders, schema.headers]);

  return (
    <>
      <div
        className={cn(
          'rounded-2xl border transition-colors flex flex-col gap-2',
          compact ? 'px-3 py-2.5' : 'px-3.5 py-3 sm:px-4',
          dark
            ? 'bg-slate-900/80 border-slate-800 text-slate-200'
            : 'bg-white border-purple-100/90 shadow-xs text-slate-800'
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Left: Backup Status Info */}
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={cn(
                'w-7 h-7 rounded-xl flex items-center justify-center shrink-0',
                backupSettings
                  ? dark
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-emerald-50 text-emerald-600'
                  : dark
                    ? 'bg-purple-500/15 text-purple-300'
                    : 'bg-purple-50 text-purple-600'
              )}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className={cn('text-[11px] font-black leading-tight', dark ? 'text-slate-100' : 'text-purple-950')}>
                  {th ? 'ชีตสำรอง & ประวัติย้อนหลัง' : 'Backup Sheet & History'}
                </span>
                {backupSettings ? (
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9.5px] font-bold',
                      dark ? 'bg-emerald-500/15 text-emerald-300' : 'bg-emerald-50 text-emerald-700'
                    )}
                  >
                    <CheckCircle2 className="w-2.5 h-2.5" />
                    {th ? `สำรองอัตโนมัติ · แท็บ ${schema.tabName}` : `Auto-backup · ${schema.tabName}`}
                  </span>
                ) : (
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9.5px] font-bold',
                      dark ? 'bg-amber-500/15 text-amber-300' : 'bg-amber-50 text-amber-700'
                    )}
                  >
                    {th ? 'ยังไม่ได้เชื่อมชีตสำรอง' : 'No backup sheet yet'}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Action Buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Historical Filter Button */}
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-black border transition-all active:scale-95 cursor-pointer',
                dark
                  ? 'bg-purple-500/15 border-purple-500/30 text-purple-200 hover:bg-purple-500/25'
                  : 'bg-purple-50 border-purple-200/80 text-purple-700 hover:bg-purple-100'
              )}
            >
              <History className="w-3.5 h-3.5" />
              <span>{th ? 'ฟิลเตอร์ดูย้อนหลัง' : 'History Filter'}</span>
              <span
                className={cn(
                  'px-1.5 py-0.2 rounded-full text-[9.5px] font-black tabular-nums',
                  dark ? 'bg-purple-500/30 text-purple-100' : 'bg-white text-purple-700 border border-purple-200/70'
                )}
              >
                {records.length}
              </span>
            </button>

            {/* Create / Sync Backup Sheet */}
            {!backupSettings ? (
              <>
                {admin && (
                  <button
                    type="button"
                    disabled={creatingSheet}
                    onClick={handleCreateBackupSheet}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-black bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                  >
                    {creatingSheet ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>{creatingSheet ? (th ? 'กำลังสร้างชีต...' : 'Creating...') : th ? 'สร้างชีตสำรอง' : 'Create Backup Sheet'}</span>
                  </button>
                )}
                {admin && (
                  <button
                    type="button"
                    onClick={() => setShowLinkInput((v) => !v)}
                    className={cn(
                      'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer',
                      dark
                        ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    )}
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>{th ? 'เชื่อมชีตเดิม' : 'Link Sheet'}</span>
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={syncingNow}
                  onClick={handleBackupNow}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-black border transition-all active:scale-95 disabled:opacity-50 cursor-pointer',
                    dark
                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                  )}
                >
                  {syncingNow ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CloudUpload className="w-3.5 h-3.5" />}
                  <span>{syncingNow ? (th ? 'กำลังสำรอง...' : 'Backing up...') : th ? 'สำรองลงชีต' : 'Backup Now'}</span>
                </button>
                <a
                  href={backupSettings.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all',
                    dark
                      ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  )}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{th ? 'เปิดชีต' : 'Open Sheet'}</span>
                </a>
                {admin && (
                  <button
                    type="button"
                    title={th ? 'เปลี่ยนลิงก์ชีตสำรอง' : 'Change linked backup sheet'}
                    onClick={() => {
                      setLinkDraft(backupSettings.spreadsheetUrl);
                      setShowLinkInput((v) => !v);
                    }}
                    className={cn(
                      'p-1.5 rounded-xl border transition-all cursor-pointer',
                      dark
                        ? 'border-slate-700 text-slate-400 hover:bg-slate-800'
                        : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                    )}
                  >
                    <Link2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Inline link existing Google Sheet form */}
        {showLinkInput && admin && (
          <div
            className={cn(
              'flex flex-col sm:flex-row gap-2 pt-2 border-t',
              dark ? 'border-slate-800' : 'border-purple-100/80'
            )}
          >
            <input
              type="text"
              value={linkDraft}
              onChange={(e) => setLinkDraft(e.target.value)}
              placeholder={th ? 'วางลิงก์ Google Sheet (docs.google.com/spreadsheets/d/...)' : 'Paste Google Sheet URL or ID...'}
              className={cn(
                'flex-1 px-3 py-1.5 rounded-xl border text-xs font-medium outline-none',
                dark
                  ? 'bg-slate-950 border-slate-700 text-slate-100 focus:border-purple-400'
                  : 'bg-slate-50 border-purple-200 text-slate-800 focus:border-purple-500'
              )}
            />
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleSaveCustomLink}
                className="px-3 py-1.5 rounded-xl text-xs font-black bg-purple-600 hover:bg-purple-700 text-white cursor-pointer"
              >
                {th ? 'บันทึก' : 'Save'}
              </button>
              <button
                type="button"
                onClick={() => setShowLinkInput(false)}
                className={cn(
                  'px-2.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer',
                  dark ? 'border-slate-700 text-slate-300' : 'border-slate-200 text-slate-600'
                )}
              >
                {th ? 'ยกเลิก' : 'Cancel'}
              </button>
            </div>
          </div>
        )}

        {inlineToast && (
          <div
            className={cn(
              'text-[11px] font-bold px-2.5 py-1.5 rounded-xl flex items-center gap-1.5',
              inlineToast.tone === 'ok'
                ? dark
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-emerald-50 text-emerald-700'
                : dark
                  ? 'bg-rose-500/15 text-rose-300'
                  : 'bg-rose-50 text-rose-700'
            )}
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{inlineToast.text}</span>
          </div>
        )}
      </div>

      {/* Historical Data & Filter Modal */}
      {historyOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9990] bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
            onClick={() => setHistoryOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={cn(
                'w-full max-w-5xl max-h-[90vh] rounded-3xl border shadow-2xl flex flex-col overflow-hidden',
                dark
                  ? 'bg-slate-900 border-slate-800 text-slate-100'
                  : 'bg-white border-purple-100 text-slate-900'
              )}
            >
              {/* Modal Header */}
              <div
                className={cn(
                  'px-4 sm:px-6 py-4 border-b flex flex-wrap items-center justify-between gap-3',
                  dark ? 'border-slate-800 bg-slate-950/60' : 'border-purple-100 bg-purple-50/40'
                )}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={cn(
                      'w-10 h-10 rounded-2xl flex items-center justify-center shrink-0',
                      dark ? 'bg-purple-500/20 text-purple-300' : 'bg-purple-100 text-purple-700'
                    )}
                  >
                    <Filter className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className={cn('text-sm sm:text-base font-black truncate', dark ? 'text-white' : 'text-purple-950')}>
                      {th ? `ดูข้อมูลย้อนหลัง: ${schema.labelTh}` : `Historical Records: ${schema.labelEn}`}
                    </h3>
                    <p className={cn('text-[11px] font-semibold', dark ? 'text-slate-400' : 'text-slate-500')}>
                      {th
                        ? `พบ ${filteredRecords.length.toLocaleString()} จากทั้งหมด ${activeDataset.length.toLocaleString()} รายการ`
                        : `Showing ${filteredRecords.length.toLocaleString()} of ${activeDataset.length.toLocaleString()} records`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {/* Source toggle: App DB vs Backup Google Sheet */}
                  <div
                    className={cn(
                      'inline-flex p-0.5 rounded-xl border',
                      dark ? 'bg-slate-900 border-slate-700' : 'bg-white border-purple-200/80'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSourceMode('app')}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer',
                        sourceMode === 'app'
                          ? 'bg-purple-600 text-white shadow-xs'
                          : dark
                            ? 'text-slate-400 hover:text-slate-200'
                            : 'text-slate-600 hover:text-purple-700'
                      )}
                    >
                      <Database className="w-3 h-3" />
                      <span>{th ? 'ในระบบ' : 'App DB'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSourceMode('sheet')}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer',
                        sourceMode === 'sheet'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : dark
                            ? 'text-slate-400 hover:text-slate-200'
                            : 'text-slate-600 hover:text-emerald-700'
                      )}
                    >
                      <FileSpreadsheet className="w-3 h-3" />
                      <span>{th ? 'ชีตสำรอง' : 'Backup Sheet'}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => (sourceMode === 'app' ? void refreshAppHistory() : void refreshSheetHistory())}
                    title={th ? 'รีเฟรชข้อมูล' : 'Refresh'}
                    className={cn(
                      'p-2 rounded-xl border transition-colors cursor-pointer',
                      dark ? 'border-slate-700 text-slate-300 hover:bg-slate-800' : 'border-purple-200/80 bg-white text-slate-600 hover:bg-purple-50'
                    )}
                  >
                    <RefreshCw
                      className={cn(
                        'w-4 h-4',
                        (loadingAppHistory || loadingSheetHistory) && 'animate-spin'
                      )}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => setHistoryOpen(false)}
                    aria-label={th ? 'ปิด' : 'Close'}
                    className={cn(
                      'p-2 rounded-xl border transition-colors cursor-pointer',
                      dark ? 'border-slate-700 text-slate-300 hover:bg-slate-800' : 'border-purple-200/80 bg-white text-slate-600 hover:bg-rose-50 hover:text-rose-600'
                    )}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Filter Controls Bar */}
              <div
                className={cn(
                  'px-4 sm:px-6 py-3.5 border-b flex flex-col gap-3',
                  dark ? 'border-slate-800 bg-slate-900' : 'border-slate-100 bg-slate-50/70'
                )}
              >
                {/* Row 1: Quick Time Presets + Export */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'all', th: 'ทั้งหมด', en: 'All time' },
                        { id: '7d', th: '7 วันล่าสุด', en: 'Last 7 days' },
                        { id: '30d', th: '30 วันล่าสุด', en: 'Last 30 days' },
                        { id: 'this_month', th: 'เดือนนี้', en: 'This month' },
                        { id: 'this_year', th: 'ปีนี้', en: 'This year' },
                      ] as { id: DatePreset; th: string; en: string }[]
                    ).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setDatePreset(p.id);
                          setSelectedMonth('all');
                          setDateFrom('');
                          setDateTo('');
                        }}
                        className={cn(
                          'px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer',
                          datePreset === p.id
                            ? 'bg-purple-600 border-purple-600 text-white shadow-2xs'
                            : dark
                              ? 'bg-slate-950 border-slate-700 text-slate-300 hover:bg-slate-800'
                              : 'bg-white border-slate-200 text-slate-600 hover:border-purple-300'
                        )}
                      >
                        {th ? p.th : p.en}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {activeFilterCount > 0 && (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className={cn(
                          'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer',
                          dark
                            ? 'border-slate-700 text-amber-300 hover:bg-slate-800'
                            : 'bg-white border-amber-200 text-amber-700 hover:bg-amber-50'
                        )}
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{th ? `ล้างตัวกรอง (${activeFilterCount})` : `Reset (${activeFilterCount})`}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={filteredRecords.length === 0}
                      onClick={() => handleExportFiltered('xlsx')}
                      className={cn(
                        'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border disabled:opacity-40 cursor-pointer',
                        dark
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25'
                          : 'bg-white border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                      )}
                    >
                      <Download className="w-3 h-3" />
                      <span>Excel</span>
                    </button>
                    <button
                      type="button"
                      disabled={filteredRecords.length === 0}
                      onClick={() => handleExportFiltered('csv')}
                      className={cn(
                        'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border disabled:opacity-40 cursor-pointer',
                        dark
                          ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      )}
                    >
                      <Download className="w-3 h-3" />
                      <span>CSV</span>
                    </button>
                  </div>
                </div>

                {/* Row 2: Detailed Filters Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
                  {/* Search */}
                  <div className="relative sm:col-span-2">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={th ? 'ค้นหาชื่อครู รายละเอียด หมายเหตุ...' : 'Search teacher, details, notes...'}
                      className={cn(
                        'w-full pl-8 pr-3 py-1.5 rounded-xl border text-xs font-medium outline-none',
                        dark
                          ? 'bg-slate-950 border-slate-700 text-slate-100 focus:border-purple-400'
                          : 'bg-white border-slate-200 text-slate-800 focus:border-purple-400'
                      )}
                    />
                  </div>

                  {/* Month selector */}
                  <select
                    value={selectedMonth}
                    onChange={(e) => {
                      setSelectedMonth(e.target.value);
                      if (e.target.value !== 'all') setDatePreset('all');
                    }}
                    aria-label={th ? 'เลือกเดือน' : 'Filter by month'}
                    className={cn(
                      'px-2.5 py-1.5 rounded-xl border text-xs font-bold outline-none',
                      dark
                        ? 'bg-slate-950 border-slate-700 text-slate-200'
                        : 'bg-white border-slate-200 text-slate-700'
                    )}
                  >
                    <option value="all">{th ? 'ทุกเดือน' : 'All Months'}</option>
                    {availableMonths.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>

                  {/* Semester selector (or Date From if no semesters) */}
                  {availableSemesters.length > 0 ? (
                    <select
                      value={selectedSemester}
                      onChange={(e) => setSelectedSemester(e.target.value)}
                      aria-label={th ? 'เลือกภาคเรียน' : 'Filter by semester'}
                      className={cn(
                        'px-2.5 py-1.5 rounded-xl border text-xs font-bold outline-none',
                        dark
                          ? 'bg-slate-950 border-slate-700 text-slate-200'
                          : 'bg-white border-slate-200 text-slate-700'
                      )}
                    >
                      <option value="all">{th ? 'ทุกภาคเรียน' : 'All Semesters'}</option>
                      {availableSemesters.map((s) => (
                        <option key={s} value={s}>
                          {th ? `ภาคเรียน ${s}` : `Term ${s}`}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => {
                        setDateFrom(e.target.value);
                        setDatePreset('all');
                      }}
                      title={th ? 'ตั้งแต่วันที่' : 'From date'}
                      className={cn(
                        'px-2.5 py-1.5 rounded-xl border text-xs font-bold outline-none',
                        dark
                          ? 'bg-slate-950 border-slate-700 text-slate-200'
                          : 'bg-white border-slate-200 text-slate-700'
                      )}
                    />
                  )}

                  {/* Person / Teacher selector */}
                  <select
                    value={selectedPerson}
                    onChange={(e) => setSelectedPerson(e.target.value)}
                    aria-label={th ? 'เลือกครู / ผู้บันทึก' : 'Filter by person'}
                    className={cn(
                      'px-2.5 py-1.5 rounded-xl border text-xs font-bold outline-none',
                      dark
                        ? 'bg-slate-950 border-slate-700 text-slate-200'
                        : 'bg-white border-slate-200 text-slate-700'
                    )}
                  >
                    <option value="all">{th ? 'ทุกคน / ทุกรายการ' : 'All People'}</option>
                    {availablePersons.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>

                  {/* Status selector (if available) or Date To */}
                  {availableStatuses.length > 0 ? (
                    <select
                      value={selectedStatus}
                      onChange={(e) => setSelectedStatus(e.target.value)}
                      aria-label={th ? 'เลือกสถานะ' : 'Filter by status'}
                      className={cn(
                        'px-2.5 py-1.5 rounded-xl border text-xs font-bold outline-none',
                        dark
                          ? 'bg-slate-950 border-slate-700 text-slate-200'
                          : 'bg-white border-slate-200 text-slate-700'
                      )}
                    >
                      <option value="all">{th ? 'ทุกสถานะ' : 'All Statuses'}</option>
                      {availableStatuses.map(([val, lbl]) => (
                        <option key={val} value={val}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => {
                        setDateTo(e.target.value);
                        setDatePreset('all');
                      }}
                      title={th ? 'ถึงวันที่' : 'To date'}
                      className={cn(
                        'px-2.5 py-1.5 rounded-xl border text-xs font-bold outline-none',
                        dark
                          ? 'bg-slate-950 border-slate-700 text-slate-200'
                          : 'bg-white border-slate-200 text-slate-700'
                      )}
                    />
                  )}
                </div>

                {/* Custom From/To Date Range Row when Semester & Status already took the slots */}
                {(availableSemesters.length > 0 || availableStatuses.length > 0) && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className={cn('inline-flex items-center gap-1 font-bold', dark ? 'text-slate-400' : 'text-slate-500')}>
                      <Calendar className="w-3.5 h-3.5" />
                      {th ? 'กำหนดช่วงวันที่:' : 'Custom date range:'}
                    </span>
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => {
                        setDateFrom(e.target.value);
                        setDatePreset('all');
                      }}
                      className={cn(
                        'px-2.5 py-1 rounded-lg border text-xs font-semibold outline-none',
                        dark ? 'bg-slate-950 border-slate-700 text-slate-200' : 'bg-white border-slate-200 text-slate-700'
                      )}
                    />
                    <span className="text-slate-400 font-bold">–</span>
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => {
                        setDateTo(e.target.value);
                        setDatePreset('all');
                      }}
                      className={cn(
                        'px-2.5 py-1 rounded-lg border text-xs font-semibold outline-none',
                        dark ? 'bg-slate-950 border-slate-700 text-slate-200' : 'bg-white border-slate-200 text-slate-700'
                      )}
                    />
                  </div>
                )}
              </div>

              {/* Results Body */}
              <div className="flex-1 overflow-auto p-4 sm:p-5 custom-scrollbar">
                {(sourceMode === 'app' && loadingAppHistory) ||
                (sourceMode === 'sheet' && loadingSheetHistory) ? (
                  <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-400">
                    <Loader2 className="w-6 h-6 animate-spin text-purple-500" />
                    <p className="text-xs font-bold">
                      {th ? 'กำลังโหลดข้อมูลย้อนหลัง...' : 'Loading historical records...'}
                    </p>
                  </div>
                ) : sourceMode === 'sheet' && sheetError ? (
                  <div className="py-14 flex flex-col items-center justify-center gap-3 text-center">
                    <FileSpreadsheet className="w-9 h-9 text-amber-400" />
                    <p className={cn('text-xs font-bold max-w-md', dark ? 'text-slate-300' : 'text-slate-600')}>
                      {sheetError}
                    </p>
                    {!backupSettings && admin && (
                      <button
                        type="button"
                        onClick={handleCreateBackupSheet}
                        className="px-4 py-2 rounded-xl text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                      >
                        {th ? 'สร้างชีตสำรองตอนนี้' : 'Create Backup Sheet Now'}
                      </button>
                    )}
                  </div>
                ) : filteredRecords.length === 0 ? (
                  <div className="py-16 flex flex-col items-center justify-center gap-2 text-center text-slate-400">
                    <History className="w-8 h-8 opacity-40" />
                    <p className="text-xs font-bold">
                      {th ? 'ไม่พบข้อมูลย้อนหลังตามเงื่อนไขที่เลือก' : 'No historical records match your filter'}
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Desktop Table */}
                    <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr
                            className={cn(
                              'border-b font-black text-[10.5px] uppercase tracking-wider',
                              dark
                                ? 'bg-slate-950 border-slate-800 text-slate-400'
                                : 'bg-purple-50/70 border-purple-100 text-purple-900'
                            )}
                          >
                            {tableColumnHeaders.map((h, i) => (
                              <th key={i} className="px-3 py-2.5 whitespace-nowrap">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {filteredRecords.map((rec, idx) => (
                            <tr
                              key={rec.id}
                              className={cn(
                                'border-b last:border-b-0 transition-colors',
                                dark
                                  ? idx % 2 === 0
                                    ? 'bg-slate-900/40 border-slate-800/80 hover:bg-slate-800/60'
                                    : 'bg-slate-950/30 border-slate-800/80 hover:bg-slate-800/60'
                                  : idx % 2 === 0
                                    ? 'bg-white border-slate-100 hover:bg-purple-50/30'
                                    : 'bg-slate-50/50 border-slate-100 hover:bg-purple-50/30'
                              )}
                            >
                              {rec.columns.map((c, ci) => (
                                <td
                                  key={ci}
                                  className={cn(
                                    'px-3 py-2.5 align-top max-w-[260px] break-words',
                                    ci === 0 ? 'whitespace-nowrap font-bold tabular-nums' : 'font-medium'
                                  )}
                                >
                                  {c.value || '—'}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Cards */}
                    <div className="md:hidden space-y-2.5">
                      {filteredRecords.map((rec) => (
                        <div
                          key={rec.id}
                          className={cn(
                            'rounded-2xl border p-3 space-y-1.5',
                            dark ? 'bg-slate-950/50 border-slate-800' : 'bg-white border-purple-100/90 shadow-2xs'
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-black text-purple-600 dark:text-purple-300 tabular-nums">
                              {rec.date || '—'}
                            </span>
                            {rec.statusLabel && (
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded-full text-[10px] font-bold',
                                  dark ? 'bg-slate-800 text-slate-200' : 'bg-purple-50 text-purple-700'
                                )}
                              >
                                {rec.statusLabel}
                              </span>
                            )}
                          </div>
                          <p className={cn('text-xs font-black', dark ? 'text-white' : 'text-slate-900')}>
                            {rec.title}
                          </p>
                          {rec.detail && (
                            <p className={cn('text-[11px] font-medium leading-relaxed', dark ? 'text-slate-400' : 'text-slate-600')}>
                              {rec.detail}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
