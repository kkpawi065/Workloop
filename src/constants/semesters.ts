export interface Semester {
  id: string;
  year: number;
  term: number;
  teacherSheetId: string;
  studentSheetId: string;
  studentGid?: string;
  scheduleSheetId: string;
  scheduleGid?: string;
  studentImagesFolderId?: string;
  teacherImagesFolderId?: string;
  evaluationFormUrl?: string;
  studentFormUrl?: string;
  attendanceUrl?: string;
  extraLinks?: { label: string; url: string }[];
}

export const LEGACY_SEMESTER_ID = '2569-1';

export const BUILT_IN_SEMESTERS: Semester[] = [
  {
    id: '2569-1',
    year: 2569,
    term: 1,
    teacherSheetId: '1evNW1UcflWMYAlwB8bFkGXiLyPilTamkph1sLTVycPU',
    studentSheetId: '1sUF9nS8f4zkQ9GldUVcU82q0a7Eh83jidLYBamERcI4',
    studentGid: '959993909',
    scheduleSheetId: '13wfOLqX81c6GAU81KpwZIgZFWIhIdQtc',
    scheduleGid: '1950881023',
    studentImagesFolderId: '1WkEEZi9q5EzBPsO46aHNdnSF3vemxyTgHUmf7Q-4H-OfKPk6e2MjCCdpRmXhLpIAvLwTX50a',
    evaluationFormUrl: 'https://docs.google.com/forms/d/e/1FAIpQLSe628rtut8UPPXGjydQ7hiEYa5OxCkhqFRAMgWdQBcMcJe0ew/viewform?usp=header'
  },
  {
    id: '2569-2',
    year: 2569,
    term: 2,
    teacherSheetId: '1f2KG36fMRIvsBj_3LeEttSC4w5wUcG6b2Kik9MopYjM',
    studentSheetId: '1jcwD_foh41qbBxxp0DTRzlaO0pmhGFxxTC01GJ1s8yU',
    studentGid: '1947888717',
    scheduleSheetId: '1vwXvhYf5178I-ELfsAHmZLwDKwqIbT_3B9sKSomUdNo',
    scheduleGid: '2067131819',
    studentImagesFolderId: '1t8D8yzG1B8uU6i9Afk4qQr15lfnLwzYvcalBCWWenmo2OMYGxAWNQXvmgTDHdjmz02TGufXI',
    teacherImagesFolderId: '1euVzsjpB2kxcG4rENO74yq-cF4adLr715aeFAX7OodSBhovvVc68-40kroG5XNo9vLCwwtqn',
    evaluationFormUrl: 'https://docs.google.com/forms/d/e/1FAIpQLScSbg437fFqnYGixH4Itde4zCzH33azpx4V8XKznNqoEu7asw/viewform'
  }
];

export function semesterLabel(
  sem: { term: number; year: number } | undefined | null,
  lang: 'th' | 'en'
): string {
  if (!sem) return '';
  return lang === 'th'
    ? `ภาคเรียนที่ ${sem.term}/${sem.year}`
    : `Semester ${sem.term}/${sem.year}`;
}

export function sortSemestersDesc(a: Semester, b: Semester): number {
  if (b.year !== a.year) {
    return b.year - a.year;
  }
  return b.term - a.term;
}

// Each semester has its own evaluation form link (set in the semester management screen). No cross-semester fallback.

// Only https Google Forms links are accepted (blocks javascript:, other hosts, etc.)
export function isValidEvaluationFormUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  try {
    const u = new URL(url.trim());
    if (u.protocol !== 'https:') return false;
    return u.hostname === 'docs.google.com' || u.hostname === 'forms.gle' || u.hostname === 'forms.google.com';
  } catch {
    return false;
  }
}

export function isValidHttpsUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  try {
    return new URL(url.trim()).protocol === 'https:';
  } catch {
    return false;
  }
}

export function getEvaluationFormUrl(sem: { evaluationFormUrl?: string } | undefined | null): string {
  return sem && isValidEvaluationFormUrl(sem.evaluationFormUrl) ? String(sem.evaluationFormUrl).trim() : '';
}

export function isValidSheetId(id: string | null | undefined): boolean {
  if (!id || typeof id !== 'string') return false;
  return /^[A-Za-z0-9_-]{20,100}$/.test(id);
}
