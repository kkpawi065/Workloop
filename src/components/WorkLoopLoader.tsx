import { motion } from 'motion/react';
import { cn } from '../lib/utils';
import { Language } from '../constants/translations';

interface WorkLoopLoaderProps {
  lang: Language;
  theme: 'light' | 'dark';
  appName?: string;
  fullScreen?: boolean;
}

export default function WorkLoopLoader({
  lang,
  theme,
  appName = 'WorkLoop',
  fullScreen = true,
}: WorkLoopLoaderProps) {
  const dark = theme === 'dark';
  const th = lang === 'th';

  const content = (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      role="status"
      aria-label={th ? 'กำลังโหลด' : 'Loading'}
      className="relative z-10 flex flex-col items-center text-center select-none"
    >
      <div
        aria-label={appName}
        className={cn(
          'inline-flex items-baseline justify-center font-medium tracking-tight leading-none whitespace-nowrap',
          fullScreen ? 'text-[2.25rem] sm:text-[2.65rem]' : 'text-2xl sm:text-[1.85rem]',
          dark ? 'text-white' : 'text-purple-900'
        )}
      >
        {Array.from(String(appName)).map((ch, i) =>
          ch === 'o' && i >= 4 ? (
            <span key={i} aria-hidden="true" className="wl-mini-eye" />
          ) : (
            <span key={i} aria-hidden="true">
              {ch}
            </span>
          )
        )}
      </div>

      <p
        className={cn(
          'font-medium leading-none whitespace-nowrap',
          fullScreen ? 'mt-2 text-xs sm:text-[14px]' : 'mt-1.5 text-xs',
          dark ? 'text-purple-200/60' : 'text-purple-900/55'
        )}
      >
        {th ? 'กลุ่มสาระการเรียนรู้ภาษาต่างประเทศ' : 'Foreign Languages Department'}
      </p>
    </motion.div>
  );

  if (!fullScreen) {
    return <div className="py-20 px-6 flex items-center justify-center">{content}</div>;
  }

  return (
    <div
      className={cn(
        'relative h-screen w-full flex items-center justify-center p-6 overflow-hidden font-sans bg-transparent transition-colors duration-500',
        dark ? 'text-white' : 'text-slate-900'
      )}
    >
      {/* Signature pastel ambient glow matching the login screen */}
      <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden">
        <div
          className="absolute -top-20 -left-12 w-80 h-80 rounded-full"
          style={{ background: '#f9a8d4', opacity: dark ? 0.16 : 0.48, filter: 'blur(70px)' }}
        />
        <div
          className="absolute top-1/3 -right-16 w-88 h-88 rounded-full"
          style={{ background: '#a78bfa', opacity: dark ? 0.18 : 0.4, filter: 'blur(80px)' }}
        />
        <div
          className="absolute -bottom-24 left-1/4 w-80 h-80 rounded-full"
          style={{ background: '#93c5fd', opacity: dark ? 0.14 : 0.45, filter: 'blur(70px)' }}
        />
      </div>

      {content}
    </div>
  );
}
