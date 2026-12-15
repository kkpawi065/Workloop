import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import * as XLSX from 'xlsx';

/**
 * Central place for every "export / download" action in the app.
 * Every export builds a Blob and calls requestExport(); the preview dialog (ExportPreviewModal)
 * shows what will be saved and only calls saveBlob() after the user confirms.
 */

export interface ExportRequest {
  filename: string;
  blob: Blob;
  title?: string;
  /** Table preview for spreadsheet-like exports (first rows are shown). */
  previewRows?: unknown[][];
  /** Text preview (e.g. JSON). */
  previewText?: string;
  /** Picture shown as the preview (used for PDF files that are built from a picture). */
  previewImage?: Blob;
  note?: string;
}

type ExportHandler = (req: ExportRequest) => void;
let handler: ExportHandler | null = null;

let errorHandler: ((message: string) => void) | null = null;

export function registerExportHandler(fn: ExportHandler | null, onError?: (message: string) => void): void {
  handler = fn;
  errorHandler = fn ? onError || null : null;
}

/** Shows a visible error dialog when an export cannot be prepared. */
export function reportExportError(message: string): void {
  if (errorHandler) errorHandler(message);
  else console.error('Export error:', message);
}

/** Ask the user to confirm. If no dialog is mounted, fall back to saving directly. */
export function requestExport(req: ExportRequest): void {
  if (handler) {
    handler(req);
    return;
  }
  saveBlob(req.blob, req.filename);
}

/**
 * Starts a real browser download. The object URL stays alive for 60 s
 * (revoking it immediately can cancel the download on slower devices).
 */
export function saveBlob(blob: Blob, filename: string): boolean {
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      try { document.body.removeChild(a); } catch { /* already removed */ }
      URL.revokeObjectURL(url);
    }, 60000);
    return true;
  } catch (err) {
    console.error('saveBlob failed:', err);
    return false;
  }
}

/** Opens the file in a new tab (fallback when the browser blocks the download). */
export function openBlobInNewTab(blob: Blob): boolean {
  try {
    const url = URL.createObjectURL(blob);
    const w = window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 120000);
    return !!w;
  } catch {
    return false;
  }
}

const cellText = (c: unknown): string => (c === null || c === undefined ? '' : String(c));

/** CSV with a UTF-8 BOM so Excel shows Thai text correctly. */
export function rowsToCsvBlob(rows: unknown[][]): Blob {
  const csv = rows
    .map((r) => r.map((c) => '"' + cellText(c).replace(/"/g, '""') + '"').join(','))
    .join('\r\n');
  return new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function rowsToXlsxBlob(rows: unknown[][], sheetName = 'Data'): Blob {
  const ws = XLSX.utils.aoa_to_sheet(rows as any[][]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([out], { type: XLSX_MIME });
}

export function objectsToXlsxBlob(objs: Record<string, unknown>[], sheetName = 'Data'): Blob {
  const ws = XLSX.utils.json_to_sheet(objs);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([out], { type: XLSX_MIME });
}

export function jsonToBlob(data: unknown): Blob {
  return new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8;' });
}

/** Turns objects into table rows (header + values) for the preview. */
export function objectsToRows(objs: Record<string, unknown>[]): unknown[][] {
  if (objs.length === 0) return [];
  const keys = Object.keys(objs[0]);
  return [keys, ...objs.map((o) => keys.map((k) => o[k]))];
}

/* ---------- picture export helpers (html2canvas cannot read the oklch() colours Tailwind v4 uses) ---------- */

export function replaceOklchInCss(cssText: string): string {
  return cssText.replace(/oklch\(([^)]+)\)/g, (match, content: string) => {
    try {
      const parts = content.trim().split(/[\s,+/]+/);
      if (parts.length < 3) return match;
      const l = parts[0].endsWith('%') ? parseFloat(parts[0]) / 100 : parseFloat(parts[0]);
      const c = parts[1].endsWith('%') ? (parseFloat(parts[1]) / 100) * 0.4 : parseFloat(parts[1]);
      let h = 0;
      const hs = parts[2];
      if (hs !== 'none') {
        if (hs.endsWith('rad')) h = parseFloat(hs) * (180 / Math.PI);
        else if (hs.endsWith('turn')) h = parseFloat(hs) * 360;
        else h = parseFloat(hs);
      }
      let a = 1;
      if (parts.length >= 4) a = parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
      if (isNaN(l) || isNaN(c) || isNaN(h)) return match;
      const hr = (h * Math.PI) / 180;
      const oa = c * Math.cos(hr);
      const ob = c * Math.sin(hr);
      const l_ = l + 0.3963377774 * oa + 0.2158037573 * ob;
      const m_ = l - 0.1055613458 * oa - 0.0638541167 * ob;
      const s_ = l - 0.0894841775 * oa - 1.291485548 * ob;
      const l3 = l_ * l_ * l_;
      const m3 = m_ * m_ * m_;
      const s3 = s_ * s_ * s_;
      const rl = 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3;
      const gl = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3;
      const bl = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.7076147010 * s3;
      const toS = (x: number) => {
        const v = Math.max(0, Math.min(1, x));
        return v > 0.0031308 ? 1.055 * Math.pow(v, 1 / 2.4) - 0.055 : 12.92 * v;
      };
      const r = Math.round(toS(rl) * 255);
      const g = Math.round(toS(gl) * 255);
      const b = Math.round(toS(bl) * 255);
      return a === 1 ? 'rgb(' + r + ', ' + g + ', ' + b + ')' : 'rgba(' + r + ', ' + g + ', ' + b + ', ' + a + ')';
    } catch {
      return match;
    }
  });
}

function getCombinedCss(): string {
  let css = '';
  try {
    for (let i = 0; i < document.styleSheets.length; i++) {
      const sheet = document.styleSheets[i];
      try {
        const rules = sheet.cssRules || (sheet as any).rules;
        if (rules) for (let j = 0; j < rules.length; j++) css += rules[j].cssText + '\n';
      } catch {
        const owner = sheet.ownerNode as HTMLElement | null;
        if (owner && owner.nodeName.toLowerCase() === 'style') css += (owner.textContent || '') + '\n';
      }
    }
  } catch (err) {
    console.error('Error reading stylesheets:', err);
  }
  if (!css.trim()) {
    document.querySelectorAll('style').forEach((s) => { css += (s.textContent || '') + '\n'; });
  }
  return css;
}

/* html2canvas cannot parse modern colour functions (oklab, oklch, lab, lch, color(), color-mix()) that Tailwind v4 produces.
   Every such colour is converted to plain rgba() through a 1x1 canvas before the picture is taken. */
let colorCtx: CanvasRenderingContext2D | null = null;
const SENTINEL = '#010203';

function colorToRgba(value: string): string {
  try {
    if (!colorCtx) {
      const c = document.createElement('canvas');
      c.width = 1;
      c.height = 1;
      colorCtx = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | null;
    }
    const ctx = colorCtx;
    if (!ctx) return value;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = SENTINEL;
    ctx.fillStyle = value;
    if (ctx.fillStyle === SENTINEL) return value; // not a colour the browser understands
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    const a = Math.round((d[3] / 255) * 1000) / 1000;
    return 'rgba(' + d[0] + ', ' + d[1] + ', ' + d[2] + ', ' + a + ')';
  } catch {
    return value;
  }
}

const MODERN_COLOR_TEST = /(oklab|oklch|lab|lch|color-mix|color)\(/;

export function replaceModernColors(input: string): string {
  if (!MODERN_COLOR_TEST.test(input)) return input;
  const re = /(oklab|oklch|lab|lch|color-mix|color)\(/g;
  let out = '';
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(input)) !== null) {
    const start = match.index;
    if (start > 0 && /[A-Za-z0-9_-]/.test(input[start - 1])) continue; // part of a longer word
    let depth = 0;
    let j = start + match[0].length - 1;
    for (; j < input.length; j++) {
      if (input[j] === '(') depth++;
      else if (input[j] === ')') {
        depth--;
        if (depth === 0) break;
      }
    }
    if (j >= input.length) break;
    out += input.slice(last, start) + colorToRgba(input.slice(start, j + 1));
    last = j + 1;
    re.lastIndex = last;
  }
  return out + input.slice(last);
}

const COLOR_PROPS = [
  'color', 'background-color', 'background-image',
  'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
  'outline-color', 'text-decoration-color', 'caret-color', 'column-rule-color',
  'fill', 'stroke', 'box-shadow', 'text-shadow'
];

/** Same as getCombinedCss, but also downloads cross-origin stylesheets (Google Fonts) whose rules the browser will not let us read. */
const remoteCssCache: Record<string, string> = {};
async function getCombinedCssAsync(): Promise<string> {
  let css = getCombinedCss();
  try {
    const hrefs: string[] = [];
    for (let i = 0; i < document.styleSheets.length; i++) {
      const sheet = document.styleSheets[i];
      if (!sheet.href) continue;
      let readable = true;
      try { void (sheet.cssRules || (sheet as any).rules)?.length; } catch { readable = false; }
      if (!readable) hrefs.push(sheet.href);
    }
    for (const href of hrefs) {
      if (remoteCssCache[href] === undefined) {
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 4000);
          const res = await fetch(href, { signal: ctrl.signal });
          clearTimeout(timer);
          remoteCssCache[href] = res.ok ? await res.text() : '';
        } catch {
          remoteCssCache[href] = '';
        }
      }
      css += '\n' + remoteCssCache[href];
    }
  } catch (err) {
    console.warn('Could not read remote stylesheets:', err);
  }
  return css;
}

export async function captureElementToCanvas(
  el: HTMLElement,
  opts: { backgroundColor?: string; scale?: number; width?: number; windowWidth?: number; cloneFix?: (doc: Document) => void } = {}
): Promise<HTMLCanvasElement> {
  const safeCss = replaceOklchInCss(await getCombinedCssAsync());
  const options: any = {
    useCORS: true,
    logging: false,
    scale: opts.scale ?? 2,
    backgroundColor: opts.backgroundColor ?? '#ffffff',
    onclone: async (clonedDoc: Document) => {
      clonedDoc.querySelectorAll('style').forEach((s) => s.remove());
      clonedDoc.querySelectorAll('link[rel="stylesheet"]').forEach((s) => s.remove());
      const styleEl = clonedDoc.createElement('style');
      styleEl.textContent =
        safeCss +
        '\n*{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;animation:none!important;transition:none!important;}' +
        '\nhtml,body,*{font-family:"Sarabun","Noto Sans Thai",sans-serif!important;}' +
        '\n.truncate{overflow:visible!important;text-overflow:clip!important;white-space:normal!important;word-break:break-word!important;line-height:1.45!important;}';
      clonedDoc.head.appendChild(styleEl);
      // Hide purely decorative blurred blobs (the blur is dropped in the capture, which leaves a hard-edged circle)
      clonedDoc.querySelectorAll<HTMLElement>('[class*="blur-"]').forEach((n) => {
        const isBlurBlob = n.className && typeof n.className === 'string' && n.className.split(/\s+/).some((c) => /^blur-/.test(c));
        if (isBlurBlob && !(n.textContent || '').trim()) n.style.display = 'none';
      });
      // Make sure the web fonts are ready in the copy, otherwise text is measured with one font and drawn with another (clipped/odd spacing)
      try { await (clonedDoc as any).fonts?.ready; } catch { /* fonts API not available */ }
      const win = clonedDoc.defaultView;
      if (opts.cloneFix) opts.cloneFix(clonedDoc);
      clonedDoc.querySelectorAll('*').forEach((node) => {
        const h = node as HTMLElement;
        if (!h.style) return;
        if (h.style.cssText) h.style.cssText = replaceModernColors(replaceOklchInCss(h.style.cssText));
        if (!win) return;
        try {
          const cs = win.getComputedStyle(h);
          COLOR_PROPS.forEach((prop) => {
            const v = cs.getPropertyValue(prop);
            if (v && MODERN_COLOR_TEST.test(v)) h.style.setProperty(prop, replaceModernColors(v), 'important');
          });
        } catch {
          /* ignore elements that cannot be styled */
        }
      });
    }
  };
  if (opts.width) options.width = opts.width;
  // Capture the whole element even when the page is scrolled or the element is wider/taller than the window
  options.scrollX = -window.scrollX;
  options.scrollY = -window.scrollY;
  options.windowWidth = opts.windowWidth ?? Math.max(el.scrollWidth, document.documentElement.clientWidth);
  options.windowHeight = Math.max(el.scrollHeight, window.innerHeight);
  // Wait for pictures and fonts so nothing is drawn half-loaded
  try { await Promise.all(['400','500','600','700'].map((w) => (document as any).fonts?.load(w + ' 16px "Sarabun"', 'ก้ Abc 0123'))); } catch { /* fonts API not available */ }
  try { await (document as any).fonts?.ready; } catch { /* fonts API not available */ }
  await Promise.all(
    Array.from(el.querySelectorAll('img')).map((im) =>
      im.complete ? Promise.resolve() : new Promise<void>((res) => { im.addEventListener('load', () => res(), { once: true }); im.addEventListener('error', () => res(), { once: true }); setTimeout(res, 4000); })
    )
  );
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
  return html2canvas(el, options);
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas.toBlob returned null'))), 'image/png');
  });
}

/* ---------- clean timetable picture (drawn from data, not from a screenshot of the UI) ---------- */

export interface TimetableExportItem {
  day: string;
  period: string;
  timeRange: string;
  subject: string;
  subjectCode?: string;
  teacher: string;
  room: string;
  classLevel: string;
}

const DAY_KEYS = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์'];
const DAY_KEYS_EN = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

function dayRank(day: string): number {
  const d = day.replace(/^วัน/, '').trim().toLowerCase();
  const th = DAY_KEYS.findIndex((k) => d.startsWith(k));
  if (th >= 0) return th;
  const en = DAY_KEYS_EN.findIndex((k) => d.startsWith(k.slice(0, 3)));
  return en >= 0 ? en : 99;
}

const TEACHER_COLORS: [string, string][] = [
  ['#eef2ff', '#6366f1'], ['#ecfdf5', '#10b981'], ['#fff7ed', '#f97316'], ['#fdf2f8', '#ec4899'],
  ['#f0f9ff', '#0ea5e9'], ['#fefce8', '#eab308'], ['#f5f3ff', '#8b5cf6'], ['#f0fdfa', '#14b8a6'],
  ['#fef2f2', '#ef4444'], ['#f8fafc', '#64748b']
];

export function mk(tag: string, style: string, text?: string, parent?: HTMLElement): HTMLElement {
  const e = document.createElement(tag);
  if (style) e.setAttribute('style', style);
  if (text !== undefined) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
}

const EXPORT_ROOT_ID = 'wl-export-timetable';

export async function renderTimetableToCanvas(
  items: TimetableExportItem[],
  opts: {
    title: string;
    subtitle?: string;
    lang: string;
    scale?: number;
    customRoot?: { root: HTMLElement; tbody: HTMLElement } | null;
    backgroundColor?: string;
  }
): Promise<{ canvas: HTMLCanvasElement; rowBreaks: number[] }> {
  if (!items || items.length === 0) throw new Error('No timetable data to export');

  let root: HTMLElement;
  let tbody: HTMLElement;

  if (opts.customRoot) {
    root = opts.customRoot.root;
    tbody = opts.customRoot.tbody;
    root.id = EXPORT_ROOT_ID;
    root.style.position = 'absolute';
    root.style.left = '0';
    root.style.top = '0';
    root.style.zIndex = '-1';
    root.style.pointerEvents = 'none';
  } else {
    const th = opts.lang === 'th';
    const periodNum = (p: string) => {
      const n = parseInt(p, 10);
      return isNaN(n) ? 999 : n;
    };
    const periods = Array.from(new Set(items.map((i) => i.period))).sort((a, b) => periodNum(a) - periodNum(b));
    const timeOf: Record<string, string> = {};
    items.forEach((i) => {
      if (!timeOf[i.period] && i.timeRange) timeOf[i.period] = i.timeRange.replace(/\s+/g, '');
    });
    const days = Array.from(new Set(items.map((i) => i.day))).sort((a, b) => dayRank(a) - dayRank(b));
    const teachers = Array.from(new Set(items.map((i) => i.teacher)));
    const colorOf = (t: string) => TEACHER_COLORS[teachers.indexOf(t) % TEACHER_COLORS.length];

    root = mk(
      'div',
      'position:absolute;left:0;top:0;z-index:-1;pointer-events:none;background:#ffffff;color:#0f172a;padding:28px;box-sizing:border-box;font-family:"Sarabun","Noto Sans Thai","Quicksand",system-ui,sans-serif;'
    );
    root.id = EXPORT_ROOT_ID;
    root.style.width = Math.max(1100, 150 + Math.max(periods.length, 1) * 170) + 'px';

    mk('div', 'font-size:26px;font-weight:700;margin-bottom:4px;', opts.title, root);
    if (opts.subtitle) mk('div', 'font-size:14px;color:#475569;margin-bottom:16px;', opts.subtitle, root);

    const table = mk('table', 'width:100%;border-collapse:separate;border-spacing:0;table-layout:fixed;', undefined, root);
    const headRow = mk('tr', '', undefined, mk('thead', '', undefined, table));
    mk('th', 'width:110px;padding:10px 8px;background:#f1f5f9;border:1px solid #e2e8f0;font-size:13px;text-align:center;', th ? 'วัน / คาบ' : 'Day / Period', headRow);
    periods.forEach((p) => {
      const c = mk('th', 'padding:8px 6px;background:#f1f5f9;border:1px solid #e2e8f0;text-align:center;', undefined, headRow);
      mk('div', 'font-size:16px;font-weight:700;color:#be185d;', p, c);
      mk('div', 'font-size:11px;color:#64748b;font-weight:600;', timeOf[p] || '', c);
    });

    tbody = mk('tbody', '', undefined, table);
    days.forEach((day) => {
      const tr = mk('tr', '', undefined, tbody);
      mk('td', 'padding:10px 8px;border:1px solid #e2e8f0;background:#fff7ed;font-weight:700;font-size:14px;text-align:center;vertical-align:middle;', day, tr);
      periods.forEach((p) => {
        const td = mk('td', 'padding:6px;border:1px solid #e2e8f0;vertical-align:top;', undefined, tr);
        items
          .filter((i) => i.day === day && i.period === p)
          .forEach((i) => {
            const [bg, bd] = colorOf(i.teacher);
            const card = mk('div', 'margin-bottom:6px;padding:6px 8px;border-radius:8px;background:' + bg + ';border-left:4px solid ' + bd + ';', undefined, td);
            mk('div', 'font-size:13px;font-weight:700;line-height:1.35;word-break:break-word;', [i.subjectCode, i.subject].filter(Boolean).join(' · '), card);
            const where = [i.classLevel, i.room].filter(Boolean).join(' · ');
            if (where) mk('div', 'font-size:12px;color:#334155;line-height:1.35;', where, card);
            if (i.teacher) mk('div', 'font-size:12px;color:#475569;line-height:1.35;word-break:break-word;', i.teacher, card);
          });
      });
    });
  }

  document.body.appendChild(root);
  try {
    try {
      await (document as any).fonts?.ready;
    } catch {
      /* fonts API not available */
    }
    const scale = opts.scale ?? 2;
    const canvas = await captureElementToCanvas(root, {
      backgroundColor: opts.backgroundColor || '#ffffff',
      scale,
      cloneFix: (doc) => {
        const el = doc.getElementById(EXPORT_ROOT_ID);
        if (el) {
          el.style.position = 'static';
          el.style.zIndex = 'auto';
        }
      }
    });
    const top = root.getBoundingClientRect().top;
    const rowBreaks = Array.from(tbody.querySelectorAll('tr')).map((tr) =>
      Math.round((tr.getBoundingClientRect().bottom - top) * scale)
    );
    return { canvas, rowBreaks };
  } finally {
    root.remove();
  }
}

/** A4 landscape PDF from a tall picture; pages break between day rows when possible. */
export function canvasToPdfBlob(canvas: HTMLCanvasElement, rowBreaks: number[] = []): Blob {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 10;
  const imgW = pageW - margin * 2;
  const pxPerMm = canvas.width / imgW;
  const pagePx = Math.max(1, Math.floor((pageH - margin * 2) * pxPerMm));
  let start = 0;
  let first = true;
  while (start < canvas.height) {
    let end = Math.min(start + pagePx, canvas.height);
    if (end < canvas.height) {
      const fit = rowBreaks.filter((b) => b > start && b <= end);
      if (fit.length) end = fit[fit.length - 1];
    }
    const sliceH = end - start;
    const slice = document.createElement('canvas');
    slice.width = canvas.width;
    slice.height = sliceH;
    const ctx = slice.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, slice.width, slice.height);
    ctx.drawImage(canvas, 0, start, canvas.width, sliceH, 0, 0, canvas.width, sliceH);
    if (!first) pdf.addPage();
    pdf.addImage(slice.toDataURL('image/png'), 'PNG', margin, margin, imgW, sliceH / pxPerMm, undefined, 'FAST');
    first = false;
    start = end;
  }
  return pdf.output('blob');
}

/**
 * PDF of a table that keeps real Thai text: each page of the table is drawn by the browser (so Thai fonts work)
 * and placed on an A4 landscape page, with the header row repeated on every page.
 */
export async function rowsToPdfBlob(
  rows: unknown[][],
  opts: { title: string; subtitle?: string; rowsPerPage?: number }
): Promise<Blob> {
  if (!rows || rows.length === 0) throw new Error('No table data to export');
  const header = rows[0].map(cellText);
  const body = rows.slice(1).map((r) => header.map((_, i) => cellText(r[i]).slice(0, 300)));
  const perPage = opts.rowsPerPage ?? 18;
  const pages = Math.max(1, Math.ceil(body.length / perPage));
  const width = Math.max(1200, header.length * 120);
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 8;
  for (let p = 0; p < pages; p++) {
    const chunk = body.slice(p * perPage, (p + 1) * perPage);
    const root = mk(
      'div',
      'position:absolute;left:0;top:0;z-index:-1;pointer-events:none;background:#ffffff;color:#0f172a;padding:20px;box-sizing:border-box;font-family:"Sarabun","Noto Sans Thai","Quicksand",system-ui,sans-serif;width:' + width + 'px;'
    );
    root.id = EXPORT_ROOT_ID;
    mk('div', 'font-size:20px;font-weight:700;margin-bottom:2px;', opts.title, root);
    mk('div', 'font-size:12px;color:#64748b;margin-bottom:10px;', [opts.subtitle, (p + 1) + '/' + pages].filter(Boolean).join('  ·  '), root);
    const table = mk('table', 'width:100%;border-collapse:collapse;table-layout:auto;', undefined, root);
    const hr = mk('tr', '', undefined, mk('thead', '', undefined, table));
    header.forEach((h) => mk('th', 'padding:6px 5px;background:#7e22ce;color:#ffffff;border:1px solid #6b21a8;font-size:11px;text-align:left;vertical-align:top;word-break:break-word;', h, hr));
    const tb = mk('tbody', '', undefined, table);
    chunk.forEach((r, ri) => {
      const tr = mk('tr', '', undefined, tb);
      r.forEach((c) => mk('td', 'padding:5px;border:1px solid #e2e8f0;font-size:11px;line-height:1.35;vertical-align:top;word-break:break-word;background:' + (ri % 2 ? '#faf5ff' : '#ffffff') + ';', c, tr));
    });
    document.body.appendChild(root);
    try {
      try { await (document as any).fonts?.ready; } catch { /* fonts API not available */ }
      const canvas = await captureElementToCanvas(root, {
        backgroundColor: '#ffffff',
        scale: 1.5,
        cloneFix: (doc) => {
          const el = doc.getElementById(EXPORT_ROOT_ID);
          if (el) { el.style.position = 'static'; el.style.zIndex = 'auto'; }
        }
      });
      let imgW = pageW - margin * 2;
      let imgH = (canvas.height / canvas.width) * imgW;
      const maxH = pageH - margin * 2;
      if (imgH > maxH) { imgH = maxH; imgW = (canvas.width / canvas.height) * imgH; }
      if (p > 0) pdf.addPage();
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', margin, margin, imgW, imgH, undefined, 'FAST');
    } finally {
      root.remove();
    }
  }
  return pdf.output('blob');
}

/**
 * Turns already-built page elements (one per PDF page, A4) into a multi-page PDF.
 * Each element is drawn off-screen, captured, and placed on its own page. Returns the PDF and a JPEG of page 1.
 */
export async function elementsToPdfBlob(
  roots: HTMLElement[],
  opts: { orientation?: 'portrait' | 'landscape'; scale?: number } = {}
): Promise<{ blob: Blob; preview: string }> {
  if (!roots.length) throw new Error('No pages to export');
  const portrait = (opts.orientation || 'portrait') === 'portrait';
  const pdf = new jsPDF({ orientation: portrait ? 'portrait' : 'landscape', unit: 'mm', format: 'a4', compress: true });
  const pw = pdf.internal.pageSize.getWidth();
  const ph = pdf.internal.pageSize.getHeight();
  const holder = document.createElement('div');
  holder.setAttribute('style', 'position:fixed;left:-20000px;top:0;z-index:-1;');
  document.body.appendChild(holder);
  let preview = '';
  try {
    try {
      await (document as any).fonts?.ready;
    } catch {
      /* fonts API not available */
    }
    for (let i = 0; i < roots.length; i++) {
      holder.innerHTML = '';
      holder.appendChild(roots[i]);
      roots[i].id = 'wl-export-page';
      const canvas = await captureElementToCanvas(roots[i], {
        backgroundColor: '#ffffff',
        scale: opts.scale ?? 2,
        cloneFix: (doc) => {
          const h = doc.getElementById('wl-export-page')?.parentElement;
          if (h) {
            h.style.position = 'static';
            h.style.left = '0';
          }
        }
      });
      if (i > 0) pdf.addPage();
      const img = canvas.toDataURL('image/jpeg', 0.92);
      if (i === 0) preview = img;
      pdf.addImage(img, 'JPEG', 0, 0, pw, ph, undefined, 'FAST');
    }
  } finally {
    holder.remove();
  }
  return { blob: pdf.output('blob'), preview };
}
