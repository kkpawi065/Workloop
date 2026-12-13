/**
 * Sheet Layout & Dynamic Column Detection Utilities
 * For modern semesters (2/2569 and beyond)
 */

/**
 * Detect aspect rating column indices dynamically
 * Headers ending with bracket syntax e.g. "หมวด [ข้อ]", excluding co-teacher questions
 */
export function detectAspectIndices(headers: string[]): number[] {
  if (!headers || !Array.isArray(headers)) return [];
  const indices: number[] = [];

  headers.forEach((header, idx) => {
    const h = String(header || '').trim();
    if (!h) return;
    // Exclude co-teacher questions like "ครูประจำวิชาเข้าสอนร่วม"
    if (/ครูประจำวิชาเข้าสอนร่วม|co-teacher/i.test(h)) return;

    // Matches [aspect name] at the end of header or bracketed descriptor
    if (/\[[^\]]+\]\s*$/.test(h)) {
      indices.push(idx);
    }
  });

  return indices;
}

/**
 * Extract clean aspect title from bracketed or compound headers
 * e.g. "การจัดการเรียนการสอน [เนื้อหาสาระที่นำเสนอ...]" -> "เนื้อหาสาระที่นำเสนอ..."
 */
export function cleanAspectHeader(header: string): string {
  if (!header) return '';
  const trimmed = String(header).trim();
  const match = trimmed.match(/\[([^\]]+)\]\s*$/) || trimmed.match(/\[([^\]]+)\]/);
  if (match && match[1]) {
    return match[1].trim();
  }
  return trimmed;
}

/**
 * Normalize classroom notation across varied formats
 * Examples:
 * - normalizeClassroom('ม.6', '2') => 'ม.6/2'
 * - normalizeClassroom('6', '2') => 'ม.6/2'
 * - normalizeClassroom('ม.4/5') => 'ม.4/5'
 * - normalizeClassroom('4/5') => 'ม.4/5'
 * - normalizeClassroom('M.4/5') => 'ม.4/5'
 */
export function normalizeClassroom(rawLevel?: string, rawRoom?: string): string {
  const levelStr = String(rawLevel || '').trim();
  const roomStr = String(rawRoom || '').trim();

  // If level already contains a slash (e.g. "ม.4/5" or "4/5" or "M.4/5")
  if (levelStr.includes('/')) {
    let clean = levelStr
      .replace(/^([Mm]\.?|ม\.?)\s*/i, '') // strip leading M, M., ม, ม.
      .trim();
    // Normalize to ม.X/Y
    return `ม.${clean}`;
  }

  // If room is provided separately
  if (roomStr) {
    let cleanLevel = levelStr
      .replace(/^([Mm]\.?|ม\.?)\s*/i, '')
      .trim();
    let cleanRoom = roomStr
      .replace(/^ห้อง\s*/i, '')
      .trim();

    if (cleanLevel && cleanRoom) {
      return `ม.${cleanLevel}/${cleanRoom}`;
    }
  }

  // Fallback for single level string without slash
  if (levelStr) {
    if (/^[1-6]$/.test(levelStr)) {
      return `ม.${levelStr}`;
    }
    if (/^[Mm]\.?[1-6]$/i.test(levelStr)) {
      return `ม.${levelStr.replace(/^[Mm]\.?/i, '')}`;
    }
    return levelStr;
  }

  return '';
}

/**
 * Strips nickname or trailing parenthesized text from foreign teacher names
 * e.g. "Ms. Maria Odessa Santos Limpoc (ครูมาเรีย)" => "Ms. Maria Odessa Santos Limpoc"
 */
export function stripNickname(name?: string): string {
  if (!name || typeof name !== 'string') return '';
  return name.replace(/\s*\([^)]*\)\s*$/, '').trim();
}

/**
 * Identifies if a comment cell contains placeholder/empty content
 */
export function isPlaceholderComment(comment?: string): boolean {
  if (!comment || typeof comment !== 'string') return true;
  const c = comment.trim().toLowerCase();
  if (
    c === '' ||
    c === '-' ||
    c === '--' ||
    c === '.' ||
    c === '..' ||
    c === '...' ||
    c === 'ไม่มี' ||
    c === 'ไม่มีค่ะ' ||
    c === 'ไม่มีครับ' ||
    c === 'ไม่มีจ้า' ||
    c === 'ไม่มีข้อเสนอแนะ' ||
    c === 'none' ||
    c === 'n/a' ||
    c === 'na' ||
    c === 'nil' ||
    c === 'no' ||
    c === 'nothing'
  ) {
    return true;
  }
  return false;
}

/**
 * Splits comma-delimited rating tokens (or single rating token) into numeric scores (0-10 scale)
 */
export function splitRatingTokens(cellValue?: string): number[] {
  if (cellValue === undefined || cellValue === null || cellValue === '') return [];
  const raw = String(cellValue).trim();
  if (!raw) return [];

  // Split tokens by comma or newline
  const tokens = raw.split(/[,\n]+/).map(t => t.trim()).filter(Boolean);
  const scores: number[] = [];

  for (const token of tokens) {
    // Star ratings
    const starCount = (token.match(/[⭐🌟]/g) || []).length;
    if (starCount > 0) {
      if (starCount === 5) scores.push(10);
      else if (starCount === 4) scores.push(8);
      else if (starCount === 3) scores.push(6);
      else if (starCount === 2) scores.push(4);
      else if (starCount === 1) scores.push(2);
      else scores.push(Math.min(10, starCount * 2));
      continue;
    }

    // Word ratings
    const lower = token.toLowerCase();
    if (lower === 'ดีมาก' || lower === 'excellent') {
      scores.push(10);
      continue;
    }
    if (lower === 'ดี' || lower === 'good') {
      scores.push(8);
      continue;
    }
    if (lower === 'พอใช้' || lower === 'fair') {
      scores.push(6);
      continue;
    }
    if (lower === 'ควรปรับปรุงอย่างเร่งด่วน' || lower.includes('urgent')) {
      scores.push(2);
      continue;
    }
    if (lower === 'ควรปรับปรุง' || lower.includes('needs improvement')) {
      scores.push(4);
      continue;
    }

    // Numeric parsing
    const num = parseFloat(token.replace(/[^0-9.]/g, ''));
    if (!isNaN(num)) {
      if (num > 0 && num <= 5) {
        scores.push(num * 2);
      } else if (num > 5 && num <= 10) {
        scores.push(num);
      }
    }
  }

  return scores;
}

/**
 * Generates a concise 2-4 line summary of detected sheet structure
 */
export function describeLayout(
  type: 'teacher' | 'student' | 'schedule',
  headers: string[],
  rows: any[][],
  lang: 'th' | 'en'
): string {
  const safeHeaders = (headers || []).map(h => String(h || '').trim());
  const safeRows = rows || [];
  const rowCount = safeRows.length;

  if (type === 'teacher') {
    const tIdx = safeHeaders.findIndex(h => /ต่างชาติ|foreign/i.test(h));
    const tHeader = tIdx !== -1 ? safeHeaders[tIdx] : (lang === 'th' ? 'ไม่พบ' : 'Not found');

    const cIdx = safeHeaders.findIndex(h => /ระดับชั้น|ชั้นเรียน|classroom/i.test(h));
    const cHeader = cIdx !== -1 ? safeHeaders[cIdx] : (lang === 'th' ? 'ไม่พบ' : 'Not found');

    const aspects = detectAspectIndices(safeHeaders);
    const commIdx = safeHeaders.findIndex(h => /ความเห็น|ข้อเสนอแนะ|comment/i.test(h));
    const commHeader = commIdx !== -1 ? safeHeaders[commIdx] : (lang === 'th' ? 'ไม่พบ' : 'Not found');

    return lang === 'th'
      ? `ครูผู้ประเมิน: ${rowCount} แถว | ครูต่างชาติ: "${tHeader}" | ชั้นเรียน: "${cHeader}" | ตัวชี้วัด: ${aspects.length} ด้าน | ความเห็น: "${commHeader}"`
      : `Teacher Observations: ${rowCount} rows | Foreign Teacher: "${tHeader}" | Class: "${cHeader}" | Aspects: ${aspects.length} | Comments: "${commHeader}"`;
  }

  if (type === 'student') {
    const tIdx = safeHeaders.findIndex(h => /ต่างชาติ|foreign/i.test(h));
    const tHeader = tIdx !== -1 ? safeHeaders[tIdx] : (lang === 'th' ? 'ไม่พบ' : 'Not found');

    const lvlIdx = safeHeaders.findIndex(h => /ระดับชั้น/i.test(h));
    const roomIdx = safeHeaders.findIndex(h => /ห้อง/i.test(h) && !/โฮมรูม/i.test(h));
    const classCombo = lvlIdx !== -1 && roomIdx !== -1
      ? `${safeHeaders[lvlIdx]} + ${safeHeaders[roomIdx]}`
      : (lvlIdx !== -1 ? safeHeaders[lvlIdx] : (lang === 'th' ? 'ไม่พบ' : 'Not found'));

    const aspects = detectAspectIndices(safeHeaders);
    const commIdx = safeHeaders.findIndex(h => /ความเห็น|ข้อเสนอแนะ|comment/i.test(h));
    const commHeader = commIdx !== -1 ? safeHeaders[commIdx] : (lang === 'th' ? 'ไม่พบ' : 'Not found');

    return lang === 'th'
      ? `ผลประเมินผู้เรียน: ${rowCount} แถว | ครูต่างชาติ: "${tHeader}" | ระดับชั้น/ห้อง: "${classCombo}" | ตัวชี้วัด: ${aspects.length} ด้าน | ความเห็น: "${commHeader}"`
      : `Student Evaluations: ${rowCount} rows | Foreign Teacher: "${tHeader}" | Level/Room: "${classCombo}" | Aspects: ${aspects.length} | Comments: "${commHeader}"`;
  }

  if (type === 'schedule') {
    const tIdx = safeHeaders.findIndex(h => (h.includes('ชื่อ-สกุล') || h.includes('ครู') || h.includes('teacher')) && !h.includes('รหัส'));
    const typeIdx = safeHeaders.findIndex(h => h.includes('ประเภท') || h.includes('type') || h.includes('kind'));

    const teachers = new Set<string>();
    let teachCount = 0;

    safeRows.forEach(r => {
      if (tIdx !== -1 && r[tIdx]) {
        const val = String(r[tIdx]).trim();
        if (val) teachers.add(val);
      }
      if (typeIdx !== -1) {
        const pType = String(r[typeIdx] || '').trim();
        if (pType.includes('สอน') || pType.toLowerCase() === 'teach') {
          teachCount++;
        }
      } else {
        teachCount++;
      }
    });

    return lang === 'th'
      ? `ตารางสอน: ${rowCount} แถว | ครูผู้สอน: ${teachers.size} ท่าน | คาบสอนจริง: ${teachCount} คาบ`
      : `Schedule Timetable: ${rowCount} rows | Teachers: ${teachers.size} | Teaching Periods: ${teachCount}`;
  }

  return '';
}
