import { useEffect, useState } from 'react';
import { registerExportHandler, saveBlob, openBlobInNewTab, ExportRequest } from '../lib/exporter';

type Props = { lang: string };

const MAX_PREVIEW_ROWS = 25;
const MAX_PREVIEW_COLS = 12;

function formatSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

/**
 * Preview + confirmation dialog shown before ANY file is saved to the user's device.
 * It is mounted once (App.tsx) and receives requests through requestExport() in lib/exporter.ts.
 */
export default function ExportPreviewModal({ lang }: Props) {
  const th = lang === 'th';
  const [req, setReq] = useState<ExportRequest | null>(null);
  const [status, setStatus] = useState<'idle' | 'started' | 'failed'>('idle');
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    registerExportHandler(
      (r) => {
        setStatus('idle');
        setErr(null);
        setReq(r);
      },
      (message) => {
        setReq(null);
        setErr(message);
      }
    );
    return () => registerExportHandler(null);
  }, []);

  useEffect(() => {
    if (!req) {
      setImgUrl(null);
      return;
    }
    const src = req.previewImage || (req.blob.type.startsWith('image/') ? req.blob : null);
    if (!src) {
      setImgUrl(null);
      return;
    }
    const url = URL.createObjectURL(src);
    setImgUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [req]);

  useEffect(() => {
    if (!req) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReq(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [req]);

  if (err) {
    return (
      <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" role="alertdialog" aria-modal="true" onClick={() => setErr(null)}>
        <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-2xl border border-rose-200 dark:border-rose-500/30 p-5" onClick={(e) => e.stopPropagation()}>
          <h2 className="font-black text-base text-rose-600 dark:text-rose-400">{th ? 'ส่งออกไฟล์ไม่สำเร็จ' : 'Export failed'}</h2>
          <p className="mt-2 text-sm break-words">{err}</p>
          <div className="mt-4 flex justify-end">
            <button type="button" autoFocus onClick={() => setErr(null)} className="min-h-[44px] px-5 rounded-full text-xs font-black text-white bg-[#bf2aa6] hover:bg-[#a3228d] cursor-pointer">
              {th ? 'ปิด' : 'Close'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!req) return null;

  const rows = req.previewRows ? req.previewRows.slice(0, MAX_PREVIEW_ROWS) : null;
  const totalRows = req.previewRows ? req.previewRows.length : 0;

  const confirm = () => {
    setStatus(saveBlob(req.blob, req.filename) ? 'started' : 'failed');
  };

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={th ? 'ตัวอย่างไฟล์ก่อนดาวน์โหลด' : 'File preview before download'}
      onClick={(e) => {
        if (e.target === e.currentTarget) setReq(null);
      }}
    >
      <div className="w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-3xl bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div className="px-5 pt-5 pb-3 border-b border-slate-200 dark:border-slate-700">
          <h2 className="font-black text-base">{req.title || (th ? 'ตัวอย่างไฟล์ก่อนดาวน์โหลด' : 'Preview before download')}</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 break-all">
            {req.filename} · {formatSize(req.blob.size)}
          </p>
        </div>

        <div className="flex-1 overflow-auto p-5 min-h-[160px]">
          {imgUrl && (
            <img src={imgUrl} alt={req.filename} className="max-w-full h-auto mx-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white" />
          )}

          {!imgUrl && rows && rows.length > 0 && (
            <div className="overflow-auto rounded-xl border border-slate-200 dark:border-slate-700">
              <table className="min-w-full text-xs">
                <tbody>
                  {rows.map((r, ri) => (
                    <tr key={ri} className={ri === 0 ? 'bg-slate-100 dark:bg-slate-800 font-bold' : 'border-t border-slate-100 dark:border-slate-800'}>
                      {r.slice(0, MAX_PREVIEW_COLS).map((c, ci) => (
                        <td key={ci} className="px-2 py-1.5 align-top max-w-[220px] truncate">
                          {String(c ?? '').slice(0, 60)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!imgUrl && rows && totalRows > 0 && (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              {th
                ? 'แสดงตัวอย่าง ' + rows.length + ' จากทั้งหมด ' + totalRows + ' แถว (ไฟล์จริงมีครบทุกแถว)'
                : 'Showing ' + rows.length + ' of ' + totalRows + ' rows (the file contains every row)'}
            </p>
          )}

          {!imgUrl && !rows && req.previewText && (
            <pre className="text-xs whitespace-pre-wrap break-words rounded-xl bg-slate-50 dark:bg-slate-800 p-3 max-h-[50dvh] overflow-auto">{req.previewText.slice(0, 4000)}</pre>
          )}

          {!imgUrl && !rows && !req.previewText && (
            <p className="text-sm text-slate-500 dark:text-slate-400">{th ? 'ไม่มีตัวอย่างสำหรับไฟล์ประเภทนี้' : 'No preview is available for this file type.'}</p>
          )}

          {req.note && <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{req.note}</p>}
        </div>

        {status === 'started' && (
          <div className="px-5 py-3 text-xs bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-t border-emerald-100 dark:border-emerald-500/20" role="status">
            {th
              ? 'เริ่มดาวน์โหลดแล้ว ตรวจในโฟลเดอร์ดาวน์โหลดของเครื่อง หากไม่พบไฟล์ ให้กด "เปิดในแท็บใหม่" แล้วบันทึกจากแท็บนั้น'
              : 'Download started. Check your Downloads folder. If the file does not appear, use "Open in new tab" and save it from there.'}
          </div>
        )}
        {status === 'failed' && (
          <div className="px-5 py-3 text-xs bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border-t border-rose-100 dark:border-rose-500/20" role="alert">
            {th ? 'เบราว์เซอร์ไม่อนุญาตให้ดาวน์โหลดโดยตรง ลองกด "เปิดในแท็บใหม่" แล้วบันทึกจากแท็บนั้น' : 'The browser blocked the download. Try "Open in new tab" and save it from there.'}
          </div>
        )}

        <div className="px-5 py-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-700">
          {(status === 'started' || status === 'failed') && (
            <button
              type="button"
              onClick={() => openBlobInNewTab(req.blob)}
              className="min-h-[44px] px-4 rounded-full text-xs font-bold border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {th ? 'เปิดในแท็บใหม่' : 'Open in new tab'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setReq(null)}
            className="min-h-[44px] px-4 rounded-full text-xs font-bold border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {status === 'started' ? (th ? 'ปิด' : 'Close') : th ? 'ยกเลิก' : 'Cancel'}
          </button>
          <button
            type="button"
            autoFocus
            onClick={confirm}
            className="min-h-[44px] px-5 rounded-full text-xs font-black text-white bg-[#bf2aa6] hover:bg-[#a3228d] cursor-pointer"
          >
            {status === 'idle' ? (th ? 'ยืนยันและดาวน์โหลด' : 'Confirm & download') : th ? 'ดาวน์โหลดอีกครั้ง' : 'Download again'}
          </button>
        </div>
      </div>
    </div>
  );
}
