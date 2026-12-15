import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface FloatingBubblesProps {
  theme: 'light' | 'dark';
}

export default function FloatingBubbles({ theme }: FloatingBubblesProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    // Bubble structure
    interface Bubble {
      x: number;
      y: number;
      radius: number;
      speedX: number;
      speedY: number;
      alpha: number;
      targetAlpha: number;
      colorType: 'purple' | 'pink' | 'teal';
    }

    const bubbleCount = Math.min(7, Math.floor((width * height) / 180000) + 3); // few, large bubbles
    const bubbles: Bubble[] = [];

    const colors = {
      dark: {
        purple: 'rgba(164, 134, 234, ', // Soft Lavender
        pink: 'rgba(218, 134, 176, ',   // Muted Sakura Blush
        teal: 'rgba(105, 179, 226, ',   // Soft Powder Sky
      },
      light: {
        purple: 'rgba(135, 102, 216, ', // Soft Lavender
        pink: 'rgba(201, 118, 160, ',   // Soft Dusty Blush
        teal: 'rgba(88, 162, 198, ',    // Soft Powder Sky
      },
    };

    function createBubble(isInitial = false): Bubble {
      const radius = Math.random() * 110 + 90; // 90px to 200px (large, calm)
      // 60% Soft Lavender, 20% Soft Dusty Blush, 20% Soft Powder Sky
      const colorsPool: Array<'purple' | 'pink' | 'teal'> = ['purple', 'purple', 'purple', 'pink', 'teal'];
      const colorType = colorsPool[Math.floor(Math.random() * colorsPool.length)];

      return {
        x: Math.random() * width,
        y: isInitial ? Math.random() * height : height + radius * 2,
        radius,
        speedX: (Math.random() - 0.5) * 0.14, // extremely slow drift
        speedY: -(Math.random() * 0.16 + 0.07), // smooth, unhurried rise
        alpha: isInitial ? Math.random() * 0.04 : 0, // fade in gently if created new
        targetAlpha: Math.random() * 0.045 + 0.03, // 3% to 7.5% opacity: serene & non-distracting
        colorType,
      };
    }

    // Initialize bubble elements
    for (let i = 0; i < bubbleCount; i++) {
      bubbles.push(createBubble(true));
    }

    function handleResize() {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    }

    window.addEventListener('resize', handleResize);

    function animate() {
      if (!ctx || !canvas) return;
      ctx.clearRect(0, 0, width, height);

      const colorSet = theme === 'dark' ? colors.dark : colors.light;

      for (let i = 0; i < bubbles.length; i++) {
        const b = bubbles[i];

        // Slow movement updates
        b.x += b.speedX;
        b.y += b.speedY;

        // Soft fade state transitions
        if (b.alpha < b.targetAlpha) {
          b.alpha += 0.0015;
        }

        // Draw gradient fills for realistic translucent spheres
        const gradient = ctx.createRadialGradient(
          b.x - b.radius * 0.25,
          b.y - b.radius * 0.25,
          b.radius * 0.05,
          b.x,
          b.y,
          b.radius
        );

        const baseColor = colorSet[b.colorType];
        gradient.addColorStop(0, `${baseColor}${b.alpha * 1.6})`);
        gradient.addColorStop(0.5, `${baseColor}${b.alpha * 0.8})`);
        gradient.addColorStop(1, `${baseColor}0)`);

        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fillStyle = gradient;
        ctx.fill();

        // Screen margins wrap around
        if (b.x - b.radius > width) {
          b.x = -b.radius;
        } else if (b.x + b.radius < 0) {
          b.x = width + b.radius;
        }

        // Recycle bubble once it floats out of view
        if (b.y + b.radius * 2 < 0) {
          bubbles[i] = createBubble(false);
        }
      }

      animationFrameId = requestAnimationFrame(animate);
    }

    animate();

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', handleResize);
    };
  }, [theme]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 z-0 pointer-events-none w-full h-full transition-opacity duration-1000"
      id="login-floating-bubbles"
    />
  );
}

/* ---------- MiniDatePicker: soft, minimal calendar popover (replaces the native date picker) ---------- */
const MDP_TH_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const MDP_TH_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const MDP_EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MDP_EN_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MDP_TH_DAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const MDP_EN_DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const mdpIso = (y: number, m: number, d: number) => y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
const mdpParse = (v: string | undefined | null) => {
  const x = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
  return x ? { y: +x[1], m: +x[2] - 1, d: +x[3] } : null;
};

// Pastel colour per weekday (Sun..Sat) - matches the day colours used across the app
const MDP_TONES = [
  { head: 'text-rose-400', cell: 'bg-rose-50/70 hover:bg-rose-100 text-rose-700', cellD: 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-200', sel: 'bg-rose-200 text-rose-900', selD: 'bg-rose-500/80 text-white', today: 'ring-1 ring-rose-400' },
  { head: 'text-yellow-500', cell: 'bg-yellow-50/80 hover:bg-yellow-100 text-yellow-800', cellD: 'bg-yellow-500/10 hover:bg-yellow-500/20 text-yellow-200', sel: 'bg-yellow-200 text-yellow-900', selD: 'bg-yellow-500/80 text-white', today: 'ring-1 ring-yellow-400' },
  { head: 'text-pink-400', cell: 'bg-pink-50/70 hover:bg-pink-100 text-pink-700', cellD: 'bg-pink-500/10 hover:bg-pink-500/20 text-pink-200', sel: 'bg-pink-200 text-pink-900', selD: 'bg-pink-500/80 text-white', today: 'ring-1 ring-pink-400' },
  { head: 'text-emerald-500', cell: 'bg-emerald-50/70 hover:bg-emerald-100 text-emerald-700', cellD: 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200', sel: 'bg-emerald-200 text-emerald-900', selD: 'bg-emerald-500/80 text-white', today: 'ring-1 ring-emerald-400' },
  { head: 'text-orange-400', cell: 'bg-orange-50/70 hover:bg-orange-100 text-orange-700', cellD: 'bg-orange-500/10 hover:bg-orange-500/20 text-orange-200', sel: 'bg-orange-200 text-orange-900', selD: 'bg-orange-500/80 text-white', today: 'ring-1 ring-orange-400' },
  { head: 'text-sky-400', cell: 'bg-sky-50/70 hover:bg-sky-100 text-sky-700', cellD: 'bg-sky-500/10 hover:bg-sky-500/20 text-sky-200', sel: 'bg-sky-200 text-sky-900', selD: 'bg-sky-500/80 text-white', today: 'ring-1 ring-sky-400' },
  { head: 'text-violet-400', cell: 'bg-violet-50/70 hover:bg-violet-100 text-violet-700', cellD: 'bg-violet-500/10 hover:bg-violet-500/20 text-violet-200', sel: 'bg-violet-200 text-violet-900', selD: 'bg-violet-500/80 text-white', today: 'ring-1 ring-violet-400' },
];

export function MiniDatePicker({ value, onChange, className, lang, dark, ariaLabel }: {
  value: string | undefined | null;
  onChange: (v: string) => void;
  className?: string;
  lang?: string;
  dark?: boolean;
  ariaLabel?: string;
}) {
  const th = lang === 'th';
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const sel = mdpParse(value);
  const now = new Date();
  const [view, setView] = useState<{ y: number; m: number }>({ y: sel ? sel.y : now.getFullYear(), m: sel ? sel.m : now.getMonth() });
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const place = () => {
    const b = btnRef.current;
    if (!b) return;
    const r = b.getBoundingClientRect();
    const w = 280;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
    const h = 330;
    const top = r.bottom + 8 + h > window.innerHeight && r.top - 8 - h > 0 ? r.top - 8 - h : r.bottom + 8;
    setPos({ top, left });
  };

  useEffect(() => {
    if (!open) return;
    place();
    const onDown = (e: MouseEvent | TouchEvent) => {
      const tg = e.target as Node;
      if (popRef.current?.contains(tg) || btnRef.current?.contains(tg)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const onMove = () => place();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open]);

  const label = sel
    ? sel.d + ' ' + (th ? MDP_TH_SHORT : MDP_EN_SHORT)[sel.m] + ' ' + (th ? sel.y + 543 : sel.y)
    : (th ? 'เลือกวันที่' : 'Select date');

  const first = new Date(view.y, view.m, 1).getDay();
  const dim = new Date(view.y, view.m + 1, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < first; i++) cells.push(null);
  for (let d = 1; d <= dim; d++) cells.push(d);
  const todayIso = mdpIso(now.getFullYear(), now.getMonth(), now.getDate());
  const selIso = sel ? mdpIso(sel.y, sel.m, sel.d) : '';
  const go = (delta: number) => {
    const d = new Date(view.y, view.m + delta, 1);
    setView({ y: d.getFullYear(), m: d.getMonth() });
  };
  const pick = (v: string) => { onChange(v); setOpen(false); };

  const panel = dark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-purple-100 text-slate-700';
  const mute = dark ? 'text-slate-500' : 'text-slate-400';
  const nav = 'w-7 h-7 rounded-full flex items-center justify-center text-sm font-black cursor-pointer ' + (dark ? 'hover:bg-slate-800 text-slate-300' : 'hover:bg-purple-50 text-purple-500');

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => { if (!open && sel) setView({ y: sel.y, m: sel.m }); setOpen((o) => !o); }}
        className={(className || '') + ' text-left whitespace-nowrap truncate'}
      >
        {label}
      </button>
      {open && typeof document !== 'undefined' && createPortal(
        <div
          ref={popRef}
          data-solid="chat"
aria-label={th ? 'เลือกวันที่' : 'Choose a date'}
          style={{ position: 'fixed', top: pos.top, left: pos.left, width: 280, zIndex: 9999, backgroundColor: dark ? '#0f172a' : '#fdf8ff', backdropFilter: 'none', WebkitBackdropFilter: 'none', opacity: 1 }}
          className={'rounded-2xl p-4 shadow-sm ' + panel}
        >
          <div className="flex items-center justify-between mb-3">
            <button type="button" aria-label="Previous month" onClick={() => go(-1)} className={nav}>‹</button>
            <div className="text-sm font-black tracking-tight">
              {(th ? MDP_TH_MONTHS : MDP_EN_MONTHS)[view.m]} {th ? view.y + 543 : view.y}
            </div>
            <button type="button" aria-label="Next month" onClick={() => go(1)} className={nav}>›</button>
          </div>
          <div className="grid grid-cols-7 gap-y-1 text-center">
            {(th ? MDP_TH_DAYS : MDP_EN_DAYS).map((d) => (
              <div key={d} className={'text-[10px] font-bold py-1 ' + MDP_TONES[(th ? MDP_TH_DAYS : MDP_EN_DAYS).indexOf(d)].head}>{d}</div>
            ))}
            {cells.map((d, i) => {
              if (d === null) return <div key={'e' + i} />;
              const iso = mdpIso(view.y, view.m, d);
              const isSel = iso === selIso;
              const isToday = iso === todayIso;
              const tone = MDP_TONES[(first + d - 1) % 7];
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => pick(iso)}
                  className={'mx-auto w-9 h-9 rounded-full text-xs font-bold cursor-pointer flex items-center justify-center ' + (
                    isSel
                      ? (dark ? tone.selD : tone.sel)
                      : (dark ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-100/80') + (isToday ? (dark ? ' bg-slate-800 font-black' : ' bg-slate-100 font-black') : '')
                  )}
                >
                  {d}
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between mt-3 pt-3 border-t border-purple-100/60">
            <button type="button" onClick={() => pick('')} className={'text-[11px] font-black cursor-pointer transition-colors ' + mute + ' hover:text-pink-500 active:text-pink-500'}>{th ? 'ล้าง' : 'Clear'}</button>
            <button type="button" onClick={() => pick(todayIso)} className={'text-[11px] font-black cursor-pointer transition-colors ' + mute + ' hover:text-pink-500 active:text-pink-500'}>{th ? 'วันนี้' : 'Today'}</button>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
