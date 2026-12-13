import { useState, useEffect, useId } from 'react';
import { motion, MotionConfig } from 'motion/react';
import { User } from 'firebase/auth';
import { initAuth, googleSignIn } from './lib/firebase';
import Dashboard from './components/Dashboard';
import ExportPreviewModal from './components/ExportPreviewModal';
import MascotIllustration from './components/MascotIllustration';
import FloatingBubbles from './components/FloatingBubbles';
// @ts-ignore
import mascotImage from './mascot.jpg';
import { cn } from './lib/utils';
import { Sun, Moon, ArrowRight } from 'lucide-react';
import { translations, Language } from './constants/translations';
import WorkLoopLoader from './components/WorkLoopLoader';

function MonoGoogleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className || 'w-4 h-4 shrink-0'} fill="currentColor" aria-hidden="true">
      <path d="M21.8 12.23c0-.72-.06-1.41-.18-2.08H12v3.94h5.5a4.7 4.7 0 0 1-2.04 3.09v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.51zM12 22.2c2.76 0 5.07-.91 6.76-2.46l-3.3-2.56c-.91.61-2.08.98-3.46.98-2.66 0-4.91-1.8-5.72-4.21H2.87v2.64A10.2 10.2 0 0 0 12 22.2zM6.28 13.95a6.12 6.12 0 0 1 0-3.9V7.41H2.87a10.2 10.2 0 0 0 0 9.18l3.41-2.64zM12 5.84c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.06 2.79 14.75 1.8 12 1.8a10.2 10.2 0 0 0-9.13 5.61l3.41 2.64C7.09 7.64 9.34 5.84 12 5.84z" />
    </svg>
  );
}

/** Refined monochrome WorkLoop mark (loop arrow + check) matching inline text stroke weight. */
function MonoWorkLoopMark({ className }: { className?: string }) {
  return (
    <svg viewBox="20 18 80 80" className={className || 'w-3.5 h-3.5 shrink-0'} fill="none" aria-hidden="true">
      <path d="M87.2 47.3A30 30 0 1 1 62.6 30.1" stroke="currentColor" strokeWidth="6.5" strokeLinecap="round" />
      <path d="M61.5 22L74.5 31.2L61.5 40Z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M47.5 61.5L56 70L73 51.5" stroke="currentColor" strokeWidth="6.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** WorkLoop logo: a loop arrow (recurring monitoring) around a check mark (work done). */
function WorkLoopLogo({ className }: { className?: string }) {
  const gid = 'wl-logo-' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const cid = gid + '-clip';
  return (
    <svg viewBox="0 0 120 120" className={'wl-logo ' + (className || '')} role="img" aria-label="WorkLoop">
      <defs>
        <linearGradient id={gid} x1="14" y1="8" x2="106" y2="112" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#c084fc" />
          <stop offset="1" stopColor="#f472b6" />
        </linearGradient>
        <clipPath id={cid}><rect width="120" height="120" rx="30" /></clipPath>
      </defs>
      <rect width="120" height="120" rx="30" fill={`url(#${gid})`} />
      <path d="M87.2 47.3A30 30 0 1 1 62.6 30.1" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" />
      <path d="M61.5 21.5L75 31.2L61.5 40.5Z" fill="#fff" stroke="#fff" strokeWidth="3" strokeLinejoin="round" />
      <path d="M47.5 61.5L56 70L73 51.5" fill="none" stroke="#fff" strokeWidth="8.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // British (UK) English is the default; Thai is used only after the user switches, and the choice is remembered.
  const [lang, setLangState] = useState<Language>(() => {
    try {
      return localStorage.getItem('workloop_lang') === 'th' ? 'th' : 'en';
    } catch {
      return 'en';
    }
  });
  const setLang = (next: Language) => {
    setLangState(next);
    try { localStorage.setItem('workloop_lang', next); } catch { /* storage unavailable */ }
  };
  useEffect(() => {
    document.documentElement.lang = lang === 'th' ? 'th' : 'en-GB';
  }, [lang]);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [showSplash, setShowSplash] = useState(true);

  const t = translations[lang];

  useEffect(() => {
    const timer = setTimeout(() => {
      setShowSplash(false);
    }, 2800); // 2.8 seconds of elegant launch animation
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    const unsubscribe = initAuth(
      (currentUser, accessToken) => {
        setUser(currentUser);
        setToken(accessToken);
        setLoading(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  const handleLogin = async () => {
    try {
      setLoading(true);
      setError(null);
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setToken(result.accessToken);
      }
    } catch (err: any) {
      console.error(err);
      if (err?.message === 'SCHOOL_DOMAIN_ONLY' || err?.code === 'auth/school-domain-only') {
        setError(lang === 'th' ? 'กรุณาเข้าสู่ระบบด้วยอีเมลโรงเรียน @cp.ac.th หรืออีเมลที่ได้รับอนุญาตเท่านั้น' : 'Please sign in with your school account (@cp.ac.th) or an authorised account only.');
      } else {
        setError(lang === 'th' ? 'เกิดข้อผิดพลาดในการเข้าสู่ระบบ กรุณาลองใหม่อีกครั้ง' : 'Failed to sign in. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };


  const toggleTheme = () => {
    setTheme(prev => prev === 'light' ? 'dark' : 'light');
  };

  const [currentHour, setCurrentHour] = useState(new Date().getHours());
  const [greetingIndex, setGreetingIndex] = useState(0);

  const NEUTRAL_GREETINGS = [
    {
      th: "ยินดีต้อนรับสู่ระบบ Workloop 🚀 ร่วมผสานพลังขับเคลื่อนวิชาการ",
      en: "Welcome to Workloop 🚀 Empowering academic synergy together"
    },
    {
      th: "เตรียมพร้อมเพื่อศิษย์ 🎯 มุ่งมั่นพัฒนาการจัดการเรียนรู้ภาษาต่างประเทศ",
      en: "Active coaching & learning 🎯 Fostering foreign language teaching excellence"
    },
    {
      th: "คลาสเรียนเปี่ยมคุณค่า ✨ ร่วมยกระดับประสิทธิภาพครูต่างชาติ",
      en: "High-value classrooms ✨ Unleashing global teacher potential"
    },
    {
      th: "ขับเคลื่อนศักยภาพอย่างต่อเนื่อง 📚 สานต่อวิสัยทัศน์คุณภาพผู้เรียน",
      en: "Continuous capability drive 📚 Sustaining foreign language education quality"
    },
    {
      th: "ก้าวหน้าไปด้วยกัน 🌟 เรียนรู้ ต่อยอด และตรวจสอบผลงานอย่างยั่งยืน",
      en: "Elevating standards together 🌟 Reviewing, guiding and shining"
    },
    {
      th: "ความรักในผู้เรียนคือกุญแจหลัก ❤️ สนับสนุนทุกเป้าหมายการสื่อสาร",
      en: "Passion for learning is key ❤️ Assisting teachers in every classroom goal"
    }
  ];

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentHour(new Date().getHours());
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const rotationTimer = setInterval(() => {
      setGreetingIndex(prev => (prev + 1) % NEUTRAL_GREETINGS.length);
    }, 5000); // Swaps smoothly every 5 seconds
    return () => clearInterval(rotationTimer);
  }, []);

  const getBlobStyles = () => {
    if (currentHour >= 6 && currentHour < 11) {
      return {
        blob1: theme === 'dark' ? "bg-amber-500/10 shadow-[0_0_80px_rgba(245,158,11,0.15)]" : "bg-amber-500/25 shadow-[0_0_80px_rgba(245,158,11,0.2)]",
        blob2: theme === 'dark' ? "bg-orange-500/10" : "bg-orange-500/20",
        textStyle: "text-amber-500 dark:text-amber-400"
      };
    } else if (currentHour >= 11 && currentHour < 17) {
      return {
        blob1: theme === 'dark' ? "bg-sky-500/10 shadow-[0_0_80px_rgba(14,165,233,0.15)]" : "bg-sky-400/25 shadow-[0_0_80px_rgba(56,189,248,0.2)]",
        blob2: theme === 'dark' ? "bg-emerald-500/10" : "bg-emerald-500/20",
        textStyle: "text-sky-600 dark:text-sky-450"
      };
    } else if (currentHour >= 17 && currentHour < 24) {
      return {
        blob1: theme === 'dark' ? "bg-purple-500/10 shadow-[0_0_80px_rgba(168,85,247,0.15)]" : "bg-purple-500/25 shadow-[0_0_80px_rgba(168,85,247,0.25)]",
        blob2: theme === 'dark' ? "bg-pink-500/10" : "bg-pink-500/20",
        textStyle: "text-purple-600 dark:text-purple-400"
      };
    } else {
      return {
        blob1: theme === 'dark' ? "bg-indigo-600/10 shadow-[0_0_80px_rgba(79,70,229,0.15)]" : "bg-indigo-400/25 shadow-[0_0_80px_rgba(99,102,241,0.2)]",
        blob2: theme === 'dark' ? "bg-violet-600/10" : "bg-violet-500/20",
        textStyle: "text-indigo-600 dark:text-indigo-400"
      };
    }
  };

  const blobStyles = getBlobStyles();
  const greetingText = lang === 'th' ? NEUTRAL_GREETINGS[greetingIndex].th : NEUTRAL_GREETINGS[greetingIndex].en;

  const busy = showSplash || loading;

  if (!showSplash && user && token) {
    return (
      <MotionConfig reducedMotion="user">
        <Dashboard accessToken={token} user={user} lang={lang} setLang={setLang} theme={theme} setTheme={setTheme} />
        <ExportPreviewModal lang={lang} />
      </MotionConfig>
    );
  }

  if (busy) {
    return (
      <MotionConfig reducedMotion="user">
        <WorkLoopLoader lang={lang} theme={theme} appName={t.appName} fullScreen />
      </MotionConfig>
    );
  }

  const dark = theme === 'dark';
  const th = lang === 'th';

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={cn(
          'relative h-screen w-full flex items-center justify-center p-6 overflow-hidden font-sans bg-transparent transition-colors duration-500',
          dark ? 'text-white' : 'text-slate-900'
        )}
      >
        {/* Signature pastel ambient glow */}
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

        {/* Desktop: Frameless Horizontal Lockup (unchanged) */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 hidden sm:grid w-full max-w-[820px] grid-cols-[1fr_auto_1fr] items-center gap-10"
        >
          {/* Left Brand Identity */}
          <div className="flex flex-row items-center justify-end gap-4 text-left">
            <div
              className={cn(
                'w-[60px] h-[60px] rounded-[16px] shadow-lg shrink-0',
                dark ? 'shadow-black/45' : 'shadow-purple-500/20'
              )}
            >
              <WorkLoopLogo className="w-full h-full" />
            </div>
            <div className="flex flex-col justify-center">
              <h1
                aria-label={t.appName}
                className={cn(
                  'inline-flex items-baseline justify-start text-[2.1rem] font-medium tracking-tight leading-none whitespace-nowrap select-none',
                  dark ? 'text-white' : 'text-purple-900'
                )}
              >
                {Array.from(String(t.appName)).map((ch, i) =>
                  ch === 'o' && i >= 4 ? (
                    <span key={i} aria-hidden="true" className="wl-mini-eye" />
                  ) : (
                    <span key={i} aria-hidden="true">
                      {ch}
                    </span>
                  )
                )}
              </h1>
              <p
                className={cn(
                  'mt-2 text-[13px] font-medium leading-none whitespace-nowrap',
                  dark ? 'text-purple-200/60' : 'text-purple-900/55'
                )}
              >
                {th ? 'กลุ่มสาระการเรียนรู้ภาษาต่างประเทศ' : 'Foreign Languages Department'}
              </p>
            </div>
          </div>

          {/* Center Vertical Divider */}
          <div
            className={cn(
              'w-px h-14 mx-auto shrink-0',
              dark ? 'bg-white/18' : 'bg-purple-900/18'
            )}
          />

          {/* Right Sign-In Action */}
          <div className="flex justify-start">
            <div className="flex flex-col items-start text-left">
              {error && (
                <div
                  role="alert"
                  className={cn(
                    'mb-4 px-4 py-3 rounded-xl text-xs font-semibold leading-relaxed border text-left max-w-[280px]',
                    dark
                      ? 'bg-[#2a121b] border-rose-500/30 text-rose-200'
                      : 'bg-[#fff1f2] border-rose-200 text-rose-700'
                  )}
                >
                  {error}
                </div>
              )}

              <button
                type="button"
                onClick={handleLogin}
                className={cn(
                  'group inline-flex items-center justify-start gap-2.5 px-3 -ml-3 py-2 rounded-xl font-semibold text-[1.05rem] leading-none transition-all duration-200 cursor-pointer active:scale-[0.98] whitespace-nowrap',
                  dark
                    ? 'bg-transparent hover:bg-white/[0.08] text-white'
                    : 'bg-transparent hover:bg-white/40 text-purple-900'
                )}
              >
                <MonoGoogleMark className="w-[16px] h-[16px] opacity-80 group-hover:opacity-100 transition-opacity" />
                <span>{t.loginTitle}</span>
                <ArrowRight className="w-4 h-4 opacity-55 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
              </button>

              <p
                className={cn(
                  'mt-2 text-[13px] font-medium leading-none whitespace-nowrap',
                  dark ? 'text-purple-200/60' : 'text-purple-900/55'
                )}
              >
                {th ? 'เฉพาะบัญชี @cp.ac.th หรือบัญชีที่ได้รับอนุญาต' : 'For @cp.ac.th & authorised accounts'}
              </p>
            </div>
          </div>
        </motion.div>

        {/* Mobile (< sm): Pure Type-First Minimal */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 sm:hidden w-full h-full flex flex-col justify-between items-center text-center pt-16 pb-10 px-2"
        >
          <div className="flex-1 w-full max-w-[280px] px-1 flex flex-col items-start justify-center text-left">
            <h1
              aria-label={t.appName}
              className={cn(
                'inline-flex items-baseline text-[2.7rem] font-medium tracking-tight leading-none whitespace-nowrap select-none',
                dark ? 'text-white' : 'text-purple-900'
              )}
            >
              {Array.from(String(t.appName)).map((ch, i) =>
                ch === 'o' && i >= 4 ? (
                  <span key={i} aria-hidden="true" className="wl-mini-eye" />
                ) : (
                  <span key={i} aria-hidden="true">{ch}</span>
                )
              )}
            </h1>
            <div className={cn('mt-3.5 inline-flex items-center gap-1.5', dark ? 'text-purple-200/60' : 'text-purple-900/55')}>
              <MonoWorkLoopMark className="w-[14px] h-[14px] shrink-0" />
              <p className="text-[11.5px] font-medium leading-none whitespace-nowrap">
                {th ? 'กลุ่มสาระการเรียนรู้ภาษาต่างประเทศ' : 'Foreign Languages Department'}
              </p>
            </div>
          </div>

          <div className="w-full max-w-[280px] flex flex-col items-start text-left">
            {error && (
              <div role="alert" className={cn('mb-4 w-full px-4 py-3 rounded-xl text-xs font-semibold border text-left', dark ? 'bg-[#2a121b] border-rose-500/30 text-rose-200' : 'bg-[#fff1f2] border-rose-200 text-rose-700')}>
                {error}
              </div>
            )}
            <button
              type="button"
              onClick={handleLogin}
              className={cn(
                'group w-full min-h-[48px] px-1 border-b font-semibold text-base flex items-center justify-between gap-3 transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap',
                dark
                  ? 'border-white/25 hover:border-white/60 text-white'
                  : 'border-purple-900/25 hover:border-purple-900/60 text-purple-900'
              )}
            >
              <span className="inline-flex items-center gap-2.5">
                <MonoGoogleMark className="w-[16px] h-[16px] opacity-85" />
                <span>{t.loginTitle}</span>
              </span>
              <ArrowRight className="w-4 h-4 opacity-60 group-hover:translate-x-1 transition-transform" />
            </button>
            <p className={cn('mt-3 px-1 text-[11.5px] font-medium leading-none whitespace-nowrap text-left', dark ? 'text-purple-200/60' : 'text-purple-900/55')}>
              {th ? 'เฉพาะบัญชี @cp.ac.th หรือบัญชีที่ได้รับอนุญาต' : 'For @cp.ac.th & authorised accounts'}
            </p>
          </div>
        </motion.div>

        {/* Top-right language and theme switchers */}
        <div className="fixed top-3 right-3 sm:top-6 sm:right-6 z-30 flex gap-1.5 sm:gap-3 items-center">
          <div className="flex gap-1 p-0.5 sm:p-1 bg-white/15 backdrop-blur-md rounded-full border border-white/25">
            <button
              type="button"
              onClick={() => setLang('en')}
              className={cn(
                'min-w-[2rem] sm:min-w-[3rem] px-2 py-1 sm:px-3.5 sm:py-1.5 text-[9px] sm:text-[10px] font-black rounded-full transition-all uppercase tracking-widest flex items-center justify-center cursor-pointer',
                lang === 'en'
                  ? theme === 'dark'
                    ? 'bg-purple-200 text-purple-900 shadow-sm'
                    : 'bg-purple-200 text-purple-800 shadow-sm'
                  : theme === 'dark'
                    ? 'text-white/70 hover:text-white'
                    : 'text-purple-700/75 hover:bg-white/40'
              )}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLang('th')}
              className={cn(
                'min-w-[2rem] sm:min-w-[3rem] px-2 py-1 sm:px-3.5 sm:py-1.5 text-[9px] sm:text-[10px] font-black rounded-full transition-all uppercase tracking-widest flex items-center justify-center cursor-pointer',
                lang === 'th'
                  ? theme === 'dark'
                    ? 'bg-purple-200 text-purple-900 shadow-sm'
                    : 'bg-purple-200 text-purple-800 shadow-sm'
                  : theme === 'dark'
                    ? 'text-white/70 hover:text-white'
                    : 'text-purple-700/75 hover:bg-white/40'
              )}
            >
              TH
            </button>
          </div>

          <div className="flex gap-1 p-0.5 sm:p-1 bg-white/15 backdrop-blur-md rounded-full border border-white/25">
            <button
              type="button"
              onClick={() => theme !== 'light' && toggleTheme()}
              aria-label="Light mode"
              aria-pressed={theme === 'light'}
              className={cn(
                'min-w-[2rem] sm:min-w-[2.75rem] px-2 py-1 sm:px-3 sm:py-1.5 rounded-full transition-all flex items-center justify-center cursor-pointer',
                theme === 'light'
                  ? 'bg-purple-200 text-purple-800 shadow-sm'
                  : 'text-white/70 hover:text-white'
              )}
            >
              <Sun className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => theme !== 'dark' && toggleTheme()}
              aria-label="Dark mode"
              aria-pressed={theme === 'dark'}
              className={cn(
                'min-w-[2rem] sm:min-w-[2.75rem] px-2 py-1 sm:px-3 sm:py-1.5 rounded-full transition-all flex items-center justify-center cursor-pointer',
                theme === 'dark'
                  ? 'bg-purple-200 text-purple-900 shadow-sm'
                  : 'text-purple-700/75 hover:bg-white/40'
              )}
            >
              <Moon className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </MotionConfig>
  );
}
