import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export type BackupSectionKey =
  | 'monthly_work_logs'
  | 'academic_submissions'
  | 'teacher_compliance'
  | 'substitute_assignments'
  | 'quick_evaluations'
  | 'supervision_plans'
  | 'school_events'
  | 'sub_log'
  | 'bookings'
  | 'doc_library';

export interface BackupSectionSchema {
  key: BackupSectionKey;
  tabName: string;
  labelTh: string;
  labelEn: string;
  headers: string[];
}

export const BACKUP_SECTIONS: Record<BackupSectionKey, BackupSectionSchema> = {
  monthly_work_logs: {
    key: 'monthly_work_logs',
    tabName: 'MonthlyWorkLog',
    labelTh: 'บันทึกปฏิบัติงานรายเดือน',
    labelEn: 'Monthly Work Log',
    headers: [
      'Backup Timestamp',
      'Semester',
      'Month',
      'Teacher',
      'Date',
      'Day Type',
      'Time Range',
      'Details',
      'Remark',
      'Submitter',
      'Status',
    ],
  },
  academic_submissions: {
    key: 'academic_submissions',
    tabName: 'AcademicChecklist',
    labelTh: 'เช็คลิสต์เอกสารวิชาการ',
    labelEn: 'Academic Checklist',
    headers: [
      'Backup Timestamp',
      'Semester',
      'Teacher',
      'Syllabus',
      'Lesson Plan',
      'Midterm Exam',
      'Final Exam',
      'Grades',
      'Teaching Log',
      'Notes',
    ],
  },
  teacher_compliance: {
    key: 'teacher_compliance',
    tabName: 'TeacherCompliance',
    labelTh: 'เอกสารและวันหมดอายุครูต่างชาติ',
    labelEn: 'Teacher Compliance & Expiry',
    headers: [
      'Backup Timestamp',
      'Teacher',
      'Nationality',
      'Passport Expiry',
      'Non-B Visa Expiry',
      'Work Permit Expiry',
      'Teaching Permit Expiry',
      'Contract End',
      'Notes',
    ],
  },
  substitute_assignments: {
    key: 'substitute_assignments',
    tabName: 'SubstituteAssignments',
    labelTh: 'จัดครูสอนแทน',
    labelEn: 'Substitute Assignments',
    headers: [
      'Backup Timestamp',
      'Semester',
      'Date',
      'Day',
      'Period',
      'Time Range',
      'Absent Teacher',
      'Substitute Teacher',
      'Subject Code',
      'Subject',
      'Class',
      'Room',
      'Reason',
      'Status',
      'Notes',
    ],
  },
  quick_evaluations: {
    key: 'quick_evaluations',
    tabName: 'QuickEvaluations',
    labelTh: 'บันทึกนิเทศในแอป',
    labelEn: 'Quick Evaluations',
    headers: [
      'Backup Timestamp',
      'Semester',
      'Date',
      'Period',
      'Foreign Teacher',
      'Classroom',
      'Subject',
      'Evaluator',
      'Average Score (/5)',
      'Comment',
      'Synced To Main Sheet',
    ],
  },
  supervision_plans: {
    key: 'supervision_plans',
    tabName: 'SupervisionPlans',
    labelTh: 'แผนติดตาม & นัดนิเทศ',
    labelEn: 'Supervision Plans',
    headers: [
      'Backup Timestamp',
      'Semester',
      'Target Date',
      'Day',
      'Period',
      'Time Slot',
      'Foreign Teacher',
      'Classroom',
      'Room',
      'Subject',
      'Supervisor',
      'Status',
      'Notes',
    ],
  },
  school_events: {
    key: 'school_events',
    tabName: 'SchoolEvents',
    labelTh: 'ปฏิทินกิจกรรมโรงเรียน',
    labelEn: 'School Calendar Events',
    headers: [
      'Backup Timestamp',
      'Start Date',
      'End Date',
      'Category',
      'Title',
      'Note',
    ],
  },
  sub_log: {
    key: 'sub_log',
    tabName: 'AdminSubLog',
    labelTh: 'บันทึกสอนแทน/แลกคาบ (แอดมิน)',
    labelEn: 'Admin Substitution Log',
    headers: [
      'Backup Timestamp',
      'Date',
      'Period',
      'Class',
      'Absent Teacher',
      'Substitute Teacher',
      'Note',
    ],
  },
  bookings: {
    key: 'bookings',
    tabName: 'RoomBookings',
    labelTh: 'จองห้อง/อุปกรณ์',
    labelEn: 'Room & Equipment Bookings',
    headers: [
      'Backup Timestamp',
      'Date',
      'Period',
      'Resource',
      'Booked By',
      'Note',
    ],
  },
  doc_library: {
    key: 'doc_library',
    tabName: 'DocumentLibrary',
    labelTh: 'คลังเอกสาร & แบบฟอร์ม',
    labelEn: 'Document Library',
    headers: [
      'Backup Timestamp',
      'Category',
      'Title',
      'Link URL',
      'Note',
    ],
  },
};

export interface BackupSettings {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  updatedBy?: string;
}

const LOCAL_CACHE_KEY = 'workloop_backup_sheet_settings_v1';
const SPREADSHEET_ID_RE = /^[A-Za-z0-9_-]{10,120}$/;

export function formatBackupTimestamp(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function extractSpreadsheetId(raw: string): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  const match = trimmed.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{10,120})/);
  if (match && match[1]) return match[1];
  if (SPREADSHEET_ID_RE.test(trimmed)) return trimmed;
  return null;
}

export function buildSpreadsheetUrl(spreadsheetId: string): string {
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
}

export function readCachedBackupSettings(): BackupSettings | null {
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.spreadsheetId === 'string' && SPREADSHEET_ID_RE.test(parsed.spreadsheetId)) {
      return {
        spreadsheetId: parsed.spreadsheetId,
        spreadsheetUrl: parsed.spreadsheetUrl || buildSpreadsheetUrl(parsed.spreadsheetId),
        title: parsed.title || 'WorkLoop Data Backup',
        updatedBy: parsed.updatedBy,
      };
    }
  } catch {
    /* ignore */
  }
  return null;
}

function writeCachedBackupSettings(settings: BackupSettings | null) {
  try {
    if (!settings) {
      localStorage.removeItem(LOCAL_CACHE_KEY);
    } else {
      localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(settings));
    }
  } catch {
    /* ignore */
  }
}

export async function getBackupSettings(): Promise<BackupSettings | null> {
  const cached = readCachedBackupSettings();
  try {
    const snap = await getDoc(doc(db, 'backup_settings', 'default'));
    if (snap.exists()) {
      const data = snap.data() as Record<string, any>;
      if (typeof data.spreadsheetId === 'string' && SPREADSHEET_ID_RE.test(data.spreadsheetId)) {
        const result: BackupSettings = {
          spreadsheetId: data.spreadsheetId,
          spreadsheetUrl: String(data.spreadsheetUrl || buildSpreadsheetUrl(data.spreadsheetId)),
          title: String(data.title || 'WorkLoop Data Backup'),
          updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
        };
        writeCachedBackupSettings(result);
        return result;
      }
    }
  } catch (err) {
    console.warn('[BackupSettings] Failed to read from Firestore:', err);
  }
  return cached;
}

export function subscribeBackupSettings(
  onChange: (settings: BackupSettings | null) => void
): () => void {
  const cached = readCachedBackupSettings();
  if (cached) onChange(cached);

  return onSnapshot(
    doc(db, 'backup_settings', 'default'),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as Record<string, any>;
        if (typeof data.spreadsheetId === 'string' && SPREADSHEET_ID_RE.test(data.spreadsheetId)) {
          const result: BackupSettings = {
            spreadsheetId: data.spreadsheetId,
            spreadsheetUrl: String(data.spreadsheetUrl || buildSpreadsheetUrl(data.spreadsheetId)),
            title: String(data.title || 'WorkLoop Data Backup'),
            updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
          };
          writeCachedBackupSettings(result);
          onChange(result);
          return;
        }
      }
      onChange(null);
    },
    (err) => {
      console.warn('[BackupSettings] Snapshot listener warning:', err);
    }
  );
}

export async function saveBackupSettings(settings: BackupSettings): Promise<boolean> {
  const uid = auth.currentUser?.uid;
  const cleanId = settings.spreadsheetId.trim();
  if (!SPREADSHEET_ID_RE.test(cleanId)) return false;
  const cleanUrl = buildSpreadsheetUrl(cleanId);
  const cleanTitle = (settings.title || 'WorkLoop Data Backup').trim().slice(0, 160);
  const normalized: BackupSettings = {
    spreadsheetId: cleanId,
    spreadsheetUrl: cleanUrl,
    title: cleanTitle,
    updatedBy: uid || settings.updatedBy,
  };
  writeCachedBackupSettings(normalized);
  if (!uid) return true;
  try {
    await setDoc(doc(db, 'backup_settings', 'default'), {
      spreadsheetId: cleanId,
      spreadsheetUrl: cleanUrl,
      title: cleanTitle,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'backup_settings/default');
    return false;
  }
}

/**
 * Creates a brand-new Google Spreadsheet pre-populated with tabs and header rows
 * for every WorkLoop data-entry section, then saves it to backup_settings/default.
 */
export async function createMasterBackupSpreadsheet(
  accessToken: string,
  title = 'WorkLoop Data Backup (สำรองข้อมูลระบบ)'
): Promise<{ ok: boolean; settings?: BackupSettings; error?: string }> {
  if (!accessToken) {
    return { ok: false, error: 'NO_TOKEN' };
  }
  const sectionList = Object.values(BACKUP_SECTIONS);
  try {
    const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        properties: { title: title.slice(0, 160) },
        sheets: sectionList.map((sec, idx) => ({
          properties: {
            sheetId: idx + 1,
            title: sec.tabName,
            gridProperties: { frozenRowCount: 1 },
          },
        })),
      }),
    });

    if (!createRes.ok) {
      const errText = await createRes.text().catch(() => createRes.statusText);
      return { ok: false, error: errText || createRes.statusText };
    }

    const created = await createRes.json();
    const spreadsheetId: string | undefined = created?.spreadsheetId;
    if (!spreadsheetId || !SPREADSHEET_ID_RE.test(spreadsheetId)) {
      return { ok: false, error: 'INVALID_CREATED_ID' };
    }

    // Write header rows into every tab in a single batchUpdate
    await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          valueInputOption: 'RAW',
          data: sectionList.map((sec) => ({
            range: `'${sec.tabName}'!A1`,
            values: [sec.headers],
          })),
        }),
      }
    );

    const settings: BackupSettings = {
      spreadsheetId,
      spreadsheetUrl: buildSpreadsheetUrl(spreadsheetId),
      title: title.slice(0, 160),
    };
    await saveBackupSettings(settings);
    return { ok: true, settings };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'CREATE_FAILED' };
  }
}

/**
 * Ensures the target worksheet tab exists in the backup spreadsheet (creating it and
 * writing its header row if missing), then appends the supplied rows.
 */
export async function appendBackupRows(
  accessToken: string | null | undefined,
  sectionKey: BackupSectionKey,
  rows: string[][],
  explicitSpreadsheetId?: string
): Promise<{ ok: boolean; skipped?: boolean; error?: string; appendedCount?: number }> {
  if (!rows.length) return { ok: true, appendedCount: 0 };
  if (!accessToken) return { ok: false, skipped: true, error: 'NO_TOKEN' };

  const settings = explicitSpreadsheetId
    ? { spreadsheetId: explicitSpreadsheetId, spreadsheetUrl: buildSpreadsheetUrl(explicitSpreadsheetId), title: 'WorkLoop Data Backup' }
    : await getBackupSettings();
  if (!settings?.spreadsheetId) {
    return { ok: false, skipped: true, error: 'NO_BACKUP_SHEET' };
  }

  const schema = BACKUP_SECTIONS[sectionKey];
  const spreadsheetId = settings.spreadsheetId;

  const doAppend = async () =>
    fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`'${schema.tabName}'!A:Z`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ values: rows }),
      }
    );

  try {
    let res = await doAppend();
    if (!res.ok) {
      // Tab might not exist yet if user linked a custom spreadsheet — create it + header row, then retry once
      const addTabRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            requests: [
              {
                addSheet: {
                  properties: {
                    title: schema.tabName,
                    gridProperties: { frozenRowCount: 1 },
                  },
                },
              },
            ],
          }),
        }
      );
      if (addTabRes.ok) {
        await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`'${schema.tabName}'!A1`)}?valueInputOption=RAW`,
          {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ values: [schema.headers] }),
          }
        );
        res = await doAppend();
      }
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      return { ok: false, error: errText || res.statusText };
    }
    return { ok: true, appendedCount: rows.length };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'APPEND_FAILED' };
  }
}

/**
 * Fetches all rows from a section's tab inside the linked backup Google Spreadsheet.
 */
export async function fetchBackupTabRows(
  accessToken: string | null | undefined,
  sectionKey: BackupSectionKey,
  explicitSpreadsheetId?: string
): Promise<{ ok: boolean; headers: string[]; rows: string[][]; error?: string }> {
  const schema = BACKUP_SECTIONS[sectionKey];
  if (!accessToken) return { ok: false, headers: schema.headers, rows: [], error: 'NO_TOKEN' };
  const settings = explicitSpreadsheetId
    ? { spreadsheetId: explicitSpreadsheetId, spreadsheetUrl: buildSpreadsheetUrl(explicitSpreadsheetId), title: 'WorkLoop Data Backup' }
    : await getBackupSettings();
  if (!settings?.spreadsheetId) {
    return { ok: false, headers: schema.headers, rows: [], error: 'NO_BACKUP_SHEET' };
  }

  try {
    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(settings.spreadsheetId)}/values/${encodeURIComponent(`'${schema.tabName}'!A1:Z2000`)}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );
    if (!res.ok) {
      if (res.status === 400) {
        // Tab not yet created in linked spreadsheet -> return empty cleanly
        return { ok: true, headers: schema.headers, rows: [] };
      }
      const errText = await res.text().catch(() => res.statusText);
      return { ok: false, headers: schema.headers, rows: [], error: errText || res.statusText };
    }
    const json = await res.json();
    const values: string[][] = Array.isArray(json?.values) ? json.values : [];
    if (values.length <= 1) {
      return { ok: true, headers: values[0] || schema.headers, rows: [] };
    }
    return {
      ok: true,
      headers: values[0],
      rows: values.slice(1).map((r) => r.map((cell) => String(cell ?? ''))),
    };
  } catch (err: any) {
    return { ok: false, headers: schema.headers, rows: [], error: err?.message || 'FETCH_FAILED' };
  }
}
