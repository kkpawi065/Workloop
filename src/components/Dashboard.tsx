import React, { useState, useEffect, useMemo, useRef, useId } from 'react';
import { createPortal } from 'react-dom';
import Markdown from 'react-markdown';
import { MiniDatePicker } from './FloatingBubbles';
import { motion, AnimatePresence } from 'motion/react';
import { 
  fetchSpreadsheetData, 
  appendSpreadsheetData,
  createSheet,
  createSpreadsheet,
  SpreadsheetData 
} from '../services/sheetsService';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  Cell,
  Radar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis
} from 'recharts';
import { 
  LayoutDashboard,
  BarChart3,
  TrendingDown,
  Award,
  Inbox,
  PieChart as PieChartIcon,
  Table as TableIcon,
  RefreshCw, 
  LogOut, 
  Grid3X3,
  FileSpreadsheet,
  Activity,
  ShieldCheck,
  ChevronRight,
  Database,
  Download,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  Calendar,
  NotebookPen,
  ExternalLink,
  Facebook,
  Globe,
  UserCheck,
  Megaphone,
  PlusCircle,
  Bell,
  Layers,
  Send,
  X,
  Sun,
  Moon,
  FileJson,
  FileType,
  FileText,
  Image as ImageIcon,
  Printer,
  FolderOpen,
  Heart,
  ZoomIn,
  ZoomOut,
  Sparkles,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  MoreHorizontal,
  Maximize,
  Bot,
  MessageCircle,
  Gamepad2,
  UserPen,
  Crown,
  Star,
  Gem,
  Trophy,
  Shield,
  HeartHandshake
} from 'lucide-react';
import html2canvas from 'html2canvas';
import { logout, db, googleSignIn, getAuthHeaders, getLastAuthHeaderIssue } from '../lib/firebase';
import { requestExport, rowsToPdfBlob, reportExportError, rowsToCsvBlob, rowsToXlsxBlob, jsonToBlob, captureElementToCanvas, canvasToPngBlob } from '../lib/exporter';
import { 
  collection, 
  query, 
  orderBy, 
  limit,
  onSnapshot, 
  addDoc, 
  serverTimestamp,
  Timestamp,
  doc,
  setDoc,
  deleteDoc
} from 'firebase/firestore';
import { cn, cleanSemesterText } from '../lib/utils';

import { translations, Language } from '../constants/translations';
import WorkLoopLoader from './WorkLoopLoader';
import { isBootSplashVisible, dismissBootSplash } from '../lib/bootSplash';
import ScheduleViewer from './ScheduleViewer';
import CandyScrollbarPlayground from './CandyScrollbarPlayground';
import SectionBackupHistoryBar, { type HistoryRecord } from './SectionBackupHistoryBar';
import { appendBackupRows, formatBackupTimestamp } from '../lib/backupSheetService';
import AIChatbot from './AIChatbot';
import ManageSemestersModal from './ManageSemestersModal';
import TeacherCareHub from './TeacherCareHub';
import { useSemesters } from '../lib/semesters';
import { semesterLabel, getEvaluationFormUrl } from '../constants/semesters';
import ReportPanel, { parseRating, ratingLabel, nameKey } from './ReportPanel';
import { AdminQuickEvaluationForm, AdminSupervisionCoveragePlanner, type QuickEvalPrefill } from './AdminSupervisionTools';
import { isAdminEmail } from '../constants/access';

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

interface DashboardProps {
  accessToken: string;
  user: any;
  lang: Language;
  setLang: (lang: Language) => void;
  theme: 'light' | 'dark';
  setTheme: (theme: 'light' | 'dark') => void;
}

const getCleanTeacherName = (name: string): string => {
  if (!name) return '';
  // Strip trailing parenthesized Thai names or any parenthesized text at the end (e.g., "(ครูจูดี้)")
  return name.trim().replace(/\s*\([^)]*\)\s*$/, '');
};

const COLORS = [
  '#8766d8', '#6879d6', '#558ad8', '#4797cb', '#439e90',
  '#489d75', '#c48c2c', '#d67846', '#cf5e79', '#c9629b',
  '#b05fd0', '#9979e6', '#69b3e2', '#66b890', '#e27e95'
];

const DIMENSION_SOFT_COLORS = [
  '#66b890', // Soft Sage Mint
  '#76a6ec', // Soft Bluebell
  '#e89464', // Soft Apricot Peach
  '#e27e95', // Soft Dusty Rose
  '#a486ea', // Soft Lavender
  '#69b3e2', // Soft Powder Sky
  '#c77de2', // Soft Pastel Orchid
];

const DIMENSION_ACTIVE_COLORS = [
  '#378360', // Deep Sage Mint
  '#4174bf', // Deep Cornflower Bluebell
  '#bd5f31', // Deep Warm Apricot
  '#b64763', // Deep Dusty Rose
  '#7250c4', // Deep Velvet Lavender
  '#357dae', // Deep Powder Sky
  '#9649b5', // Deep Pastel Orchid
];

const mapRatingToScore = (rating: any): number => {
  if (!rating) return 0;
  const r = String(rating).trim();
  
  // Handle star ratings (e.g. ⭐⭐⭐⭐⭐ or 🌟🌟🌟🌟)
  const starCount = (r.match(/[⭐🌟]/g) || []).length;
  if (starCount > 0) {
    if (starCount === 5) return 10;
    if (starCount === 4) return 8;
    if (starCount === 3) return 6;
    if (starCount === 2) return 4;
    if (starCount === 1) return 2;
    return Math.min(10, starCount * 2);
  }

  if (r === 'ดีมาก' || r === 'Excellent') return 10;
  if (r === 'ดี' || r === 'Good') return 8;
  if (r === 'พอใช้' || r === 'Fair') return 6;
  if (r === 'ควรปรับปรุง' || r === 'Needs Improvement') return 4;
  if (r === 'ควรปรับปรุงอย่างเร่งด่วน' || r === 'Urgent Improvement Needed') return 2;
  
  const score = parseFloat(r.replace(/[^0-9.]/g, '') || '0');
  if (isNaN(score)) return 0;

  // Scale standard 1-5 point scales into the 10-point dashboard system
  if (score > 0 && score <= 5) {
    return score * 2;
  }
  
  return score;
};

const getRatingLabel = (score: number, lang: Language): string => {
  if (score >= 9) return lang === 'th' ? 'ดีมาก' : 'Excellent';
  if (score >= 7) return lang === 'th' ? 'ดี' : 'Good';
  if (score >= 5) return lang === 'th' ? 'พอใช้' : 'Fair';
  if (score >= 3) return lang === 'th' ? 'ควรปรับปรุง' : 'Needs Improvement';
  return lang === 'th' ? 'ควรปรับปรุงอย่างเร่งด่วน' : 'Urgent Improvement Needed';
};

const translateAspect = (aspect: string, lang: Language): string => {
  if (lang !== 'en') return aspect;
  if (!aspect) return aspect;
  
  const trimmed = aspect.trim();
  const translations: Record<string, string> = {
    'เนื้อหาสาระที่นำเสนอมีความถูกต้องตามหลักวิชา': 'Accuracy of the academic content presented',
    'การจัดกิจกรรมที่สอดคล้องกับวัตถุประสงค์ของบทเรียน': 'Alignment of learning activities with lesson objectives',
    'การเลือกใช้สื่อการสอนมีความเหมาะสมกับระดับความรู้ของผู้เรียน': 'Appropriate use of instructional media',
    'มีการใช้ภาษาที่เหมาะสมในการถ่ายทอดความรู้': 'Appropriate language for knowledge transmission',
    'สามารถควบคุมชั้นเรียนได้ดี': 'Classroom management skills',
    'การใช้สื่อการสอนที่เหมาะสมกับนักเรียน': 'Appropriate use of instructional media tailored to the students',
    'การปรับวิธีการสอนให้เข้ากับระดับภาษาของนักเรียน': "Adapting teaching methods to match students' language proficiency",
    'ความสามารถในการควบคุมชั้นเรียน': 'Classroom management skills'
  };
  
  // Try direct match
  if (translations[trimmed]) return translations[trimmed];

  // Try matching without index prefix if any (e.g. "1. เนื้อหาสาระ...")
  const cleanKey = trimmed.replace(/^\d+\.\s*/, '');
  if (translations[cleanKey]) return translations[cleanKey];
  
  // If still Thai and asking for English, return original trimmed string
  // instead of a generic placeholder, but ensures we don't break if no match.
  if (lang === 'en' && /[ก-๙]/.test(trimmed)) return trimmed;
  
  return aspect;
};

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
  };
}

function handleFirestoreError(
  error: unknown, 
  operationType: OperationType, 
  path: string | null, 
  userId?: string | null, 
  email?: string | null
) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: userId || null,
      email: email || null,
      emailVerified: true,
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

interface CommentLike {
  id: string;
  rowNum: number;
  userId: string;
  createdAt: any;
  semesterId?: string;
  userEmail?: string;
  userName?: string;
}

interface Reaction {
  id: string;
  targetId: string;
  targetType: 'news' | 'comment';
  emoji: string;
  userId: string;
  userEmail: string;
  userName: string;
  createdAt: any;
}

interface NewsPost {
  id: string;
  title: string;
  content: string;
  authorName: string;
  authorId: string;
  important: boolean;
  createdAt: any;
}

const normalizeTeacherName = (val: string): string => {
  const str = val.trim();
  if (!str) return '';
  if (
    str.includes('Christopher') ||
    str.includes('Tanwie') ||
    str.includes('สมคิด') ||
    str.includes('ครูสมคิด') ||
    str.includes('ครูคริส') ||
    str.includes('คริส')
  ) {
    return 'Mr. Christopher Shu Tanwie';
  }
  return str;
};

// 2/2569+ student form layout (A timestamp, B level, C room, D date, E foreign teacher, F-G co-teacher, H-T 13 ratings, U comment, V files)
// is converted to the layout the dashboard reads (C room, D evaluator, E foreign teacher, F-R ratings, S comment). Header-based and idempotent.
const STUDENT_RATING_SCORES: Record<string, number> = { 'ดีมาก': 10, 'ดี': 8, 'พอใช้': 6, 'ควรปรับปรุง': 4, 'ควรปรับปรุงอย่างเร่งด่วน': 2 };
const averageRatingCell = (cell: any): string => {
  const raw = String(cell ?? '').trim();
  if (!raw) return '';
  const parts = raw.split(/[,;\n]+/).map(p => p.trim()).filter(Boolean);
  if (parts.length <= 1) return raw;
  const scores = parts.map(p => STUDENT_RATING_SCORES[p]).filter(s => typeof s === 'number');
  if (scores.length === 0) return raw;
  const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
  if (avg >= 9) return 'ดีมาก';
  if (avg >= 7) return 'ดี';
  if (avg >= 5) return 'พอใช้';
  if (avg >= 3) return 'ควรปรับปรุง';
  return 'ควรปรับปรุงอย่างเร่งด่วน';
};
const adaptNewStudentLayout = (values: any[][]): any[][] => {
  const h = values[0] || [];
  const isNew = h.length >= 21 && /ครูต่างชาติ/.test(String(h[4] || '')) && /ครูประจำวิชา/.test(String(h[5] || '')) && /ความเห็น/.test(String(h[20] || ''));
  if (!isNew) return values;
  const header = ['Timestamp (วันที่ประเมิน)', 'ระดับชั้น', 'ห้อง', 'ผู้ประเมิน', 'ครูต่างชาติที่สอน', ...h.slice(7, 20), 'ความเห็นของผู้ประเมิน', 'แนบภาพ/เอกสาร/หลักฐานประกอบ'];
  const rows = values.slice(1).filter(r => r && r.some((c: any) => String(c ?? '').trim() !== '')).map(r => {
    const get = (i: number) => String(r[i] ?? '').trim();
    const level = get(1).replace(/^ม\.?\s*/, '');
    const roomRaw = get(2);
    const room = roomRaw.includes('/') ? (roomRaw.startsWith('ม') ? roomRaw : 'ม.' + roomRaw) : (level && roomRaw ? 'ม.' + level + '/' + roomRaw : (roomRaw || level));
    const foreign = get(4).replace(/\s*[(（][^)）]*[)）]\s*$/, '').trim();
    const ratings = Array.from({ length: 13 }, (_, k) => averageRatingCell(r[7 + k]));
    let comment = get(20);
    if (/^[\s.\-–—_/]*$/.test(comment) || /^(ไม่มี|ไม่มีความเห็น|none|n\/a|no|nil)$/i.test(comment)) comment = '';
    return [get(0), level, room, 'นักเรียน (ไม่ระบุชื่อ)', foreign, ...ratings, comment, get(21)];
  });
  return [header, ...rows];
};

// Display tidy-up for every semester: classrooms are shown as plain numbers (e.g. 2/5, never "ม.2/5" or "M.2/5")
// and foreign teachers are shown by their English name only (a Thai nickname in brackets is dropped).
const tidyDisplayColumns = (values: any[][]): any[][] => {
  const h = values[0];
  if (!Array.isArray(h) || values.length < 2) return values;
  const roomCols: number[] = [];
  const foreignCols: number[] = [];
  h.forEach((c: any, i: number) => {
    const s = String(c ?? '');
    if (/ต่างชาติ|foreign/i.test(s)) foreignCols.push(i);
    else if (/^\s*(ห้อง|ระดับชั้น|ชั้นเรียน|classroom)/i.test(s) && !/ผู้ประเมิน/.test(s)) roomCols.push(i);
  });
  if (roomCols.length === 0 && foreignCols.length === 0) return values;
  return values.map((row, rIdx) => {
    if (rIdx === 0 || !Array.isArray(row)) return row;
    const next = row.slice();
    roomCols.forEach(i => {
      if (typeof next[i] === 'string') next[i] = next[i].trim().replace(/^(?:ม|M|m)\s*\.?\s*(?=\d)/, '');
    });
    foreignCols.forEach(i => {
      if (typeof next[i] === 'string') {
        let v = next[i].replace(/\s*[(（][^)）]*[)）]\s*$/, '').trim();
        if (/[A-Za-z]{3,}/.test(v) && /[\u0E00-\u0E7F]/.test(v)) v = v.replace(/[\u0E00-\u0E7F]+/g, '').replace(/\s{2,}/g, ' ').trim();
        next[i] = v;
      }
    });
    return next;
  });
};

const normalizeSpreadsheetRecord = (data: any): any => {
  if (!data) return data;
  
  const cleanTitle = cleanSemesterText(data.title);
  
  if (!data.values || data.values.length === 0) {
    return {
      ...data,
      title: cleanTitle
    };
  }
  
  const newValues = data.values.map((row: string[], rIdx: number) => {
    return row.map((cell: any) => {
      if (typeof cell === 'string') {
        const cleaned = cleanSemesterText(cell);
        return rIdx === 0 ? cleaned : normalizeTeacherName(cleaned);
      }
      return cell;
    });
  });

  return {
    ...data,
    title: cleanTitle,
    values: tidyDisplayColumns(adaptNewStudentLayout(newValues))
  };
};

// Helper to translate/sanitize Thai text to clean Latin characters to bypass jsPDF's non-standard font encoding limitations
const translateThaiToEnglishForPDF = (text: string | null | undefined): string => {
  if (!text) return '-';
  const val = String(text).trim();
  if (val === 'ดีมาก') return 'Excellent';
  if (val === 'ดี') return 'Good';
  if (val === 'พอใช้') return 'Fair';
  if (val === '-') return '-';

  // Replace common Thai names of teachers/students
  if (val.includes('สมชาย')) return 'Somchai J.';
  if (val.includes('สมศรี')) return 'Somsri S.';
  if (val.includes('สมหญิง')) return 'Somying K.';
  if (val.includes('สมาน')) return 'Saman S.';
  if (val.includes('วินัย')) return 'Boy Winai';
  if (val.includes('สมปอง')) return 'Girl Sompong';
  if (val.includes('อนุชา')) return 'Boy Anucha';
  if (val.includes('พัชรา')) return 'Girl Patchara';
  if (val.includes('ปกรณ์')) return 'Boy Pakorn';
  if (val.includes('ธนา')) return 'Boy Thana';
  if (val.includes('กุลยา')) return 'Girl Kunlaya';
  if (val.includes('วิภา')) return 'Girl Wipa';

  // Clean class level representations (e.g., ม.1/1 -> M.1/1 or Grade 7/1)
  if (/^[ม]\.?\s*(\d+)\/(\d+)$/i.test(val)) {
    const match = val.match(/^[ม]\.?\s*(\d+)\/(\d+)$/i);
    if (match) return `Grade ${match[1]}/${match[2]}`;
  }

  // Common Thai subject names
  if (val === 'ภาษาอังกฤษ' || val.toLowerCase() === 'english') return 'English';
  if (val === 'วิทยาศาสตร์' || val.toLowerCase() === 'science') return 'Science';
  if (val === 'คณิตศาสตร์' || val.toLowerCase() === 'math' || val.toLowerCase() === 'mathematics') return 'Math';

  // Specific phrases translate
  if (val.includes('เรียนสนุก') || val.includes('สนุกมาก')) return 'Very engaging & fun class';
  if (val.includes('ใจดี')) return 'Very kind and supportive';
  if (val.includes('พูดช้า') || val.includes('พูดเร็ว')) return 'Speed adjustment recommended';
  if (val.includes('อธิบายเข้าใจง่าย')) return 'Clear explanations';
  
  // Strip non-ASCII characters if any remain (keeps English portions of bilingual text)
  if (/[^\x00-\x7F]/.test(val)) {
    const latinOnly = val.replace(/[^\x20-\x7E]/g, '').trim();
    if (latinOnly.length > 2) {
      return latinOnly;
    }
    // Generic fallback so we do not have empty squares in the PDF
    return 'Observed Record';
  }

  return val;
};

// Secure Google Drive file fetcher using the user's authenticating accessToken
const getGoogleDriveFileId = (url: string | null | undefined): string | null => {
  if (!url || typeof url !== 'string') return null;
  const lower = url.trim().toLowerCase();
  if (!lower.includes('drive.google.com') && !lower.includes('lh3.googleusercontent.com') && !lower.includes('docs.google.com')) {
    return null;
  }
  
  const fileIdMatch = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileIdMatch && fileIdMatch[1]) {
    return fileIdMatch[1];
  }
  
  const dMatch = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (dMatch && dMatch[1]) {
    return dMatch[1];
  }
  
  const idMatch = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idMatch && idMatch[1]) {
    return idMatch[1];
  }
  
  return null;
};

// Component level cache
const secureDriveUrlCache = new Map<string, string>();
const pendingLoads = new Map<string, Promise<string>>();

export const SecureDriveImage = ({
  src,
  accessToken,
  alt = "",
  className = "",
  referrerPolicy = "no-referrer",
  ...props
}: {
  src: string;
  accessToken: string | null;
  alt?: string;
  className?: string;
  referrerPolicy?: React.HTMLAttributeReferrerPolicy;
  [key: string]: any;
}) => {
  const [resolvedSrc, setResolvedSrc] = useState<string>('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!src) {
      setResolvedSrc('');
      return;
    }

    const fileId = getGoogleDriveFileId(src);
    if (!fileId || !accessToken) {
      setResolvedSrc(src);
      return;
    }

    if (secureDriveUrlCache.has(fileId)) {
      setResolvedSrc(secureDriveUrlCache.get(fileId)!);
      return;
    }

    let isMounted = true;
    setLoading(true);

    const loadImage = async () => {
      try {
        let objectUrl = '';
        if (pendingLoads.has(fileId)) {
          objectUrl = await pendingLoads.get(fileId)!;
        } else {
          const loadPromise = (async () => {
            const response = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
              headers: {
                Authorization: `Bearer ${accessToken}`,
              },
            });

            if (!response.ok) {
              throw new Error(`Failed to load drive image: ${response.statusText}`);
            }

            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            secureDriveUrlCache.set(fileId, url);
            return url;
          })();
          pendingLoads.set(fileId, loadPromise);
          objectUrl = await loadPromise;
        }

        if (isMounted) {
          setResolvedSrc(objectUrl);
        }
      } catch (err) {
        console.warn("SecureDriveImage load warning:", err);
        if (isMounted) {
          setResolvedSrc(src);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadImage();

    return () => {
      isMounted = false;
    };
  }, [src, accessToken]);

  if (loading) {
    return (
      <div className={cn("flex items-center justify-center bg-slate-900/10 dark:bg-slate-900/50", className)}>
        <RefreshCw className="w-5 h-5 animate-spin text-purple-500" />
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc || src}
      alt={alt}
      className={className}
      referrerPolicy={referrerPolicy}
      onError={() => {
        if (resolvedSrc && resolvedSrc !== src) {
          setResolvedSrc(src);
        }
      }}
      {...props}
    />
  );
};


const SpreadsheetTable = ({ 
  data, 
  filterQuery, 
  theme, 
  accentColor, 
  lang,
  accessToken
}: { 
  data: SpreadsheetData | null, 
  filterQuery: string, 
  theme: 'light' | 'dark', 
  accentColor: 'purple' | 'emerald',
  lang: Language,
  accessToken: string | null
}) => {
  const [activeImagePreviewUrl, setActiveImagePreviewUrl] = useState<string | null>(null);

  if (!data) return <WorkLoopLoader lang={lang} theme={theme} fullScreen={false} />;

  const headers = data.values[0] || [];
  const rows = data.values.slice(1) || [];

  const isImageOrFileUrl = (value: string): boolean => {
    if (!value || typeof value !== 'string') return false;
    const lower = value.trim().toLowerCase();
    if (lower.includes('/drive/folders/') || lower.includes('/folders/')) return false;
    const isDirectImage = /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(lower);
    const isGoogleDriveLink = lower.includes('drive.google.com') || (lower.includes('docs.google.com') && !lower.includes('spreadsheets'));
    const isCommonLink = lower.startsWith('http') && (lower.includes('uc?id=') || lower.includes('open?id=') || lower.includes('file/d/') || lower.includes('/d/'));
    return isDirectImage || isGoogleDriveLink || isCommonLink;
  };

  const getDotColors = (url: string) => {
    const palette = [
      { bg: 'bg-emerald-600 dark:bg-emerald-400', ping: 'bg-emerald-500/80 dark:bg-emerald-400/80', btn: 'bg-emerald-50 hover:bg-emerald-100/80 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/30' },
      { bg: 'bg-blue-600 dark:bg-blue-400', ping: 'bg-blue-500/80 dark:bg-blue-400/80', btn: 'bg-blue-50 hover:bg-blue-100/80 dark:bg-blue-950/40 dark:hover:bg-blue-900/30' },
      { bg: 'bg-amber-600 dark:bg-amber-400', ping: 'bg-amber-500/80 dark:bg-amber-400/80', btn: 'bg-amber-50 hover:bg-amber-100/80 dark:bg-amber-950/40 dark:hover:bg-amber-900/30' },
      { bg: 'bg-orange-600 dark:bg-orange-400', ping: 'bg-orange-500/80 dark:bg-orange-400/80', btn: 'bg-orange-50 hover:bg-orange-100/80 dark:bg-orange-950/40 dark:hover:bg-orange-900/30' },
      { bg: 'bg-rose-600 dark:bg-rose-400', ping: 'bg-rose-500/80 dark:bg-rose-400/80', btn: 'bg-rose-50 hover:bg-rose-100/80 dark:bg-rose-950/40 dark:hover:bg-rose-900/30' },
      { bg: 'bg-fuchsia-600 dark:bg-fuchsia-400', ping: 'bg-fuchsia-500/80 dark:bg-fuchsia-400/80', btn: 'bg-fuchsia-50 hover:bg-fuchsia-100/80 dark:bg-fuchsia-950/40 dark:hover:bg-fuchsia-900/30' },
      { bg: 'bg-indigo-600 dark:bg-indigo-400', ping: 'bg-indigo-500/80 dark:bg-indigo-400/80', btn: 'bg-indigo-50 hover:bg-indigo-100/80 dark:bg-indigo-950/40 dark:hover:bg-indigo-900/30' },
      { bg: 'bg-cyan-600 dark:bg-cyan-400', ping: 'bg-cyan-500/80 dark:bg-cyan-400/80', btn: 'bg-cyan-50 hover:bg-cyan-100/80 dark:bg-cyan-950/40 dark:hover:bg-cyan-900/30' },
      { bg: 'bg-teal-600 dark:bg-teal-400', ping: 'bg-teal-500/80 dark:bg-teal-400/80', btn: 'bg-teal-50 hover:bg-teal-100/80 dark:bg-teal-950/40 dark:hover:bg-teal-900/30' },
      { bg: 'bg-purple-600 dark:bg-purple-400', ping: 'bg-purple-500/80 dark:bg-purple-400/80', btn: 'bg-purple-50 hover:bg-purple-100/80 dark:bg-purple-950/40 dark:hover:bg-purple-900/30' }
    ];
    let hash = 0;
    for (let i = 0; i < url.length; i++) {
       hash = url.charCodeAt(i) + ((hash << 5) - hash);
    }
    const idx = Math.abs(hash) % palette.length;
    return palette[idx];
  };

  const getGoogleDriveThumbnailUrl = (url: string): string | null => {
    if (!url || typeof url !== 'string') return null;
    const lower = url.trim().toLowerCase();
    
    // Check if direct image link first
    if (/\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(lower)) {
      return url;
    }
    
    if (!lower.includes('drive.google.com')) return null;
    if (lower.includes('/drive/folders/') || lower.includes('/folders/')) return null;
    
    let fileId = '';
    const fileIdMatch = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (fileIdMatch && fileIdMatch[1]) {
      fileId = fileIdMatch[1];
    } else {
      const idMatch = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
      if (idMatch && idMatch[1]) {
        fileId = idMatch[1];
      }
    }
    
    if (fileId) {
      return `https://lh3.googleusercontent.com/d/${fileId}=w400`;
    }
    
    return null;
  };

  const getGoogleDriveFullUrl = (url: string): string => {
    if (!url || typeof url !== 'string') return url;
    const lower = url.trim().toLowerCase();
    if (!lower.includes('drive.google.com')) return url;
    if (lower.includes('/drive/folders/') || lower.includes('/folders/')) return url;
    
    let fileId = '';
    const fileIdMatch = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (fileIdMatch && fileIdMatch[1]) {
      fileId = fileIdMatch[1];
    } else {
      const idMatch = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
      if (idMatch && idMatch[1]) {
        fileId = idMatch[1];
      }
    }
    
    if (fileId) {
      return `https://lh3.googleusercontent.com/d/${fileId}=w1000`;
    }
    return url;
  };

  const filteredRows = rows.filter(row => 
    row.some(cell => {
      const cellStr = String(cell);
      const cellLower = cellStr.toLowerCase();
      const queryLower = filterQuery.toLowerCase().trim();
      
      // Standard search match
      if (cellLower.includes(queryLower)) return true;
      
      // Smart search keywords for images / attachments / evidence
      const imageSearchKeywords = [
        'รูป', 'ภาพ', 'หลักฐาน', 'ไฟล์', 'เอกสาร', 'แนบ', 'รูปภาพ', 'ค้นรูป', 'ค้นหารูป',
        'image', 'photo', 'pic', 'picture', 'file', 'attachment', 'evidence',
        'link', 'url', 'jpg', 'png', 'jpeg', 'webp', 'gif', 'drive'
      ];
      
      if (imageSearchKeywords.some(keyword => queryLower.includes(keyword) || keyword.includes(queryLower)) && queryLower.length >= 2) {
        if (isImageOrFileUrl(cellStr)) {
          return true;
        }
      }
      
      return false;
    })
  );

  const colors = {
    purple: {
      text: theme === 'dark' ? "text-purple-400" : "text-purple-700",
      bgAlt: theme === 'dark' ? "hover:bg-purple-900/10" : "hover:bg-purple-50/30",
      border: theme === 'dark' ? "border-purple-900/30" : "border-purple-100",
      headerBg: theme === 'dark' ? "bg-purple-950/20" : "bg-purple-50/20"
    },
    emerald: {
      text: theme === 'dark' ? "text-emerald-400" : "text-emerald-700",
      bgAlt: theme === 'dark' ? "hover:bg-emerald-900/10" : "hover:bg-emerald-50/30",
      border: theme === 'dark' ? "border-emerald-900/30" : "border-emerald-100",
      headerBg: theme === 'dark' ? "bg-emerald-950/20" : "bg-emerald-50/20"
    }
  };

  const c = colors[accentColor];

  const renderCellContent = (value: any) => {
    if (!value) return <span className="opacity-20 italic">null</span>;
    const cellStr = String(value);
    
    // Check if entire cell is a URL/Link
    const urlRegex = /^(https?:\/\/[^\s]+)$/i;
    if (urlRegex.test(cellStr.trim())) {
      const url = cellStr.trim();
      const isImg = isImageOrFileUrl(url);
      
      if (isImg) {
        const dotCol = getDotColors(url);
        return (
          <div className="flex items-center justify-start py-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActiveImagePreviewUrl(url);
              }}
              className={cn(
                "w-6 h-6 rounded-full cursor-pointer hover:scale-125 transition-all outline-none border-none p-0 shadow-md",
                dotCol.bg
              )}
            />
          </div>
        );
      }
      
      return (
        <a 
          href={url} 
          target="_blank" 
          rel="noopener noreferrer" 
          className="text-purple-600 dark:text-purple-400 hover:underline font-bold inline-flex items-center gap-1 group"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="truncate max-w-[180px] sm:max-w-[240px]">{url}</span>
          <ExternalLink className="w-2.5 h-2.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
        </a>
      );
    }
    
    // Check if cell contains embedded URLs
    const embeddedUrlRegex = /(https?:\/\/[^\s]+)/gi;
    if (embeddedUrlRegex.test(cellStr)) {
      const parts = cellStr.split(embeddedUrlRegex);
      return (
        <span className="whitespace-normal min-w-[200px] max-w-sm block break-words leading-relaxed">
          {parts.map((part, index) => {
            if (embeddedUrlRegex.test(part)) {
              const url = part.trim();
              const isImg = isImageOrFileUrl(url);
              
              if (isImg) {
                const dotCol = getDotColors(url);
                return (
                  <span key={index} className="inline-flex items-center mx-1 align-middle">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveImagePreviewUrl(url);
                      }}
                      className={cn(
                        "w-6 h-6 rounded-full cursor-pointer hover:scale-125 transition-all outline-none border-none p-0 align-middle shadow-md",
                        dotCol.bg
                      )}
                    />
                  </span>
                );
              }
              
              return (
                <a 
                  key={index}
                  href={url} 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  className="text-purple-600 dark:text-purple-400 hover:underline font-bold inline align-middle"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span>{url.length > 25 ? url.substring(0, 25) + '...' : url}</span>
                </a>
              );
            }
            return part;
          })}
        </span>
      );
    }
    
    return cellStr;
  };

  return (
    <div className="w-full">
      <table className="w-full text-left border-collapse">
        <thead className={cn(
          "sticky top-0 z-10 border-b transition-colors",
          theme === 'dark' ? "bg-slate-900/90 backdrop-blur-md border-slate-800" : "bg-white/90 backdrop-blur-md border-slate-100"
        )}>
          <tr>
            <th className={cn("px-4 sm:px-8 py-4 sm:py-5 text-[10px] sm:text-xs font-black uppercase tracking-widest w-20", theme === 'dark' ? "text-slate-600" : "text-slate-500")}>No.</th>
            {headers.map((header, i) => (
              <th key={i} className={cn("px-4 sm:px-8 py-4 sm:py-5 text-[10px] sm:text-xs font-black uppercase tracking-widest whitespace-nowrap", theme === 'dark' ? "text-slate-600" : "text-slate-500")}>
                <div className="flex items-center gap-3">
                  {translateAspect(header, lang)}
                  <Filter className="w-3 h-3 opacity-20" />
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={cn("divide-y transition-colors", theme === 'dark' ? "divide-slate-800" : "divide-slate-50")}>
          {filteredRows.map((row, rowIndex) => (
            <tr key={rowIndex} className={cn("transition-all group border-b", theme === 'dark' ? "border-slate-800" : "border-slate-50", c.bgAlt)}>
              <td className={cn("px-4 sm:px-8 py-4 sm:py-5 text-xs font-black transition-colors", theme === 'dark' ? "text-slate-700" : "text-slate-400")}>{rowIndex + 1}</td>
              {headers.map((_, colIndex) => (
                <td key={colIndex} className={cn(
                  "px-4 sm:px-8 py-4 sm:py-5 text-xs font-bold transition-colors",
                  theme === 'dark' ? "text-slate-400 group-hover:text-white" : "text-slate-600 group-hover:" + c.text.split(' ')[0]
                )}>
                  {renderCellContent(row[colIndex])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      
      {rows.length === 0 ? (
        <div className="py-20 text-center flex flex-col items-center">
          <FileSpreadsheet className={cn("w-12 h-12 mb-4 opacity-10", theme === 'dark' ? "text-slate-500" : "text-purple-900")} />
          <p className={cn("text-xs font-black mb-4 opacity-30", theme === 'dark' ? "text-slate-300" : "text-purple-900")}>{lang === 'th' ? 'ยังไม่มีข้อมูลในตาราง' : 'No data in spreadsheet yet'}</p>
        </div>
      ) : filteredRows.length === 0 && (
        <div className="py-20 text-center flex flex-col items-center">
          <Search className={cn("w-12 h-12 mb-4 opacity-10", theme === 'dark' ? "text-slate-500" : "text-purple-900")} />
          <p className={cn("text-xs font-black opacity-20", theme === 'dark' ? "text-slate-300" : "text-purple-900")}>{lang === 'th' ? `ไม่พบข้อมูลที่ตรงกับ "${filterQuery}"` : `No matching records found for "${filterQuery}"`}</p>
        </div>
      )}

      {/* Fullscreen Image Lightbox Modal */}
      {activeImagePreviewUrl && typeof document !== 'undefined' && createPortal(
        <div 
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto"
          onClick={() => setActiveImagePreviewUrl(null)}
        >
          <div 
            className="relative max-w-4xl max-h-[90vh] flex flex-col items-center justify-center bg-slate-900 border border-slate-800 rounded-[2.5rem] p-4 sm:p-6 shadow-2xl overflow-hidden select-none my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close button */}
            <button 
              onClick={() => setActiveImagePreviewUrl(null)}
              className="absolute top-4 right-4 bg-slate-800/85 hover:bg-slate-700/85 text-white rounded-full p-2 text-slate-400 hover:text-white transition-all shadow-md active:scale-90 z-10"
              title={lang === 'th' ? "ปิด" : "Close"}
            >
              <X className="w-5 h-5" />
            </button>

            {/* Display full-size picture */}
            <div className="w-full flex items-center justify-center overflow-auto max-h-[70vh] rounded-3xl bg-black/40 border border-slate-800/60 p-1">
              <SecureDriveImage 
                src={getGoogleDriveFullUrl(activeImagePreviewUrl!)} 
                accessToken={accessToken}
                alt="Full Size Image Lightbox" 
                className="max-w-full max-h-[65vh] object-contain select-none" 
                referrerPolicy="no-referrer"
              />
            </div>

            {/* Evidence attachment link */}
            <div className="mt-4 sm:mt-6 w-full flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="min-w-0 max-w-md text-center sm:text-left">
                <p className="text-[9px] uppercase font-black tracking-widest text-slate-500">{lang === 'th' ? 'รูปหลักฐานประกอบชิ้นงาน' : 'Evidence attachment'}</p>
                <p className="text-xs font-bold text-slate-300 truncate mt-1">{activeImagePreviewUrl}</p>
              </div>
              <div className="flex items-center gap-3">
                <a 
                  href={activeImagePreviewUrl} 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  className="px-5 py-2.5 rounded-2xl bg-purple-600 hover:bg-purple-500 text-white text-[10px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 shadow-md active:scale-95"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>{lang === 'th' ? 'เปิดลิงก์แบบเต็ม' : 'Open Link'}</span>
                </a>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

const PUDDING_SPRITES = {
  default: '/assets/pudding/default.png',
  smile: '/assets/pudding/smile.png',
  pop: '/assets/pudding/pop.png',
  happy: '/assets/pudding/happy.png',
  love: '/assets/pudding/love.png',
  star: '/assets/pudding/star.png',
  sleepy: '/assets/pudding/sleepy.png',
  glow: '/assets/pudding/glow.png',
  royal: '/assets/pudding/royal.png',
} as const;
type PuddingSpriteKey = keyof typeof PUDDING_SPRITES;
const PUDDING_SPRITE_ENTRIES = Object.entries(PUDDING_SPRITES) as [PuddingSpriteKey, string][];

// Cheerful Japanese major pentatonic scale (C5 -> C7) so rapid taps climb musically like Kirby / Slime games
const KIRBY_SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0, 2093.0];

/** Soft squishy jelly "boing + pop" ("ปุ๊ย~ / ดึ๋ง!") inspired by Kirby & anime slimes */
function playJellyBoingPop(ctx: AudioContext, start: number, baseFreq: number, vol: number = 0.14, snappy: boolean = false) {
  const dur = snappy ? 0.115 : 0.155;
  const peakT = start + (snappy ? 0.044 : 0.062);

  // 1) Elastic jelly body boing (quick squish dip -> bouncy upward spring)
  const body = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  body.type = 'sine';
  body.frequency.setValueAtTime(baseFreq * 0.44, start);
  body.frequency.exponentialRampToValueAtTime(baseFreq * 0.37, start + 0.014);
  body.frequency.exponentialRampToValueAtTime(baseFreq * 1.05, peakT);
  body.frequency.exponentialRampToValueAtTime(baseFreq * 0.96, start + dur);
  bodyGain.gain.setValueAtTime(0.0001, start);
  bodyGain.gain.exponentialRampToValueAtTime(vol, start + 0.008);
  bodyGain.gain.exponentialRampToValueAtTime(vol * 0.6, peakT);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  body.connect(bodyGain);
  bodyGain.connect(ctx.destination);
  body.start(start);
  body.stop(start + dur + 0.02);

  // 2) Bright translucent "poyo / ปุ๊ย!" bubble pop harmonic (softly lowpass-rounded)
  const popOsc = ctx.createOscillator();
  const popFilt = ctx.createBiquadFilter();
  const popGain = ctx.createGain();
  popOsc.type = 'sine';
  popOsc.frequency.setValueAtTime(baseFreq * 0.92, start);
  popOsc.frequency.exponentialRampToValueAtTime(baseFreq * 1.5, start + 0.036);
  popOsc.frequency.exponentialRampToValueAtTime(baseFreq * 1.36, start + (snappy ? 0.085 : 0.105));
  popFilt.type = 'lowpass';
  popFilt.frequency.setValueAtTime(4200, start);
  popGain.gain.setValueAtTime(0.0001, start);
  popGain.gain.exponentialRampToValueAtTime(vol * 0.48, start + 0.008);
  popGain.gain.exponentialRampToValueAtTime(0.0001, start + (snappy ? 0.09 : 0.11));
  popOsc.connect(popFilt);
  popFilt.connect(popGain);
  popGain.connect(ctx.destination);
  popOsc.start(start);
  popOsc.stop(start + 0.13);

  // 3) Tiny crisp water-drop tactile plop transient
  const plop = ctx.createOscillator();
  const plopGain = ctx.createGain();
  plop.type = 'sine';
  plop.frequency.setValueAtTime(baseFreq * 0.68, start);
  plop.frequency.exponentialRampToValueAtTime(Math.min(4800, baseFreq * 2.0), start + 0.024);
  plopGain.gain.setValueAtTime(0.0001, start);
  plopGain.gain.exponentialRampToValueAtTime(vol * 0.28, start + 0.004);
  plopGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.028);
  plop.connect(plopGain);
  plopGain.connect(ctx.destination);
  plop.start(start);
  plop.stop(start + 0.035);
}

/** Crystalline anime sparkle ding for combo peaks & evolutions */
function playSparklePing(ctx: AudioContext, start: number, freq: number, vol: number = 0.075, dur: number = 0.22) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(freq, start);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g);
  g.connect(ctx.destination);
  o.start(start);
  o.stop(start + dur + 0.02);
}

/** Wobbly gelatin "pururu~!" sound when dragging/shaking the pudding */
function playJellyWobble(ctx: AudioContext, start: number, vol: number = 0.115) {
  const dur = 0.21;
  const o = ctx.createOscillator();
  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(360, start);
  o.frequency.exponentialRampToValueAtTime(590, start + 0.09);
  o.frequency.exponentialRampToValueAtTime(440, start + dur);
  lfo.type = 'sine';
  lfo.frequency.setValueAtTime(22, start);
  lfoGain.gain.setValueAtTime(44, start);
  lfo.connect(lfoGain);
  lfoGain.connect(o.frequency);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + 0.018);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g);
  g.connect(ctx.destination);
  o.start(start);
  lfo.start(start);
  o.stop(start + dur + 0.02);
  lfo.stop(start + dur + 0.02);
}

function BubbleGame({ theme, lang }: { theme: string; lang: string }) {
  const th = lang === 'th';
  const dark = theme === 'dark';
  const [count, setCount] = useState(0);
  const [best, setBest] = useState<number>(0);
  const [cpm, setCpm] = useState<number>(0);
  const tapsRef = useRef<number[]>([]);
  const [pops, setPops] = useState<{ id: number; x: number; text: string }[]>([]);
  const [pressed, setPressed] = useState(false);
  const [sound, setSound] = useState(true);
  const [face, setFace] = useState(0);
  const [activeSprite, setActiveSprite] = useState<PuddingSpriteKey>('default');
  const comboRef = useRef<{ n: number; t: number }>({ n: 0, t: 0 });
  const idRef = useRef(0);
  const holdRef = useRef<any>(null);
  const audioRef = useRef<any>(null);
  const soundRef = useRef(true);
  soundRef.current = sound;
  const lastVoiceRef = useRef(0);
  const lastDragVoiceRef = useRef(0);
  const spriteWrapRef = useRef<HTMLDivElement>(null);
  const shadowRef = useRef<HTMLDivElement>(null);
  const pressedRef = useRef(false);
  pressedRef.current = pressed;
  const faceRef = useRef(0);
  faceRef.current = face;
  // Realistic 2-axis underdamped gelatin spring physics (vertical squash-stretch + horizontal top-shear wobble)
  const squashRef = useRef(0);
  const squashVelRef = useRef(0);
  const shearRef = useRef(0);
  const shearVelRef = useRef(0);
  const hopRef = useRef(0);
  const lastPopRef = useRef(typeof performance !== 'undefined' ? performance.now() : 0);
  const popFlashUntilRef = useRef(0);
  const timesRef = useRef<number[]>([]);
  const countRef = useRef(0);
  const milestoneRef = useRef(0);
  const activeSpriteRef = useRef<PuddingSpriteKey>('default');
  const dragRef = useRef<{ down: boolean; sx: number; lx: number; moved: boolean; held: boolean; timer: any; pokeDir: number }>({ down: false, sx: 0, lx: 0, moved: false, held: false, timer: null, pokeDir: 0 });

  const resolveSprite = (nowT: number): PuddingSpriteKey => {
    const cnt = countRef.current;
    if (cnt >= 200) return 'royal';
    if (pressedRef.current || popFlashUntilRef.current > nowT) return 'pop';
    const fc = faceRef.current;
    if (fc === 1) return 'smile';
    if (fc === 2) return 'happy';
    if (fc === 3) return 'love';
    if (fc === 4) return 'star';
    if (fc === 5) return 'sleepy';
    // Auto mode (face === 0): reacts naturally to play & charging progress
    if (milestoneRef.current > nowT) return 'love';
    if (timesRef.current.filter(x => nowT - x < 700).length >= 4) return 'happy';
    if (nowT - lastPopRef.current > 12000) return 'sleepy';
    if (cnt >= 100) return 'glow';
    if (cnt >= 50) return 'smile';
    return 'default';
  };

  const syncSprite = () => {
    const next = resolveSprite(typeof performance !== 'undefined' ? performance.now() : 0);
    if (next !== activeSpriteRef.current) {
      activeSpriteRef.current = next;
      setActiveSprite(next);
    }
  };

  const spawnFloat = (text: string) => {
    const id = ++idRef.current;
    const x = (Math.random() - 0.5) * 90;
    setPops(p => [...p.slice(-12), { id, x, text }]);
    setTimeout(() => setPops(p => p.filter(i => i.id !== id)), 700);
  };

  const getAudioCtx = (): AudioContext | null => {
    try {
      const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!AC) return null;
      const ctx: AudioContext = audioRef.current || (audioRef.current = new AC());
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    } catch {
      return null;
    }
  };

  type PuddingSfxMood = 'poke' | 'fast' | 'jiggle' | 'love' | 'royal' | 'sleepy' | 'wake' | 'star' | 'smile';
  const playPuddingSfx = (mood: PuddingSfxMood) => {
    const nowMs = performance.now();
    // Smooth rate-limit so rapid holds climb musically without audio clutter
    if (mood === 'fast' && nowMs - lastVoiceRef.current < 95) return;
    if (mood === 'jiggle' && nowMs - lastDragVoiceRef.current < 320) return;
    if (mood === 'jiggle') lastDragVoiceRef.current = nowMs;
    lastVoiceRef.current = nowMs;

    if (!soundRef.current) return;
    try {
      const ctx = getAudioCtx();
      if (!ctx) return;
      const t0 = ctx.currentTime + 0.005;
      // Climb the cheerful Japanese pentatonic scale as consecutive taps build combo
      const step = Math.max(0, Math.min(KIRBY_SCALE.length - 1, comboRef.current.n - 1));
      const baseFreq = KIRBY_SCALE[step];
      const jitter = 0.992 + Math.random() * 0.016;

      if (mood === 'poke') {
        playJellyBoingPop(ctx, t0, baseFreq * jitter, 0.145, false);
        // Cute anime sparkle accent every 5-hit combo step
        if (comboRef.current.n > 0 && comboRef.current.n % 5 === 0) {
          playSparklePing(ctx, t0 + 0.055, Math.min(2637, baseFreq * 1.5), 0.075, 0.24);
        }
      } else if (mood === 'fast') {
        const fastStep = Math.min(KIRBY_SCALE.length - 1, step + 1);
        playJellyBoingPop(ctx, t0, KIRBY_SCALE[fastStep] * jitter, 0.12, true);
        if (comboRef.current.n % 4 === 0) {
          playSparklePing(ctx, t0 + 0.04, Math.min(3136, KIRBY_SCALE[fastStep] * 2), 0.055, 0.16);
        }
      } else if (mood === 'jiggle') {
        playJellyWobble(ctx, t0, 0.125);
        playSparklePing(ctx, t0 + 0.07, 1046.5 * jitter, 0.045, 0.14);
      } else if (mood === 'love') {
        // Bubbly Kirby "poyo-poyo-pi~♪" ascending arpeggio
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          playJellyBoingPop(ctx, t0 + i * 0.085, f, 0.115, true);
        });
        playSparklePing(ctx, t0 + 0.3, 1567.98, 0.09, 0.34);
      } else if (mood === 'royal') {
        // Joyful Kirby-style victory bounce fanfare!
        [
          { f: 523.25, dt: 0 },
          { f: 659.25, dt: 0.09 },
          { f: 783.99, dt: 0.18 },
          { f: 1046.5, dt: 0.28 },
          { f: 987.77, dt: 0.42 },
          { f: 1046.5, dt: 0.52 },
          { f: 1318.51, dt: 0.64 },
        ].forEach(({ f, dt }, idx) => {
          playJellyBoingPop(ctx, t0 + dt, f, idx >= 5 ? 0.14 : 0.115, idx < 5);
          if (idx >= 3) playSparklePing(ctx, t0 + dt + 0.02, f * 2, 0.065, 0.28);
        });
      } else if (mood === 'sleepy') {
        // Soft gummy downward "puyuu~..." sigh
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(490, t0);
        o.frequency.exponentialRampToValueAtTime(255, t0 + 0.28);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.11, t0 + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(t0);
        o.stop(t0 + 0.32);
      } else if (mood === 'wake') {
        // Surprised bouncy double-boing "boing-ping!?"
        playJellyBoingPop(ctx, t0, 587.33, 0.13, true);
        playJellyBoingPop(ctx, t0 + 0.095, 1046.5, 0.14, false);
      } else if (mood === 'star') {
        // Starry jelly bounce + twin crystal chimes
        playJellyBoingPop(ctx, t0, 783.99, 0.13, false);
        playSparklePing(ctx, t0 + 0.07, 1567.98, 0.085, 0.22);
        playSparklePing(ctx, t0 + 0.14, 2093.0, 0.085, 0.28);
      } else if (mood === 'smile') {
        // Cheerful warm 2-note "poyo-pi♪" greeting
        playJellyBoingPop(ctx, t0, 523.25, 0.12, true);
        playJellyBoingPop(ctx, t0 + 0.09, 783.99, 0.13, false);
      }
    } catch { /* sound is optional */ }
  };

  const pop = (held: boolean = false, pokeDir: number = 0) => {
    setCount(c => c + 1);
    const now = performance.now();
    const wasSleepy = now - lastPopRef.current > 12000 && countRef.current > 0 && countRef.current < 200;
    if (!held) tapsRef.current = [...tapsRef.current.filter(x => now - x < 10000), now];
    lastPopRef.current = now;
    popFlashUntilRef.current = now + 140;
    timesRef.current = [...timesRef.current.filter(x => now - x < 700), now];
    comboRef.current = { n: now - comboRef.current.t < 900 ? comboRef.current.n + 1 : 1, t: now };
    countRef.current += 1;
    const isMilestone = countRef.current % 50 === 0 && countRef.current !== 200;
    if (countRef.current % 50 === 0) milestoneRef.current = now + 1600;
    const isFast = timesRef.current.length >= 4;

    if (countRef.current === 200) {
      hopRef.current = 1.9;
      squashVelRef.current += 0.16;
      playPuddingSfx('royal');
    } else {
      // Realistic elastic jelly boing: rebounds tall after squish + side-to-side gelatin wobble
      squashVelRef.current += held ? 0.055 : 0.095;
      hopRef.current = held ? 0.25 : 0.45;
      if (isMilestone) {
        playPuddingSfx('love');
      } else if (wasSleepy) {
        playPuddingSfx('wake');
      } else if (held || isFast) {
        playPuddingSfx('fast');
      } else {
        playPuddingSfx('poke');
      }
    }
    const dir = pokeDir !== 0 ? pokeDir : (Math.random() - 0.5) * 1.6;
    shearVelRef.current += dir * (held ? 1.8 : 3.2);
    syncSprite();
    spawnFloat('+1');
  };
  const popRef = useRef(pop);
  popRef.current = pop;

  const stopHold = () => {
    if (holdRef.current) { clearInterval(holdRef.current); holdRef.current = null; }
    setPressed(false);
    pressedRef.current = false;
    syncSprite();
  };
  const startHold = () => {
    setPressed(true);
    pressedRef.current = true;
    popRef.current(true, dragRef.current.pokeDir);
    if (holdRef.current) clearInterval(holdRef.current);
    holdRef.current = setInterval(() => popRef.current(true, (Math.random() - 0.5) * 1.4), 115);
  };
  useEffect(() => () => {
    if (holdRef.current) clearInterval(holdRef.current);
    if (dragRef.current.timer) clearTimeout(dragRef.current.timer);
  }, []);
  useEffect(() => { if (count > best) setBest(count); }, [count, best]);
  useEffect(() => { syncSprite(); }, [face, pressed, count]);
  // taps per minute from real taps only (holding the pudding does not count), last 10 seconds, memory only
  useEffect(() => {
    const id = setInterval(() => {
      const now = performance.now();
      const recent = tapsRef.current.filter(x => now - x < 10000);
      tapsRef.current = recent;
      if (recent.length === 0) { setCpm(0); return; }
      const span = Math.max(3000, Math.min(10000, now - recent[0]));
      setCpm(Math.round((recent.length / span) * 60000));
    }, 500);
    return () => clearInterval(id);
  }, []);

  // Smooth 60fps gelatin spring-damper physics: volume-preserving squash-stretch + top-shear jelly wobble
  useEffect(() => {
    const reduce = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const now = performance.now();
      const next = resolveSprite(now);
      if (next !== activeSpriteRef.current) {
        activeSpriteRef.current = next;
        setActiveSprite(next);
      }

      const d = dragRef.current;
      // 1) Vertical gelatin squash-and-stretch spring (negative = squished flat & wide, positive = stretched tall & slim)
      const targetSquash = pressedRef.current ? -0.155 : 0;
      squashVelRef.current += (targetSquash - squashRef.current) * 0.22;
      squashVelRef.current *= 0.80;
      squashRef.current = Math.max(-0.26, Math.min(0.24, squashRef.current + squashVelRef.current));

      // 2) Horizontal jelly shear wobble (base stays anchored on surface, dome sways & jiggles like real purin)
      if (!(d.down && d.moved)) {
        shearVelRef.current += -shearRef.current * 0.19;
        shearVelRef.current *= 0.84;
        shearRef.current += shearVelRef.current;
        if (Math.abs(shearRef.current) < 0.015 && Math.abs(shearVelRef.current) < 0.015) {
          shearRef.current = 0;
          shearVelRef.current = 0;
        }
      }

      hopRef.current *= 0.82;
      const hopPx = hopRef.current * 10;
      const breath = reduce ? 0 : Math.sin(now / 950) * 0.014;
      const shiver = !reduce && countRef.current >= 150 && countRef.current < 200 ? Math.sin(now / 48) * 2.6 : 0;

      // Volume-preserving scale: when squished flat (sy < 1), jelly bulges wider (sx > 1)
      const sy = Math.max(0.76, Math.min(1.22, 1 + squashRef.current + breath));
      const sx = Math.max(0.82, Math.min(1.26, 1 / Math.sqrt(sy)));
      const skewX = Math.max(-20, Math.min(20, shearRef.current + shiver));
      const rotZ = skewX * 0.24;

      const wrap = spriteWrapRef.current;
      if (wrap) {
        wrap.style.transform = `translate3d(0, ${(-hopPx).toFixed(2)}px, 0) skewX(${skewX.toFixed(2)}deg) rotate(${rotZ.toFixed(2)}deg) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
      }
      const sh = shadowRef.current;
      if (sh) {
        const shScale = Math.max(0.76, sx * (1 - hopRef.current * 0.12));
        sh.style.transform = `translateX(${(skewX * 0.28).toFixed(1)}px) scaleX(${shScale.toFixed(3)})`;
        sh.style.opacity = Math.max(0.55, 1 - hopRef.current * 0.28).toFixed(3);
      }
    };
    animate();
    return () => cancelAnimationFrame(raf);
  }, []);

  const tier = cpm <= 0 ? '' : cpm < 60 ? (th ? 'จิ้มเบาๆ' : 'Gentle poke') : cpm < 150 ? (th ? 'เริ่มเด้ง' : 'Getting jiggly') : cpm < 300 ? (th ? 'มือไวเด้งรัว' : 'Rapid jiggle') : cpm < 450 ? (th ? 'เด้งสายฟ้า' : 'Turbo wobble') : (th ? 'เทพแห่งพุดดิ้ง' : 'Pudding master');
  const stageText = count >= 200
    ? (th ? 'แปลงร่างเป็นพุดดิ้งมงกุฎแล้ว' : 'Evolved into Royal Pudding')
    : count >= 100
      ? (th ? 'พุดดิ้งเริ่มเรืองแสง! อีก ' + (200 - count) + ' ครั้ง' : 'Glowing! ' + (200 - count) + ' taps to royal form')
      : count > 0
        ? (th ? 'แปลงร่างในอีก ' + (200 - count) + ' ครั้ง' : 'Evolves in ' + (200 - count) + ' taps')
        : (th ? 'จิ้มพุดดิ้งเพื่อเริ่มเติมพลังวิบวับ' : 'Tap the pudding to charge it up');
  const sz = 'min(74vw, 310px)';
  const chip = cn('px-3 py-1.5 rounded-full text-[10px] sm:text-xs font-bold border transition-all active:scale-95', dark ? 'bg-white/5 border-white/10 text-purple-200 hover:bg-white/10' : 'bg-white/60 border-white/70 text-purple-600 hover:bg-white/80');

  return (
    <div className="max-w-md mx-auto flex flex-col items-center gap-5 pt-4 pb-24 xl:pb-8 text-center select-none">
      <div>
        <h2 className={cn('text-xl sm:text-2xl font-black tracking-tight', dark ? 'text-slate-100' : 'text-purple-900')}>{th ? 'ความบันเทิง' : 'Entertainment'}</h2>
        <p className={cn('mt-1 text-[10px] sm:text-xs font-medium', dark ? 'text-slate-500' : 'text-purple-400')}>{th ? 'แตะ กดค้าง หรือลากซ้ายขวาเพื่อเขย่าพุดดิ้งเด้งดึ๋ง' : 'Tap, hold, or drag sideways to jiggle the pudding'}</p>
      </div>

      <div className="flex flex-col items-center leading-none">
        <span className={cn('text-6xl sm:text-7xl font-extrabold tabular-nums tracking-tight', dark ? 'text-purple-300' : 'text-purple-700')}>{count.toLocaleString()}</span>
        <span className={cn('mt-2 text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.18em]', dark ? 'text-slate-500' : 'text-purple-400')}>{th ? 'เด้งแล้ว' : 'Jiggles'}</span>
      </div>

      <div className="relative flex items-center justify-center" style={{ width: sz, height: sz }}>
        {pops.map(p => (
          <motion.span
            key={'t' + p.id}
            aria-hidden="true"
            initial={{ opacity: 1, y: 0 }}
            animate={{ opacity: 0, y: -70 }}
            transition={{ duration: 0.7, ease: 'easeOut' }}
            className={cn('pointer-events-none absolute top-1/4 z-20 text-sm font-black whitespace-nowrap', dark ? 'text-purple-200' : 'text-purple-500')}
            style={{ left: 'calc(50% + ' + p.x + 'px)' }}
          >{p.text}</motion.span>
        ))}
        <button
          type="button"
          aria-label={th ? 'พุดดิ้ง กดเพื่อให้เด้งดึ๋ง ลากซ้ายขวาเพื่อเขย่า' : 'Pudding, press to jiggle, drag to wobble'}
          onPointerDown={(e) => {
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = rect.width ? ((e.clientX - rect.left) / rect.width - 0.5) * 2 : 0;
            const d = dragRef.current;
            d.down = true; d.moved = false; d.held = false; d.sx = e.clientX; d.lx = e.clientX;
            d.pokeDir = Math.abs(relX) > 0.12 ? -Math.sign(relX) * Math.min(1.3, Math.abs(relX) * 1.4) : (Math.random() - 0.5);
            // Immediate gelatin squish & slight lateral wobble on finger contact
            squashVelRef.current -= 0.045;
            shearVelRef.current += d.pokeDir * 1.4;
            setPressed(true);
            pressedRef.current = true;
            syncSprite();
            if (d.timer) clearTimeout(d.timer);
            d.timer = setTimeout(() => { if (d.down && !d.moved) { d.held = true; startHold(); } }, 170);
          }}
          onPointerMove={(e) => {
            const d = dragRef.current;
            if (!d.down) return;
            const dx = e.clientX - d.lx;
            d.lx = e.clientX;
            if (!d.moved && Math.abs(e.clientX - d.sx) > 8) {
              d.moved = true;
              if (d.timer) clearTimeout(d.timer);
              stopHold();
            }
            if (d.moved) {
              // Shears the jelly top in the drag direction (negative skewX leans top right when dragging right)
              shearRef.current = Math.max(-18, Math.min(18, shearRef.current - dx * 0.22));
              shearVelRef.current = Math.max(-8, Math.min(8, -dx * 0.26));
              if (Math.abs(dx) > 4) playPuddingSfx('jiggle');
            }
          }}
          onPointerUp={() => {
            const d = dragRef.current;
            if (!d.down) return;
            d.down = false;
            if (d.timer) clearTimeout(d.timer);
            if (d.held) stopHold();
            else { setPressed(false); pressedRef.current = false; if (!d.moved) popRef.current(false, d.pokeDir); else syncSprite(); }
          }}
          onPointerCancel={() => {
            const d = dragRef.current;
            d.down = false;
            if (d.timer) clearTimeout(d.timer);
            stopHold();
          }}
          onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); popRef.current(e.repeat); } }}
          onContextMenu={(e) => e.preventDefault()}
          className="relative flex items-center justify-center w-full h-full outline-none focus:outline-none focus-visible:outline-none cursor-grab active:cursor-grabbing"
          style={{ touchAction: 'pan-y', WebkitTapHighlightColor: 'transparent', border: 'none', outline: 'none', boxShadow: 'none', background: 'transparent', backdropFilter: 'none', borderRadius: 0 }}
        >
          {/* Soft translucent lavender aura when glowing or evolved */}
          {count >= 100 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-[14%] rounded-full blur-2xl transition-opacity duration-500"
              style={{
                background: count >= 200
                  ? (dark ? 'radial-gradient(circle, rgba(232,121,249,0.28) 0%, rgba(250,204,21,0.14) 55%, transparent 75%)' : 'radial-gradient(circle, rgba(217,70,239,0.18) 0%, rgba(251,191,36,0.12) 55%, transparent 75%)')
                  : (dark ? 'radial-gradient(circle, rgba(192,132,252,0.24) 0%, rgba(244,114,182,0.10) 60%, transparent 78%)' : 'radial-gradient(circle, rgba(192,132,252,0.18) 0%, rgba(244,114,182,0.08) 60%, transparent 78%)')
              }}
            />
          )}
          {/* Realistic 2-layer radially feathered ground shadow (tight contact occlusion + soft ambient falloff) */}
          <div
            ref={shadowRef}
            aria-hidden="true"
            className="pointer-events-none absolute bottom-[16.5%] left-1/2 -ml-[41%] w-[82%] h-[12%] will-change-transform"
          >
            {/* Outer soft ambient shadow fading smoothly to transparent along all edges */}
            <div
              className="absolute inset-0 blur-[6px]"
              style={{
                background: dark
                  ? 'radial-gradient(ellipse 50% 48% at 50% 52%, rgba(4, 1, 14, 0.56) 0%, rgba(8, 3, 24, 0.26) 44%, rgba(10, 4, 28, 0.07) 70%, transparent 100%)'
                  : 'radial-gradient(ellipse 50% 48% at 50% 52%, rgba(98, 56, 136, 0.16) 0%, rgba(120, 76, 160, 0.08) 44%, rgba(132, 88, 170, 0.025) 70%, transparent 100%)',
              }}
            />
            {/* Tight contact occlusion tucked directly beneath the scalloped pudding base */}
            <div
              className="absolute inset-x-[13%] top-[20%] h-[42%] blur-[2.5px]"
              style={{
                background: dark
                  ? 'radial-gradient(ellipse 50% 50% at 50% 50%, rgba(0, 0, 0, 0.62) 0%, rgba(6, 2, 18, 0.26) 50%, transparent 82%)'
                  : 'radial-gradient(ellipse 50% 50% at 50% 50%, rgba(92, 48, 128, 0.22) 0%, rgba(112, 66, 148, 0.10) 50%, transparent 82%)',
              }}
            />
          </div>
          {/* Preloaded stacked 3D translucent jelly pudding sprites anchored at flat base (50% 80%) */}
          <div
            ref={spriteWrapRef}
            className="pointer-events-none relative w-[96%] h-[96%] will-change-transform"
            style={{ transformOrigin: '50% 80%' }}
          >
            {PUDDING_SPRITE_ENTRIES.map(([key, src]) => (
              <img
                key={key}
                src={src}
                alt=""
                aria-hidden="true"
                draggable={false}
                decoding="async"
                className={cn(
                  'pointer-events-none absolute inset-0 w-full h-full object-contain select-none',
                  activeSprite === key ? 'opacity-100' : 'opacity-0'
                )}
              />
            ))}
          </div>
        </button>
      </div>

      <div className={cn('flex items-center gap-4 text-[10px] sm:text-xs font-bold', dark ? 'text-slate-400' : 'text-purple-500')}>
        <span>{th ? 'สูงสุดในรอบนี้' : 'Best round'} <b className="tabular-nums">{best.toLocaleString()}</b></span>
        <span className="opacity-40">|</span>
        <span>{th ? 'ความถี่' : 'Rate'} <b className="tabular-nums">{cpm.toLocaleString()}</b> {th ? 'ครั้ง/นาที' : 'taps/min'}</span>
      </div>
      <p className={cn('min-h-[1rem] text-[10px] sm:text-xs font-bold', dark ? 'text-purple-300' : 'text-purple-500')}>{[tier, stageText].filter(Boolean).join(' · ')}</p>

      <div className="flex items-center gap-2 flex-wrap justify-center">
        <button
          type="button"
          className={chip}
          onClick={() => {
            const nextFace = (face + 1) % 6;
            setFace(nextFace);
            const moods: PuddingSfxMood[] = ['poke', 'smile', 'fast', 'love', 'star', 'sleepy'];
            playPuddingSfx(moods[nextFace]);
          }}
        >{th ? 'เปลี่ยนหน้า' : 'Change face'}</button>
        <button type="button" className={chip} onClick={() => { setCount(0); countRef.current = 0; tapsRef.current = []; milestoneRef.current = 0; popFlashUntilRef.current = 0; setCpm(0); syncSprite(); playPuddingSfx('smile'); }}>{th ? 'เริ่มรอบใหม่' : 'New round'}</button>
        <button type="button" className={chip} onClick={() => setSound(s => !s)}>{th ? (sound ? 'เสียง: เปิด' : 'เสียง: ปิด') : (sound ? 'Sound: on' : 'Sound: off')}</button>
      </div>
      <p className={cn('text-[9px] font-medium', dark ? 'text-slate-600' : 'text-purple-300')}>{th ? 'หน้าแรกเปลี่ยนเองตามการเล่น: จิ้มรัวๆ จะยิ้มตาหยี ครบทุก 50 ครั้งตาเป็นหัวใจ ครบ 100 ครั้งเริ่มเรืองแสง ปล่อยไว้นานจะง่วง' : 'Auto face reacts as you play: fast taps smile, every 50 taps heart eyes, glows at 100, sleepy when idle'}</p>
    </div>
  );
}

const COMPANION_FACES: { key: PuddingSpriteKey; src: string }[] = [
  { key: 'smile', src: PUDDING_SPRITES.smile },
  { key: 'happy', src: PUDDING_SPRITES.happy },
  { key: 'love', src: PUDDING_SPRITES.love },
  { key: 'pop', src: PUDDING_SPRITES.pop },
  { key: 'star', src: PUDDING_SPRITES.star },
];

/** Decorative interactive translucent pudding companion (not a game: jiggles & changes expression when poked). */
function PuddingCompanion({ dark, lang, className }: { dark: boolean; lang: string; className?: string }) {
  const [face, setFace] = useState<PuddingSpriteKey>('smile');
  const wrapRef = useRef<HTMLDivElement>(null);
  const shadowRef = useRef<HTMLDivElement>(null);
  const pressedRef = useRef(false);
  const squashRef = useRef(0);
  const squashVelRef = useRef(0);
  const shearRef = useRef(0);
  const shearVelRef = useRef(0);
  const tapCountRef = useRef(0);
  const resetTimerRef = useRef<any>(null);
  const audioRef = useRef<any>(null);

  const playSoftBoing = (kind: PuddingSpriteKey, stepIdx: number) => {
    try {
      const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!AC) return;
      const ctx: AudioContext = audioRef.current || (audioRef.current = new AC());
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const t0 = ctx.currentTime + 0.005;
      const freq = KIRBY_SCALE[stepIdx % 6];
      playJellyBoingPop(ctx, t0, freq, 0.085, false);
      if (kind === 'star' || kind === 'love') {
        playSparklePing(ctx, t0 + 0.06, Math.min(2637, freq * 2), 0.05, 0.2);
      }
    } catch { /* sound is optional */ }
  };

  useEffect(() => {
    const reduce = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const now = performance.now();
      const targetSquash = pressedRef.current ? -0.14 : 0;
      squashVelRef.current += (targetSquash - squashRef.current) * 0.22;
      squashVelRef.current *= 0.80;
      squashRef.current = Math.max(-0.22, Math.min(0.20, squashRef.current + squashVelRef.current));

      shearVelRef.current += -shearRef.current * 0.19;
      shearVelRef.current *= 0.83;
      shearRef.current += shearVelRef.current;
      if (Math.abs(shearRef.current) < 0.015 && Math.abs(shearVelRef.current) < 0.015) {
        shearRef.current = 0;
        shearVelRef.current = 0;
      }

      const breath = reduce ? 0 : Math.sin(now / 1100) * 0.012;
      const sy = Math.max(0.78, Math.min(1.2, 1 + squashRef.current + breath));
      const sx = Math.max(0.84, Math.min(1.24, 1 / Math.sqrt(sy)));
      const skewX = Math.max(-15, Math.min(15, shearRef.current));
      const rotZ = skewX * 0.22;

      if (wrapRef.current) {
        wrapRef.current.style.transform = `skewX(${skewX.toFixed(2)}deg) rotate(${rotZ.toFixed(2)}deg) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
      }
      if (shadowRef.current) {
        const sScaleX = sx * (1 - squashRef.current * 0.18);
        const sScaleY = Math.max(0.84, Math.min(1.18, 1 - squashRef.current * 0.45));
        const sOpacity = Math.max(0.82, Math.min(1.15, 1 - squashRef.current * 0.7));
        shadowRef.current.style.transform = `translateX(${(skewX * 0.32).toFixed(1)}px) scale(${sScaleX.toFixed(3)}, ${sScaleY.toFixed(3)})`;
        shadowRef.current.style.opacity = sOpacity.toFixed(3);
      }
    };
    tick();
    return () => {
      cancelAnimationFrame(raf);
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    };
  }, []);

  const react = (relX: number) => {
    const dir = Math.abs(relX) > 0.12 ? -Math.sign(relX) * 1.1 : (Math.random() - 0.5) * 1.4;
    squashVelRef.current += 0.085;
    shearVelRef.current += dir * 2.8;
    tapCountRef.current += 1;
    const seq: PuddingSpriteKey[] = ['happy', 'happy', 'love', 'pop', 'star'];
    const nextFace = seq[(tapCountRef.current - 1) % seq.length];
    setFace(nextFace);
    playSoftBoing(nextFace, tapCountRef.current - 1);
    if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    resetTimerRef.current = setTimeout(() => setFace('smile'), 1600);
  };

  return (
    <button
      type="button"
      aria-label={lang === 'th' ? 'พุดดิ้งตกแต่ง แตะเพื่อเล่น' : 'Decorative pudding, tap to react'}
      onPointerDown={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const relX = rect.width ? ((e.clientX - rect.left) / rect.width - 0.5) * 2 : 0;
        pressedRef.current = true;
        squashVelRef.current -= 0.04;
        shearVelRef.current += (relX >= 0 ? -1 : 1) * 1.1;
        setFace('pop');
      }}
      onPointerUp={(e) => {
        if (!pressedRef.current) return;
        pressedRef.current = false;
        const rect = e.currentTarget.getBoundingClientRect();
        const relX = rect.width ? ((e.clientX - rect.left) / rect.width - 0.5) * 2 : 0;
        react(relX);
      }}
      onPointerLeave={() => {
        if (pressedRef.current) {
          pressedRef.current = false;
          setFace('smile');
        }
      }}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          react(0);
        }
      }}
      className={cn('relative flex items-center justify-center shrink-0 select-none cursor-pointer outline-none focus:outline-none', className)}
      style={{ WebkitTapHighlightColor: 'transparent', border: 'none', background: 'transparent', boxShadow: 'none', backdropFilter: 'none' }}
    >
      {/* Soft overhead studio backlight halo behind the translucent jelly */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-[12%] left-[10%] w-[78%] h-[70%] rounded-full blur-[16px]"
        style={{
          background: dark
            ? 'radial-gradient(circle at 38% 30%, rgba(224, 168, 255, 0.22) 0%, rgba(168, 85, 247, 0.10) 48%, transparent 76%)'
            : 'radial-gradient(circle at 38% 30%, rgba(255, 255, 255, 0.88) 0%, rgba(244, 198, 255, 0.36) 48%, transparent 76%)',
        }}
      />

      {/* Realistic 3-layer studio ground shadow + translucent jelly caustic light */}
      <div
        ref={shadowRef}
        aria-hidden="true"
        className="pointer-events-none absolute bottom-[9.5%] left-1/2 -ml-[47%] w-[94%] h-[22%] will-change-transform"
      >
        {/* 1. Soft directional cast penumbra (shifted slightly down-right from top-left light) */}
        <div
          className="absolute inset-0 blur-[7px]"
          style={{
            background: dark
              ? 'radial-gradient(ellipse 48% 45% at 53% 56%, rgba(4, 1, 14, 0.84) 0%, rgba(12, 4, 30, 0.48) 50%, transparent 92%)'
              : 'radial-gradient(ellipse 48% 45% at 53% 56%, rgba(92, 38, 140, 0.38) 0%, rgba(118, 60, 166, 0.21) 48%, rgba(142, 84, 188, 0.06) 74%, transparent 94%)',
          }}
        />
        {/* 2. Tight contact ambient occlusion directly beneath the pudding base */}
        <div
          className="absolute inset-x-[13%] top-[14%] h-[42%] blur-[2.5px]"
          style={{
            background: dark
              ? 'radial-gradient(ellipse 50% 48% at 50% 50%, rgba(0, 0, 0, 0.88) 0%, rgba(8, 2, 22, 0.48) 52%, transparent 88%)'
              : 'radial-gradient(ellipse 50% 48% at 50% 50%, rgba(66, 22, 108, 0.56) 0%, rgba(92, 38, 138, 0.30) 48%, rgba(116, 60, 162, 0.09) 76%, transparent 92%)',
          }}
        />
        {/* 3. Translucent subsurface caustic light refracted through pink-lavender jelly */}
        <div
          className="absolute inset-x-[24%] top-[30%] h-[38%] blur-[4px]"
          style={{
            background: dark
              ? 'radial-gradient(ellipse 44% 40% at 55% 56%, rgba(244, 172, 255, 0.32) 0%, rgba(192, 112, 255, 0.14) 48%, transparent 82%)'
              : 'radial-gradient(ellipse 44% 40% at 55% 56%, rgba(255, 196, 244, 0.52) 0%, rgba(236, 158, 255, 0.22) 46%, transparent 82%)',
          }}
        />
      </div>

      <div
        ref={wrapRef}
        className="pointer-events-none relative w-full h-full will-change-transform"
        style={{
          transformOrigin: '50% 80%',
          filter: dark
            ? 'drop-shadow(0 10px 16px rgba(4, 1, 14, 0.52)) drop-shadow(0 0 12px rgba(216, 148, 255, 0.14))'
            : 'drop-shadow(0 7px 11px rgba(102, 46, 148, 0.16)) drop-shadow(0 2px 3px rgba(84, 34, 128, 0.12))',
        }}
      >
        {COMPANION_FACES.map(({ key, src }) => (
          <img
            key={key}
            src={src}
            alt=""
            aria-hidden="true"
            draggable={false}
            decoding="async"
            className={cn(
              'pointer-events-none absolute inset-0 w-full h-full object-contain select-none',
              face === key ? 'opacity-100' : 'opacity-0'
            )}
          />
        ))}
        {/* Subtle glossy top-left specular gleam moving with the jelly dome */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-[25%] left-[25%] w-[20%] h-[10%] -rotate-18 rounded-full blur-[3px]"
          style={{
            background: dark
              ? 'radial-gradient(ellipse at 50% 50%, rgba(255, 244, 255, 0.38) 0%, rgba(255, 224, 255, 0.08) 60%, transparent 100%)'
              : 'radial-gradient(ellipse at 50% 50%, rgba(255, 255, 255, 0.65) 0%, rgba(255, 240, 255, 0.18) 58%, transparent 100%)',
          }}
        />
      </div>
    </button>
  );
}

type SchoolEventLink = { label: string; url: string };
type SchoolEvent = { id: string; title: string; date: string; endDate?: string; category: string; note?: string; links?: SchoolEventLink[]; createdBy?: string };
const EVENT_CATS: Record<string, { th: string; en: string; light: string; dark: string }> = {
  deadline: { th: 'กำหนดส่ง', en: 'Deadline', light: 'bg-rose-50 text-rose-700 border-rose-200', dark: 'bg-rose-500/15 text-rose-200 border-rose-500/30' },
  exam: { th: 'สอบ', en: 'Exam', light: 'bg-amber-50 text-amber-700 border-amber-200', dark: 'bg-amber-500/15 text-amber-200 border-amber-500/30' },
  meeting: { th: 'ประชุม', en: 'Meeting', light: 'bg-sky-50 text-sky-700 border-sky-200', dark: 'bg-sky-500/15 text-sky-200 border-sky-500/30' },
  holiday: { th: 'วันหยุด', en: 'Holiday', light: 'bg-emerald-50 text-emerald-700 border-emerald-200', dark: 'bg-emerald-500/15 text-emerald-200 border-emerald-500/30' },
  other: { th: 'อื่น ๆ', en: 'Other', light: 'bg-purple-50 text-purple-700 border-purple-200', dark: 'bg-purple-500/15 text-purple-200 border-purple-500/30' },
};
const EVENT_YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
function ymdLocal(d: Date = new Date()): string {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function daysFromTo(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00') - Date.parse(a + 'T00:00:00')) / 86400000);
}
function fmtEventDate(s: string, lang: string): string {
  try { return new Date(s + 'T00:00:00').toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return s; }
}
function fmtEventRange(e: SchoolEvent, lang: string): string {
  return e.endDate && e.endDate > e.date ? fmtEventDate(e.date, lang) + ' – ' + fmtEventDate(e.endDate, lang) : fmtEventDate(e.date, lang);
}
function fmtEventMonth(key: string, lang: string): string {
  try { return new Date(key + '-01T00:00:00').toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-GB', { month: 'long', year: 'numeric' }); } catch { return key; }
}
function eventWhen(e: SchoolEvent, today: string, th: boolean): { label: string; urgent: boolean } {
  const end = e.endDate || e.date;
  const n = daysFromTo(today, e.date);
  if (end < today) return { label: th ? 'ผ่านแล้ว' : 'Past', urgent: false };
  if (n < 0) return { label: th ? 'กำลังดำเนินอยู่' : 'Ongoing', urgent: true };
  if (n === 0) return { label: th ? 'วันนี้' : 'Today', urgent: true };
  if (n === 1) return { label: th ? 'พรุ่งนี้' : 'Tomorrow', urgent: true };
  return { label: th ? 'อีก ' + n + ' วัน' : 'In ' + n + ' days', urgent: n <= 3 };
}

function useSchoolEvents(enabled: boolean) {
  const [events, setEvents] = useState<SchoolEvent[]>([]);
  const [error, setError] = useState<boolean>(false);
  useEffect(() => {
    if (!enabled) { setEvents([]); setError(false); return; }
    try {
      const unsub = onSnapshot(
        query(collection(db, 'school_events'), limit(300)),
        (snap) => {
          const list: SchoolEvent[] = [];
          snap.forEach((d) => {
            const x: any = d.data();
            if (typeof x.title !== 'string' || typeof x.date !== 'string' || !EVENT_YMD_RE.test(x.date)) return;
            list.push({
              id: d.id,
              title: x.title,
              date: x.date,
              endDate: typeof x.endDate === 'string' && EVENT_YMD_RE.test(x.endDate) ? x.endDate : undefined,
              category: typeof x.category === 'string' && EVENT_CATS[x.category] ? x.category : 'other',
              note: typeof x.note === 'string' ? x.note : undefined,
              createdBy: typeof x.createdBy === 'string' ? x.createdBy : undefined,
              links: Array.isArray(x.links)
                ? x.links
                    .filter((l: any) => l && typeof l.label === 'string' && typeof l.url === 'string' && /^https:\/\/\S+$/i.test(l.url))
                    .slice(0, 5)
                    .map((l: any) => ({ label: l.label.slice(0, 60), url: l.url }))
                : undefined,
            });
          });
          list.sort((a, b) => a.date.localeCompare(b.date));
          setEvents(list);
          setError(false);
        },
        () => setError(true)
      );
      return () => unsub();
    } catch {
      setError(true);
    }
  }, [enabled]);
  return { events, error };
}

function EventLinkChips({ links, dark }: { links?: SchoolEventLink[]; dark: boolean }) {
  if (!links || links.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5 mt-2">
      {links.map((l, i) => (
        <a key={i} href={l.url} target="_blank" rel="noopener noreferrer"
          className={cn("inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold max-w-full", dark ? "bg-slate-800 border-slate-700 text-sky-300 hover:bg-slate-700" : "bg-white border-purple-200 text-purple-700 hover:bg-purple-50")}>
          <ExternalLink className="w-3 h-3 shrink-0" />
          <span className="truncate">{l.label}</span>
        </a>
      ))}
    </div>
  );
}

function SchoolEventForm({ initial, theme, lang, user, accessToken, onClose }: { initial: SchoolEvent | null; theme: string; lang: string; user: any; accessToken?: string | null; onClose: () => void }) {
  const th = lang === 'th';
  const dark = theme === 'dark';
  const [title, setTitle] = useState<string>(initial?.title || '');
  const [date, setDate] = useState<string>(initial?.date || ymdLocal());
  const [endDate, setEndDate] = useState<string>(initial?.endDate || '');
  const [category, setCategory] = useState<string>(initial?.category || 'deadline');
  const [note, setNote] = useState<string>(initial?.note || '');
  const [links, setLinks] = useState<SchoolEventLink[]>(initial?.links && initial.links.length ? initial.links.map((l) => ({ ...l })) : [{ label: '', url: '' }]);
  const [busy, setBusy] = useState<boolean>(false);
  const [err, setErr] = useState<string | null>(null);
  const inputCls = cn("w-full px-3 py-2 rounded-xl border text-sm font-medium outline-none", dark ? "bg-slate-950 border-slate-700 text-slate-100 focus:border-purple-400" : "bg-white border-purple-200 text-purple-950 focus:border-purple-500");
  const labelCls = cn("block text-[11px] font-black uppercase tracking-wider mb-1", dark ? "text-slate-400" : "text-purple-500");

  const save = async () => {
    setErr(null);
    if (!title.trim()) { setErr(th ? 'กรุณากรอกชื่อรายการ' : 'Please enter a title'); return; }
    if (!EVENT_YMD_RE.test(date)) { setErr(th ? 'กรุณาเลือกวันที่' : 'Please pick a date'); return; }
    if (endDate && !EVENT_YMD_RE.test(endDate)) { setErr(th ? 'วันที่สิ้นสุดไม่ถูกต้อง' : 'Invalid end date'); return; }
    const cleanLinks = links.filter((l) => l.url.trim()).map((l) => ({ label: (l.label.trim() || l.url.trim()).slice(0, 60), url: l.url.trim() }));
    if (cleanLinks.some((l) => !/^https:\/\/\S+$/i.test(l.url))) { setErr(th ? 'ลิงก์ต้องขึ้นต้นด้วย https:// และไม่มีช่องว่าง' : 'Links must start with https:// and contain no spaces'); return; }
    const payload: any = { title: title.trim().slice(0, 150), date, category, updatedBy: user?.uid || '', updatedAt: serverTimestamp() };
    const owner = initial ? initial.createdBy : user?.uid;
    if (owner) payload.createdBy = owner;
    if (endDate && endDate > date) payload.endDate = endDate;
    if (note.trim()) payload.note = note.trim().slice(0, 1000);
    if (cleanLinks.length) payload.links = cleanLinks.slice(0, 5);
    setBusy(true);
    try {
      if (initial) await setDoc(doc(db, 'school_events', initial.id), payload);
      else await addDoc(collection(db, 'school_events'), payload);
      if (accessToken) {
        void appendBackupRows(accessToken, 'school_events', [
          [
            formatBackupTimestamp(),
            payload.date,
            payload.endDate || '',
            payload.category,
            payload.title,
            payload.note || '',
          ],
        ]);
      }
      onClose();
    } catch (e: any) {
      setBusy(false);
      setErr(th ? 'บันทึกไม่สำเร็จ (อาจยังไม่ได้ตั้งสิทธิ์ Firestore ของปฏิทิน)' : 'Save failed (Firestore rules for the calendar may not be set yet)');
    }
  };

  return (
    <div className="fixed inset-0 z-[9998] bg-black/40 flex items-center justify-center p-3" onClick={onClose}>
      <div data-popup="true" onClick={(e) => e.stopPropagation()}
        className={cn("w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border shadow-xl p-4 text-left", dark ? "bg-slate-900 border-slate-700 text-slate-100" : "bg-white border-purple-200 text-purple-950")}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-black">{initial ? (th ? 'แก้ไขรายการ' : 'Edit item') : (th ? 'เพิ่มรายการ' : 'Add item')}</h3>
          <button type="button" onClick={onClose} className="p-1 rounded-lg opacity-70 hover:opacity-100"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex flex-col gap-3">
          <div>
            <label className={labelCls}>{th ? 'ชื่อรายการ' : 'Title'}</label>
            <input className={inputCls} value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} placeholder={th ? 'เช่น ส่งคะแนนกลางภาค' : 'e.g. Midterm scores due'} />
          </div>
          <div>
            <label className={labelCls}>{th ? 'ประเภท' : 'Type'}</label>
            <div className="flex flex-wrap gap-1.5">
              {Object.keys(EVENT_CATS).map((k) => (
                <button key={k} type="button" onClick={() => setCategory(k)}
                  className={cn("px-2.5 py-1 rounded-lg border text-xs font-bold", category === k ? (dark ? EVENT_CATS[k].dark : EVENT_CATS[k].light) : (dark ? "border-slate-700 text-slate-400" : "border-purple-100 text-slate-500"))}>
                  {th ? EVENT_CATS[k].th : EVENT_CATS[k].en}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelCls}>{th ? 'วันที่' : 'Date'}</label>
              <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div>
              <label className={labelCls}>{th ? 'ถึงวันที่ (ถ้ามี)' : 'Until (optional)'}</label>
              <input type="date" className={inputCls} value={endDate} min={date} onChange={(e) => setEndDate(e.target.value)} />
            </div>
          </div>
          <div>
            <label className={labelCls}>{th ? 'รายละเอียด' : 'Details'}</label>
            <textarea className={cn(inputCls, "min-h-[70px]")} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder={th ? 'รายละเอียดเพิ่มเติม (ไม่บังคับ)' : 'Optional notes'} />
          </div>
          <div>
            <label className={labelCls}>{th ? 'ลิงก์ที่เกี่ยวข้อง (สูงสุด 5)' : 'Related links (max 5)'}</label>
            <div className="flex flex-col gap-2">
              {links.map((l, i) => (
                <div key={i} className="flex flex-col gap-1 sm:flex-row sm:items-center">
                  <input className={cn(inputCls, "sm:w-2/5")} value={l.label} maxLength={60} placeholder={th ? 'ชื่อลิงก์' : 'Label'}
                    onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                  <input className={inputCls} value={l.url} placeholder="https://..."
                    onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
                  <button type="button" onClick={() => setLinks(links.length > 1 ? links.filter((_, j) => j !== i) : [{ label: '', url: '' }])}
                    className={cn("px-2 py-1 rounded-lg text-xs font-bold shrink-0", dark ? "text-slate-400 hover:text-rose-300" : "text-slate-400 hover:text-rose-500")}>{th ? 'ลบ' : 'Remove'}</button>
                </div>
              ))}
              {links.length < 5 && (
                <button type="button" onClick={() => setLinks([...links, { label: '', url: '' }])}
                  className={cn("self-start px-2.5 py-1 rounded-lg border text-xs font-bold", dark ? "border-slate-700 text-purple-300 hover:bg-slate-800" : "border-purple-200 text-purple-600 hover:bg-purple-50")}>
                  + {th ? 'เพิ่มลิงก์' : 'Add link'}
                </button>
              )}
            </div>
          </div>
          {err && <div className={cn("text-xs font-bold px-3 py-2 rounded-xl border", dark ? "bg-rose-500/15 border-rose-500/30 text-rose-200" : "bg-rose-50 border-rose-200 text-rose-700")}>{err}</div>}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className={cn("px-3 py-2 rounded-xl text-sm font-bold", dark ? "text-slate-300 hover:bg-slate-800" : "text-slate-600 hover:bg-purple-50")}>{th ? 'ยกเลิก' : 'Cancel'}</button>
            <button type="button" disabled={busy} onClick={save} className="px-4 py-2 rounded-xl text-sm font-black text-white bg-purple-600 hover:bg-purple-700 disabled:opacity-60">{busy ? (th ? 'กำลังบันทึก…' : 'Saving…') : (th ? 'บันทึก' : 'Save')}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function SchoolCalendarPanel({ events, error, theme, lang, admin, user, accessToken }: { events: SchoolEvent[]; error: boolean; theme: string; lang: string; admin: boolean; user: any; accessToken?: string | null }) {
  const th = lang === 'th';
  const dark = theme === 'dark';
  const today = ymdLocal();
  const [editing, setEditing] = useState<SchoolEvent | 'new' | null>(null);
  const [showPast, setShowPast] = useState<boolean>(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [delErr, setDelErr] = useState<string | null>(null);
  const upcoming = events.filter((e) => (e.endDate || e.date) >= today);
  const past = events.filter((e) => (e.endDate || e.date) < today).slice().reverse();
  const months = Array.from(new Set(upcoming.map((e) => e.date.slice(0, 7))));
  const card = cn("rounded-2xl p-3 sm:p-4 text-left", dark ? "border bg-slate-900/60 border-white/5" : "border-[2.5px] border-white bg-white/70 shadow-sm");

  const remove = async (id: string) => {
    setDelErr(null);
    try { await deleteDoc(doc(db, 'school_events', id)); setConfirmId(null); }
    catch { setDelErr(th ? 'ลบไม่สำเร็จ (ตรวจสอบสิทธิ์ Firestore)' : 'Delete failed (check Firestore rules)'); }
  };

  const renderItem = (e: SchoolEvent, isPast: boolean) => {
    const cat = EVENT_CATS[e.category] || EVENT_CATS.other;
    const when = eventWhen(e, today, th);
    const dd = new Date(e.date + 'T00:00:00');
    return (
      <div key={e.id} className={cn(card, isPast && "opacity-60")}>
        <div className="flex gap-3">
          <div className={cn("w-12 shrink-0 rounded-xl py-1.5 flex flex-col items-center justify-center", dark ? "bg-emerald-500/15" : "bg-emerald-50")}>
            <span className={cn("text-lg font-black leading-none", dark ? "text-emerald-200" : "text-emerald-800")}>{dd.getDate()}</span>
            <span className={cn("text-[10px] font-bold mt-0.5", dark ? "text-emerald-300/80" : "text-emerald-600")}>{dd.toLocaleDateString(th ? 'th-TH' : 'en-GB', { month: 'short' })}</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={cn("font-black text-sm break-words", dark ? "text-slate-100" : "text-purple-950")}>{e.title}</span>
              <span className={cn("px-1.5 py-0.5 rounded-md border text-[10px] font-bold", dark ? cat.dark : cat.light)}>{th ? cat.th : cat.en}</span>
              {!isPast && <span className={cn("px-1.5 py-0.5 rounded-md text-[10px] font-black", when.urgent ? "bg-rose-500 text-white" : (dark ? "bg-emerald-500/20 text-emerald-200" : "bg-emerald-50 text-emerald-700"))}>{when.label}</span>}
            </div>
            <div className={cn("text-[11px] font-bold mt-0.5", dark ? "text-slate-400" : "text-slate-500")}>{fmtEventRange(e, lang)}</div>
            {e.note && <div className={cn("text-xs mt-1.5 whitespace-pre-line break-words", dark ? "text-slate-300" : "text-slate-600")}>{e.note}</div>}
            <EventLinkChips links={e.links} dark={dark} />
            {(isAdminEmail(user?.email) || (!!e.createdBy && e.createdBy === user?.uid)) && (
              <div className="flex items-center gap-2 mt-2">
                <button type="button" onClick={() => setEditing(e)} className={cn("text-xs font-bold", dark ? "text-emerald-300" : "text-emerald-700")}>{th ? 'แก้ไข' : 'Edit'}</button>
                {confirmId === e.id ? (
                  <>
                    <button type="button" onClick={() => remove(e.id)} className="text-xs font-black text-rose-500">{th ? 'ยืนยันลบ' : 'Confirm delete'}</button>
                    <button type="button" onClick={() => setConfirmId(null)} className={cn("text-xs font-bold", dark ? "text-slate-400" : "text-slate-500")}>{th ? 'ยกเลิก' : 'Cancel'}</button>
                  </>
                ) : (
                  <button type="button" onClick={() => { setDelErr(null); setConfirmId(e.id); }} className={cn("text-xs font-bold", dark ? "text-slate-400 hover:text-rose-300" : "text-slate-500 hover:text-rose-600")}>{th ? 'ลบ' : 'Delete'}</button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const eventHistoryRecords = useMemo<HistoryRecord[]>(
    () =>
      events.map((e) => {
        const cat = EVENT_CATS[e.category] || EVENT_CATS.other;
        const isPastEv = (e.endDate || e.date) < today;
        return {
          id: e.id,
          date: e.date,
          status: e.category,
          statusLabel: th ? cat.th : cat.en,
          title: e.title,
          detail: e.note || '',
          columns: [
            { label: th ? 'ถึงวันที่' : 'Until', value: e.endDate || '—' },
            { label: th ? 'สถานะเวลา' : 'Timeline', value: isPastEv ? (th ? 'ผ่านมาแล้ว' : 'Past') : th ? 'กำลังจะมาถึง' : 'Upcoming' },
          ],
          backupRowWithoutTimestamp: [
            e.date || '',
            e.endDate || '',
            th ? cat.th : cat.en,
            e.title || '',
            e.note || '',
          ],
        };
      }),
    [events, today, th]
  );

  return (
    <div className="flex flex-col gap-4 text-left">
      <div className={cn("rounded-2xl sm:rounded-[2rem] border p-4 sm:p-5 flex items-center justify-between gap-3", dark ? "bg-slate-900 border-slate-800" : "bg-white border-emerald-100/80 shadow-sm")}>
        <div className="flex items-center gap-3 min-w-0">
          <span className={cn("w-10 h-10 rounded-2xl flex items-center justify-center shrink-0", dark ? "bg-emerald-500/15 text-emerald-300" : "bg-emerald-50 text-emerald-600")}><Calendar className="w-5 h-5" /></span>
          <div className="min-w-0">
            <h2 className={cn("text-lg sm:text-2xl font-black tracking-tight truncate", dark ? "text-slate-100" : "text-purple-900")}>
              {th ? 'ปฏิทินและกำหนดส่ง' : 'Calendar & Deadlines'}
            </h2>
            <p className={cn("text-[11px] sm:text-xs font-semibold mt-0.5 truncate", dark ? "text-slate-400" : "text-slate-500")}>
              {th ? `กำหนดการและวันสำคัญที่กำลังจะมาถึง (${upcoming.length} รายการ)` : `Upcoming schedule & key deadlines (${upcoming.length} items)`}
            </p>
          </div>
        </div>
        {admin && (
          <button type="button" onClick={() => setEditing('new')} className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-black text-white bg-emerald-600 hover:bg-emerald-700 shrink-0 shadow-xs transition-colors cursor-pointer">+ {th ? 'เพิ่มรายการ' : 'Add item'}</button>
        )}
      </div>
      <SectionBackupHistoryBar
        sectionKey="school_events"
        records={eventHistoryRecords}
        accessToken={accessToken}
        user={user}
        lang={lang === 'en' ? 'en' : 'th'}
        theme={dark ? 'dark' : 'light'}
      />
      {error && <div className={cn("text-xs font-bold px-3 py-2 rounded-xl border", dark ? "bg-rose-500/15 border-rose-500/30 text-rose-200" : "bg-rose-50 border-rose-200 text-rose-700")}>{th ? 'ยังโหลดข้อมูลปฏิทินไม่ได้' : 'Could not load the calendar yet'}</div>}
      {delErr && <div className={cn("text-xs font-bold px-3 py-2 rounded-xl border", dark ? "bg-rose-500/15 border-rose-500/30 text-rose-200" : "bg-rose-50 border-rose-200 text-rose-700")}>{delErr}</div>}
      {upcoming.length === 0 && !error && (
        <div className={cn(card, "text-sm font-bold text-center py-8", dark ? "text-slate-400" : "text-slate-500")}>
          {th ? 'ยังไม่มีรายการที่กำลังจะมาถึง' : 'No upcoming items'}{admin ? (th ? ' — กด "+ เพิ่มรายการ" เพื่อเริ่มเพิ่ม' : ' — press "+ Add item" to start') : ''}
        </div>
      )}
      {months.map((mk) => (
        <div key={mk} className="flex flex-col gap-2">
          <div className={cn("text-[11px] font-black uppercase tracking-[0.18em]", dark ? "text-slate-500" : "text-purple-400")}>{fmtEventMonth(mk, lang)}</div>
          {upcoming.filter((e) => e.date.slice(0, 7) === mk).map((e) => renderItem(e, false))}
        </div>
      ))}
      {past.length > 0 && (
        <div className="flex flex-col gap-2">
          <button type="button" onClick={() => setShowPast(!showPast)} className={cn("self-start text-xs font-bold", dark ? "text-slate-400" : "text-slate-500")}>
            {showPast ? (th ? 'ซ่อนรายการที่ผ่านมาแล้ว' : 'Hide past items') : (th ? 'ดูรายการที่ผ่านมาแล้ว (' + past.length + ')' : 'Show past items (' + past.length + ')')}
          </button>
          {showPast && past.map((e) => renderItem(e, true))}
        </div>
      )}
      {editing && <SchoolEventForm initial={editing === 'new' ? null : editing} theme={theme} lang={lang} user={user} accessToken={accessToken} onClose={() => setEditing(null)} />}
    </div>
  );
}

function TodayPanel({ info, dateStr, events, theme, lang, onEval, onAttend, onOpenCalendar, showCalendar, user, scheduleData }: { user: any; scheduleData: any; showCalendar: boolean; info: any; dateStr: string | null; events: SchoolEvent[]; theme: string; lang: string; onEval: () => void; onAttend: () => void; onOpenCalendar: () => void }) {
  const th = lang === 'th';
  const dark = theme === 'dark';
  const today = ymdLocal();
  const missing: any[] = Array.isArray(info?.missing) ? info.missing : [];
  const recs = useMemo(() => parseScheduleRecs(scheduleData), [scheduleData]);
  const nameOptions = useMemo(() => {
    const fo: string[] = [];
    const tt: string[] = [];
    Array.from(new Set<string>(recs.map((r) => r.name))).forEach((n: string) => { (/[฀-๿]/.test(n) ? tt : fo).push(n); });
    fo.sort();
    tt.sort((a, b) => a.localeCompare(b, 'th'));
    return { fo, tt };
  }, [recs]);
  const storeKey = 'workloop_my_teacher_' + String(user?.email || '').toLowerCase();
  const [picked, setPicked] = useState<string>(() => { try { return localStorage.getItem(storeKey) || ''; } catch { return ''; } });
  const [mode, setMode] = useState<string>('mine');
  const tok = (s: string) => String(s || '').toLowerCase().replace(/\b(mr|mrs|ms|miss|dr)\b\.?/g, ' ').split(/[^a-z0-9]+/).filter((x) => x.length >= 3);
  const thaiShortName = (n: string) => 'ครู' + n.replace(/^(นางสาว|น\.ส\.|นาย|นาง|ครู|ดร\.?|อาจารย์)\s*/, '').trim().split(/\s+/)[0];
  const guessed = useMemo(() => {
    const ems = tok(String(user?.email || '').split('@')[0]).concat(tok(String(user?.displayName || '')));
    if (ems.length) {
      const c = nameOptions.fo.filter((n) => tok(n).some((x) => ems.includes(x)));
      if (c.length === 1) return c[0];
    }
    const dn = String(user?.displayName || '').trim();
    if (/[฀-๿]/.test(dn)) {
      const sn = thaiShortName(dn);
      const c = nameOptions.tt.filter((n) => thaiShortName(n) === sn);
      if (c.length === 1) return c[0];
    }
    return '';
  }, [user, nameOptions]);
  const validPicked = !!picked && (nameOptions.fo.includes(picked) || nameOptions.tt.includes(picked));
  const me = validPicked ? picked : guessed;
  const isGuess = !validPicked && !!guessed;
  const onPick = (v: string) => {
    setPicked(v);
    try { if (v) localStorage.setItem(storeKey, v); else localStorage.removeItem(storeKey); } catch { /* storage unavailable */ }
  };
  const meThai = /[฀-๿]/.test(me);
  const myShort = me && meThai ? thaiShortName(me) : '';
  const nrm = (s: string) => String(s || '').toLowerCase().replace(/\b(mr|mrs|ms|miss|dr)\b\.?/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
  const allItems: any[] = Array.isArray(info?.all) ? info.all : [];
  const mine: any[] = !me ? [] : (allItems.map((x: any) => {
    if (!meThai) return nrm(String(x.name)) === nrm(me) ? x : null;
    const sl = (x.slots || []).filter((s: any) => String(s.co || '').split(',').map((z: string) => z.trim()).includes(myShort));
    return sl.length ? { ...x, slots: sl } : null;
  }).filter(Boolean) as any[]);
  const mineDone = mine.filter((x: any) => x.done).length;
  const showMine = !!me && mode === 'mine';

  const total = typeof info?.total === 'number' ? info.total : undefined;
  const upcoming = events.filter((e) => (e.endDate || e.date) >= today && daysFromTo(today, e.date) <= 14).slice(0, 6);
  const card = cn("rounded-2xl border p-4 text-left", dark ? "bg-slate-900 border-slate-800" : "bg-white border-sky-100/80 shadow-sm");
  const head = cn("text-[11px] font-black uppercase tracking-[0.18em] mb-2", dark ? "text-sky-300/80" : "text-sky-700");
  const btn = cn("flex-1 px-3 py-3 rounded-xl border text-sm font-black flex items-center justify-center gap-2 transition-colors", dark ? "bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700" : "bg-white border-sky-200 text-sky-800 hover:bg-sky-50");
  return (
    <div className="flex flex-col gap-4 text-left">
      <div className={cn("rounded-2xl sm:rounded-[2rem] border p-4 sm:p-5 flex items-center justify-between gap-3", dark ? "bg-slate-900 border-slate-800" : "bg-white border-sky-100/80 shadow-sm")}>
        <h2 className={cn("text-lg sm:text-2xl font-black tracking-tight flex items-center gap-3", dark ? "text-slate-100" : "text-purple-900")}>
          <span className={cn("w-10 h-10 rounded-2xl flex items-center justify-center shrink-0", dark ? "bg-sky-500/15 text-sky-300" : "bg-sky-50 text-sky-600")}><CheckCircle2 className="w-5 h-5" /></span>
          <span>{th ? 'งานวันนี้' : 'Today'}{dateStr ? <span className={cn("block text-xs font-semibold mt-0.5", dark ? "text-slate-400" : "text-slate-500")}>{fmtEventDate(dateStr, lang)}</span> : null}</span>
        </h2>
      </div>

      {(nameOptions.fo.length > 0 || nameOptions.tt.length > 0) && (
        <div className={card}>
          <div className="flex flex-wrap items-center gap-2">
            <span className={cn("text-[11px] font-black uppercase tracking-[0.18em]", dark ? "text-sky-300" : "text-sky-700")}>{th ? 'ฉันคือ' : 'I am'}</span>
            <select value={me} onChange={(e) => onPick(e.target.value)}
              className={cn("flex-1 min-w-[160px] px-3 py-2 rounded-xl border text-sm font-bold outline-none", dark ? "bg-slate-950 border-slate-700 text-slate-100" : "bg-white border-sky-200 text-purple-950")}>
              <option value="">{th ? '— เลือกชื่อของคุณ —' : '— choose your name —'}</option>
              {nameOptions.fo.length > 0 && <optgroup label={th ? 'ครูต่างชาติ' : 'Foreign teachers'}>{nameOptions.fo.map((n) => <option key={n} value={n}>{n}</option>)}</optgroup>}
              {nameOptions.tt.length > 0 && <optgroup label={th ? 'ครูไทย' : 'Thai teachers'}>{nameOptions.tt.map((n) => <option key={n} value={n}>{n}</option>)}</optgroup>}
            </select>
          </div>
          {me && (
            <div className="flex gap-1.5 mt-2">
              <button type="button" onClick={() => setMode('mine')} className={cn("px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer", mode === 'mine' ? "bg-sky-600 border-sky-600 text-white" : (dark ? "border-slate-700 text-slate-300 hover:bg-slate-800" : "border-sky-200 text-sky-700 hover:bg-sky-50"))}>{th ? 'ของฉัน' : 'Mine'}</button>
              <button type="button" onClick={() => setMode('all')} className={cn("px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer", mode === 'all' ? "bg-sky-600 border-sky-600 text-white" : (dark ? "border-slate-700 text-slate-300 hover:bg-slate-800" : "border-sky-200 text-sky-700 hover:bg-sky-50"))}>{th ? 'ทั้งกลุ่มสาระ' : 'Whole department'}</button>
            </div>
          )}
        </div>
      )}

      {showMine && (
        <div className={card}>
          <div className={head}>{meThai ? (th ? 'งานประเมินของคุณวันนี้' : 'Your evaluations today') : (th ? 'คาบสอนของคุณวันนี้' : 'Your classes today')}</div>
          {!info ? (
            <div className={cn("text-sm font-bold", dark ? "text-slate-400" : "text-slate-500")}>{th ? 'ยังไม่มีข้อมูลตารางสอนของวันนี้' : 'No schedule data for this day yet'}</div>
          ) : mine.length === 0 ? (
            <div className={cn("text-sm font-bold", dark ? "text-slate-400" : "text-slate-500")}>{meThai ? (th ? 'วันนี้คุณไม่มีคาบที่ต้องประเมิน' : 'You have nothing to evaluate today') : (th ? 'วันนี้คุณไม่มีคาบสอน' : 'You have no classes today')}</div>
          ) : (
            <div className="flex flex-col">
              <div className={cn("text-sm font-black mb-2", mineDone === mine.length ? (dark ? "text-emerald-300" : "text-emerald-600") : (dark ? "text-rose-300" : "text-rose-600"))}>
                {meThai
                  ? (th ? 'ต้องประเมิน ' + mine.length + ' คน · ประเมินแล้ว ' + mineDone : mine.length + ' to evaluate · ' + mineDone + ' done')
                  : (mineDone === mine.length ? (th ? 'วันนี้ถูกประเมินแล้ว' : 'Already evaluated today') : (th ? 'วันนี้ยังไม่ถูกประเมิน' : 'Not yet evaluated today'))}
              </div>
              {mine.map((x: any, idx: number) => (
                <div key={`${String(x.name)}-${idx}`} className={cn("py-2 border-t first:border-t-0 first:pt-0", dark ? "border-slate-800" : "border-purple-100")}>
                  <div className="flex items-center gap-2">
                    <span className={cn("font-black text-sm", dark ? "text-slate-100" : "text-purple-950")}>{String(x.name)}</span>
                    <span className={cn("px-1.5 py-0.5 rounded-md text-[10px] font-black", x.done ? "bg-emerald-500 text-white" : "bg-rose-500 text-white")}>{x.done ? (th ? 'ประเมินแล้ว' : 'Done') : (th ? 'ยังไม่ได้ประเมิน' : 'Pending')}</span>
                  </div>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {(x.slots || []).map((s: any, i: number) => (
                      <span key={i} className={cn("px-1.5 py-0.5 rounded-md border text-[10px] font-bold", dark ? "border-slate-700 bg-slate-900 text-slate-200" : "border-purple-200 bg-white text-purple-900")}>
                        {(th ? 'คาบ ' : 'P') + s.p}{s.t ? ' · ' + s.t : ''}{s.c ? ' · ' + s.c : ''}{!meThai && s.co ? ' · ' + (th ? 'คู่กับ ' : 'with ') + s.co : ''}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {!showMine && (<div className={card}>
        <div className={head}>{th ? 'การประเมินครูต่างชาติ' : 'Foreign teacher evaluations'}</div>
        {!info ? (
          <div className={cn("text-sm font-bold", dark ? "text-slate-400" : "text-slate-500")}>{th ? 'ยังไม่มีข้อมูลตารางสอนของวันนี้' : 'No schedule data for this day yet'}</div>
        ) : missing.length === 0 ? (
          <div className={cn("text-sm font-black", dark ? "text-emerald-300" : "text-emerald-600")}>{th ? 'ประเมินครบแล้ว' : 'All evaluated'}{total !== undefined ? ' (' + total + '/' + total + ')' : ''}</div>
        ) : (
          <div className="flex flex-col">
            <div className={cn("text-sm font-black mb-2", dark ? "text-rose-300" : "text-rose-600")}>{th ? 'ยังไม่ได้ประเมิน ' + missing.length + ' คน' : missing.length + ' not yet evaluated'}{total !== undefined ? (th ? ' (จากทั้งหมด ' + total + ')' : ' (of ' + total + ')') : ''}</div>
            {missing.map((x: any, idx: number) => (
              <div key={`${String(x.name)}-${idx}`} className={cn("py-2 border-t first:border-t-0 first:pt-0", dark ? "border-slate-800" : "border-purple-100")}>
                <div className={cn("font-black text-sm", dark ? "text-slate-100" : "text-purple-950")}>{String(x.name)}</div>
                <div className="flex flex-wrap gap-1 mt-1">
                  {(x.slots || []).map((s: any, i: number) => (
                    <span key={i} className={cn("px-1.5 py-0.5 rounded-md border text-[10px] font-bold", dark ? "border-slate-700 bg-slate-900 text-slate-200" : "border-purple-200 bg-white text-purple-900")}>
                      {(th ? 'คาบ ' : 'P') + s.p}{s.t ? ' · ' + s.t : ''}{s.c ? ' · ' + s.c : ''}{s.co ? ' · ' + (th ? 'คู่กับ ' : 'with ') + s.co : ''}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>)}

      <div className="flex gap-2">
        <button type="button" onClick={onEval} className={btn}><NotebookPen className="w-4 h-4 text-rose-500" />{th ? 'ฟอร์มประเมิน' : 'Eval Form'}</button>
        <button type="button" onClick={onAttend} className={btn}><UserCheck className="w-4 h-4 text-emerald-500" />{th ? 'เช็คชื่อ' : 'Attendance'}</button>
      </div>

      {showCalendar && (<div className={card}>
        <div className="flex items-center justify-between">
          <div className={head}>{th ? 'กำหนดการใน 14 วันข้างหน้า' : 'Next 14 days'}</div>
          <button type="button" onClick={onOpenCalendar} className={cn("text-xs font-bold -mt-2", dark ? "text-purple-300" : "text-purple-600")}>{th ? 'ดูทั้งหมด' : 'View all'}</button>
        </div>
        {upcoming.length === 0 ? (
          <div className={cn("text-sm font-bold", dark ? "text-slate-400" : "text-slate-500")}>{th ? 'ไม่มีกำหนดการใน 14 วันนี้' : 'Nothing scheduled in the next 14 days'}</div>
        ) : (
          <div className="flex flex-col">
            {upcoming.map((e) => {
              const when = eventWhen(e, today, th);
              const cat = EVENT_CATS[e.category] || EVENT_CATS.other;
              return (
                <div key={e.id} className={cn("py-2 border-t first:border-t-0 first:pt-0", dark ? "border-slate-800" : "border-purple-100")}>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={cn("font-black text-sm", dark ? "text-slate-100" : "text-purple-950")}>{e.title}</span>
                    <span className={cn("px-1.5 py-0.5 rounded-md border text-[10px] font-bold", dark ? cat.dark : cat.light)}>{th ? cat.th : cat.en}</span>
                    <span className={cn("px-1.5 py-0.5 rounded-md text-[10px] font-black", when.urgent ? "bg-rose-500 text-white" : (dark ? "bg-slate-800 text-slate-300" : "bg-purple-100 text-purple-700"))}>{when.label}</span>
                  </div>
                  <div className={cn("text-[11px] font-bold mt-0.5", dark ? "text-slate-400" : "text-slate-500")}>{fmtEventRange(e, lang)}</div>
                  <EventLinkChips links={e.links} dark={dark} />
                </div>
              );
            })}
          </div>
        )}
      </div>)}
    </div>
  );
}

type AdminLink = { label: string; url: string };
function cleanAdminLinks(links: AdminLink[]): { ok: boolean; list: AdminLink[] } {
  const list = links.filter((l) => l.url.trim()).map((l) => ({ label: (l.label.trim() || l.url.trim()).slice(0, 60), url: l.url.trim() }));
  return { ok: list.every((l) => /^https:\/\/\S+$/i.test(l.url)), list: list.slice(0, 5) };
}
function readAdminLinks(x: any): AdminLink[] | undefined {
  return Array.isArray(x)
    ? x.filter((l: any) => l && typeof l.label === 'string' && typeof l.url === 'string' && /^https:\/\/\S+$/i.test(l.url)).slice(0, 5).map((l: any) => ({ label: l.label.slice(0, 60), url: l.url }))
    : undefined;
}

function AdminModal({ title, onClose, dark, children }: { title: string; onClose: () => void; dark: boolean; children: any }) {
  return (
    <div className="fixed inset-0 z-[9998] bg-black/40 flex items-center justify-center p-3" onClick={onClose}>
      <div data-popup="true" onClick={(e) => e.stopPropagation()}
        className={cn("w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border shadow-xl p-4 text-left", dark ? "bg-slate-900 border-slate-700 text-slate-100" : "bg-white border-purple-200 text-purple-950")}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-black">{title}</h3>
          <button type="button" onClick={onClose} className="p-1 rounded-lg opacity-70 hover:opacity-100"><X className="w-4 h-4" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function AdminLinksEditor({ links, setLinks, th, dark, inputCls, labelCls }: { links: AdminLink[]; setLinks: (l: AdminLink[]) => void; th: boolean; dark: boolean; inputCls: string; labelCls: string }) {
  return (
    <div>
      <label className={labelCls}>{th ? 'ลิงก์ที่เกี่ยวข้อง (สูงสุด 5)' : 'Related links (max 5)'}</label>
      <div className="flex flex-col gap-2">
        {links.map((l, i) => (
          <div key={i} className="flex flex-col gap-1 sm:flex-row sm:items-center">
            <input className={cn(inputCls, "sm:w-2/5")} value={l.label} maxLength={60} placeholder={th ? 'ชื่อลิงก์' : 'Label'}
              onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            <input className={inputCls} value={l.url} placeholder="https://..."
              onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
            <button type="button" onClick={() => setLinks(links.length > 1 ? links.filter((_, j) => j !== i) : [{ label: '', url: '' }])}
              className={cn("px-2 py-1 rounded-lg text-xs font-bold shrink-0", dark ? "text-slate-400 hover:text-rose-300" : "text-slate-400 hover:text-rose-500")}>{th ? 'ลบ' : 'Remove'}</button>
          </div>
        ))}
        {links.length < 5 && (
          <button type="button" onClick={() => setLinks([...links, { label: '', url: '' }])}
            className={cn("self-start px-2.5 py-1 rounded-lg border text-xs font-bold", dark ? "border-slate-700 text-purple-300 hover:bg-slate-800" : "border-purple-200 text-purple-600 hover:bg-purple-50")}>
            + {th ? 'เพิ่มลิงก์' : 'Add link'}
          </button>
        )}
      </div>
    </div>
  );
}

function adminFieldCls(dark: boolean) {
  return {
    inputCls: cn("w-full px-3 py-2 rounded-xl border text-sm font-medium outline-none", dark ? "bg-slate-950 border-slate-700 text-slate-100 focus:border-purple-400" : "bg-white border-purple-200 text-purple-950 focus:border-purple-500"),
    labelCls: cn("block text-[11px] font-black uppercase tracking-wider mb-1", dark ? "text-slate-400" : "text-purple-500"),
    card: cn("rounded-2xl p-3 sm:p-4 text-left", dark ? "border bg-slate-900/60 border-white/5" : "border-[2.5px] border-white bg-white/70 shadow-sm"),
    errCls: cn("text-xs font-bold px-3 py-2 rounded-xl border", dark ? "bg-rose-500/15 border-rose-500/30 text-rose-200" : "bg-rose-50 border-rose-200 text-rose-700"),
    primary: "px-4 py-2 rounded-xl text-sm font-black text-white bg-purple-600 hover:bg-purple-700 disabled:opacity-60",
    ghost: cn("px-3 py-2 rounded-xl text-sm font-bold", dark ? "text-slate-300 hover:bg-slate-800" : "text-slate-600 hover:bg-purple-50"),
    outline: cn("px-3 py-2 rounded-xl border text-xs sm:text-sm font-black", dark ? "border-slate-700 text-slate-100 hover:bg-slate-800" : "border-purple-200 text-purple-800 hover:bg-purple-50"),
  };
}

type ScheduleRec = { name: string; day: string; type: string; period: string; time: string; cls: string; room: string };
function parseScheduleRecs(scheduleData: any): ScheduleRec[] {
  const sv: any[][] | undefined = scheduleData?.values;
  if (!sv || sv.length < 2) return [];
  const sh = (sv[0] || []).map((h: any) => String(h || '').trim());
  const nameI = sh.findIndex((h: string) => /ชื่อ-?สกุล|ชื่อครู|teacher|name/i.test(h));
  const dayI = sh.findIndex((h: string) => /^(วัน|day)/i.test(h));
  const typeI = sh.findIndex((h: string) => /ประเภท|type/i.test(h));
  const periodI = sh.findIndex((h: string) => /คาบ|period/i.test(h));
  const timeI = sh.findIndex((h: string) => /เวลา|time/i.test(h));
  const classI = sh.findIndex((h: string) => /^(ชั้น|class)/i.test(h));
  const roomI = sh.findIndex((h: string) => /^(ห้อง|room)/i.test(h));
  if (nameI === -1 || dayI === -1) return [];
  const out: ScheduleRec[] = [];
  for (const r of sv.slice(1)) {
    const name = String(r?.[nameI] ?? '').trim();
    if (!name) continue;
    out.push({
      name,
      day: String(r?.[dayI] ?? '').replace(/^วัน/, '').trim(),
      type: typeI === -1 ? '' : String(r?.[typeI] ?? '').trim(),
      period: periodI === -1 ? '' : String(r?.[periodI] ?? '').trim(),
      time: timeI === -1 ? '' : String(r?.[timeI] ?? '').trim(),
      cls: classI === -1 ? '' : String(r?.[classI] ?? '').trim(),
      room: roomI === -1 ? '' : String(r?.[roomI] ?? '').trim(),
    });
  }
  return out;
}

function AdminDocAssistant({ theme, lang }: { theme: string; lang: string }) {
  const th = lang === 'th';
  const dark = theme === 'dark';
  const { inputCls, labelCls, card, errCls, primary, outline } = adminFieldCls(dark);
  const kinds: { k: string; th: string; en: string }[] = [
    { k: 'lesson', th: 'แผนการสอน', en: 'Lesson plan' },
    { k: 'worksheet', th: 'ใบงาน', en: 'Worksheet' },
    { k: 'test', th: 'แบบทดสอบ', en: 'Test' },
    { k: 'rubric', th: 'เกณฑ์ให้คะแนน', en: 'Rubric' },
  ];
  const [kind, setKind] = useState<string>('lesson');
  const [level, setLevel] = useState<string>('ม.4');
  const [topic, setTopic] = useState<string>('');
  const [minutes, setMinutes] = useState<string>('50');
  const [notes, setNotes] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [result, setResult] = useState<string>('');
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const generate = async () => {
    setErr(null);
    setCopied(false);
    if (!topic.trim()) { setErr(th ? 'กรุณากรอกหัวข้อ' : 'Please enter a topic'); return; }
    setLoading(true);
    try {
      const authHeaders = await getAuthHeaders();
      const mins = parseInt(minutes, 10);
      const response = await fetch('/api/doc-assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ kind, level, topic: topic.trim(), minutes: Number.isFinite(mins) ? mins : undefined, notes: notes.trim() || undefined, lang }),
      });
      if (response.status === 401) { setErr(th ? 'เซสชันหมดอายุ กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่' : 'Session expired. Please sign in again.'); return; }
      if (response.status === 429) { setErr(th ? 'ใช้งานถี่เกินไป กรุณารอสักครู่แล้วลองใหม่' : 'Too many requests. Please wait a moment.'); return; }
      if (!response.ok) { setErr((th ? 'สร้างเอกสารไม่สำเร็จ (HTTP ' : 'Could not generate (HTTP ') + response.status + ')'); return; }
      const data: any = await response.json();
      setResult(String(data?.text || ''));
      if (!data?.text) setErr(th ? 'AI ไม่ได้ส่งเนื้อหากลับมา ลองใหม่อีกครั้ง' : 'The AI returned nothing. Try again.');
    } catch {
      setErr(th ? 'เชื่อมต่อไม่ได้ กรุณาลองใหม่' : 'Connection failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(result); setCopied(true); } catch { setErr(th ? 'คัดลอกไม่สำเร็จ' : 'Copy failed'); }
  };
  const exportTxt = () => {
    requestExport({
      filename: kind + '-' + ymdLocal() + '.txt',
      blob: new Blob([result], { type: 'text/plain;charset=utf-8' }),
      title: th ? 'ส่งออกเอกสารที่ AI สร้าง' : 'Export AI-generated document',
      previewText: result.slice(0, 4000),
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className={card}>
        <div className="flex flex-col gap-3">
          <div>
            <label className={labelCls}>{th ? 'ประเภทเอกสาร' : 'Document type'}</label>
            <div className="flex flex-wrap gap-1.5">
              {kinds.map((x) => (
                <button key={x.k} type="button" onClick={() => setKind(x.k)}
                  className={cn("px-3 py-1.5 rounded-lg border text-xs font-bold", kind === x.k ? "bg-purple-600 border-purple-600 text-white" : (dark ? "border-slate-700 text-slate-300" : "border-purple-200 text-purple-700"))}>
                  {th ? x.th : x.en}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelCls}>{th ? 'ระดับชั้น' : 'Level'}</label>
              <input className={inputCls} value={level} maxLength={60} onChange={(e) => setLevel(e.target.value)} />
            </div>
            <div>
              <label className={labelCls}>{th ? 'เวลา (นาที)' : 'Minutes'}</label>
              <input className={inputCls} inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/[^0-9]/g, '').slice(0, 3))} />
            </div>
          </div>
          <div>
            <label className={labelCls}>{th ? 'หัวข้อ / เนื้อหา' : 'Topic'}</label>
            <input className={inputCls} value={topic} maxLength={200} onChange={(e) => setTopic(e.target.value)} placeholder={th ? 'เช่น Present perfect tense' : 'e.g. Present perfect tense'} />
          </div>
          <div>
            <label className={labelCls}>{th ? 'ความต้องการเพิ่มเติม' : 'Extra requests'}</label>
            <textarea className={cn(inputCls, "min-h-[70px]")} value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} placeholder={th ? 'เช่น เน้นกิจกรรมคู่ มีเกม 5 นาที (อย่าใส่ชื่อ/ข้อมูลส่วนตัวของนักเรียน)' : 'e.g. pair work, a 5-minute game (do not include student names or personal data)'} />
          </div>
          {err && <div className={errCls}>{err}</div>}
          <div>
            <button type="button" disabled={loading} onClick={generate} className={primary}>{loading ? (th ? 'กำลังสร้าง…' : 'Generating…') : (th ? 'สร้างเอกสาร' : 'Generate')}</button>
          </div>
        </div>
      </div>
      {result && (
        <div className={card}>
          <div className="flex flex-wrap gap-2 mb-3">
            <button type="button" onClick={copy} className={outline}>{copied ? (th ? 'คัดลอกแล้ว' : 'Copied') : (th ? 'คัดลอก' : 'Copy')}</button>
            <button type="button" onClick={exportTxt} className={outline}>{th ? 'ส่งออกเป็นไฟล์ .txt' : 'Export .txt'}</button>
          </div>
          <div className={cn("text-sm break-words [&_h1]:text-lg [&_h1]:font-black [&_h1]:mt-3 [&_h2]:text-base [&_h2]:font-black [&_h2]:mt-3 [&_h3]:font-bold [&_h3]:mt-2 [&_p]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_table]:w-full [&_table]:my-2 [&_th]:border [&_td]:border [&_th]:px-2 [&_td]:px-2 [&_th]:py-1 [&_td]:py-1 [&_th]:text-left overflow-x-auto", dark ? "text-slate-200 [&_th]:border-slate-700 [&_td]:border-slate-700" : "text-slate-700 [&_th]:border-purple-200 [&_td]:border-purple-200")}>
            <Markdown>{result}</Markdown>
          </div>
          <div className={cn("text-[11px] font-bold mt-3", dark ? "text-slate-500" : "text-slate-400")}>{th ? 'เอกสารจาก AI ควรตรวจทานก่อนนำไปใช้เสมอ' : 'Always review AI-generated material before use.'}</div>
        </div>
      )}
    </div>
  );
}

type LibItem = { id: string; title: string; category: string; level: string; tags: string; note?: string; links?: AdminLink[] };
const LIB_CATS: { k: string; th: string; en: string }[] = [
  { k: 'lesson', th: 'แผนการสอน', en: 'Lesson plan' },
  { k: 'worksheet', th: 'ใบงาน', en: 'Worksheet' },
  { k: 'exam', th: 'ข้อสอบ', en: 'Exam' },
  { k: 'media', th: 'สื่อการสอน', en: 'Teaching media' },
  { k: 'other', th: 'อื่น ๆ', en: 'Other' },
  { k: 'form', th: 'แบบฟอร์มโรงเรียน', en: 'School form' },
];
const LIB_LEVELS = ['ทุกระดับ', 'ม.1', 'ม.2', 'ม.3', 'ม.4', 'ม.5', 'ม.6'];

function AdminDocLibrary({ theme, lang, user, fixedCat, accessToken }: { theme: string; lang: string; user: any; fixedCat?: string; accessToken?: string | null }) {
  const th = lang === 'th';
  const dark = theme === 'dark';
  const { inputCls, labelCls, card, errCls, primary, ghost } = adminFieldCls(dark);
  const [items, setItems] = useState<LibItem[]>([]);
  const [loadErr, setLoadErr] = useState<boolean>(false);
  const [q, setQ] = useState<string>('');
  const [fCat, setFCat] = useState<string>('all');
  const [fLevel, setFLevel] = useState<string>('all');
  const [editing, setEditing] = useState<LibItem | 'new' | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [delErr, setDelErr] = useState<string | null>(null);

  useEffect(() => {
    try {
      const unsub = onSnapshot(query(collection(db, 'doc_library'), limit(300)), (snap) => {
        const list: LibItem[] = [];
        snap.forEach((d) => {
          const x: any = d.data();
          if (typeof x.title !== 'string') return;
          list.push({
            id: d.id,
            title: x.title,
            category: LIB_CATS.some((c) => c.k === x.category) ? x.category : 'other',
            level: typeof x.level === 'string' ? x.level : 'ทุกระดับ',
            tags: typeof x.tags === 'string' ? x.tags : '',
            note: typeof x.note === 'string' ? x.note : undefined,
            links: readAdminLinks(x.links),
          });
        });
        list.sort((a, b) => a.title.localeCompare(b.title, 'th'));
        setItems(list);
        setLoadErr(false);
      }, () => setLoadErr(true));
      return () => unsub();
    } catch { setLoadErr(true); }
  }, []);

  const shown = items.filter((x) => {
    if (fixedCat ? x.category !== fixedCat : x.category === 'form') return false;
    if (!fixedCat && fCat !== 'all' && x.category !== fCat) return false;
    if (fLevel !== 'all' && x.level !== fLevel) return false;
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return (x.title + ' ' + x.tags + ' ' + (x.note || '')).toLowerCase().includes(s);
  });

  const remove = async (id: string) => {
    setDelErr(null);
    try { await deleteDoc(doc(db, 'doc_library', id)); setConfirmId(null); }
    catch { setDelErr(th ? 'ลบไม่สำเร็จ (ตรวจสอบสิทธิ์ Firestore)' : 'Delete failed (check Firestore rules)'); }
  };

  const chip = (active: boolean) => cn("px-2.5 py-1 rounded-lg border text-xs font-bold", active ? "bg-purple-600 border-purple-600 text-white" : (dark ? "border-slate-700 text-slate-300" : "border-purple-200 text-purple-700"));

  const libHistoryRecords = useMemo<HistoryRecord[]>(
    () =>
      items.map((x) => {
        const cat = LIB_CATS.find((c) => c.k === x.category) || LIB_CATS[4];
        const firstUrl = x.links?.[0]?.url || '';
        return {
          id: x.id,
          date: ymdLocal(),
          status: x.category,
          statusLabel: th ? cat.th : cat.en,
          title: x.title,
          detail: [x.tags, x.note].filter(Boolean).join(' · '),
          columns: [
            { label: th ? 'ระดับชั้น' : 'Level', value: x.level || '—' },
            { label: th ? 'ลิงก์' : 'Link', value: firstUrl || '—' },
          ],
          backupRowWithoutTimestamp: [
            th ? cat.th : cat.en,
            x.title || '',
            (x.links || []).map((l) => l.url).join(' | '),
            [x.level, x.tags, x.note].filter(Boolean).join(' · '),
          ],
        };
      }),
    [items, th]
  );

  return (
    <div className="flex flex-col gap-3">
      <SectionBackupHistoryBar
        sectionKey="doc_library"
        records={libHistoryRecords}
        accessToken={accessToken}
        user={user}
        lang={lang === 'en' ? 'en' : 'th'}
        theme={dark ? 'dark' : 'light'}
        compact
      />
      <div className="flex items-center gap-2">
        <input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder={th ? 'ค้นหาชื่อ / หัวข้อ / แท็ก' : 'Search title / tags'} />
        <button type="button" onClick={() => setEditing('new')} className={cn(primary, "shrink-0")}>+ {th ? 'เพิ่ม' : 'Add'}</button>
      </div>
      <div className={cn("flex flex-wrap gap-1.5", fixedCat && "hidden")}>
        <button type="button" className={chip(fCat === 'all')} onClick={() => setFCat('all')}>{th ? 'ทุกประเภท' : 'All types'}</button>
        {LIB_CATS.filter((c) => c.k !== 'form').map((c) => <button key={c.k} type="button" className={chip(fCat === c.k)} onClick={() => setFCat(c.k)}>{th ? c.th : c.en}</button>)}
      </div>
      <div className={cn("flex flex-wrap gap-1.5", fixedCat && "hidden")}>
        <button type="button" className={chip(fLevel === 'all')} onClick={() => setFLevel('all')}>{th ? 'ทุกชั้น' : 'All levels'}</button>
        {LIB_LEVELS.map((l) => <button key={l} type="button" className={chip(fLevel === l)} onClick={() => setFLevel(l)}>{l}</button>)}
      </div>
      {loadErr && <div className={errCls}>{th ? 'ยังโหลดคลังเอกสารไม่ได้' : 'Could not load the library yet'}</div>}
      {delErr && <div className={errCls}>{delErr}</div>}
      {shown.length === 0 && !loadErr && <div className={cn(card, "text-sm font-bold text-center py-8", dark ? "text-slate-400" : "text-slate-500")}>{fixedCat ? (th ? 'ยังไม่มีแบบฟอร์ม กด "+ เพิ่ม" เพื่อวางลิงก์แบบฟอร์มของโรงเรียน' : 'No forms yet. Press "+ Add" to add the school forms.') : items.length === 0 ? (th ? 'ยังไม่มีเอกสารในคลัง กด "+ เพิ่ม" เพื่อเริ่ม' : 'The library is empty. Press "+ Add" to start.') : (th ? 'ไม่พบรายการที่ตรงกับตัวกรอง' : 'Nothing matches the filters')}</div>}
      {shown.map((x) => {
        const cat = LIB_CATS.find((c) => c.k === x.category) || LIB_CATS[4];
        return (
          <div key={x.id} className={card}>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={cn("font-black text-sm break-words", dark ? "text-slate-100" : "text-purple-950")}>{x.title}</span>
              <span className={cn("px-1.5 py-0.5 rounded-md border text-[10px] font-bold", dark ? "border-slate-700 text-slate-300" : "border-purple-200 text-purple-700")}>{th ? cat.th : cat.en}</span>
              <span className={cn("px-1.5 py-0.5 rounded-md text-[10px] font-black", dark ? "bg-slate-800 text-slate-300" : "bg-purple-100 text-purple-700")}>{x.level}</span>
            </div>
            {x.tags && <div className={cn("text-[11px] font-bold mt-0.5", dark ? "text-slate-400" : "text-slate-500")}>{x.tags}</div>}
            {x.note && <div className={cn("text-xs mt-1.5 whitespace-pre-line break-words", dark ? "text-slate-300" : "text-slate-600")}>{x.note}</div>}
            <EventLinkChips links={x.links} dark={dark} />
            <div className="flex items-center gap-2 mt-2">
              <button type="button" onClick={() => setEditing(x)} className={cn("text-xs font-bold", dark ? "text-purple-300" : "text-purple-600")}>{th ? 'แก้ไข' : 'Edit'}</button>
              {confirmId === x.id ? (
                <>
                  <button type="button" onClick={() => remove(x.id)} className="text-xs font-black text-rose-500">{th ? 'ยืนยันลบ' : 'Confirm delete'}</button>
                  <button type="button" onClick={() => setConfirmId(null)} className={cn("text-xs font-bold", dark ? "text-slate-400" : "text-slate-500")}>{th ? 'ยกเลิก' : 'Cancel'}</button>
                </>
              ) : (
                <button type="button" onClick={() => { setDelErr(null); setConfirmId(x.id); }} className={cn("text-xs font-bold", dark ? "text-slate-400 hover:text-rose-300" : "text-slate-400 hover:text-rose-500")}>{th ? 'ลบ' : 'Delete'}</button>
              )}
            </div>
          </div>
        );
      })}
      {editing && <AdminLibraryForm initial={editing === 'new' ? null : editing} dark={dark} th={th} user={user} accessToken={accessToken} onClose={() => setEditing(null)} ghost={ghost} fixedCat={fixedCat} />}
    </div>
  );
}

function AdminLibraryForm({ initial, dark, th, user, accessToken, onClose, ghost, fixedCat }: { initial: LibItem | null; dark: boolean; th: boolean; user: any; accessToken?: string | null; onClose: () => void; ghost: string; fixedCat?: string }) {
  const { inputCls, labelCls, errCls, primary } = adminFieldCls(dark);
  const [title, setTitle] = useState<string>(initial?.title || '');
  const [category, setCategory] = useState<string>(initial?.category || fixedCat || 'lesson');
  const [level, setLevel] = useState<string>(initial?.level || 'ทุกระดับ');
  const [tags, setTags] = useState<string>(initial?.tags || '');
  const [note, setNote] = useState<string>(initial?.note || '');
  const [links, setLinks] = useState<AdminLink[]>(initial?.links && initial.links.length ? initial.links.map((l) => ({ ...l })) : [{ label: '', url: '' }]);
  const [busy, setBusy] = useState<boolean>(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    setErr(null);
    if (!title.trim()) { setErr(th ? 'กรุณากรอกชื่อเอกสาร' : 'Please enter a title'); return; }
    const cl = cleanAdminLinks(links);
    if (!cl.ok) { setErr(th ? 'ลิงก์ต้องขึ้นต้นด้วย https:// และไม่มีช่องว่าง' : 'Links must start with https:// and contain no spaces'); return; }
    const payload: any = { title: title.trim().slice(0, 150), category, level, tags: tags.trim().slice(0, 200), updatedBy: user?.uid || '', updatedAt: serverTimestamp() };
    if (note.trim()) payload.note = note.trim().slice(0, 1000);
    if (cl.list.length) payload.links = cl.list;
    setBusy(true);
    try {
      if (initial) await setDoc(doc(db, 'doc_library', initial.id), payload);
      else await addDoc(collection(db, 'doc_library'), payload);
      if (accessToken) {
        const catObj = LIB_CATS.find((c) => c.k === category);
        void appendBackupRows(accessToken, 'doc_library', [
          [
            formatBackupTimestamp(),
            catObj ? (th ? catObj.th : catObj.en) : category,
            payload.title,
            cl.list.map((l) => l.url).join(' | '),
            [level, payload.tags, payload.note].filter(Boolean).join(' · '),
          ],
        ]);
      }
      onClose();
    } catch {
      setBusy(false);
      setErr(th ? 'บันทึกไม่สำเร็จ (อาจยังไม่ได้ตั้งสิทธิ์ Firestore)' : 'Save failed (Firestore rules may not be set yet)');
    }
  };
  return (
    <AdminModal title={initial ? (th ? 'แก้ไขเอกสาร' : 'Edit document') : (th ? 'เพิ่มเอกสาร' : 'Add document')} onClose={onClose} dark={dark}>
      <div className="flex flex-col gap-3">
        <div><label className={labelCls}>{fixedCat ? (th ? 'ชื่อแบบฟอร์ม' : 'Form name') : (th ? 'ชื่อเอกสาร' : 'Title')}</label><input className={inputCls} value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className={fixedCat ? "hidden" : ""}>
          <label className={labelCls}>{th ? 'ประเภท' : 'Type'}</label>
          <div className="flex flex-wrap gap-1.5">
            {LIB_CATS.filter((c) => c.k !== 'form').map((c) => (
              <button key={c.k} type="button" onClick={() => setCategory(c.k)} className={cn("px-2.5 py-1 rounded-lg border text-xs font-bold", category === c.k ? "bg-purple-600 border-purple-600 text-white" : (dark ? "border-slate-700 text-slate-300" : "border-purple-200 text-purple-700"))}>{th ? c.th : c.en}</button>
            ))}
          </div>
        </div>
        <div className={fixedCat ? "hidden" : ""}>
          <label className={labelCls}>{th ? 'ระดับชั้น' : 'Level'}</label>
          <div className="flex flex-wrap gap-1.5">
            {LIB_LEVELS.map((l) => (
              <button key={l} type="button" onClick={() => setLevel(l)} className={cn("px-2.5 py-1 rounded-lg border text-xs font-bold", level === l ? "bg-purple-600 border-purple-600 text-white" : (dark ? "border-slate-700 text-slate-300" : "border-purple-200 text-purple-700"))}>{l}</button>
            ))}
          </div>
        </div>
        <div><label className={labelCls}>{th ? 'หัวข้อ / แท็ก (คั่นด้วยจุลภาค)' : 'Topics / tags (comma separated)'}</label><input className={inputCls} value={tags} maxLength={200} onChange={(e) => setTags(e.target.value)} placeholder="grammar, tense, reading" /></div>
        <div><label className={labelCls}>{th ? 'บันทึกช่วยจำ' : 'Notes'}</label><textarea className={cn(inputCls, "min-h-[60px]")} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} /></div>
        <AdminLinksEditor links={links} setLinks={setLinks} th={th} dark={dark} inputCls={inputCls} labelCls={labelCls} />
        {err && <div className={errCls}>{err}</div>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className={ghost}>{th ? 'ยกเลิก' : 'Cancel'}</button>
          <button type="button" disabled={busy} onClick={save} className={primary}>{busy ? (th ? 'กำลังบันทึก…' : 'Saving…') : (th ? 'บันทึก' : 'Save')}</button>
        </div>
      </div>
    </AdminModal>
  );
}

function AdminEvalSummary({ teacherData, normalizeDate, semesterLabelText, theme, lang }: { teacherData: any; normalizeDate: (s: string) => string; semesterLabelText: string; theme: string; lang: string }) {
  const th = lang === 'th';
  const dark = theme === 'dark';
  const { inputCls, labelCls, card, outline } = adminFieldCls(dark);
  const [from, setFrom] = useState<string>('');
  const [to, setTo] = useState<string>('');
  const vals: any[][] | undefined = teacherData?.values;
  const info = useMemo(() => {
    if (!vals || vals.length < 2) return null;
    const headers = (vals[0] || []).map((h: any) => String(h || '').trim());
    let nameI = headers.findIndex((h: string) => /ต่างชาติ|foreign/i.test(h));
    if (nameI === -1) nameI = headers.findIndex((h: string) => /teacher|ครู/i.test(h));
    const dateI = headers.findIndex((h: string) => /timestamp|date|วันที่/i.test(h));
    const aspectIs = [5, 6, 7, 8, 9].filter((i) => i < headers.length);
    return { headers, nameI, dateI, aspectIs };
  }, [vals]);

  const table = useMemo(() => {
    if (!vals || !info || info.nameI === -1) return null;
    const map = new Map<string, { n: number; last: string; sums: number[]; cnts: number[] }>();
    for (const r of vals.slice(1)) {
      const name = String(r?.[info.nameI] ?? '').trim();
      if (!name) continue;
      const d = info.dateI === -1 ? '' : normalizeDate(String(r?.[info.dateI] ?? ''));
      if (from && d && d < from) continue;
      if (to && d && d > to) continue;
      const cur = map.get(name) || { n: 0, last: '', sums: info.aspectIs.map(() => 0), cnts: info.aspectIs.map(() => 0) };
      cur.n += 1;
      if (d && d > cur.last) cur.last = d;
      info.aspectIs.forEach((ai, k) => {
        const v = parseFloat(String(r?.[ai] ?? '').replace(',', '.'));
        if (Number.isFinite(v)) { cur.sums[k] += v; cur.cnts[k] += 1; }
      });
      map.set(name, cur);
    }
    const head: string[] = [th ? 'ลำดับ' : 'No.', th ? 'ครูต่างชาติ' : 'Foreign teacher', th ? 'จำนวนครั้งที่ประเมิน' : 'Evaluations', th ? 'วันที่ล่าสุด' : 'Latest date'];
    info.aspectIs.forEach((ai) => head.push((th ? 'เฉลี่ย: ' : 'Avg: ') + info.headers[ai]));
    head.push(th ? 'เฉลี่ยรวม' : 'Overall avg');
    const rowsOut: any[][] = [head];
    Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0])).forEach(([name, v], idx) => {
      const avgs = v.sums.map((s, k) => (v.cnts[k] ? s / v.cnts[k] : NaN));
      const good = avgs.filter((x) => Number.isFinite(x));
      const overall = good.length ? good.reduce((a, b) => a + b, 0) / good.length : NaN;
      rowsOut.push([idx + 1, name, v.n, v.last ? fmtEventDate(v.last, lang) : '-', ...avgs.map((x) => (Number.isFinite(x) ? x.toFixed(2) : '-')), Number.isFinite(overall) ? overall.toFixed(2) : '-']);
    });
    return rowsOut;
  }, [vals, info, from, to, normalizeDate, lang, th]);

  const period = from || to ? (from ? fmtEventDate(from, lang) : '…') + ' – ' + (to ? fmtEventDate(to, lang) : '…') : '';
  const subtitle = [semesterLabelText, period].filter(Boolean).join('  ·  ');
  const title = th ? 'สรุปผลการประเมินครูต่างชาติ' : 'Foreign teacher evaluation summary';
  const doExport = async (type: 'pdf' | 'xlsx' | 'csv') => {
    if (!table || table.length < 2) return;
    try {
      const base = 'eval-summary-' + ymdLocal();
      if (type === 'pdf') {
        const blob = await rowsToPdfBlob(table, { title, subtitle });
        requestExport({ filename: base + '.pdf', blob, title, previewRows: table, note: subtitle });
      } else if (type === 'xlsx') {
        requestExport({ filename: base + '.xlsx', blob: rowsToXlsxBlob(table, 'Summary'), title, previewRows: table, note: subtitle });
      } else {
        requestExport({ filename: base + '.csv', blob: rowsToCsvBlob(table), title, previewRows: table, note: subtitle });
      }
    } catch (e: any) {
      reportExportError(String(e?.message || e));
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className={card}>
        <div className="grid grid-cols-2 gap-2">
          <div><label className={labelCls}>{th ? 'ตั้งแต่วันที่ (ไม่บังคับ)' : 'From (optional)'}</label><input type="date" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div><label className={labelCls}>{th ? 'ถึงวันที่ (ไม่บังคับ)' : 'To (optional)'}</label><input type="date" className={inputCls} value={to} min={from} onChange={(e) => setTo(e.target.value)} /></div>
        </div>
        <div className={cn("text-[11px] font-bold mt-2", dark ? "text-slate-500" : "text-slate-400")}>
          {semesterLabelText}{info && info.nameI !== -1 ? (th ? ' · ใช้คอลัมน์ชื่อ: "' : ' · name column: "') + info.headers[info.nameI] + '"' : ''}
        </div>
      </div>
      {!table ? (
        <div className={cn(card, "text-sm font-bold text-center py-8", dark ? "text-slate-400" : "text-slate-500")}>{th ? 'ยังไม่มีข้อมูลการประเมินของภาคเรียนนี้ (หรือหาคอลัมน์ชื่อครูไม่เจอ)' : 'No evaluation data for this semester (or the name column was not found)'}</div>
      ) : table.length < 2 ? (
        <div className={cn(card, "text-sm font-bold text-center py-8", dark ? "text-slate-400" : "text-slate-500")}>{th ? 'ไม่มีข้อมูลในช่วงที่เลือก' : 'No data in the selected range'}</div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => doExport('pdf')} className={outline}>{th ? 'ส่งออก PDF' : 'Export PDF'}</button>
            <button type="button" onClick={() => doExport('xlsx')} className={outline}>Excel</button>
            <button type="button" onClick={() => doExport('csv')} className={outline}>CSV</button>
          </div>
          <div className={cn(card, "overflow-x-auto")}>
            <table className="w-full text-xs">
              <thead>
                <tr>{table[0].map((h: any, i: number) => <th key={i} className={cn("text-left px-2 py-1.5 font-black whitespace-nowrap", dark ? "text-slate-300" : "text-purple-700")}>{String(h)}</th>)}</tr>
              </thead>
              <tbody>
                {table.slice(1).map((r, i) => (
                  <tr key={i} className={cn("border-t", dark ? "border-slate-800 text-slate-200" : "border-purple-100 text-slate-700")}>
                    {r.map((c: any, j: number) => <td key={j} className="px-2 py-1.5 whitespace-nowrap">{String(c)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={cn("text-[11px] font-bold", dark ? "text-slate-500" : "text-slate-400")}>{th ? 'รูปแบบทั่วไป — ถ้าโรงเรียนมีแบบฟอร์มเฉพาะ (เช่น แฟ้ม PA) ส่งตัวอย่างมาเพื่อปรับให้ตรง' : 'Generic layout — send the school template (e.g. PA file) to match it.'}</div>
        </>
      )}
    </div>
  );
}

function AdminHours({ scheduleData, theme, lang }: { scheduleData: any; theme: string; lang: string }) {
  const th = lang === 'th';
  const dark = theme === 'dark';
  const { inputCls, labelCls, card, outline } = adminFieldCls(dark);
  const [minutes, setMinutes] = useState<string>('50');
  const [group, setGroup] = useState<string>('all');
  const [q, setQ] = useState<string>('');
  const recs = useMemo(() => parseScheduleRecs(scheduleData), [scheduleData]);
  const DAYS = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์'];
  const mins = Math.max(1, parseInt(minutes, 10) || 50);
  const table = useMemo(() => {
    const map = new Map<string, { isThai: boolean; slots: Set<string>; perDay: number[]; other: number }>();
    for (const r of recs) {
      const cur = map.get(r.name) || { isThai: /[฀-๿]/.test(r.name), slots: new Set<string>(), perDay: [0, 0, 0, 0, 0], other: 0 };
      if (!r.type || r.type === 'สอน') {
        const key = r.day + '|' + r.period + '|' + r.cls;
        if (!cur.slots.has(key)) {
          cur.slots.add(key);
          const di = DAYS.findIndex((d) => r.day.startsWith(d));
          if (di !== -1) cur.perDay[di] += 1;
        }
      } else {
        cur.other += 1;
      }
      map.set(r.name, cur);
    }
    const head: string[] = [th ? 'ลำดับ' : 'No.', th ? 'ชื่อครู' : 'Teacher', th ? 'กลุ่ม' : 'Group', ...DAYS.map((d) => (th ? d : d)), th ? 'รวมคาบสอน/สัปดาห์' : 'Periods/week', th ? 'ชั่วโมง/สัปดาห์' : 'Hours/week', th ? 'งานอื่นในตาราง (รายการ)' : 'Other duties'];
    const out: any[][] = [head];
    let idx = 0;
    Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0], 'th')).forEach(([name, v]) => {
      if (group === 'thai' && !v.isThai) return;
      if (group === 'foreign' && v.isThai) return;
      if (q.trim() && !name.toLowerCase().includes(q.trim().toLowerCase())) return;
      idx += 1;
      const total = v.perDay.reduce((a, b) => a + b, 0);
      out.push([idx, name, v.isThai ? (th ? 'ครูไทย' : 'Thai') : (th ? 'ต่างชาติ' : 'Foreign'), ...v.perDay, total, Math.round((total * mins / 60) * 10) / 10, v.other]);
    });
    return out;
  }, [recs, group, q, mins, th]);

  const title = th ? 'สรุปชั่วโมงสอนและภาระงานตามตารางสอน' : 'Teaching hours and workload from the timetable';
  const doExport = (type: 'xlsx' | 'csv' | 'pdf') => {
    if (table.length < 2) return;
    const sub = (th ? 'คาบละ ' : 'Period = ') + mins + (th ? ' นาที' : ' min');
    (async () => {
      try {
        const base = 'teaching-hours-' + ymdLocal();
        if (type === 'pdf') requestExport({ filename: base + '.pdf', blob: await rowsToPdfBlob(table, { title, subtitle: sub }), title, previewRows: table, note: sub });
        else if (type === 'xlsx') requestExport({ filename: base + '.xlsx', blob: rowsToXlsxBlob(table, 'Hours'), title, previewRows: table, note: sub });
        else requestExport({ filename: base + '.csv', blob: rowsToCsvBlob(table), title, previewRows: table, note: sub });
      } catch (e: any) { reportExportError(String(e?.message || e)); }
    })();
  };

  const chip = (active: boolean) => cn("px-2.5 py-1 rounded-lg border text-xs font-bold", active ? "bg-purple-600 border-purple-600 text-white" : (dark ? "border-slate-700 text-slate-300" : "border-purple-200 text-purple-700"));
  return (
    <div className="flex flex-col gap-3">
      <div className={card}>
        <div className="grid grid-cols-2 gap-2">
          <div><label className={labelCls}>{th ? 'ค้นหาชื่อครู' : 'Search teacher'}</label><input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div><label className={labelCls}>{th ? 'นาทีต่อคาบ' : 'Minutes per period'}</label><input className={inputCls} inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/[^0-9]/g, '').slice(0, 3))} /></div>
        </div>
        <div className="flex flex-wrap gap-1.5 mt-2">
          <button type="button" className={chip(group === 'all')} onClick={() => setGroup('all')}>{th ? 'ทั้งหมด' : 'All'}</button>
          <button type="button" className={chip(group === 'thai')} onClick={() => setGroup('thai')}>{th ? 'ครูไทย' : 'Thai'}</button>
          <button type="button" className={chip(group === 'foreign')} onClick={() => setGroup('foreign')}>{th ? 'ครูต่างชาติ' : 'Foreign'}</button>
        </div>
      </div>
      {recs.length === 0 ? (
        <div className={cn(card, "text-sm font-bold text-center py-8", dark ? "text-slate-400" : "text-slate-500")}>{th ? 'ยังไม่มีข้อมูลตารางสอนของภาคเรียนนี้' : 'No timetable data for this semester'}</div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => doExport('pdf')} className={outline}>{th ? 'ส่งออก PDF' : 'Export PDF'}</button>
            <button type="button" onClick={() => doExport('xlsx')} className={outline}>Excel</button>
            <button type="button" onClick={() => doExport('csv')} className={outline}>CSV</button>
          </div>
          <div className={cn(card, "overflow-x-auto")}>
            <table className="w-full text-xs">
              <thead><tr>{table[0].map((h: any, i: number) => <th key={i} className={cn("text-left px-2 py-1.5 font-black whitespace-nowrap", dark ? "text-slate-300" : "text-purple-700")}>{String(h)}</th>)}</tr></thead>
              <tbody>
                {table.slice(1).map((r, i) => (
                  <tr key={i} className={cn("border-t", dark ? "border-slate-800 text-slate-200" : "border-purple-100 text-slate-700")}>
                    {r.map((c: any, j: number) => <td key={j} className="px-2 py-1.5 whitespace-nowrap">{String(c)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={cn("text-[11px] font-bold", dark ? "text-slate-500" : "text-slate-400")}>{th ? 'นับเฉพาะรายการประเภท "สอน" (ไม่นับซ้ำวัน/คาบ/ห้องเดียวกัน) ส่วนประเภทอื่นรวมไว้ในคอลัมน์ "งานอื่นในตาราง"' : 'Only "สอน" rows are counted (duplicates of the same day/period/class are ignored); other types are listed under "Other duties".'}</div>
        </>
      )}
    </div>
  );
}

type SubItem = { id: string; date: string; period: string; room: string; absent: string; sub: string; reason: string; note?: string; links?: AdminLink[] };

function AdminSubLog({ scheduleData, theme, lang, user, accessToken }: { scheduleData: any; theme: string; lang: string; user: any; accessToken?: string | null }) {
  const th = lang === 'th';
  const dark = theme === 'dark';
  const { inputCls, labelCls, card, errCls, primary, ghost, outline } = adminFieldCls(dark);
  const [items, setItems] = useState<SubItem[]>([]);
  const [loadErr, setLoadErr] = useState<boolean>(false);
  const [month, setMonth] = useState<string>(ymdLocal().slice(0, 7));
  const [editing, setEditing] = useState<SubItem | 'new' | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [delErr, setDelErr] = useState<string | null>(null);
  const names = useMemo(() => Array.from(new Set(parseScheduleRecs(scheduleData).map((r) => r.name))).sort((a, b) => a.localeCompare(b, 'th')), [scheduleData]);

  useEffect(() => {
    try {
      const unsub = onSnapshot(query(collection(db, 'sub_log'), limit(300)), (snap) => {
        const list: SubItem[] = [];
        snap.forEach((d) => {
          const x: any = d.data();
          if (typeof x.date !== 'string' || !EVENT_YMD_RE.test(x.date)) return;
          list.push({
            id: d.id, date: x.date,
            period: typeof x.period === 'string' ? x.period : '',
            room: typeof x.room === 'string' ? x.room : '',
            absent: typeof x.absent === 'string' ? x.absent : '',
            sub: typeof x.sub === 'string' ? x.sub : '',
            reason: typeof x.reason === 'string' ? x.reason : '',
            note: typeof x.note === 'string' ? x.note : undefined,
            links: readAdminLinks(x.links),
          });
        });
        list.sort((a, b) => b.date.localeCompare(a.date));
        setItems(list);
        setLoadErr(false);
      }, () => setLoadErr(true));
      return () => unsub();
    } catch { setLoadErr(true); }
  }, []);

  const inMonth = items.filter((x) => !month || x.date.slice(0, 7) === month);
  const byTeacher = useMemo(() => {
    const m = new Map<string, { gave: number; away: number }>();
    inMonth.forEach((x) => {
      if (x.sub) { const c = m.get(x.sub) || { gave: 0, away: 0 }; c.gave += 1; m.set(x.sub, c); }
      if (x.absent) { const c = m.get(x.absent) || { gave: 0, away: 0 }; c.away += 1; m.set(x.absent, c); }
    });
    return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0], 'th'));
  }, [inMonth]);

  const remove = async (id: string) => {
    setDelErr(null);
    try { await deleteDoc(doc(db, 'sub_log', id)); setConfirmId(null); }
    catch { setDelErr(th ? 'ลบไม่สำเร็จ (ตรวจสอบสิทธิ์ Firestore)' : 'Delete failed (check Firestore rules)'); }
  };

  const doExport = (type: 'xlsx' | 'csv') => {
    if (inMonth.length === 0) return;
    const head = [th ? 'วันที่' : 'Date', th ? 'คาบ' : 'Period', th ? 'ห้อง' : 'Class', th ? 'ครูที่ไม่อยู่' : 'Absent teacher', th ? 'ครูสอนแทน' : 'Substitute', th ? 'เหตุผล' : 'Reason', th ? 'หมายเหตุ' : 'Note'];
    const rowsOut: any[][] = [head, ...inMonth.slice().sort((a, b) => a.date.localeCompare(b.date)).map((x) => [x.date, x.period, x.room, x.absent, x.sub, x.reason, x.note || ''])];
    const title = th ? 'บันทึกการสอนแทน/แลกคาบ' : 'Substitution log';
    const base = 'sub-log-' + (month || ymdLocal());
    if (type === 'xlsx') requestExport({ filename: base + '.xlsx', blob: rowsToXlsxBlob(rowsOut, 'SubLog'), title, previewRows: rowsOut, note: month });
    else requestExport({ filename: base + '.csv', blob: rowsToCsvBlob(rowsOut), title, previewRows: rowsOut, note: month });
  };

  const subLogHistoryRecords = useMemo<HistoryRecord[]>(
    () =>
      items.map((x) => ({
        id: x.id,
        date: x.date,
        person: x.absent || x.sub,
        title: `${x.absent || '-'} → ${x.sub || '-'}${x.period ? ` (${th ? 'คาบ' : 'P'}${x.period})` : ''}`,
        detail: [x.reason, x.note].filter(Boolean).join(' · '),
        columns: [
          { label: th ? 'คาบ' : 'Period', value: x.period || '—' },
          { label: th ? 'ห้อง' : 'Class', value: x.room || '—' },
          { label: th ? 'ครูสอนแทน' : 'Substitute', value: x.sub || '—' },
        ],
        backupRowWithoutTimestamp: [
          x.date || '',
          x.period || '',
          x.room || '',
          x.absent || '',
          x.sub || '',
          [x.reason, x.note].filter(Boolean).join(' · '),
        ],
      })),
    [items, th]
  );

  return (
    <div className="flex flex-col gap-3">
      <SectionBackupHistoryBar
        sectionKey="sub_log"
        records={subLogHistoryRecords}
        accessToken={accessToken}
        user={user}
        lang={lang === 'en' ? 'en' : 'th'}
        theme={dark ? 'dark' : 'light'}
        compact
      />
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <label className={labelCls}>{th ? 'เดือน' : 'Month'}</label>
          <input type="month" className={inputCls} value={month} onChange={(e) => setMonth(e.target.value)} />
        </div>
        <button type="button" onClick={() => setEditing('new')} className={cn(primary, "shrink-0")}>+ {th ? 'บันทึกการสอนแทน' : 'Add record'}</button>
      </div>
      {loadErr && <div className={errCls}>{th ? 'ยังโหลดบันทึกไม่ได้' : 'Could not load the log yet'}</div>}
      {delErr && <div className={errCls}>{delErr}</div>}
      {byTeacher.length > 0 && (
        <div className={card}>
          <div className={cn("text-[11px] font-black uppercase tracking-[0.18em] mb-2", dark ? "text-slate-500" : "text-purple-400")}>{th ? 'สรุปรายเดือน' : 'Monthly summary'}</div>
          <table className="w-full text-xs">
            <thead><tr><th className="text-left px-2 py-1 font-black">{th ? 'ครู' : 'Teacher'}</th><th className="text-left px-2 py-1 font-black">{th ? 'สอนแทน (คาบ)' : 'Covered'}</th><th className="text-left px-2 py-1 font-black">{th ? 'ถูกสอนแทน (คาบ)' : 'Was covered'}</th></tr></thead>
            <tbody>{byTeacher.map(([n, v]) => <tr key={n} className={cn("border-t", dark ? "border-slate-800" : "border-purple-100")}><td className="px-2 py-1">{n}</td><td className="px-2 py-1">{v.gave}</td><td className="px-2 py-1">{v.away}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      {inMonth.length > 0 && (
        <div className="flex gap-2">
          <button type="button" onClick={() => doExport('xlsx')} className={outline}>Excel</button>
          <button type="button" onClick={() => doExport('csv')} className={outline}>CSV</button>
        </div>
      )}
      {inMonth.length === 0 && !loadErr && <div className={cn(card, "text-sm font-bold text-center py-8", dark ? "text-slate-400" : "text-slate-500")}>{th ? 'ยังไม่มีบันทึกในเดือนนี้' : 'No records this month'}</div>}
      {inMonth.map((x) => (
        <div key={x.id} className={card}>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={cn("font-black text-sm", dark ? "text-slate-100" : "text-purple-950")}>{fmtEventDate(x.date, lang)}</span>
            {x.period && <span className={cn("px-1.5 py-0.5 rounded-md text-[10px] font-black", dark ? "bg-slate-800 text-slate-300" : "bg-purple-100 text-purple-700")}>{(th ? 'คาบ ' : 'P') + x.period}</span>}
            {x.room && <span className={cn("px-1.5 py-0.5 rounded-md border text-[10px] font-bold", dark ? "border-slate-700 text-slate-300" : "border-purple-200 text-purple-700")}>{x.room}</span>}
          </div>
          <div className={cn("text-xs mt-1 font-bold", dark ? "text-slate-300" : "text-slate-600")}>{(th ? 'ครูที่ไม่อยู่: ' : 'Absent: ') + (x.absent || '-') + '  →  ' + (th ? 'สอนแทน: ' : 'Substitute: ') + (x.sub || '-')}</div>
          {x.reason && <div className={cn("text-xs mt-0.5", dark ? "text-slate-400" : "text-slate-500")}>{(th ? 'เหตุผล: ' : 'Reason: ') + x.reason}</div>}
          {x.note && <div className={cn("text-xs mt-1 whitespace-pre-line break-words", dark ? "text-slate-300" : "text-slate-600")}>{x.note}</div>}
          <EventLinkChips links={x.links} dark={dark} />
          <div className="flex items-center gap-2 mt-2">
            <button type="button" onClick={() => setEditing(x)} className={cn("text-xs font-bold", dark ? "text-purple-300" : "text-purple-600")}>{th ? 'แก้ไข' : 'Edit'}</button>
            {confirmId === x.id ? (
              <>
                <button type="button" onClick={() => remove(x.id)} className="text-xs font-black text-rose-500">{th ? 'ยืนยันลบ' : 'Confirm delete'}</button>
                <button type="button" onClick={() => setConfirmId(null)} className={cn("text-xs font-bold", dark ? "text-slate-400" : "text-slate-500")}>{th ? 'ยกเลิก' : 'Cancel'}</button>
              </>
            ) : (
              <button type="button" onClick={() => { setDelErr(null); setConfirmId(x.id); }} className={cn("text-xs font-bold", dark ? "text-slate-400 hover:text-rose-300" : "text-slate-400 hover:text-rose-500")}>{th ? 'ลบ' : 'Delete'}</button>
            )}
          </div>
        </div>
      ))}
      {editing && <AdminSubForm initial={editing === 'new' ? null : editing} names={names} dark={dark} th={th} user={user} accessToken={accessToken} onClose={() => setEditing(null)} ghost={ghost} />}
    </div>
  );
}

function AdminSubForm({ initial, names, dark, th, user, accessToken, onClose, ghost }: { initial: SubItem | null; names: string[]; dark: boolean; th: boolean; user: any; accessToken?: string | null; onClose: () => void; ghost: string }) {
  const { inputCls, labelCls, errCls, primary } = adminFieldCls(dark);
  const [date, setDate] = useState<string>(initial?.date || ymdLocal());
  const [period, setPeriod] = useState<string>(initial?.period || '');
  const [room, setRoom] = useState<string>(initial?.room || '');
  const [absent, setAbsent] = useState<string>(initial?.absent || '');
  const [sub, setSub] = useState<string>(initial?.sub || '');
  const [reason, setReason] = useState<string>(initial?.reason || '');
  const [note, setNote] = useState<string>(initial?.note || '');
  const [links, setLinks] = useState<AdminLink[]>(initial?.links && initial.links.length ? initial.links.map((l) => ({ ...l })) : [{ label: '', url: '' }]);
  const [busy, setBusy] = useState<boolean>(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    setErr(null);
    if (!EVENT_YMD_RE.test(date)) { setErr(th ? 'กรุณาเลือกวันที่' : 'Please pick a date'); return; }
    if (!absent.trim() && !sub.trim()) { setErr(th ? 'กรุณากรอกครูที่ไม่อยู่หรือครูสอนแทนอย่างน้อยหนึ่งช่อง' : 'Enter the absent teacher or the substitute'); return; }
    const cl = cleanAdminLinks(links);
    if (!cl.ok) { setErr(th ? 'ลิงก์ต้องขึ้นต้นด้วย https:// และไม่มีช่องว่าง' : 'Links must start with https:// and contain no spaces'); return; }
    const payload: any = { date, period: period.trim().slice(0, 20), room: room.trim().slice(0, 40), absent: absent.trim().slice(0, 100), sub: sub.trim().slice(0, 100), reason: reason.trim().slice(0, 200), updatedBy: user?.uid || '', updatedAt: serverTimestamp() };
    if (note.trim()) payload.note = note.trim().slice(0, 1000);
    if (cl.list.length) payload.links = cl.list;
    setBusy(true);
    try {
      if (initial) await setDoc(doc(db, 'sub_log', initial.id), payload);
      else await addDoc(collection(db, 'sub_log'), payload);
      if (accessToken) {
        void appendBackupRows(accessToken, 'sub_log', [
          [
            formatBackupTimestamp(),
            payload.date,
            payload.period,
            payload.room,
            payload.absent,
            payload.sub,
            [payload.reason, payload.note].filter(Boolean).join(' · '),
          ],
        ]);
      }
      onClose();
    } catch {
      setBusy(false);
      setErr(th ? 'บันทึกไม่สำเร็จ (อาจยังไม่ได้ตั้งสิทธิ์ Firestore)' : 'Save failed (Firestore rules may not be set yet)');
    }
  };
  const dl = 'sub-names-list';
  return (
    <AdminModal title={initial ? (th ? 'แก้ไขบันทึก' : 'Edit record') : (th ? 'บันทึกการสอนแทน/แลกคาบ' : 'Substitution record')} onClose={onClose} dark={dark}>
      <div className="flex flex-col gap-3">
        <datalist id={dl}>{names.map((n) => <option key={n} value={n} />)}</datalist>
        <div className="grid grid-cols-3 gap-2">
          <div className="col-span-3 sm:col-span-1"><label className={labelCls}>{th ? 'วันที่' : 'Date'}</label><input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div><label className={labelCls}>{th ? 'คาบ' : 'Period'}</label><input className={inputCls} value={period} maxLength={20} onChange={(e) => setPeriod(e.target.value)} /></div>
          <div><label className={labelCls}>{th ? 'ห้อง' : 'Class'}</label><input className={inputCls} value={room} maxLength={40} onChange={(e) => setRoom(e.target.value)} placeholder="2/5" /></div>
        </div>
        <div><label className={labelCls}>{th ? 'ครูที่ไม่อยู่ / ขอแลก' : 'Absent teacher'}</label><input list={dl} className={inputCls} value={absent} maxLength={100} onChange={(e) => setAbsent(e.target.value)} /></div>
        <div><label className={labelCls}>{th ? 'ครูสอนแทน / ที่แลกด้วย' : 'Substitute teacher'}</label><input list={dl} className={inputCls} value={sub} maxLength={100} onChange={(e) => setSub(e.target.value)} /></div>
        <div><label className={labelCls}>{th ? 'เหตุผล' : 'Reason'}</label><input className={inputCls} value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder={th ? 'เช่น ลากิจ / ไปราชการ / แลกคาบ' : 'e.g. leave / official duty / swap'} /></div>
        <div><label className={labelCls}>{th ? 'หมายเหตุ' : 'Notes'}</label><textarea className={cn(inputCls, "min-h-[60px]")} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} /></div>
        <AdminLinksEditor links={links} setLinks={setLinks} th={th} dark={dark} inputCls={inputCls} labelCls={labelCls} />
        {err && <div className={errCls}>{err}</div>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className={ghost}>{th ? 'ยกเลิก' : 'Cancel'}</button>
          <button type="button" disabled={busy} onClick={save} className={primary}>{busy ? (th ? 'กำลังบันทึก…' : 'Saving…') : (th ? 'บันทึก' : 'Save')}</button>
        </div>
      </div>
    </AdminModal>
  );
}

type Resource = { id: string; kind: string; name: string; qty?: number; location?: string; note?: string; links?: AdminLink[] };
type Booking = { id: string; kind: string; resource: string; date: string; periods: string[]; qty: number; who: string; purpose: string; note?: string };
const DAYS_TH_FULL = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์'];
function periodSort(a: string, b: string): number {
  return (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0) || a.localeCompare(b);
}

function AdminResourceForm({ initial, kind, existing, dark, th, user, onClose, ghost }: { initial: Resource | null; kind: string; existing: Resource[]; dark: boolean; th: boolean; user: any; onClose: () => void; ghost: string }) {
  const { inputCls, labelCls, errCls, primary } = adminFieldCls(dark);
  const isEq = kind === 'equipment';
  const [name, setName] = useState<string>(initial?.name || '');
  const [qty, setQty] = useState<string>(initial?.qty !== undefined ? String(initial.qty) : '1');
  const [location, setLocation] = useState<string>(initial?.location || '');
  const [note, setNote] = useState<string>(initial?.note || '');
  const [links, setLinks] = useState<AdminLink[]>(initial?.links && initial.links.length ? initial.links.map((l) => ({ ...l })) : [{ label: '', url: '' }]);
  const [busy, setBusy] = useState<boolean>(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    setErr(null);
    const nm = name.trim();
    if (!nm) { setErr(th ? 'กรุณากรอกชื่อ' : 'Please enter a name'); return; }
    if (existing.some((r) => r.kind === kind && r.name === nm && r.id !== initial?.id)) { setErr(th ? 'มีชื่อนี้อยู่แล้ว' : 'This name already exists'); return; }
    const q = parseInt(qty, 10);
    if (isEq && !(Number.isFinite(q) && q >= 1 && q <= 9999)) { setErr(th ? 'จำนวนต้องเป็นเลข 1 ขึ้นไป' : 'Quantity must be 1 or more'); return; }
    const cl = cleanAdminLinks(links);
    if (!cl.ok) { setErr(th ? 'ลิงก์ต้องขึ้นต้นด้วย https:// และไม่มีช่องว่าง' : 'Links must start with https:// and contain no spaces'); return; }
    const payload: any = { kind, name: nm.slice(0, 100), updatedBy: user?.uid || '', updatedAt: serverTimestamp() };
    if (isEq) payload.qty = q;
    if (location.trim()) payload.location = location.trim().slice(0, 100);
    if (note.trim()) payload.note = note.trim().slice(0, 1000);
    if (cl.list.length) payload.links = cl.list;
    setBusy(true);
    try {
      if (initial) await setDoc(doc(db, 'resources', initial.id), payload);
      else await addDoc(collection(db, 'resources'), payload);
      onClose();
    } catch {
      setBusy(false);
      setErr(th ? 'บันทึกไม่สำเร็จ (อาจยังไม่ได้ตั้งสิทธิ์ Firestore)' : 'Save failed (Firestore rules may not be set yet)');
    }
  };
  return (
    <AdminModal title={(initial ? (th ? 'แก้ไข' : 'Edit ') : (th ? 'เพิ่ม' : 'Add ')) + (isEq ? (th ? 'อุปกรณ์' : 'equipment') : (th ? 'ห้อง' : 'room'))} onClose={onClose} dark={dark}>
      <div className="flex flex-col gap-3">
        <div><label className={labelCls}>{isEq ? (th ? 'ชื่ออุปกรณ์' : 'Equipment name') : (th ? 'ชื่อ/เลขห้อง' : 'Room name/number')}</label><input className={inputCls} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder={isEq ? (th ? 'เช่น โปรเจกเตอร์พกพา' : 'e.g. Portable projector') : (th ? 'เช่น ห้อง Language Lab' : 'e.g. Language Lab')} /></div>
        {isEq && <div><label className={labelCls}>{th ? 'จำนวนทั้งหมด' : 'Total quantity'}</label><input className={inputCls} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))} /></div>}
        <div><label className={labelCls}>{th ? 'สถานที่เก็บ / ที่ตั้ง' : 'Location'}</label><input className={inputCls} value={location} maxLength={100} onChange={(e) => setLocation(e.target.value)} /></div>
        <div><label className={labelCls}>{th ? 'หมายเหตุ' : 'Notes'}</label><textarea className={cn(inputCls, "min-h-[60px]")} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} /></div>
        <AdminLinksEditor links={links} setLinks={setLinks} th={th} dark={dark} inputCls={inputCls} labelCls={labelCls} />
        {err && <div className={errCls}>{err}</div>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className={ghost}>{th ? 'ยกเลิก' : 'Cancel'}</button>
          <button type="button" disabled={busy} onClick={save} className={primary}>{busy ? (th ? 'กำลังบันทึก…' : 'Saving…') : (th ? 'บันทึก' : 'Save')}</button>
        </div>
      </div>
    </AdminModal>
  );
}

function AdminBookingForm({ kind, resource, qtyMax, presetDate, presetPeriods, periodOptions, bookings, roomOccupied, dark, th, user, accessToken, onClose, ghost, lang }: { kind: string; resource: string; qtyMax?: number; presetDate: string; presetPeriods: string[]; periodOptions: [string, string][]; bookings: Booking[]; roomOccupied: (room: string, d: string, ps: string[]) => string[]; dark: boolean; th: boolean; user: any; accessToken?: string | null; onClose: () => void; ghost: string; lang: string }) {
  const { inputCls, labelCls, errCls, primary } = adminFieldCls(dark);
  const isEq = kind === 'equipment';
  const [date, setDate] = useState<string>(presetDate);
  const [periods, setPeriods] = useState<string[]>(presetPeriods);
  const [qty, setQty] = useState<string>('1');
  const [who, setWho] = useState<string>('');
  const [purpose, setPurpose] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);
  const [err, setErr] = useState<string | null>(null);
  const toggle = (p: string) => setPeriods(periods.includes(p) ? periods.filter((x) => x !== p) : periods.concat([p]).sort(periodSort));
  const save = async () => {
    setErr(null);
    if (!EVENT_YMD_RE.test(date)) { setErr(th ? 'กรุณาเลือกวันที่' : 'Please pick a date'); return; }
    if (periods.length === 0) { setErr(th ? 'กรุณาเลือกอย่างน้อยหนึ่งคาบ' : 'Pick at least one period'); return; }
    if (!who.trim()) { setErr(th ? 'กรุณากรอกชื่อผู้จอง' : 'Please enter who is booking'); return; }
    if (!purpose.trim()) { setErr(th ? 'กรุณากรอกวัตถุประสงค์' : 'Please enter the purpose'); return; }
    const q = isEq ? parseInt(qty, 10) : 1;
    if (isEq && !(Number.isFinite(q) && q >= 1)) { setErr(th ? 'จำนวนต้องเป็นเลข 1 ขึ้นไป' : 'Quantity must be 1 or more'); return; }
    if (!isEq) {
      const clash = bookings.filter((b) => b.kind === 'room' && b.resource === resource && b.date === date && b.periods.some((p) => periods.includes(p)));
      if (clash.length) { setErr((th ? 'ห้องนี้ถูกจองแล้วในคาบที่เลือก (' : 'Already booked: ') + clash.map((b) => b.who).join(', ') + (th ? ')' : '')); return; }
      const occ = roomOccupied(resource, date, periods);
      if (occ.length) { setErr((th ? 'ห้องไม่ว่างตามตารางสอน: ' : 'Not free in the timetable: ') + occ.join(', ')); return; }
    } else {
      const cap = qtyMax || 0;
      for (const p of periods) {
        const used = bookings.filter((b) => b.kind === 'equipment' && b.resource === resource && b.date === date && b.periods.includes(p)).reduce((s, b) => s + b.qty, 0);
        if (used + q > cap) { setErr((th ? 'คาบ ' + p + ' เหลือไม่พอ (มี ' + cap + ' ถูกจองแล้ว ' + used + ')' : 'Period ' + p + ': not enough left (' + cap + ' total, ' + used + ' booked)')); return; }
      }
    }
    const payload: any = { kind, resource, date, periods: periods.slice().sort(periodSort), qty: q, who: who.trim().slice(0, 100), purpose: purpose.trim().slice(0, 200), updatedBy: user?.uid || '', updatedAt: serverTimestamp() };
    if (note.trim()) payload.note = note.trim().slice(0, 1000);
    setBusy(true);
    try {
      await addDoc(collection(db, 'bookings'), payload);
      if (accessToken) {
        void appendBackupRows(accessToken, 'bookings', [
          [
            formatBackupTimestamp(),
            payload.date,
            payload.periods.join(', '),
            `${payload.resource}${payload.kind === 'equipment' ? ` (×${payload.qty})` : ''}`,
            payload.who,
            [payload.purpose, payload.note].filter(Boolean).join(' · '),
          ],
        ]);
      }
      onClose();
    } catch {
      setBusy(false);
      setErr(th ? 'บันทึกไม่สำเร็จ (อาจยังไม่ได้ตั้งสิทธิ์ Firestore)' : 'Save failed (Firestore rules may not be set yet)');
    }
  };
  return (
    <AdminModal title={(th ? 'จอง: ' : 'Book: ') + resource} onClose={onClose} dark={dark}>
      <div className="flex flex-col gap-3">
        <div><label className={labelCls}>{th ? 'วันที่' : 'Date'}</label><input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div>
          <label className={labelCls}>{th ? 'คาบ' : 'Periods'}</label>
          <div className="flex flex-wrap gap-1.5">
            {periodOptions.map(([p, tm]) => (
              <button key={p} type="button" onClick={() => toggle(p)} title={tm}
                className={cn("px-2.5 py-1 rounded-lg border text-xs font-bold", periods.includes(p) ? "bg-purple-600 border-purple-600 text-white" : (dark ? "border-slate-700 text-slate-300" : "border-purple-200 text-purple-700"))}>{p}</button>
            ))}
          </div>
        </div>
        {isEq && <div><label className={labelCls}>{th ? 'จำนวนที่จอง (ทั้งหมด ' + (qtyMax || 0) + ')' : 'Quantity (total ' + (qtyMax || 0) + ')'}</label><input className={inputCls} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))} /></div>}
        <div><label className={labelCls}>{th ? 'ผู้จอง' : 'Booked by'}</label><input className={inputCls} value={who} maxLength={100} onChange={(e) => setWho(e.target.value)} /></div>
        <div><label className={labelCls}>{th ? 'วัตถุประสงค์' : 'Purpose'}</label><input className={inputCls} value={purpose} maxLength={200} onChange={(e) => setPurpose(e.target.value)} placeholder={th ? 'เช่น กิจกรรมฟัง-พูด ม.2/3' : 'e.g. Listening activity'} /></div>
        <div><label className={labelCls}>{th ? 'หมายเหตุ' : 'Notes'}</label><textarea className={cn(inputCls, "min-h-[50px]")} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} /></div>
        {err && <div className={errCls}>{err}</div>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className={ghost}>{th ? 'ยกเลิก' : 'Cancel'}</button>
          <button type="button" disabled={busy} onClick={save} className={primary}>{busy ? (th ? 'กำลังบันทึก…' : 'Saving…') : (th ? 'ยืนยันการจอง' : 'Confirm booking')}</button>
        </div>
      </div>
    </AdminModal>
  );
}

function AdminBookingPanel({ scheduleData, theme, lang, user, accessToken }: { scheduleData: any; theme: string; lang: string; user: any; accessToken?: string | null }) {
  const th = lang === 'th';
  const dark = theme === 'dark';
  const { inputCls, labelCls, card, errCls, primary, ghost, outline } = adminFieldCls(dark);
  const [sub, setSub] = useState<string>('rooms');
  const [resources, setResources] = useState<Resource[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loadErr, setLoadErr] = useState<boolean>(false);
  const [date, setDate] = useState<string>(ymdLocal());
  const [pick, setPick] = useState<string[]>([]);
  const [showBusy, setShowBusy] = useState<boolean>(false);
  const [resForm, setResForm] = useState<{ kind: string; item: Resource | null } | null>(null);
  const [bookForm, setBookForm] = useState<{ kind: string; resource: string; qtyMax?: number } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [delErr, setDelErr] = useState<string | null>(null);
  const [listKind, setListKind] = useState<string>('all');
  const [showPast, setShowPast] = useState<boolean>(false);

  useEffect(() => {
    try {
      const u1 = onSnapshot(query(collection(db, 'resources'), limit(200)), (snap) => {
        const list: Resource[] = [];
        snap.forEach((d) => {
          const x: any = d.data();
          if ((x.kind !== 'room' && x.kind !== 'equipment') || typeof x.name !== 'string') return;
          list.push({ id: d.id, kind: x.kind, name: x.name, qty: typeof x.qty === 'number' && Number.isFinite(x.qty) ? x.qty : undefined, location: typeof x.location === 'string' ? x.location : undefined, note: typeof x.note === 'string' ? x.note : undefined, links: readAdminLinks(x.links) });
        });
        list.sort((a, b) => a.name.localeCompare(b.name, 'th', { numeric: true }));
        setResources(list);
        setLoadErr(false);
      }, () => setLoadErr(true));
      const u2 = onSnapshot(query(collection(db, 'bookings'), limit(300)), (snap) => {
        const list: Booking[] = [];
        snap.forEach((d) => {
          const x: any = d.data();
          if ((x.kind !== 'room' && x.kind !== 'equipment') || typeof x.resource !== 'string' || typeof x.date !== 'string' || !EVENT_YMD_RE.test(x.date) || !Array.isArray(x.periods)) return;
          list.push({ id: d.id, kind: x.kind, resource: x.resource, date: x.date, periods: x.periods.filter((p: any) => typeof p === 'string').sort(periodSort), qty: typeof x.qty === 'number' && x.qty >= 1 ? x.qty : 1, who: typeof x.who === 'string' ? x.who : '', purpose: typeof x.purpose === 'string' ? x.purpose : '', note: typeof x.note === 'string' ? x.note : undefined });
        });
        list.sort((a, b) => a.date.localeCompare(b.date) || periodSort(a.periods[0] || '', b.periods[0] || ''));
        setBookings(list);
        setLoadErr(false);
      }, () => setLoadErr(true));
      return () => { u1(); u2(); };
    } catch { setLoadErr(true); }
  }, []);

  const recs = useMemo(() => parseScheduleRecs(scheduleData), [scheduleData]);
  const periodOptions: [string, string][] = useMemo(() => {
    const mp = new Map<string, string>();
    recs.forEach((r) => { if (r.period && !mp.has(r.period)) mp.set(r.period, r.time); });
    const arr = Array.from(mp.entries()).sort((a, b) => periodSort(a[0], b[0]));
    return arr.length ? arr : ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((p) => [p, ''] as [string, string]);
  }, [recs]);
  const extraRooms = resources.filter((r) => r.kind === 'room');
  const equipment = resources.filter((r) => r.kind === 'equipment');
  const scheduleRooms = useMemo(() => Array.from(new Set<string>(recs.map((r) => r.room).filter((x) => !!x && x !== '-'))).sort((a: string, b: string) => a.localeCompare(b, 'th', { numeric: true })), [recs]);
  const allRooms = useMemo(() => Array.from(new Set<string>(scheduleRooms.concat(extraRooms.map((r) => r.name)))).sort((a: string, b: string) => a.localeCompare(b, 'th', { numeric: true })), [scheduleRooms, extraRooms]);

  const roomOccupied = (room: string, d: string, ps: string[]): string[] => {
    const dt = new Date(d + 'T00:00:00');
    if (isNaN(dt.getTime())) return [];
    const dayKey = DAYS_TH_FULL[dt.getDay()];
    const out: string[] = [];
    recs.forEach((r) => {
      if (r.room === room && r.day.startsWith(dayKey) && ps.includes(r.period)) out.push((th ? 'คาบ ' : 'P') + r.period + ' ' + (r.cls ? r.cls : r.type) + ' (' + r.name + ')');
    });
    return out;
  };
  const roomBookedBy = (room: string, d: string, ps: string[]): Booking[] => bookings.filter((b) => b.kind === 'room' && b.resource === room && b.date === d && b.periods.some((p) => ps.includes(p)));

  const finder = useMemo(() => {
    if (pick.length === 0) return { free: [] as string[], busy: [] as { room: string; why: string[] }[] };
    const free: string[] = [];
    const busy: { room: string; why: string[] }[] = [];
    allRooms.forEach((rm) => {
      const why = roomOccupied(rm, date, pick).concat(roomBookedBy(rm, date, pick).map((b) => (th ? 'จองแล้ว: ' : 'Booked: ') + b.who + ' (' + b.purpose + ')'));
      if (why.length) busy.push({ room: rm, why }); else free.push(rm);
    });
    return { free, busy };
  }, [allRooms, date, pick, recs, bookings]);

  const removeDoc = async (coll: string, id: string) => {
    setDelErr(null);
    try { await deleteDoc(doc(db, coll, id)); setConfirm(null); }
    catch { setDelErr(th ? 'ลบไม่สำเร็จ (ตรวจสอบสิทธิ์ Firestore)' : 'Delete failed (check Firestore rules)'); }
  };
  const timeOf = (p: string) => (periodOptions.find((x) => x[0] === p) || ['', ''])[1];
  const togglePick = (p: string) => setPick(pick.includes(p) ? pick.filter((x) => x !== p) : pick.concat([p]).sort(periodSort));
  const chip = (active: boolean) => cn("px-2.5 py-1 rounded-lg border text-xs font-bold", active ? "bg-purple-600 border-purple-600 text-white" : (dark ? "border-slate-700 text-slate-300" : "border-purple-200 text-purple-700"));
  const today = ymdLocal();
  const listShown = bookings.filter((b) => (listKind === 'all' || b.kind === listKind) && (showPast ? true : b.date >= today));

  const doExport = (type: 'xlsx' | 'csv') => {
    const src = bookings.filter((b) => listKind === 'all' || b.kind === listKind);
    if (src.length === 0) return;
    const head = [th ? 'วันที่' : 'Date', th ? 'ประเภท' : 'Type', th ? 'ห้อง/อุปกรณ์' : 'Room/Equipment', th ? 'คาบ' : 'Periods', th ? 'จำนวน' : 'Qty', th ? 'ผู้จอง' : 'Booked by', th ? 'วัตถุประสงค์' : 'Purpose', th ? 'หมายเหตุ' : 'Note'];
    const rowsOut: any[][] = [head, ...src.map((b) => [b.date, b.kind === 'room' ? (th ? 'ห้อง' : 'Room') : (th ? 'อุปกรณ์' : 'Equipment'), b.resource, b.periods.join(', '), b.kind === 'equipment' ? b.qty : '', b.who, b.purpose, b.note || ''])];
    const title = th ? 'รายการจองห้อง/อุปกรณ์' : 'Room and equipment bookings';
    const base = 'bookings-' + ymdLocal();
    if (type === 'xlsx') requestExport({ filename: base + '.xlsx', blob: rowsToXlsxBlob(rowsOut, 'Bookings'), title, previewRows: rowsOut });
    else requestExport({ filename: base + '.csv', blob: rowsToCsvBlob(rowsOut), title, previewRows: rowsOut });
  };

  const dt0 = new Date(date + 'T00:00:00');
  const weekend = !isNaN(dt0.getTime()) && (dt0.getDay() === 0 || dt0.getDay() === 6);

  const bookingHistoryRecords = useMemo<HistoryRecord[]>(
    () =>
      bookings.map((b) => ({
        id: b.id,
        date: b.date,
        person: b.who,
        status: b.kind,
        statusLabel: b.kind === 'room' ? (th ? 'ห้อง' : 'Room') : th ? 'อุปกรณ์' : 'Equipment',
        title: `${b.resource}${b.kind === 'equipment' ? ` ×${b.qty}` : ''} — ${b.who}`,
        detail: [b.purpose, b.note].filter(Boolean).join(' · '),
        columns: [
          { label: th ? 'คาบ' : 'Periods', value: b.periods.join(', ') || '—' },
          { label: th ? 'วัตถุประสงค์' : 'Purpose', value: b.purpose || '—' },
        ],
        backupRowWithoutTimestamp: [
          b.date || '',
          b.periods.join(', '),
          `${b.resource}${b.kind === 'equipment' ? ` (×${b.qty})` : ''}`,
          b.who || '',
          [b.purpose, b.note].filter(Boolean).join(' · '),
        ],
      })),
    [bookings, th]
  );

  return (
    <div className="flex flex-col gap-3">
      <SectionBackupHistoryBar
        sectionKey="bookings"
        records={bookingHistoryRecords}
        accessToken={accessToken}
        user={user}
        lang={lang === 'en' ? 'en' : 'th'}
        theme={dark ? 'dark' : 'light'}
        compact
      />
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={chip(sub === 'rooms')} onClick={() => setSub('rooms')}>{th ? 'จองห้อง' : 'Rooms'}</button>
        <button type="button" className={chip(sub === 'equipment')} onClick={() => setSub('equipment')}>{th ? 'อุปกรณ์' : 'Equipment'}</button>
        <button type="button" className={chip(sub === 'list')} onClick={() => setSub('list')}>{th ? 'รายการจอง (' + bookings.filter((b) => b.date >= today).length + ')' : 'Bookings (' + bookings.filter((b) => b.date >= today).length + ')'}</button>
      </div>
      {loadErr && <div className={errCls}>{th ? 'ยังโหลดข้อมูลการจองไม่ได้' : 'Could not load booking data yet'}</div>}
      {delErr && <div className={errCls}>{delErr}</div>}

      {sub === 'rooms' && (
        <>
          <div className={card}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><label className={labelCls}>{th ? 'วันที่ต้องการใช้ห้อง' : 'Date'}</label><input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} /></div>
              <div>
                <label className={labelCls}>{th ? 'เลือกคาบ' : 'Periods'}</label>
                <div className="flex flex-wrap gap-1.5">
                  {periodOptions.map(([p, tm]) => <button key={p} type="button" title={tm} className={chip(pick.includes(p))} onClick={() => togglePick(p)}>{p}</button>)}
                </div>
                {pick.length > 0 && <div className={cn("text-[11px] font-bold mt-1", dark ? "text-slate-500" : "text-slate-400")}>{pick.map((p) => (th ? 'คาบ ' : 'P') + p + (timeOf(p) ? ' ' + timeOf(p) : '')).join(' · ')}</div>}
              </div>
            </div>
            <div className={cn("text-[11px] font-bold mt-2", dark ? "text-slate-500" : "text-slate-400")}>{th ? 'ห้องว่างคิดจากตารางสอนของกลุ่มสาระนี้ (คอลัมน์ "ห้อง") รวมกับรายการจองในแอป ห้องอาจถูกใช้โดยกลุ่มสาระอื่นที่ไม่อยู่ในข้อมูลนี้' : 'Free rooms come from this department\'s timetable plus bookings made here. Other departments\' use is not included.'}</div>
          </div>
          {weekend && <div className={cn(card, "text-sm font-bold", dark ? "text-slate-300" : "text-slate-600")}>{th ? 'วันเสาร์-อาทิตย์ไม่มีคาบในตารางสอน ห้องทุกห้องว่างตามตาราง' : 'No timetable on weekends: all rooms are free per the timetable.'}</div>}
          {pick.length === 0 ? (
            <div className={cn(card, "text-sm font-bold text-center py-6", dark ? "text-slate-400" : "text-slate-500")}>{th ? 'เลือกวันที่และคาบ เพื่อดูห้องที่ว่าง' : 'Pick a date and periods to see free rooms'}</div>
          ) : (
            <>
              <div className={cn("text-[11px] font-black uppercase tracking-[0.18em]", dark ? "text-slate-500" : "text-purple-400")}>{th ? 'ห้องที่ว่าง (' + finder.free.length + ')' : 'Free rooms (' + finder.free.length + ')'}</div>
              {finder.free.length === 0 && <div className={cn(card, "text-sm font-bold", dark ? "text-slate-400" : "text-slate-500")}>{allRooms.length === 0 ? (th ? 'ยังไม่มีข้อมูลห้อง (ตารางสอนไม่มีคอลัมน์ "ห้อง" และยังไม่ได้เพิ่มห้องเอง)' : 'No rooms known yet') : (th ? 'ไม่มีห้องว่างในคาบที่เลือก' : 'No free room for the selected periods')}</div>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {finder.free.map((rm) => {
                  const ex = extraRooms.find((r) => r.name === rm);
                  return (
                    <div key={rm} className={card}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className={cn("font-black text-sm break-words", dark ? "text-slate-100" : "text-purple-950")}>{rm}</div>
                          {ex?.location && <div className={cn("text-[11px] font-bold", dark ? "text-slate-400" : "text-slate-500")}>{ex.location}</div>}
                          {ex?.note && <div className={cn("text-[11px]", dark ? "text-slate-400" : "text-slate-500")}>{ex.note}</div>}
                        </div>
                        <button type="button" className={cn(primary, "shrink-0 !px-3 !py-1.5 !text-xs")} onClick={() => setBookForm({ kind: 'room', resource: rm })}>{th ? 'จอง' : 'Book'}</button>
                      </div>
                      {ex && <EventLinkChips links={ex.links} dark={dark} />}
                    </div>
                  );
                })}
              </div>
              {finder.busy.length > 0 && (
                <div className="flex flex-col gap-2">
                  <button type="button" onClick={() => setShowBusy(!showBusy)} className={cn("self-start text-xs font-bold", dark ? "text-slate-400" : "text-slate-500")}>{showBusy ? (th ? 'ซ่อนห้องที่ไม่ว่าง' : 'Hide busy rooms') : (th ? 'ดูห้องที่ไม่ว่าง (' + finder.busy.length + ')' : 'Show busy rooms (' + finder.busy.length + ')')}</button>
                  {showBusy && finder.busy.map((b) => (
                    <div key={b.room} className={cn(card, "opacity-80")}>
                      <div className={cn("font-black text-sm", dark ? "text-slate-100" : "text-purple-950")}>{b.room}</div>
                      <div className={cn("text-[11px] font-bold mt-0.5 break-words", dark ? "text-slate-400" : "text-slate-500")}>{b.why.join(' · ')}</div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          <div className={card}>
            <div className="flex items-center justify-between gap-2">
              <div className={cn("text-[11px] font-black uppercase tracking-[0.18em]", dark ? "text-slate-500" : "text-purple-400")}>{th ? 'ห้องที่เพิ่มเอง (ที่ไม่อยู่ในตารางสอน)' : 'Extra rooms (not in timetable)'}</div>
              <button type="button" onClick={() => setResForm({ kind: 'room', item: null })} className={outline}>+ {th ? 'เพิ่มห้อง' : 'Add room'}</button>
            </div>
            <div className={cn("text-[11px] font-bold mt-1", dark ? "text-slate-500" : "text-slate-400")}>{th ? 'ห้องจากตารางสอน ' + scheduleRooms.length + ' ห้อง' : scheduleRooms.length + ' rooms from the timetable'}</div>
            {extraRooms.length === 0 ? (
              <div className={cn("text-sm font-bold mt-2", dark ? "text-slate-400" : "text-slate-500")}>{th ? 'ยังไม่มีห้องที่เพิ่มเอง เช่น ห้อง Language Lab ห้องประชุม' : 'None yet, e.g. language lab, meeting room'}</div>
            ) : extraRooms.map((r) => (
              <div key={r.id} className={cn("py-2 border-t first:border-t-0", dark ? "border-slate-800" : "border-purple-100")}>
                <div className={cn("font-black text-sm", dark ? "text-slate-100" : "text-purple-950")}>{r.name}</div>
                {r.location && <div className={cn("text-[11px] font-bold", dark ? "text-slate-400" : "text-slate-500")}>{r.location}</div>}
                {r.note && <div className={cn("text-xs mt-0.5 whitespace-pre-line", dark ? "text-slate-300" : "text-slate-600")}>{r.note}</div>}
                <EventLinkChips links={r.links} dark={dark} />
                <div className="flex items-center gap-2 mt-1.5">
                  <button type="button" onClick={() => setResForm({ kind: 'room', item: r })} className={cn("text-xs font-bold", dark ? "text-purple-300" : "text-purple-600")}>{th ? 'แก้ไข' : 'Edit'}</button>
                  {confirm === 'r' + r.id ? (
                    <>
                      <button type="button" onClick={() => removeDoc('resources', r.id)} className="text-xs font-black text-rose-500">{th ? 'ยืนยันลบ' : 'Confirm delete'}</button>
                      <button type="button" onClick={() => setConfirm(null)} className={cn("text-xs font-bold", dark ? "text-slate-400" : "text-slate-500")}>{th ? 'ยกเลิก' : 'Cancel'}</button>
                    </>
                  ) : (
                    <button type="button" onClick={() => { setDelErr(null); setConfirm('r' + r.id); }} className={cn("text-xs font-bold", dark ? "text-slate-400 hover:text-rose-300" : "text-slate-400 hover:text-rose-500")}>{th ? 'ลบ' : 'Delete'}</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {sub === 'equipment' && (
        <>
          <div className="flex items-center justify-between gap-2">
            <div className={cn("text-[11px] font-black uppercase tracking-[0.18em]", dark ? "text-slate-500" : "text-purple-400")}>{th ? 'ฐานข้อมูลวัสดุอุปกรณ์ (' + equipment.length + ')' : 'Equipment database (' + equipment.length + ')'}</div>
            <button type="button" onClick={() => setResForm({ kind: 'equipment', item: null })} className={primary}>+ {th ? 'เพิ่มอุปกรณ์' : 'Add equipment'}</button>
          </div>
          {equipment.length === 0 && <div className={cn(card, "text-sm font-bold text-center py-8", dark ? "text-slate-400" : "text-slate-500")}>{th ? 'ยังไม่มีอุปกรณ์ในฐานข้อมูล กด "+ เพิ่มอุปกรณ์" เพื่อเริ่ม แล้วจึงจองได้' : 'No equipment yet. Add items first, then you can book them.'}</div>}
          {equipment.map((r) => {
            const used = bookings.filter((b) => b.kind === 'equipment' && b.resource === r.name && b.date === today).reduce((mx, b) => Math.max(mx, b.qty), 0);
            return (
              <div key={r.id} className={card}>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={cn("font-black text-sm break-words", dark ? "text-slate-100" : "text-purple-950")}>{r.name}</span>
                  <span className={cn("px-1.5 py-0.5 rounded-md text-[10px] font-black", dark ? "bg-slate-800 text-slate-300" : "bg-purple-100 text-purple-700")}>{(th ? 'ทั้งหมด ' : 'Total ') + (r.qty ?? 0)}</span>
                  {used > 0 && <span className="px-1.5 py-0.5 rounded-md text-[10px] font-black bg-amber-500 text-white">{th ? 'วันนี้มีการจอง' : 'Booked today'}</span>}
                </div>
                {r.location && <div className={cn("text-[11px] font-bold mt-0.5", dark ? "text-slate-400" : "text-slate-500")}>{(th ? 'เก็บที่: ' : 'Stored at: ') + r.location}</div>}
                {r.note && <div className={cn("text-xs mt-1 whitespace-pre-line break-words", dark ? "text-slate-300" : "text-slate-600")}>{r.note}</div>}
                <EventLinkChips links={r.links} dark={dark} />
                <div className="flex flex-wrap items-center gap-3 mt-2">
                  <button type="button" onClick={() => setBookForm({ kind: 'equipment', resource: r.name, qtyMax: r.qty ?? 0 })} className={cn("text-xs font-black", dark ? "text-emerald-300" : "text-emerald-600")}>{th ? 'จอง' : 'Book'}</button>
                  <button type="button" onClick={() => setResForm({ kind: 'equipment', item: r })} className={cn("text-xs font-bold", dark ? "text-purple-300" : "text-purple-600")}>{th ? 'แก้ไข' : 'Edit'}</button>
                  {confirm === 'e' + r.id ? (
                    <>
                      <button type="button" onClick={() => removeDoc('resources', r.id)} className="text-xs font-black text-rose-500">{th ? 'ยืนยันลบ' : 'Confirm delete'}</button>
                      <button type="button" onClick={() => setConfirm(null)} className={cn("text-xs font-bold", dark ? "text-slate-400" : "text-slate-500")}>{th ? 'ยกเลิก' : 'Cancel'}</button>
                    </>
                  ) : (
                    <button type="button" onClick={() => { setDelErr(null); setConfirm('e' + r.id); }} className={cn("text-xs font-bold", dark ? "text-slate-400 hover:text-rose-300" : "text-slate-400 hover:text-rose-500")}>{th ? 'ลบ' : 'Delete'}</button>
                  )}
                </div>
              </div>
            );
          })}
        </>
      )}

      {sub === 'list' && (
        <>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={chip(listKind === 'all')} onClick={() => setListKind('all')}>{th ? 'ทั้งหมด' : 'All'}</button>
            <button type="button" className={chip(listKind === 'room')} onClick={() => setListKind('room')}>{th ? 'ห้อง' : 'Rooms'}</button>
            <button type="button" className={chip(listKind === 'equipment')} onClick={() => setListKind('equipment')}>{th ? 'อุปกรณ์' : 'Equipment'}</button>
            <button type="button" className={chip(showPast)} onClick={() => setShowPast(!showPast)}>{th ? 'รวมที่ผ่านมาแล้ว' : 'Include past'}</button>
          </div>
          {bookings.length > 0 && (
            <div className="flex gap-2">
              <button type="button" onClick={() => doExport('xlsx')} className={outline}>Excel</button>
              <button type="button" onClick={() => doExport('csv')} className={outline}>CSV</button>
            </div>
          )}
          {listShown.length === 0 && <div className={cn(card, "text-sm font-bold text-center py-8", dark ? "text-slate-400" : "text-slate-500")}>{th ? 'ยังไม่มีรายการจอง' : 'No bookings'}</div>}
          {listShown.map((b) => (
            <div key={b.id} className={cn(card, b.date < today && "opacity-60")}>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={cn("font-black text-sm", dark ? "text-slate-100" : "text-purple-950")}>{b.resource}</span>
                <span className={cn("px-1.5 py-0.5 rounded-md border text-[10px] font-bold", dark ? "border-slate-700 text-slate-300" : "border-purple-200 text-purple-700")}>{b.kind === 'room' ? (th ? 'ห้อง' : 'Room') : (th ? 'อุปกรณ์ × ' : 'Equipment × ') + b.qty}</span>
              </div>
              <div className={cn("text-[11px] font-bold mt-0.5", dark ? "text-slate-400" : "text-slate-500")}>{fmtEventDate(b.date, lang) + ' · ' + (th ? 'คาบ ' : 'P') + b.periods.join(', ') + (b.periods.length && timeOf(b.periods[0]) ? ' (' + timeOf(b.periods[0]) + (b.periods.length > 1 ? ' …' : '') + ')' : '')}</div>
              <div className={cn("text-xs mt-1 font-bold", dark ? "text-slate-300" : "text-slate-600")}>{b.who + ' — ' + b.purpose}</div>
              {b.note && <div className={cn("text-xs mt-0.5 whitespace-pre-line break-words", dark ? "text-slate-400" : "text-slate-500")}>{b.note}</div>}
              <div className="flex items-center gap-2 mt-2">
                {confirm === 'b' + b.id ? (
                  <>
                    <button type="button" onClick={() => removeDoc('bookings', b.id)} className="text-xs font-black text-rose-500">{th ? 'ยืนยันยกเลิกการจอง' : 'Confirm cancel'}</button>
                    <button type="button" onClick={() => setConfirm(null)} className={cn("text-xs font-bold", dark ? "text-slate-400" : "text-slate-500")}>{th ? 'ไม่ยกเลิก' : 'Keep'}</button>
                  </>
                ) : (
                  <button type="button" onClick={() => { setDelErr(null); setConfirm('b' + b.id); }} className={cn("text-xs font-bold", dark ? "text-slate-400 hover:text-rose-300" : "text-slate-400 hover:text-rose-500")}>{th ? 'ยกเลิกการจอง' : 'Cancel booking'}</button>
                )}
              </div>
            </div>
          ))}
        </>
      )}

      {resForm && <AdminResourceForm initial={resForm.item} kind={resForm.kind} existing={resources} dark={dark} th={th} user={user} onClose={() => setResForm(null)} ghost={ghost} />}
      {bookForm && <AdminBookingForm kind={bookForm.kind} resource={bookForm.resource} qtyMax={bookForm.qtyMax} presetDate={date} presetPeriods={bookForm.kind === 'room' ? pick : []} periodOptions={periodOptions} bookings={bookings} roomOccupied={roomOccupied} dark={dark} th={th} user={user} accessToken={accessToken} onClose={() => setBookForm(null)} ghost={ghost} lang={lang} />}
    </div>
  );
}

function AdminToolbox({
  teacherData,
  scheduleData,
  normalizeDate,
  semesterLabelText,
  semesterId,
  teacherSheetId,
  accessToken,
  onSyncedToSheet,
  theme,
  lang,
  user,
}: {
  teacherData: any;
  scheduleData: any;
  normalizeDate: (s: string) => string;
  semesterLabelText: string;
  semesterId: string;
  teacherSheetId?: string;
  accessToken?: string | null;
  onSyncedToSheet?: () => void;
  theme: string;
  lang: string;
  user: any;
}) {
  const th = lang === 'th';
  const dark = theme === 'dark';
  const [sec, setSec] = useState<string>('quick-eval');
  const [evalPrefill, setEvalPrefill] = useState<QuickEvalPrefill | null>(null);
  const secs: { k: string; th: string; en: string }[] = [
    { k: 'quick-eval', th: 'บันทึกนิเทศในแอป', en: 'Quick Evaluation' },
    { k: 'coverage', th: 'ติดตาม & นัดนิเทศ', en: 'Coverage & Planner' },
    { k: 'assistant', th: 'ผู้ช่วยเอกสาร AI', en: 'AI document helper' },
    { k: 'library', th: 'คลังเอกสาร', en: 'Document library' },
    { k: 'forms', th: 'แบบฟอร์มโรงเรียน', en: 'School forms' },
    { k: 'summary', th: 'สรุปผลประเมิน', en: 'Evaluation summary' },
    { k: 'hours', th: 'ชั่วโมงสอน', en: 'Teaching hours' },
    { k: 'subs', th: 'สอนแทน/แลกคาบ', en: 'Substitutions' },
    { k: 'booking', th: 'จองห้อง/อุปกรณ์', en: 'Room & equipment' },
  ];
  return (
    <div className="flex flex-col gap-4 text-left">
      <div className={cn("rounded-2xl sm:rounded-[2rem] border p-4 sm:p-5 flex flex-col gap-3.5", dark ? "bg-slate-900 border-slate-800" : "bg-white border-indigo-100/80 shadow-sm")}>
        <h2 className={cn("text-lg sm:text-2xl font-black tracking-tight flex items-center gap-3", dark ? "text-slate-100" : "text-purple-900")}>
          <span className={cn("w-10 h-10 rounded-2xl flex items-center justify-center shrink-0", dark ? "bg-indigo-500/15 text-indigo-300" : "bg-indigo-50 text-indigo-600")}><FolderOpen className="w-5 h-5" /></span>
          <span>{th ? 'เครื่องมือครู' : 'Teacher toolbox'}<span className={cn("block text-xs font-semibold mt-0.5", dark ? "text-slate-400" : "text-slate-500")}>{th ? 'เฉพาะแอดมิน' : 'Admin only'}</span></span>
        </h2>
        <div className="flex flex-wrap gap-1.5">
          {secs.map((s) => (
            <button key={s.k} type="button" onClick={() => setSec(s.k)}
              className={cn("px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-bold cursor-pointer transition-colors", sec === s.k ? "bg-indigo-600 border-indigo-600 text-white shadow-xs" : (dark ? "border-slate-700 text-slate-300 hover:bg-slate-800" : "border-indigo-200/80 text-indigo-700 hover:bg-indigo-50"))}>
              {th ? s.th : s.en}
            </button>
          ))}
        </div>
      </div>
      {sec === 'quick-eval' && (
        <AdminQuickEvaluationForm
          teacherData={teacherData}
          scheduleData={scheduleData}
          semesterId={semesterId}
          teacherSheetId={teacherSheetId}
          accessToken={accessToken}
          onSyncedToSheet={onSyncedToSheet}
          theme={theme}
          lang={lang}
          user={user}
          prefill={evalPrefill}
          onClearPrefill={() => setEvalPrefill(null)}
        />
      )}
      {sec === 'coverage' && (
        <AdminSupervisionCoveragePlanner
          teacherData={teacherData}
          scheduleData={scheduleData}
          normalizeDate={normalizeDate}
          semesterId={semesterId}
          theme={theme}
          lang={lang}
          user={user}
          accessToken={accessToken}
          onStartQuickEval={(prefill) => {
            setEvalPrefill(prefill);
            setSec('quick-eval');
          }}
        />
      )}
      {sec === 'assistant' && <AdminDocAssistant theme={theme} lang={lang} />}
      {sec === 'library' && <AdminDocLibrary theme={theme} lang={lang} user={user} accessToken={accessToken} />}
      {sec === 'forms' && <AdminDocLibrary theme={theme} lang={lang} user={user} accessToken={accessToken} fixedCat="form" />}
      {sec === 'summary' && <AdminEvalSummary teacherData={teacherData} normalizeDate={normalizeDate} semesterLabelText={semesterLabelText} theme={theme} lang={lang} />}
      {sec === 'hours' && <AdminHours scheduleData={scheduleData} theme={theme} lang={lang} />}
      {sec === 'subs' && <AdminSubLog scheduleData={scheduleData} theme={theme} lang={lang} user={user} accessToken={accessToken} />}
      {sec === 'booking' && <AdminBookingPanel scheduleData={scheduleData} theme={theme} lang={lang} user={user} accessToken={accessToken} />}
    </div>
  );
}

function QuickAiAnswer({ question, lang, theme, ctx, semester }: { question: string; lang: string; theme: string; ctx: any; semester: any }) {
  const th = lang === 'th';
  const dark = theme === 'dark';
  const [state, setState] = useState<{ status: string; text: string }>({ status: 'loading', text: '' });
  useEffect(() => {
    const ac = new AbortController();
    setState({ status: 'loading', text: '' });
    (async () => {
      try {
        const authHeaders = await getAuthHeaders();
        const q = question.slice(0, 1500) + (th ? '\n\n(ตอบสั้นๆ กระชับ ไม่เกิน 8 บรรทัด)' : '\n\n(Keep the answer short, at most 8 lines.)');
        const res = await fetch('/api/chat', {
          method: 'POST',
          signal: ac.signal,
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({ history: [{ role: 'user', parts: [{ text: q }] }], dataContext: ctx, lang, semester }),
        });
        if (res.status === 401) { setState({ status: 'error', text: th ? 'เซสชันหมดอายุ กรุณาออกจากระบบแล้วเข้าใหม่' : 'Session expired. Please sign in again.' }); return; }
        if (res.status === 403) { setState({ status: 'error', text: th ? 'AI ใช้ได้เฉพาะแอดมิน' : 'AI is for the admin only.' }); return; }
        if (res.status === 429) { setState({ status: 'error', text: th ? 'ถามถี่เกินไป รอสักครู่แล้วลองใหม่' : 'Too many requests. Please wait a moment.' }); return; }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data: any = await res.json();
        setState({ status: 'done', text: typeof data?.reply === 'string' && data.reply ? data.reply : (th ? 'AI ยังตอบไม่ได้ ลองถามใหม่อีกครั้ง' : 'No answer. Please try again.') });
      } catch (e: any) {
        if (e?.name === 'AbortError') return;
        setState({ status: 'error', text: th ? 'เรียก AI ไม่สำเร็จ ลองใหม่อีกครั้ง' : 'AI request failed. Please try again.' });
      }
    })();
    return () => ac.abort();
  }, [question]);
  return (
    <div className={cn("rounded-2xl p-2.5 text-[11px] space-y-1.5", dark ? "bg-purple-500/10 border border-purple-400/20" : "bg-purple-50 border border-purple-200")}>
      <div className={cn("flex items-center gap-1 text-[10px] font-black uppercase tracking-wider", dark ? "text-purple-300" : "text-purple-600")}>
        <Sparkles className={cn("w-3 h-3", state.status === 'loading' && "animate-pulse")} />
        {state.status === 'loading' ? (th ? 'AI กำลังคิด…' : 'AI is thinking…') : (th ? 'ตอบโดย AI' : 'Answered by AI')}
      </div>
      {state.status === 'done' && (
        <div className="font-medium leading-snug [&_p]:mb-1.5 [&_ul]:list-disc [&_ul]:pl-4 [&_ol]:list-decimal [&_ol]:pl-4 [&_strong]:font-black">
          <Markdown>{state.text}</Markdown>
        </div>
      )}
      {state.status === 'error' && <div className="font-bold text-rose-500">{state.text}</div>}
    </div>
  );
}

export default function Dashboard({ accessToken, user, lang, setLang, theme, setTheme }: DashboardProps) {
  const t = translations[lang];
  const quickBoundsRef = useRef<HTMLDivElement>(null);
  const quickDragged = useRef(false);
  const [windowWidth, setWindowWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1200);
  const [windowHeight, setWindowHeight] = useState(typeof window !== 'undefined' ? window.innerHeight : 800);

  const [displayZoom, setDisplayZoom] = useState<number>(() => {
    const stored = localStorage.getItem('workloop_display_zoom');
    return stored ? parseFloat(stored) : 1.0;
  });

  useEffect(() => {
    document.documentElement.style.setProperty('--display-zoom', displayZoom.toString());
    localStorage.setItem('workloop_display_zoom', displayZoom.toString());
  }, [displayZoom]);

  useEffect(() => {
    const handleResize = () => {
      setWindowWidth(window.innerWidth);
      setWindowHeight(window.innerHeight);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  const toggleFullscreen = () => {
    try {
      triggerHaptic();
    } catch (e) {}
    
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch((err) => {
        console.error(`Error attempting to enable fullscreen: ${err.message}`);
      });
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  const isMobile = windowWidth < 640;
  const isPhoneLandscape = windowWidth >= 520 && windowWidth < 1024 && windowHeight <= 500;
  const isPhoneBento = isMobile || isPhoneLandscape;
  const isTablet = !isPhoneLandscape && windowWidth >= 640 && windowWidth < 1024;

  const {
    semesters,
    selectedId: selectedSemesterId,
    setSelectedId: setSelectedSemesterId,
    selected: selectedSemester,
    latestId,
    allSemesters
  } = useSemesters(accessToken);

  const teacherId = selectedSemester.teacherSheetId;
  const studentId = selectedSemester.studentSheetId;
  const studentGid = selectedSemester.studentGid;
  const scheduleId = selectedSemester.scheduleSheetId;
  const scheduleGid = selectedSemester.scheduleGid;
  const studentImagesFolderId = selectedSemester.studentImagesFolderId;

  const [isManageSemestersOpen, setIsManageSemestersOpen] = useState(false);
  const [isManageHubOpen, setIsManageHubOpen] = useState(false);
  const [manageEditId, setManageEditId] = useState<string | null>(null);

  const getCommentTargetId = (rowNum: number | string) =>
    selectedSemester.id === '2569-1' ? String(rowNum) : `${selectedSemester.id}_${rowNum}`;

  const chatbotSemester = useMemo(() => ({
    id: selectedSemester.id,
    label: semesterLabel(selectedSemester, lang),
    teacherSheetId: selectedSemester.teacherSheetId,
    studentSheetId: selectedSemester.studentSheetId,
    studentGid: selectedSemester.studentGid || '',
  }), [selectedSemester, lang]);

  // Stale request protection
  const loadRequestIdRef = useRef<number>(0);

  // Synchronous cache loader for 0ms visual load response
  const getLocalSheetCache = (sheetId: string, gid?: string): SpreadsheetData | null => {
    try {
      const cacheKey = `g_sheet_cache_${sheetId}${gid ? `_${gid}` : ''}`;
      const cachedStr = localStorage.getItem(cacheKey);
      if (cachedStr) {
        const parsed = JSON.parse(cachedStr);
        if (parsed && typeof parsed === 'object' && Array.isArray(parsed.values)) {
          return normalizeSpreadsheetRecord({
            ...parsed,
            isCached: true
          });
        }
      }
    } catch (err) {
      console.warn('Error reading synchronous localStorage cache:', err);
    }
    return null;
  };

  const formatTimeAgo = (timestamp?: number) => {
    if (!timestamp) return lang === 'th' ? 'ยังไม่ได้ซิงค์' : 'not synced';
    const diffMs = Date.now() - timestamp;
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    
    if (diffSec < 30) {
      return lang === 'th' ? 'เมื่อครู่นี้' : 'just now';
    }
    if (diffSec < 60) {
      return lang === 'th' ? `${diffSec} วินาทีที่แล้ว` : `${diffSec}s ago`;
    }
    if (diffMin < 60) {
      return lang === 'th' ? `${diffMin} นาทีที่แล้ว` : `${diffMin}m ago`;
    }
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) {
      return lang === 'th' ? `${diffHr} ชม.ที่แล้ว` : `${diffHr}h ago`;
    }
    const date = new Date(timestamp);
    return date.toLocaleTimeString(lang === 'th' ? 'th-TH' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
  };

  const [teacherData, setTeacherData] = useState<SpreadsheetData | null>(() => getLocalSheetCache(teacherId));
  const [studentData, setStudentData] = useState<SpreadsheetData | null>(() => getLocalSheetCache(studentId, studentGid));
  const [scheduleData, setScheduleData] = useState<SpreadsheetData | null>(() => getLocalSheetCache(scheduleId, scheduleGid));
  const [data, setData] = useState<SpreadsheetData | null>(() => {
    const storedViewMode = 'teacher' as 'teacher' | 'student'; // always start in the teacher view
    return storedViewMode === 'teacher' ? getLocalSheetCache(teacherId) : getLocalSheetCache(studentId, studentGid);
  });
  const [scheduleLoading, setScheduleLoading] = useState<boolean>(false);
  const [loading, setLoading] = useState(() => {
    const storedViewMode = 'teacher' as 'teacher' | 'student'; // always start in the teacher view
    const cached = storedViewMode === 'teacher' ? getLocalSheetCache(teacherId) : getLocalSheetCache(studentId, studentGid);
    return !cached; // Bypass fullscreen spinner completely if cached copy exists
  });
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncChecked, setLastSyncChecked] = useState<number>(Date.now());
  const [studentDriveImages, setStudentDriveImages] = useState<any[]>([]);
  const [driveImagesLoading, setDriveImagesLoading] = useState<boolean>(false);
  const urlDeepLink = useMemo(() => {
    if (typeof window === 'undefined') return { view: '', teacher: '', month: '' };
    const p = new URLSearchParams(window.location.search);
    return {
      view: (p.get('view') || '').trim().toLowerCase(),
      teacher: (p.get('teacher') || '').trim(),
      month: (p.get('month') || '').trim(),
    };
  }, []);
  const [activeTab, setActiveTab] = useState<'overview' | 'table' | 'schedule' | 'news' | 'honor' | 'report' | 'care' | 'scrollbar' | 'ai-chat' | 'fun' | 'today' | 'calendar' | 'toolbox'>(() =>
    urlDeepLink.view === 'worklog' ? 'care' : 'overview'
  );
  const [showMoreMobileMenu, setShowMoreMobileMenu] = useState<boolean>(false);
  const { events: schoolEvents, error: schoolEventsError } = useSchoolEvents(true);
  const triggerHaptic = () => {
    if (navigator.vibrate) {
      navigator.vibrate(12);
    }
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(65, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.03);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.03);
    } catch (e) {}
  };
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [lastWidthRange, setLastWidthRange] = useState<'mobile' | 'tablet' | 'desktop' | null>(null);

  useEffect(() => {
    const currentRange = windowWidth < 640 ? 'mobile' : (windowWidth < 1024 ? 'tablet' : 'desktop');
    if (currentRange !== lastWidthRange) {
      if (currentRange === 'tablet') {
        setSidebarCollapsed(true);
      } else if (currentRange === 'desktop') {
        setSidebarCollapsed(false);
      }
      setLastWidthRange(currentRange);
    }
  }, [windowWidth, lastWidthRange]);

  // Use fullscreen by default on mobile & tablet upon first user interaction (disabled in Build / dev / iframe preview mode)
  useEffect(() => {
    const isBuildOrPreview = (() => {
      try {
        if ((import.meta as any).env?.DEV) return true;
        if (window.self !== window.top) return true;
        const host = window.location.hostname || '';
        if (host === 'localhost' || host === '127.0.0.1' || host.startsWith('ais-dev-')) return true;
      } catch {
        return true;
      }
      return false;
    })();
    if (isBuildOrPreview) return;

    if (isMobile || isTablet) {
      // First, try immediate request on mount (in case browser allows or loaded in an app context)
      try {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen()
            .then(() => setIsFullscreen(true))
            .catch(() => {});
        }
      } catch (e) {}

      const handleFirstInteraction = () => {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen()
            .then(() => {
              setIsFullscreen(true);
            })
            .catch((err) => {
              console.warn(`Initial auto-fullscreen request yielded: ${err.message}`);
            });
        }
        removeListeners();
      };

      const removeListeners = () => {
        window.removeEventListener('click', handleFirstInteraction);
        window.removeEventListener('touchstart', handleFirstInteraction);
        window.removeEventListener('pointerdown', handleFirstInteraction);
        window.removeEventListener('mousedown', handleFirstInteraction);
      };

      window.addEventListener('click', handleFirstInteraction, { passive: true });
      window.addEventListener('touchstart', handleFirstInteraction, { passive: true });
      window.addEventListener('pointerdown', handleFirstInteraction, { passive: true });
      window.addEventListener('mousedown', handleFirstInteraction, { passive: true });

      return () => {
        removeListeners();
      };
    }
  }, [isMobile, isTablet]);
  const [filterQuery, setFilterQuery] = useState('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState<boolean>(false);
  const [advTeacherFilter, setAdvTeacherFilter] = useState<string>('All');
  const [advClassroomFilter, setAdvClassroomFilter] = useState<string>('All');
  const [advEvaluatorFilter, setAdvEvaluatorFilter] = useState<string>('All');
  const [advQualityFilter, setAdvQualityFilter] = useState<string>('All');
  const [advStartDate, setAdvStartDate] = useState<string>('');
  const [advEndDate, setAdvEndDate] = useState<string>('');
  const [notification, setNotification] = useState<{ type: 'success' | 'error', text: string } | null>(null);
  const [selectedEvaluator, setSelectedEvaluator] = useState<string>('All');
  const [selectedCoTeacher, setSelectedCoTeacher] = useState<string>('All');
  const [selectedTrackerTeacher, setSelectedTrackerTeacher] = useState<string>('All');
  const [selectedDailyDate, setSelectedDailyDate] = useState<string | null>(() => {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  });
  const [trackerTimeFilter, setTrackerTimeFilter] = useState<'Today' | 'Weekly' | 'Monthly' | 'All'>('All');
  const [radarTimeFilter, setRadarTimeFilter] = useState<'Today' | 'Weekly' | 'Monthly' | 'All'>('All');
  const [radarDisplayMode, setRadarDisplayMode] = useState<'both' | 'overall' | 'barchart'>('both');
  const [selectedRadarTeacher, setSelectedRadarTeacher] = useState<string>('All');
  const [selectedAspectDetail, setSelectedAspectDetail] = useState<any | null>(null);
  const [hoveredAspectIndex, setHoveredAspectIndex] = useState<number | null>(null);
  const [selectedGalleryTeacher, setSelectedGalleryTeacher] = useState<string>('All');
  const [selectedGalleryDate, setSelectedGalleryDate] = useState<string>('All');
  const [searchGalleryQuery, setSearchGalleryQuery] = useState<string>('');
  const [selectedGalleryImageItem, setSelectedGalleryImageItem] = useState<any | null>(null);
  const [now, setNow] = useState(new Date());
  const [viewMode, setViewMode] = useState<'teacher' | 'student'>('teacher'); // always start in the teacher view; the user switches by hand
  const teacherImagesFolderId = selectedSemester.teacherImagesFolderId;
  const activeImagesFolderId = viewMode === 'student' ? studentImagesFolderId : teacherImagesFolderId;
  const [spreadsheetId, setSpreadsheetId] = useState<string>(
    viewMode === 'teacher' ? teacherId : studentId
  );
  
  const spreadsheetLink = viewMode === 'teacher'
    ? `https://docs.google.com/spreadsheets/d/${teacherId}/edit`
    : `https://docs.google.com/spreadsheets/d/${studentId}/edit?resourcekey=&gid=${studentGid || ''}#gid=${studentGid || ''}`;
  
  // News State
  const [news, setNews] = useState<NewsPost[]>([]);
  const [unreadNews, setUnreadNews] = useState<boolean>(false);
  const [showNewsPopup, setShowNewsPopup] = useState(false);
  const [isPostingNews, setIsPostingNews] = useState(false);
  const [editNewsId, setEditNewsId] = useState<string | null>(null);
  const [editNewsDraft, setEditNewsDraft] = useState<{ title: string; content: string }>({ title: '', content: '' });
  const [confirmDelNewsId, setConfirmDelNewsId] = useState<string | null>(null);
  const [newsBusy, setNewsBusy] = useState<boolean>(false);
  const [newPost, setNewPost] = useState({ title: '', content: '', important: false });
  const [printingSectionId, setPrintingSectionId] = useState<'teacher' | 'student' | null>(null);
  const [isReauthorizing, setIsReauthorizing] = useState(false);
  const [hasSyncError, setHasSyncError] = useState(false);
  const [isAuthIssue, setIsAuthIssue] = useState(false);
  const [syncErrorDetail, setSyncErrorDetail] = useState('');

  // Comment Likes real-time synchronization
  const [allCommentLikes, setAllCommentLikes] = useState<CommentLike[]>([]);

  const commentLikes = useMemo(() => {
    const semId = selectedSemester.id;
    return allCommentLikes.filter((like: any) => {
      const likeSem = like.semesterId ?? '2569-1';
      return likeSem === semId;
    });
  }, [allCommentLikes, selectedSemester.id]);
  const [currentHour, setCurrentHour] = useState(new Date().getHours());
  const [greetingIndex, setGreetingIndex] = useState(0);

  const DASHBOARD_GREETINGS = [
    { th: "ร่วมสร้างสรรค์อนาคต 🚀", en: "Empowering minds 🚀" },
    { th: "เตรียมพร้อมเพื่อศิษย์ 🎯", en: "Fostering success 🎯" },
    { th: "คลาสเรียนเปี่ยมคุณค่า ✨", en: "Inspiring classes ✨" },
    { th: "พัฒนาอย่างต่อเนื่อง 📚", en: "Continuous growth 📚" },
    { th: "ก้าวหน้าไปด้วยกัน 🌟", en: "Elevating together 🌟" },
    { th: "ส่งเสริมการเรียนรู้ ❤️", en: "Spreading joy ❤️" }
  ];

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentHour(new Date().getHours());
    }, 60000);
    return () => clearInterval(timer);
  }, []);



  useEffect(() => {
    const rotationTimer = setInterval(() => {
      setGreetingIndex(prev => (prev + 1) % DASHBOARD_GREETINGS.length);
    }, 5000); // rotates every 5 seconds
    return () => clearInterval(rotationTimer);
  }, []);

  const getDashboardBlobStyles = () => {
    const activeGreeting = lang === 'th' ? DASHBOARD_GREETINGS[greetingIndex].th : DASHBOARD_GREETINGS[greetingIndex].en;
    if (currentHour >= 6 && currentHour < 11) {
      return {
        blob1: theme === 'dark' ? "bg-amber-500/10" : "bg-amber-400/25",
        blob2: theme === 'dark' ? "bg-orange-500/10" : "bg-orange-400/25",
        blob3: theme === 'dark' ? "bg-yellow-500/10" : "bg-yellow-300/20",
        blob4: theme === 'dark' ? "bg-amber-600/10" : "bg-amber-300/25",
        badge: theme === 'dark' ? "text-amber-400 bg-amber-950/40 border-amber-900/40" : "text-amber-700 bg-amber-50 border-amber-100",
        greeting: activeGreeting
      };
    } else if (currentHour >= 11 && currentHour < 17) {
      return {
        blob1: theme === 'dark' ? "bg-sky-500/10" : "bg-sky-400/25",
        blob2: theme === 'dark' ? "bg-emerald-500/10" : "bg-emerald-400/25",
        blob3: theme === 'dark' ? "bg-teal-500/10" : "bg-teal-300/20",
        blob4: theme === 'dark' ? "bg-cyan-500/10" : "bg-cyan-300/25",
        badge: theme === 'dark' ? "text-sky-400 bg-sky-950/40 border-sky-900/40" : "text-sky-700 bg-sky-50 border-sky-100",
        greeting: activeGreeting
      };
    } else if (currentHour >= 17 && currentHour < 24) {
      return {
        blob1: theme === 'dark' ? "bg-purple-500/10" : "bg-purple-400/25",
        blob2: theme === 'dark' ? "bg-pink-500/10" : "bg-pink-400/25",
        blob3: theme === 'dark' ? "bg-indigo-500/10" : "bg-indigo-300/20",
        blob4: theme === 'dark' ? "bg-fuchsia-400/10" : "bg-fuchsia-300/25",
        badge: theme === 'dark' ? "text-purple-400 bg-purple-950/40 border-purple-900/40" : "text-purple-700 bg-purple-50 border-purple-100",
        greeting: activeGreeting
      };
    } else {
      return {
        blob1: theme === 'dark' ? "bg-indigo-950/15" : "bg-indigo-200/25",
        blob2: theme === 'dark' ? "bg-violet-950/20" : "bg-violet-200/25",
        blob3: theme === 'dark' ? "bg-slate-900/15" : "bg-slate-200/20",
        blob4: theme === 'dark' ? "bg-purple-950/15" : "bg-purple-200/25",
        badge: theme === 'dark' ? "text-indigo-400 bg-indigo-950/50 border-indigo-900/50" : "text-indigo-700 bg-indigo-50 border-indigo-100",
        greeting: activeGreeting
      };
    }
  };

  const currentThemeVibe = getDashboardBlobStyles();

  useEffect(() => {
    const q = query(collection(db, 'comment_likes'), limit(500));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const likesData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as CommentLike[];
      setAllCommentLikes(likesData);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'comment_likes', user?.uid, user?.email);
    });

    return () => unsubscribe();
  }, [user]);

  const toggleCommentLike = async (rowNum: number) => {
    if (!user?.uid) return;
    const isLegacy = selectedSemester.id === '2569-1';
    const likeDocId = isLegacy
      ? `comment_${rowNum}_user_${user.uid}`
      : `comment_${selectedSemester.id}_${rowNum}_user_${user.uid}`;
    const docRef = doc(db, 'comment_likes', likeDocId);
    
    const userLike = commentLikes.find(like => like.rowNum === rowNum && like.userId === user.uid);
    const alreadyLiked = !!userLike;
    
    try {
      if (alreadyLiked) {
        const targetDocRef = userLike?.id ? doc(db, 'comment_likes', userLike.id) : docRef;
        await deleteDoc(targetDocRef);
      } else {
        const payload: any = {
          rowNum,
          userId: user.uid,
          userEmail: user.email || '',
          userName: user.displayName || 'User',
          createdAt: serverTimestamp()
        };
        if (!isLegacy) {
          payload.semesterId = selectedSemester.id;
        }
        await setDoc(docRef, payload);
      }
    } catch (err) {
      handleFirestoreError(err, alreadyLiked ? OperationType.DELETE : OperationType.CREATE, `comment_likes/${likeDocId}`, user.uid, user.email);
    }
  };

  // Reactions real-time synchronization
  const [allReactions, setAllReactions] = useState<Reaction[]>([]);

  const reactions = useMemo(() => {
    const semId = selectedSemester.id;
    return allReactions.filter(r => {
      if (r.targetType === 'news') return true;
      if (r.targetType === 'comment') {
        const isLegacyDigits = /^\d+$/.test(r.targetId);
        if (isLegacyDigits) {
          return semId === '2569-1';
        }
        return r.targetId.startsWith(`${semId}_`);
      }
      return false;
    });
  }, [allReactions, selectedSemester.id]);

  useEffect(() => {
    const q = query(collection(db, 'reactions'), limit(500));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const reactionsData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Reaction[];
      setAllReactions(reactionsData);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'reactions', user?.uid, user?.email);
    });

    return () => unsubscribe();
  }, [user]);

  const toggleReaction = async (targetId: string, targetType: 'news' | 'comment', emoji: string) => {
    if (!user?.uid) return;
    
    // Deterministic id to allow direct toggling
    const reactionId = `${targetType}_${targetId}_${emoji.trim()}_${user.uid}`.replace(/[^a-zA-Z0-9_-]/g, '_');
    const docRef = doc(db, 'reactions', reactionId);

    const alreadyReacted = reactions.some(
      r => r.targetId === targetId && r.targetType === targetType && r.emoji === emoji && r.userId === user.uid
    );

    try {
      if (alreadyReacted) {
        await deleteDoc(docRef);
      } else {
        await setDoc(docRef, {
          targetId,
          targetType,
          emoji,
          userId: user.uid,
          userEmail: user.email || '',
          userName: user.displayName || 'User',
          createdAt: serverTimestamp()
        });
      }
    } catch (err) {
      handleFirestoreError(err, alreadyReacted ? OperationType.DELETE : OperationType.CREATE, `reactions/${reactionId}`, user.uid, user.email);
    }
  };

  useEffect(() => {
    if (news.length === 0) {
      setUnreadNews(false);
      return;
    }

    if (activeTab === 'news') {
      const latestPostId = news[0]?.id;
      if (latestPostId) {
        localStorage.setItem('last_read_news_id', latestPostId);
      }
      setUnreadNews(false);
    } else {
      const latestPostId = news[0]?.id;
      const lastReadId = localStorage.getItem('last_read_news_id');
      if (latestPostId && latestPostId !== lastReadId) {
        setUnreadNews(true);
      } else {
        setUnreadNews(false);
      }
    }
  }, [news, activeTab]);

  useEffect(() => {
    const newId = viewMode === 'teacher' ? teacherId : studentId;
    
    setSpreadsheetId(newId);
    
    // Update active data immediately if it's already in cache
    if (viewMode === 'teacher' && teacherData) setData(teacherData);
    else if (viewMode === 'student' && studentData) setData(studentData);
    else setData(null); 
    
    // Reset all context-specific filters so they don't carry over stale values
    setSelectedTrackerTeacher('All');
    setSelectedRadarTeacher('All');
    setSelectedAspectDetail(null);
    setSelectedEvaluator('All');
    setSelectedCoTeacher('All');
    setSelectedDailyDate(() => {
      const today = new Date();
      const yyyy = today.getFullYear();
      const mm = String(today.getMonth() + 1).padStart(2, '0');
      const dd = String(today.getDate()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}`;
    });
  }, [viewMode, teacherId, studentId, teacherData, studentData]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (activeTab === 'news') {
      const element = document.getElementById('news-board-section');
      if (element) {
        element.scrollIntoView({ behavior: 'smooth' });
      }
    } else if (activeTab === 'table') {
      const element = document.getElementById('spreadsheet-section');
      if (element) {
        element.scrollIntoView({ behavior: 'smooth' });
      }
    } else if (activeTab === 'schedule') {
      const element = document.getElementById('schedule-section');
      if (element) {
        element.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }, [activeTab]);

  const isClassActive = (day: string, timeRange: string) => {
    const daysMap: { [key: number]: string } = {
      1: 'จันทร์',
      2: 'อังคาร',
      3: 'พุธ',
      4: 'พฤหัสบดี',
      5: 'ศุกร์',
    };
    
    const currentDayName = daysMap[now.getDay()];
    if (!currentDayName || !day.includes(currentDayName)) return false;

    const [start, end] = timeRange.split('-');
    if (!start || !end) return false;

    const parseTime = (t: string) => {
      const [h, m] = t.split('.').map(Number);
      const d = new Date(now);
      d.setHours(h, m || 0, 0, 0);
      return d;
    };

    const startTime = parseTime(start.trim());
    const endTime = parseTime(end.trim());

    return now >= startTime && now <= endTime;
  };

  const PERIODS = [
    { id: '1', time: '08.30-09.20' },
    { id: '2', time: '09.20-10.10' },
    { id: '3', time: '10.10-11.00' },
    { id: '4', time: '11.00-11.50' },
    { id: '5', time: '11.50-12.40' },
    { id: '6', time: '12.40-13.30' },
    { id: '7', time: '13.30-14.20' },
    { id: '8', time: '14.20-15.10' },
    { id: '9', time: '15.10-16.00' },
    { id: '10', time: '16.00-16.50' },
  ];

  useEffect(() => {
    const q = query(collection(db, 'news'), orderBy('createdAt', 'desc'), limit(100));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const newsData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as NewsPost[];
      setNews(newsData);
      
      // Show popup if there's important news and session hasn't seen it
      const importantNews = newsData.filter(n => n.important);
      if (importantNews.length > 0) {
        const lastSeen = sessionStorage.getItem('last_seen_news');
        if (lastSeen !== importantNews[0].id) {
          setShowNewsPopup(true);
          sessionStorage.setItem('last_seen_news', importantNews[0].id);
        }
      }
    }, (error) => {
      console.warn('Error reading news from Firestore:', error);
    });

    return () => unsubscribe();
  }, []);

  const handlePostNews = async () => {
    if (!newPost.title || !newPost.content) return;
    setIsPostingNews(true);
    try {
      await addDoc(collection(db, 'news'), {
        title: newPost.title,
        content: newPost.content,
        important: newPost.important,
        authorName: user?.displayName || 'Admin',
        authorId: user?.uid,
        createdAt: serverTimestamp()
      });
      setNewPost({ title: '', content: '', important: false });
      setNotification({ type: 'success', text: 'News posted successfully!' });
    } catch (e) {
      console.error(e);
      setNotification({ type: 'error', text: 'Failed to post news' });
    } finally {
      setIsPostingNews(false);
      setTimeout(() => setNotification(null), 3000);
    }
  };

  const handleSaveNewsEdit = async (id: string) => {
    const ti = editNewsDraft.title.trim();
    const co = editNewsDraft.content.trim();
    if (!ti || !co || ti.length > 200 || co.length > 5000) {
      setNotification({ type: 'error', text: lang === 'th' ? 'หัวข้อต้องไม่เกิน 200 ตัวอักษร เนื้อหาไม่เกิน 5,000 และห้ามว่าง' : 'Title max 200, content max 5000, neither empty' });
      setTimeout(() => setNotification(null), 3000);
      return;
    }
    setNewsBusy(true);
    try {
      await setDoc(doc(db, 'news', id), { title: ti, content: co }, { merge: true });
      setEditNewsId(null);
      setNotification({ type: 'success', text: lang === 'th' ? 'แก้ไขข่าวแล้ว' : 'News updated' });
    } catch (e) {
      console.error(e);
      setNotification({ type: 'error', text: lang === 'th' ? 'แก้ไขข่าวไม่สำเร็จ' : 'Failed to update news' });
    } finally {
      setNewsBusy(false);
      setTimeout(() => setNotification(null), 3000);
    }
  };

  const handleDeleteNews = async (id: string) => {
    setNewsBusy(true);
    try {
      await deleteDoc(doc(db, 'news', id));
      setConfirmDelNewsId(null);
      setNotification({ type: 'success', text: lang === 'th' ? 'ลบข่าวแล้ว' : 'News deleted' });
    } catch (e) {
      console.error(e);
      setNotification({ type: 'error', text: lang === 'th' ? 'ลบข่าวไม่สำเร็จ' : 'Failed to delete news' });
    } finally {
      setNewsBusy(false);
      setTimeout(() => setNotification(null), 3000);
    }
  };

  const openEvaluationForm = () => {
    const url = getEvaluationFormUrl(selectedSemester);
    if (!url) {
      setNotification({ type: 'error', text: lang === 'th' ? 'ยังไม่ได้ตั้งลิงก์แบบประเมินของภาคเรียนนี้ ตั้งได้ที่เมนูจัดการภาคเรียน' : 'No evaluation form link is set for this semester. Set it in Manage Semesters.' });
      setTimeout(() => setNotification(null), 4000);
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const triggerPrintSpreadsheet = (section: 'teacher' | 'student') => {
    // window.print() is blocked inside sandboxed previews, so use the PDF preview dialog instead.
    if (section === 'teacher') handleExportCustom(teacherData, 'pdf', 'Teacher_Performance_Data');
    else handleExportCustom(studentData, 'pdf', 'Student_Assignment_Data');
  };

  const handleExportAsImage = async (elementId: string, filename: string) => {
    setNotification({ type: 'success', text: lang === 'th' ? 'กำลังเตรียมรูปภาพ...' : 'Preparing image...' });
    setTimeout(async () => {
      const element = document.getElementById(elementId);
      if (!element) {
        setNotification({ type: 'error', text: lang === 'th' ? 'ไม่พบพื้นที่ข้อมูลสำหรับแสดงผล' : 'Target element not found' });
        return;
      }
      try {
        const canvas = await captureElementToCanvas(element, {
          backgroundColor: theme === 'dark' ? '#0f172a' : '#ffffff',
          scale: 2,
          cloneFix: (doc) => {
            const root = doc.getElementById(elementId);
            if (!root) return;
            root.querySelectorAll<HTMLElement>('.print\\:hidden').forEach((n) => {
              n.style.display = 'none';
            });
            root.querySelectorAll<HTMLElement>('h2, h3, h4, p, span, div').forEach((n) => {
              const cls = typeof n.className === 'string' ? n.className : '';
              if (cls.includes('truncate')) {
                n.style.overflow = 'visible';
                n.style.whiteSpace = 'normal';
                n.style.textOverflow = 'clip';
                n.style.lineHeight = '1.45';
              }
            });
          },
        });
        const blob = await canvasToPngBlob(canvas);
        setNotification(null);
        requestExport({
          filename: filename + '.png',
          blob,
          title: lang === 'th' ? 'ตัวอย่างรูปภาพรายงานก่อนดาวน์โหลด' : 'Report image preview before download'
        });
      } catch (error) {
        console.error('Image export failed:', error);
        setNotification({ type: 'error', text: (lang === 'th' ? 'ส่งออกรูปภาพล้มเหลว: ' : 'Image export failed: ') + String((error as any)?.message || error).slice(0, 160) });
      } finally {
        setTimeout(() => setNotification(null), 3000);
      }
    }, 150);
  };

  const handleExportCustom = (sheetData: SpreadsheetData | null, format: 'csv' | 'excel' | 'pdf' | 'json', label?: string) => {
    const targetData = sheetData || data;
    if (!targetData || !targetData.values || targetData.values.length === 0) return;

    const prefix = label || targetData.title || 'spreadsheet';
    const fileName = prefix + '_export_' + new Date().toISOString().split('T')[0];
    const previewTitle = lang === 'th'
      ? 'ตัวอย่างไฟล์ก่อนดาวน์โหลด (' + format.toUpperCase() + ')'
      : 'Preview before download (' + format.toUpperCase() + ')';

    try {
      if (format === 'csv') {
        requestExport({ filename: fileName + '.csv', blob: rowsToCsvBlob(targetData.values), title: previewTitle, previewRows: targetData.values });
      } else if (format === 'excel') {
        requestExport({ filename: fileName + '.xlsx', blob: rowsToXlsxBlob(targetData.values, 'Data'), title: previewTitle, previewRows: targetData.values });
      } else if (format === 'json') {
        const headers = targetData.values[0];
        const rows = targetData.values.slice(1);
        const jsonData = rows.map(row => {
          const obj: any = {};
          headers.forEach((h, i) => {
            obj[h] = row[i];
          });
          return obj;
        });
        requestExport({
          filename: fileName + '.json',
          blob: jsonToBlob(jsonData),
          title: previewTitle,
          previewText: JSON.stringify(jsonData.slice(0, 5), null, 2)
        });
      } else if (format === 'pdf') {
        // Thai text is kept as real Thai: the table is drawn by the browser and placed on A4 pages (see rowsToPdfBlob)
        const pdfRows = targetData.values;
        const pdfTitle = (lang === 'th' ? 'รายงานข้อมูล: ' : 'Data report: ') + prefix.replace(/_/g, ' ');
        rowsToPdfBlob(pdfRows, { title: pdfTitle, subtitle: new Date().toISOString().split('T')[0] })
          .then((pdfBlob) => requestExport({
            filename: fileName + '.pdf',
            blob: pdfBlob,
            title: previewTitle,
            previewRows: pdfRows,
            note: lang === 'th'
              ? 'ไฟล์ PDF แสดงภาษาไทยตามจริง (ตารางถูกวาดเป็นภาพบนหน้ากระดาษ จึงเลือกคัดลอกข้อความในไฟล์ไม่ได้)'
              : 'The PDF keeps Thai text (the table is drawn as a picture on each page, so text in the file cannot be selected).'
          }))
          .catch((err) => reportExportError((lang === 'th' ? 'สร้างไฟล์ PDF ไม่สำเร็จ: ' : 'Could not create the PDF: ') + (err instanceof Error ? err.message : String(err))));
      }
    } catch (error) {
      console.error('Export error:', error);
      setNotification({ type: 'error', text: lang === 'th' ? 'ส่งออกไม่สำเร็จ' : 'Export failed' });
      setTimeout(() => setNotification(null), 3000);
    }
  };

  const handleExport = (format: 'csv' | 'excel' | 'pdf' | 'json') => {
    handleExportCustom(data, format);
  };

  // Helper to normalize date string to YYYY-MM-DD
  const normalizeDateStr = (dateStr: string) => {
    if (!dateStr) return '';
    // Remove time part if exists
    let processed = dateStr.toString().trim();
    if (processed.includes(' ')) processed = processed.split(' ')[0];
    
    try {
      // First try native Date if it's already YYYY-MM-DD or standard
      if (processed.match(/^\d{4}-\d{2}-\d{2}$/)) {
        let [y, m, d] = processed.split('-').map(Number);
        if (y > 2400) y -= 543;
        return `${y}-${m.toString().padStart(2, '0')}-${d.toString().padStart(2, '0')}`;
      }

    // 2. Try DD/MM/YY (common in older sheets or shorthand)
    const shortYearMatch = dateStr.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2})$/);
    if (shortYearMatch) {
      const d = parseInt(shortYearMatch[1]);
      const m = parseInt(shortYearMatch[2]);
      let y = parseInt(shortYearMatch[3]);
      y += (y < 50 ? 2000 : (y < 100 ? 1900 : 0));
      return `${y}-${m.toString().padStart(2, '0')}-${d.toString().padStart(2, '0')}`;
    }

    // 3. Handle Thai Month Names (e.g., 19 พ.ค. 2567)
    const thaiMonths = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    const thaiFullMonths = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
    
    for (let i = 0; i < 12; i++) {
       if (dateStr.includes(thaiMonths[i]) || dateStr.includes(thaiFullMonths[i])) {
          const parts = dateStr.split(/\s+/);
          const d = parseInt(parts[0]);
          let y = parseInt(parts[parts.length - 1]);
          if (y > 2400) y -= 543;
          if (y < 100) y += 2000;
          return `${y}-${(i + 1).toString().padStart(2, '0')}-${d.toString().padStart(2, '0')}`;
       }
    }

    // 4. Handle DD/MM/YYYY or MM/DD/YYYY or YYYY-MM-DD / YYYY/MM/DD
      if (processed.includes('/') || processed.includes('-')) {
        const separator = processed.includes('/') ? '/' : '-';
        const parts = processed.split(separator);
        
        if (parts.length === 3) {
          let day, month, year;
          
          if (parts[0].length === 4) {
            // YYYY-MM-DD or YYYY/MM/DD
            year = parseInt(parts[0]);
            month = parseInt(parts[1]);
            day = parseInt(parts[2]);
          } else {
            // Check if it's DD/MM/YYYY or MM/DD/YYYY
            const p0 = parseInt(parts[0]);
            const p1 = parseInt(parts[1]);
            const p2 = parseInt(parts[2]);
            
            if (p0 > 12) {
              // Definitely DD/MM/YYYY
              day = p0;
              month = p1;
              year = p2;
            } else if (p1 > 12) {
              // Definitely MM/DD/YYYY
              day = p1;
              month = p0;
              year = p2;
            } else {
              // Still ambiguous, assume Thai preference: DD/MM/YYYY
              day = p0;
              month = p1;
              year = p2;
            }
          }

          // Handle Buddhist Era (BE)
          if (year > 2400) year -= 543;
          // Handle 2-digit year
          if (year < 100) year += 2000;

          if (month > 0 && month <= 12 && day > 0 && day <= 31) {
            return `${year}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;
          }
        }
      }
      
      const d = new Date(processed);
      if (!isNaN(d.getTime())) {
        let year = d.getFullYear();
        if (year > 2400) year -= 543;
        return `${year}-${(d.getMonth() + 1).toString().padStart(2, '0')}-${d.getDate().toString().padStart(2, '0')}`;
      }
    } catch (e) {
      console.error("Date normalization error:", e, dateStr);
    }
    return processed;
  };

  // Helper to get start of week (Monday)
  const getStartOfWeek = (dateStr: string) => {
    try {
      const normalized = normalizeDateStr(dateStr);
      const d = new Date(normalized);
      if (isNaN(d.getTime())) return 'Invalid Date';
      const dayOfWeek = d.getDay();
      const diff = d.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1);
      const monday = new Date(d.setDate(diff));
      return monday.toISOString().split('T')[0];
    } catch (e) {
      return 'Invalid Date';
    }
  };

  const loadStudentDriveImages = async (token: string, folderId?: string) => {
    if (!token || !folderId) {
      setStudentDriveImages([]);
      setDriveImagesLoading(false);
      return;
    }
    setDriveImagesLoading(true);
    let success = false;
    try {
      const q = `'${folderId}' in parents and trashed = false`;
      const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,mimeType,thumbnailLink,webContentLink,createdTime)&pageSize=100`;
      
      const res = await fetch(url, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      
      if (res.ok) {
        if (selectedSemester.studentImagesFolderId !== folderId && selectedSemester.teacherImagesFolderId !== folderId) {
          return;
        }
        const driveData = await res.json();
        if (driveData && Array.isArray(driveData.files)) {
          const imageFiles = driveData.files.filter((f: any) => 
            f.mimeType?.startsWith('image/') || 
            /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(f.name)
          );
          
          const mapped = imageFiles.map((f: any, idx: number) => {
            const dateStr = f.createdTime ? new Date(f.createdTime).toISOString().split('T')[0] : '';
            const normalizedDate = normalizeDateStr(dateStr) || dateStr || 'N/A';
            
            return {
              url: `https://drive.google.com/open?id=${f.id}`,
              thumbnail: `https://lh3.googleusercontent.com/d/${f.id}=w400`,
              fullUrl: `https://lh3.googleusercontent.com/d/${f.id}=w1000`,
              header: f.name.split('.')[0] || 'Student Artifact',
              teacher: 'All',
              evaluator: 'Student Folder',
              date: normalizedDate,
              comment: f.name || '',
              rowNum: -1 - idx,
              isDriveFolderFile: true
            };
          });
          
          setStudentDriveImages(mapped);
          success = true;
        }
      } else {
        console.warn("Google Drive API response was not OK:", res.status);
      }
    } catch (err) {
      console.error("Error loading student drive folder files:", err);
    } finally {
      if (!success) {
        if (selectedSemester.id === '2569-1' && selectedSemester.studentImagesFolderId === folderId) {
          // Fallback to high-fidelity mock student Drive files for legacy semester
          console.warn("Falling back to high-fidelity mock student Drive files.");
          const mockDriveFiles = [
            {
              id: 'mock1',
              name: 'Worksheet_Conversation_EP_John_Perfect.jpg',
              createdTime: '2026-06-08T10:00:00Z',
              mimeType: 'image/jpeg'
            },
            {
              id: 'mock2',
              name: 'Vocabulary_Game_M1_Sarah.png',
              createdTime: '2026-06-07T14:30:00Z',
              mimeType: 'image/png'
            },
            {
              id: 'mock3',
              name: 'Science_Lab_Report_M4_David_Excellent.jpg',
              createdTime: '2026-06-06T11:00:00Z',
              mimeType: 'image/jpeg'
            },
            {
              id: 'mock4',
              name: 'Speaking_Assessment_Video_Capture_Mary.jpg',
              createdTime: '2026-06-05T09:20:00Z',
              mimeType: 'image/jpeg'
            },
            {
              id: 'mock5',
              name: 'Classroom_Activity_Writing_Challenge.png',
              createdTime: '2026-06-05T13:40:00Z',
              mimeType: 'image/png'
            }
          ];

          const mapped = mockDriveFiles.map((f: any, idx: number) => {
            const dateStr = f.createdTime ? f.createdTime.split('T')[0] : '';
            const normalizedDate = normalizeDateStr(dateStr) || dateStr || 'N/A';
            
            const unsplashThumbnails: Record<string, string> = {
              'mock1': 'https://images.unsplash.com/photo-1427504494785-3a9ca7044f45?w=400&q=80',
              'mock2': 'https://images.unsplash.com/photo-1577896851231-70ef18881754?w=400&q=80',
              'mock3': 'https://images.unsplash.com/photo-1532094349884-543bc11b234d?w=400&q=80',
              'mock4': 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=400&q=80',
              'mock5': 'https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?w=400&q=80'
            };

            const unsplashFulls: Record<string, string> = {
              'mock1': 'https://images.unsplash.com/photo-1427504494785-3a9ca7044f45?w=1000&q=80',
              'mock2': 'https://images.unsplash.com/photo-1577896851231-70ef18881754?w=1000&q=80',
              'mock3': 'https://images.unsplash.com/photo-1532094349884-543bc11b234d?w=1000&q=80',
              'mock4': 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=1000&q=80',
              'mock5': 'https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?w=1000&q=80'
            };

            return {
              url: `https://drive.google.com/open?id=${f.id}`,
              thumbnail: unsplashThumbnails[f.id] || '',
              fullUrl: unsplashFulls[f.id] || '',
              header: f.name.replace(/_/g, ' ').replace(/\.[^/.]+$/, "") || 'Student Artifact',
              teacher: 'All',
              evaluator: 'Student Folder',
              date: normalizedDate,
              comment: f.name || '',
              rowNum: -1 - idx,
              isDriveFolderFile: true
            };
          });

          setStudentDriveImages(mapped);
        } else {
          setStudentDriveImages([]);
        }
      }
      setDriveImagesLoading(false);
    }
  };

  const loadData = async (isBackground = false, force = false) => {
    if (!accessToken) {
      if (loading) setLoading(false);
      setIsSyncing(false);
      return;
    }
    const currentRequestId = ++loadRequestIdRef.current;
    const currentSemesterId = selectedSemester.id;

    if (!isBackground) {
      setLoading(true);
    } else {
      setIsSyncing(true);
    }
    
    setScheduleLoading(true);
    const [tResult, sResult, schResult] = await Promise.all([
      fetchSpreadsheetData(accessToken, teacherId, undefined, force, 'teacher', currentSemesterId),
      fetchSpreadsheetData(accessToken, studentId, studentGid, force, 'student', currentSemesterId),
      fetchSpreadsheetData(accessToken, scheduleId, scheduleGid, force, 'schedule', currentSemesterId).catch(err => {
        console.warn("Failed to fetch schedule data:", err);
        return null;
      })
    ]);

    // Protect against stale responses: if a request finishes after the semester changed, ignore its result.
    if (currentRequestId !== loadRequestIdRef.current || currentSemesterId !== selectedSemester.id) {
      return;
    }
    
    const normalizedTeacher = tResult ? normalizeSpreadsheetRecord(tResult) : null;
    const normalizedStudent = sResult ? normalizeSpreadsheetRecord(sResult) : null;

    let isNewDataFound = false;
    if (normalizedTeacher && teacherData && normalizedTeacher.values && teacherData.values) {
      if (normalizedTeacher.values.length > teacherData.values.length) {
        isNewDataFound = true;
      }
    }
    if (normalizedStudent && studentData && normalizedStudent.values && studentData.values) {
      if (normalizedStudent.values.length > studentData.values.length) {
        isNewDataFound = true;
      }
    }

    if (isNewDataFound) {
      // Find the most recent date in the values to automatically update Daily Activity selection
      const activeResult = viewMode === 'teacher' ? normalizedTeacher : normalizedStudent;
      if (activeResult && activeResult.values && activeResult.values.length > 1) {
        const headers = activeResult.values[0] || [];
        const rows = activeResult.values.slice(1) || [];
        const dateIdxAttr = headers.findIndex(h => /timestamp|date|วันที่/i.test(h));
        if (dateIdxAttr !== -1) {
          let latestDateStr = '';
          let latestTime = 0;
          rows.forEach(r => {
            const dStr = r[dateIdxAttr];
            if (dStr) {
              const norm = normalizeDateStr(dStr);
              if (norm) {
                const t = new Date(norm).getTime();
                if (!isNaN(t) && t > latestTime) {
                  latestTime = t;
                  latestDateStr = norm;
                }
              }
            }
          });
          if (latestDateStr) {
            setSelectedDailyDate(latestDateStr);
          }
        }
      }
    }

    if (normalizedTeacher) setTeacherData(normalizedTeacher);
    if (normalizedStudent) setStudentData(normalizedStudent);
    if (schResult) setScheduleData(schResult);
    setScheduleLoading(false);

    // Compute sync error states instead of blocking the user with invasive alert popups
    const hasError = !!(accessToken && (
      tResult?.error || 
      sResult?.error || 
      schResult?.error || 
      tResult?.isMock || 
      sResult?.isMock || 
      !tResult || 
      !sResult
    ));

    const authError = !!(accessToken && (
      tResult?.isAuthError || 
      sResult?.isAuthError || 
      schResult?.isAuthError ||
      (tResult?.error && (tResult.error.toLowerCase().includes("invalid authentication") || tResult.error.toLowerCase().includes("expired") || tResult.error.toLowerCase().includes("credential"))) ||
      (sResult?.error && (sResult.error.toLowerCase().includes("invalid authentication") || sResult.error.toLowerCase().includes("expired") || sResult.error.toLowerCase().includes("credential")))
    ));

    setHasSyncError(hasError);
    setIsAuthIssue(authError);
    setSyncErrorDetail(
      ([['teacher', tResult], ['student', sResult], ['schedule', schResult]] as [string, any][])
        .map(([k, r]) => (!r ? k + ': no response' : r.error ? k + ': ' + String(r.error).slice(0, 220) : (Array.isArray(r.values) && r.values.length <= 1 ? k + ': loaded OK but the sheet has no data rows' : '')))
        .filter(Boolean)
        .map((s) => '[' + currentSemesterId + '] ' + s)
        .join(' | ') + (getLastAuthHeaderIssue() ? ' | token: ' + getLastAuthHeaderIssue() : '')
    );

    const activeResult = viewMode === 'teacher' ? normalizedTeacher : normalizedStudent;
    
    if (activeResult) {
      setData(activeResult);
      // Auto-select most recent period
      const headers = activeResult.values[0] || [];
      const rows = activeResult.values.slice(1) || [];
      const dateIdxAttr = headers.findIndex(h => /timestamp|date|วันที่/i.test(h));
      const dates = rows.map(r => r[dateIdxAttr]).filter(Boolean);
      if (dates.length > 0) {
        // Initialization for current data
      }
    } else if (!isBackground || !data) {
      // If active result failed
      setData(null);
    }
    if (!isBackground) setLoading(false);
    setIsSyncing(false);
    setLastSyncChecked(Date.now());
  };

  const handleRefreshClick = async () => {
    try {
      const hasData = !!data;
      
      // Better UX: If there is already data on the page, refresh in background (isBackground=true)
      // to keep it fast and non-disruptive, otherwise show the full-screen loading spinner.
      const isBgLoad = hasData;
      if (!isBgLoad) {
        setLoading(true);
      }

      if (hasSyncError && (isAuthIssue || !accessToken)) {
        const result = await googleSignIn();
        if (result) {
          setIsAuthIssue(false);
          setHasSyncError(false);
          await loadData(isBgLoad, true);
          setNotification({
            type: 'success',
            text: lang === 'th' ? 'อัปเดตข้อมูลล่าสุดจากสเปรดชีตสำเร็จแล้ว!' : 'Synced the latest live data from Google Sheets!'
          });
          setTimeout(() => setNotification(null), 3500);
        }
      } else {
        await loadData(isBgLoad, true);
        setNotification({
          type: 'success',
          text: lang === 'th' ? 'อัปเดตข้อมูลล่าสุดจากสเปรดชีตสำเร็จแล้ว!' : 'Synced the latest live data from Google Sheets!'
        });
        setTimeout(() => setNotification(null), 3500);
      }
    } catch (err: any) {
      console.error("Refresh error:", err);
      setNotification({
        type: 'error',
        text: lang === 'th' ? 'รีเฟรชข้อมูลล้มเหลว กรุณาลองใหม่อีกครั้ง' : 'Failed to synchronise latest data. Please try again.'
      });
      setTimeout(() => setNotification(null), 3550);
    } finally {
      setLoading(false);
    }
  };

  const handleReauth = async () => {
    try {
      setIsReauthorizing(true);
      const result = await googleSignIn();
      if (result) {
        setNotification({
          type: 'success',
          text: lang === 'th' ? 'เชื่อมต่อ Google Account ใหม่สำเร็จแล้ว! กำลังจัดเตรียมข้อมูล...' : 'Google Account re-authenticated successfully! Loading fresh data...'
        });
        setTimeout(() => {
          window.location.reload();
        }, 1500);
      }
    } catch (err: any) {
      console.error("Re-authentication error:", err);
      setNotification({
        type: 'error',
        text: lang === 'th' ? 'การยืนยันตัวตนใหม่ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง' : 'Re-authentication failed. Please try again.'
      });
      setTimeout(() => setNotification(null), 5000);
    } finally {
      setIsReauthorizing(false);
    }
  };



  // React to semester change: clear previous semester data, show syncing, read cache, reset dependent states, reload
  const prevSemesterIdRef = useRef<string>(selectedSemester.id);
  useEffect(() => {
    if (prevSemesterIdRef.current === selectedSemester.id) return;
    prevSemesterIdRef.current = selectedSemester.id;

    // Read cache for the new IDs
    const newTeacher = getLocalSheetCache(teacherId);
    const newStudent = getLocalSheetCache(studentId, studentGid);
    const newSchedule = getLocalSheetCache(scheduleId, scheduleGid);
    const newActive = viewMode === 'teacher' ? newTeacher : newStudent;

    setTeacherData(newTeacher);
    setStudentData(newStudent);
    setScheduleData(newSchedule);
    setData(newActive);
    setIsSyncing(true);

    // Reset every state that depends on the previous semester
    setSelectedTrackerTeacher('All');
    setSelectedRadarTeacher('All');
    setSelectedAspectDetail(null);
    setSelectedEvaluator('All');
    setSelectedCoTeacher('All');
    setAdvTeacherFilter('All');
    setAdvClassroomFilter('All');
    setAdvEvaluatorFilter('All');
    setAdvQualityFilter('All');
    setAdvStartDate('');
    setAdvEndDate('');
    setFilterQuery('');
    setAiAnalysis('');
    setIsAiAnalyzing(false);
    setSelectedGalleryImageItem(null);
    setSelectedGalleryTeacher('All');
    setSelectedGalleryDate('All');
    setSearchGalleryQuery('');
    setStudentDriveImages([]);

    setSpreadsheetId(viewMode === 'teacher' ? teacherId : studentId);

    if (accessToken && activeImagesFolderId) {
      loadStudentDriveImages(accessToken, activeImagesFolderId).catch(err => {
        console.warn("Failed to load student drive images on semester switch:", err);
      });
    } else {
      setStudentDriveImages([]);
      setDriveImagesLoading(false);
    }

    // Force reload for new semester
    loadData(false, true);
  }, [selectedSemester.id, teacherId, studentId, studentGid, scheduleId, scheduleGid, activeImagesFolderId, viewMode, accessToken]);

  useEffect(() => {
    // Highly-optimized Real-Time SWR (Stale-While-Revalidate):
    // 1. Instantly render the cached copy from local storage (0ms initialization, prevents blocking).
    // 2. Immediately fire an invisible, real-time background API fetch with force=true to bypass all server/network caches.
    // This gives the user an instantaneous UI load AND 100% accurate, live real-time sheet data within ~1 second!
    const hasCache = !!data;
    if (!hasCache) {
      loadData(false, true); // Foreground spinner on very first empty load
    } else {
      loadData(true, false); // Silent background sync on mount using server cache if fresh
    }
    
    // Smooth background fetch of portfolio drive files only ONCE per token/session, never blocking UI
    if (accessToken && activeImagesFolderId) {
      loadStudentDriveImages(accessToken, activeImagesFolderId).catch(err => {
        console.warn("Failed to load student drive images on mount:", err);
      });
    } else {
      setStudentDriveImages([]);
      setDriveImagesLoading(false);
    }

    // Active Real-Time Live Background Synchronization:
    // Sync live spreadsheet data every 10 seconds automatically when the tab is visible,
    // passing force=true so that new entries and modifications in Google Sheets are immediately recognized!
    const pollInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadData(true, true); // Real-time background sync with live force-refresh
      }
    }, 25000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        loadData(true, true); // Instant live sync when tab becomes active or visible
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      clearInterval(pollInterval);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [accessToken, spreadsheetId, teacherId, studentId, studentGid, scheduleId, scheduleGid, activeImagesFolderId]);

  const headers = data?.values[0] || [];
  const rows = data?.values.slice(1) || [];

  const filteredRows = rows.filter(row => 
    row.some(cell => 
      String(cell).toLowerCase().includes(filterQuery.toLowerCase())
    )
  );

  // Find column indices for Date and User
  const dateIdx = headers.findIndex(h => 
    /timestamp|date|วันที่/i.test(h)
  );
  const userIdx = headers.findIndex(h => 
    /ชื่อผู้ประเมิน|evaluator|recorder|reviewer/i.test(h)
  );

  const finalUserIdx = userIdx === -1 ? headers.findIndex(h => /user|name|email|ผู้บันทึก|ชื่อ/i.test(h)) : userIdx;

  // Group by date
  const dailyActivity = useMemo(() => {
    return rows.reduce((acc: Record<string, Set<string>>, row) => {
      let dateStr = row[dateIdx] || 'Unknown Date';
      let normalizedDate = normalizeDateStr(dateStr);
      const userStr = row[finalUserIdx] || 'Anonymous';
      
      if (!acc[normalizedDate]) acc[normalizedDate] = new Set();
      acc[normalizedDate].add(userStr);
      return acc;
    }, {});
  }, [rows, dateIdx, finalUserIdx]);

  const sortedDates = useMemo(() => {
    return Object.keys(dailyActivity).sort((a, b) => 
      b.localeCompare(a)
    );
  }, [dailyActivity]);

  // Group by week and user count
  const weeklyUserActivity = rows.reduce((acc: Record<string, Record<string, number>>, row) => {
    const dateStr = row[dateIdx] || '';
    const userStr = row[userIdx] || 'Anonymous';
    if (!dateStr) return acc;
    const weekStart = getStartOfWeek(dateStr);
    if (weekStart === 'Invalid Date') return acc;
    if (!acc[weekStart]) acc[weekStart] = {};
    acc[weekStart][userStr] = (acc[weekStart][userStr] || 0) + 1;
    return acc;
  }, {});

  const sortedWeeks = Object.keys(weeklyUserActivity).sort((a, b) => 
    new Date(b).getTime() - new Date(a).getTime()
  ).slice(0, 5);

  // Always ensure the activity logs fallback to the current date in real-time if not explicitly filtered
  useEffect(() => {
    if (!selectedDailyDate) {
      const today = new Date();
      const yyyy = today.getFullYear();
      const mm = String(today.getMonth() + 1).padStart(2, '0');
      const dd = String(today.getDate()).padStart(2, '0');
      setSelectedDailyDate(`${yyyy}-${mm}-${dd}`);
    }
  }, [selectedDailyDate]);

  // Teacher/Student specific detection indices
  const evaluatorIdx = viewMode === 'student' ? 2 : (headers.findIndex(h => /ครูผู้ประเมิน|ผู้ประเมิน|evaluator|observer/i.test(h)) !== -1 
    ? headers.findIndex(h => /ครูผู้ประเมิน|ผู้ประเมิน|evaluator|observer/i.test(h)) 
    : 2);
  const coTeacherIdx = viewMode === 'student' ? 4 : (headers.findIndex(h => /ต่างชาติ|foreign|ร่วมสอน|student|ชื่อนักเรียน|นักเรียน|ผู้รับการประเมิน|co-teacher/i.test(h)) !== -1
    ? headers.findIndex(h => /ต่างชาติ|foreign|ร่วมสอน|student|ชื่อนักเรียน|นักเรียน|ผู้รับการประเมิน|co-teacher/i.test(h))
    : 3);
  const [showMissingDetail, setShowMissingDetail] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickHint, setQuickHint] = useState(true);
  const [quickHover, setQuickHover] = useState(false);
  useEffect(() => { const id = setTimeout(() => setQuickHint(false), 5000); return () => clearTimeout(id); }, []);
  const [quickQ, setQuickQ] = useState<string | null>(null);
  const [quickTeacher, setQuickTeacher] = useState('');
  const [quickClass, setQuickClass] = useState('');
  const [quickDay, setQuickDay] = useState('today');
  const [quickInput, setQuickInput] = useState('');
  const [quickAsk, setQuickAsk] = useState('');
  const [alertDismissed, setAlertDismissed] = useState<string>(() => { try { return localStorage.getItem('wl-alert16') || ''; } catch { return ''; } });
  const [bellOpen, setBellOpen] = useState(false);
  // Pull-to-refresh (mobile): drag down from the top of the page to reload the data
  const [pullY, setPullY] = useState(0);
  const pullStart = useRef<number | null>(null);
  const [showTrackerDetail, setShowTrackerDetail] = useState(false);
  // Foreign teachers who have teaching periods (from the schedule) on the selected day, and whether an evaluation was recorded that day
  const missingEvalInfo = useMemo(() => {
    if (viewMode !== 'teacher' || !selectedDailyDate) return null;
    const sv: any[][] | undefined = scheduleData?.values as any;
    if (!sv || sv.length < 2) return null;
    const sh = (sv[0] || []).map((h: any) => String(h || '').trim());
    const nameI = sh.findIndex((h: string) => /ชื่อ-?สกุล|ชื่อครู|teacher|name/i.test(h));
    const dayI = sh.findIndex((h: string) => /^(วัน|day)/i.test(h));
    const typeI = sh.findIndex((h: string) => /ประเภท|type/i.test(h));
    const periodI = sh.findIndex((h: string) => /คาบ|period/i.test(h));
    const timeI = sh.findIndex((h: string) => /เวลา|time/i.test(h));
    const classI = sh.findIndex((h: string) => /^(ชั้น|class)/i.test(h));
    if (nameI === -1 || dayI === -1) return null;
    const dt = new Date(selectedDailyDate + 'T00:00:00');
    if (isNaN(dt.getTime())) return null;
    const dayKey = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์'][dt.getDay()];
    const norm = (s: string) => String(s || '').toLowerCase().replace(/\b(mr|mrs|ms|miss|dr)\b\.?/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
    const scheduled = new Map<string, { name: string; slots: { p: string; t: string; c: string; co: string }[] }>();
    // Thai co-teachers: Thai teacher rows whose course code carries a '*' are team-taught with a foreign teacher in the same day/period/class
    const codeI = sh.findIndex((h: string) => /รหัสวิชา/.test(h));
    const thaiShort = (n: string) => 'ครู' + n.replace(/^(นางสาว|น\.ส\.|นาย|นาง|ครู|ดร\.?|อาจารย์)\s*/, '').trim().split(/\s+/)[0];
    const coMap = new Map<string, string[]>();
    if (codeI !== -1 && periodI !== -1 && classI !== -1) {
      for (const r of sv.slice(1)) {
        const tn = String(r?.[nameI] ?? '').trim();
        if (!tn || !/[฀-๿]/.test(tn)) continue;
        if (!String(r?.[codeI] ?? '').includes('*')) continue;
        const d0 = String(r?.[dayI] ?? '').replace(/^วัน/, '').trim();
        if (!d0.startsWith(dayKey)) continue;
        const ty = typeI === -1 ? '' : String(r?.[typeI] ?? '').trim();
        if (ty && ty !== 'สอน') continue;
        const ck = String(r?.[periodI] ?? '').trim() + '|' + String(r?.[classI] ?? '').trim();
        const arr0 = coMap.get(ck) || [];
        const sn = thaiShort(tn);
        if (!arr0.includes(sn)) arr0.push(sn);
        coMap.set(ck, arr0);
      }
    }
    for (const r of sv.slice(1)) {
      const name = String(r?.[nameI] ?? '').trim();
      if (!name || /[฀-๿]/.test(name)) continue; // foreign teachers only (Latin-script names)
      const day = String(r?.[dayI] ?? '').replace(/^วัน/, '').trim();
      if (!day.startsWith(dayKey)) continue;
      const type = typeI === -1 ? '' : String(r?.[typeI] ?? '').trim();
      if (type && type !== 'สอน') continue;
      const k = norm(name);
      if (!k) continue;
      const slot = {
        p: periodI === -1 ? '' : String(r?.[periodI] ?? '').trim(),
        t: timeI === -1 ? '' : String(r?.[timeI] ?? '').trim(),
        c: classI === -1 ? '' : String(r?.[classI] ?? '').trim(),
        co: '',
      };
      slot.co = (coMap.get(slot.p + '|' + slot.c) || []).join(', ');
      const cur = scheduled.get(k);
      if (cur) cur.slots.push(slot); else scheduled.set(k, { name, slots: [slot] });
    }
    const evaluated: string[] = [];
    rows.forEach((row: any) => {
      if (normalizeDateStr(String(row[dateIdx] || '')) === selectedDailyDate) evaluated.push(norm(String(row[coTeacherIdx] || '')));
    });
    const all = Array.from(scheduled.entries()).map(([k, v]) => ({
      ...v,
      slots: v.slots.sort((a, b) => (parseInt(a.p) || 0) - (parseInt(b.p) || 0)),
      done: evaluated.some(e => e && (e === k || e.includes(k) || k.includes(e))),
    }));
    return { total: all.length, missing: all.filter(x => !x.done), done: all.filter(x => x.done), all: [...all.filter(x => !x.done), ...all.filter(x => x.done)] };
  }, [viewMode, selectedDailyDate, scheduleData, rows, dateIdx, coTeacherIdx]);
  const teacherIdx = headers.findIndex(h => /teacher|name of teacher|ครู|ชื่อต่างชาติ|ครูต่างชาติ/i.test(h)) !== -1 
    ? headers.findIndex(h => /teacher|name of teacher|ครู|ชื่อต่างชาติ|ครูต่างชาติ/i.test(h)) 
    : coTeacherIdx;
  const commentIdx = viewMode === 'student' 
    ? (/ความเห็น/.test(String(headers[18] || '')) ? 18 : 13) 
    : headers.findIndex(h => /comment|feedback|suggestion|ความเห็น|ข้อเสนอแนะ/i.test(h));
  const aspectIndices = useMemo(() => {
    if (viewMode === 'student') {
      // Columns F-M (indices 5-12)
      const isNewStudentLayout = /ความเห็น/.test(String(headers[18] || ''));
      return (isNewStudentLayout ? [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17] : [5, 6, 7, 8, 9, 10, 11, 12]).filter(i => i < headers.length);
    }
    // Specifically target columns F, G, H, I, J (indices 5, 6, 7, 8, 9)
    const targetIndices = [5, 6, 7, 8, 9];
    return targetIndices.filter(i => i < headers.length);
  }, [headers, viewMode]);

  const overviewKpiStats = useMemo(() => {
    // 1. Entries added in the last 7 days & latest recorded date
    const d7 = new Date();
    d7.setDate(d7.getDate() - 6);
    const sevenDaysAgoStr = `${d7.getFullYear()}-${String(d7.getMonth() + 1).padStart(2, '0')}-${String(d7.getDate()).padStart(2, '0')}`;
    let thisWeekCount = 0;
    let latestDate = '';
    for (const row of rows) {
      const nd = normalizeDateStr(String(row[dateIdx] || ''));
      if (/^\d{4}-\d{2}-\d{2}$/.test(nd)) {
        if (nd >= sevenDaysAgoStr) thisWeekCount++;
        if (!latestDate || nd > latestDate) latestDate = nd;
      }
    }

    // 2. Overall 5-point average score across evaluation criteria
    let scoreSum = 0;
    let scoreCount = 0;
    for (const row of rows) {
      for (const idx of aspectIndices) {
        const parsed = parseRating(row[idx]);
        if (parsed !== null) {
          scoreSum += parsed;
          scoreCount++;
        } else {
          const fallback = mapRatingToScore(row[idx]);
          if (fallback > 0) {
            scoreSum += fallback / 2;
            scoreCount++;
          }
        }
      }
    }
    const avgScore = scoreCount > 0 ? scoreSum / scoreCount : null;

    // 3. Foreign teacher evaluation coverage vs. scheduled foreign teachers
    const scheduledForeignKeys = new Set<string>();
    const sv: any[][] | undefined = scheduleData?.values as any;
    if (sv && sv.length > 1) {
      const sh = (sv[0] || []).map((h: any) => String(h || '').trim());
      const nameI = sh.findIndex((h: string) => /ชื่อ-?สกุล|ชื่อครู|teacher|name/i.test(h));
      const typeI = sh.findIndex((h: string) => /ประเภท|type/i.test(h));
      if (nameI !== -1) {
        for (const r of sv.slice(1)) {
          const name = String(r?.[nameI] ?? '').trim();
          if (!name || /[\u0E00-\u0E7F]/.test(name)) continue;
          const ty = typeI === -1 ? '' : String(r?.[typeI] ?? '').trim();
          if (ty && ty !== 'สอน') continue;
          const k = nameKey(name);
          if (k) scheduledForeignKeys.add(k);
        }
      }
    }

    const evaluatedKeys = new Set<string>();
    for (const row of rows) {
      const rawName = String(row[coTeacherIdx] || row[teacherIdx] || '').trim();
      const k = nameKey(rawName);
      if (k) evaluatedKeys.add(k);
    }

    const totalForeign = scheduledForeignKeys.size;
    let evaluatedForeign = evaluatedKeys.size;
    if (totalForeign > 0) {
      const evalArr = Array.from(evaluatedKeys);
      evaluatedForeign = Array.from(scheduledForeignKeys).filter(k =>
        evalArr.some(e => e === k || e.includes(k) || k.includes(e))
      ).length;
    }
    const remainingForeign = totalForeign > 0 ? Math.max(0, totalForeign - evaluatedForeign) : 0;

    return {
      totalEntries: rows.length,
      thisWeekCount,
      latestDate,
      avgScore,
      evaluatedForeign,
      totalForeign,
      remainingForeign,
    };
  }, [rows, aspectIndices, dateIdx, coTeacherIdx, teacherIdx, scheduleData]);

  // Dynamic advanced filtering values
  const uniqueTeachers = useMemo(() => {
    const currentData = viewMode === 'teacher' ? teacherData : studentData;
    if (!currentData) return [];
    const headers = currentData.values[0] || [];
    const idx = headers.findIndex(h => /ครูต่างชาติ|teacher|ต่างชาติ/i.test(h));
    if (idx === -1) return [];
    const rows = currentData.values.slice(1) || [];
    return Array.from(new Set(rows.map(r => r[idx]).filter(Boolean))).sort();
  }, [teacherData, studentData, viewMode]);

  const uniqueClassrooms = useMemo(() => {
    const currentData = viewMode === 'teacher' ? teacherData : studentData;
    if (!currentData) return [];
    const headers = currentData.values[0] || [];
    const idx = viewMode === 'student' ? 2 : 4;
    if (idx >= headers.length) return [];
    const rows = currentData.values.slice(1) || [];
    return Array.from(new Set(rows.map(r => r[idx]).filter(Boolean))).sort();
  }, [teacherData, studentData, viewMode]);

  const uniqueEvaluatorsOrStudents = useMemo(() => {
    const currentData = viewMode === 'teacher' ? teacherData : studentData;
    if (!currentData) return [];
    const headers = currentData.values[0] || [];
    const idx = viewMode === 'student' ? 3 : headers.findIndex(h => /ผู้ประเมิน|นักเรียน|evaluator|student|recorder/i.test(h));
    if (idx === -1 || idx >= headers.length) return [];
    const rows = currentData.values.slice(1) || [];
    return Array.from(new Set(rows.map(r => r[idx]).filter(Boolean))).sort();
  }, [teacherData, studentData, viewMode]);

  const filteredTeacherData = useMemo(() => {
    if (!teacherData) return null;
    const headers = teacherData.values[0] || [];
    const rows = teacherData.values.slice(1) || [];
    
    const filteredRows = rows.filter(row => {
      // 1. Text Search (filterQuery)
      if (filterQuery) {
        const queryLower = filterQuery.toLowerCase().trim();
        const matchesSearch = row.some(cell => String(cell).toLowerCase().includes(queryLower));
        if (!matchesSearch) return false;
      }
      
      // 2. Foreign Teacher Column Filter
      if (advTeacherFilter !== 'All') {
        const idx = headers.findIndex(h => /ครูต่างชาติ|teacher|ต่างชาติ/i.test(h));
        if (idx !== -1 && row[idx] !== advTeacherFilter) return false;
      }
      
      // 3. Classroom Column Filter
      if (advClassroomFilter !== 'All') {
        const idx = 4; // Column E for teacher evaluations
        if (idx < row.length && row[idx] !== advClassroomFilter) return false;
      }
      
      // 4. Evaluator / Student Column Filter
      if (advEvaluatorFilter !== 'All') {
        const idx = headers.findIndex(h => /ผู้ประเมิน|นักเรียน|evaluator|student|recorder/i.test(h));
        if (idx !== -1 && row[idx] !== advEvaluatorFilter) return false;
      }
      
      // 5. Rating filter
      if (advQualityFilter !== 'All') {
        const hasQuality = row.some(cell => String(cell) === advQualityFilter);
        if (!hasQuality) return false;
      }
      
      // 6. Date Range filter
      const dateIdx = headers.findIndex(h => /timestamp|date|วันที่/i.test(h));
      if (dateIdx !== -1 && row[dateIdx]) {
        const rowNormDate = normalizeDateStr(row[dateIdx]);
        if (advStartDate && rowNormDate < advStartDate) return false;
        if (advEndDate && rowNormDate > advEndDate) return false;
      }
      
      return true;
    });
    
    return {
      ...teacherData,
      values: [headers, ...filteredRows]
    };
  }, [teacherData, filterQuery, advTeacherFilter, advClassroomFilter, advEvaluatorFilter, advQualityFilter, advStartDate, advEndDate]);

  const filteredStudentData = useMemo(() => {
    if (!studentData) return null;
    const headers = studentData.values[0] || [];
    const rows = studentData.values.slice(1) || [];
    
    const filteredRows = rows.filter(row => {
      // 1. Text Search (filterQuery)
      if (filterQuery) {
        const queryLower = filterQuery.toLowerCase().trim();
        const matchesSearch = row.some(cell => String(cell).toLowerCase().includes(queryLower));
        if (!matchesSearch) return false;
      }
      
      // 2. Foreign Teacher Column Filter
      if (advTeacherFilter !== 'All') {
        const idx = headers.findIndex(h => /ครูต่างชาติ|teacher|ต่างชาติ/i.test(h));
        if (idx !== -1 && row[idx] !== advTeacherFilter) return false;
      }
      
      // 3. Classroom Column Filter
      if (advClassroomFilter !== 'All') {
        const idx = 2; // Column C for student evaluations
        if (idx < row.length && row[idx] !== advClassroomFilter) return false;
      }
      
      // 4. Evaluator / Student Column Filter
      if (advEvaluatorFilter !== 'All') {
        const idx = 3; // Column D for student evaluations
        if (idx < row.length && row[idx] !== advEvaluatorFilter) return false;
      }
      
      // 5. Rating filter
      if (advQualityFilter !== 'All') {
        const hasQuality = row.some(cell => String(cell) === advQualityFilter);
        if (!hasQuality) return false;
      }
      
      // 6. Date Range filter
      const dateIdx = headers.findIndex(h => /timestamp|date|วันที่/i.test(h));
      if (dateIdx !== -1 && row[dateIdx]) {
        const rowNormDate = normalizeDateStr(row[dateIdx]);
        if (advStartDate && rowNormDate < advStartDate) return false;
        if (advEndDate && rowNormDate > advEndDate) return false;
      }
      
      return true;
    });
    
    return {
      ...studentData,
      values: [headers, ...filteredRows]
    };
  }, [studentData, filterQuery, advTeacherFilter, advClassroomFilter, advEvaluatorFilter, advQualityFilter, advStartDate, advEndDate]);

  const calculateStatsForData = (currentData: any) => {
    if (!currentData || !currentData.values || currentData.values.length <= 1) {
      return {
        total: 0,
        excellentCount: 0,
        goodCount: 0,
        fairCount: 0,
        averageScore: 0,
        topTeacher: '-',
        topEvaluator: '-',
        latestTime: '-'
      };
    }
    
    const headers = currentData.values[0];
    const rows = currentData.values.slice(1);
    
    const total = rows.length;
    
    const teacherIdx = headers.findIndex(h => /ครูต่างชาติ|teacher|ต่างชาติ/i.test(h));
    const evaluatorIdx = headers.findIndex(h => /ผู้ประเมิน|นักเรียน|evaluator|student|recorder/i.test(h));
    const dateIdx = headers.findIndex(h => /timestamp|date|วันที่/i.test(h));
    
    let excellentCount = 0;
    let goodCount = 0;
    let fairCount = 0;
    let totalRatingPoints = 0;
    let ratingCellsCount = 0;
    
    rows.forEach(row => {
      row.forEach(cell => {
        const val = String(cell).trim();
        if (val === 'ดีมาก') {
          excellentCount++;
          totalRatingPoints += 3;
          ratingCellsCount++;
        } else if (val === 'ดี') {
          goodCount++;
          totalRatingPoints += 2;
          ratingCellsCount++;
        } else if (val === 'พอใช้') {
          fairCount++;
          totalRatingPoints += 1;
          ratingCellsCount++;
        }
      });
    });
    
    const averageScore = ratingCellsCount > 0 ? ((totalRatingPoints / ratingCellsCount) * (10 / 3)) : 0;
    
    const teacherCounts: Record<string, number> = {};
    if (teacherIdx !== -1) {
      rows.forEach(row => {
        const t = row[teacherIdx];
        if (t) {
          teacherCounts[t] = (teacherCounts[t] || 0) + 1;
        }
      });
    }
    let topTeacher = '-';
    let maxTeacherCount = 0;
    Object.entries(teacherCounts).forEach(([t, count]) => {
      if (count > maxTeacherCount) {
        maxTeacherCount = count;
        topTeacher = t;
      }
    });
    if (topTeacher !== '-') {
      topTeacher = `${topTeacher} (${maxTeacherCount} ${lang === 'th' ? 'ครั้ง' : 'times'})`;
    }
    
    const evaluatorCounts: Record<string, number> = {};
    if (evaluatorIdx !== -1) {
      rows.forEach(row => {
        const e = row[evaluatorIdx];
        if (e) {
          evaluatorCounts[e] = (evaluatorCounts[e] || 0) + 1;
        }
      });
    }
    let topEvaluator = '-';
    let maxEvalCount = 0;
    Object.entries(evaluatorCounts).forEach(([e, count]) => {
      if (count > maxEvalCount) {
        maxEvalCount = count;
        topEvaluator = e;
      }
    });
    if (topEvaluator !== '-') {
      topEvaluator = `${topEvaluator} (${maxEvalCount} ${lang === 'th' ? 'ครั้ง' : 'times'})`;
    }
    
    let latestTime = '-';
    if (dateIdx !== -1 && rows.length > 0) {
      const dates = rows.map(r => r[dateIdx]).filter(Boolean);
      if (dates.length > 0) {
        dates.sort((a, b) => b.localeCompare(a));
        latestTime = dates[0];
      }
    }
    
    return {
      total,
      excellentCount,
      goodCount,
      fairCount,
      averageScore,
      topTeacher,
      topEvaluator,
      latestTime
    };
  };

  const teacherStats = useMemo(() => calculateStatsForData(filteredTeacherData), [filteredTeacherData, lang]);
  const studentStats = useMemo(() => calculateStatsForData(filteredStudentData), [filteredStudentData, lang]);

  const statsSummary = useMemo(() => {
    return viewMode === 'teacher' ? teacherStats : studentStats;
  }, [teacherStats, studentStats, viewMode]);

  // Compute game-like honor system ranking from teacher evaluations submission frequency
  const honorLeaderboard = useMemo(() => {
    const tRows = teacherData?.values || [];
    if (tRows.length <= 1) return [];

    const tHeaders = tRows[0] || [];
    const tEvaluatorIdx = tHeaders.findIndex(h => /ครูผู้ประเมิน|ผู้ประเมิน|evaluator|observer/i.test(h)) !== -1 
      ? tHeaders.findIndex(h => /ครูผู้ประเมิน|ผู้ประเมิน|evaluator|observer/i.test(h)) 
      : 2;

    const prefixRegex = /^(นางสาว|นาง|นาย|ด\.ญ\.|ด\.ช\.|เด็กหญิง|เด็กชาย|ครู|อาจารย์|อ\.|ผอ\.|ดร\.|ว่าที่ร้อยตรี|ว่าที่\s*ร\.ต\.|ร\.ต\.|ส\.อ\.|จ\.ส\.อ\.|mr\.?|ms\.?|mrs\.?|miss\.?|dr\.?|teacher\.?|t\.?|ajarn\.?|aj\.?)\s*/i;

    const counts: Record<string, number> = {};
    tRows.slice(1).forEach(row => {
      const evaluatorName = String(row[tEvaluatorIdx] || '').trim();
      if (evaluatorName && evaluatorName !== 'Unknown' && evaluatorName !== 'Anonymous' && evaluatorName !== '-' && evaluatorName !== '0') {
        let cleanName = evaluatorName;
        let lastCleanName = '';
        while (cleanName !== lastCleanName) {
          lastCleanName = cleanName;
          cleanName = cleanName.replace(prefixRegex, '').trim();
        }
        const firstWord = cleanName.split(/\s+/)[0] || '';
        const displayName = firstWord ? 'ครู' + firstWord : 'ครู';
        counts[displayName] = (counts[displayName] || 0) + 1;
      }
    });

    return Object.entries(counts)
      .map(([displayName, count]) => {
        let rank: 'Legendary' | 'Champion' | 'Knight' | 'Novice' = 'Novice';
        if (count >= 13) rank = 'Legendary';
        else if (count >= 8) rank = 'Champion';
        else if (count >= 4) rank = 'Knight';

        return { name: displayName, count, rank };
      })
      .sort((a, b) => b.count - a.count);
  }, [teacherData]);

  // AI teacher strengths and recommendations analysis states
  const [aiRoleFilter, setAiRoleFilter] = useState<'foreign' | 'coteacher'>('foreign');
  const [aiAnalysis, setAiAnalysis] = useState<string>(() => {
    return localStorage.getItem(`workloop_ai_analysis_${selectedSemester.id}_${selectedRadarTeacher}_${lang}_${aiRoleFilter}`) || '';
  });
  const [isAiAnalyzing, setIsAiAnalyzing] = useState<boolean>(false);

  // Sync AI analysis output when teacher, role or language changes
  useEffect(() => {
    const cached = localStorage.getItem(`workloop_ai_analysis_${selectedSemester.id}_${selectedRadarTeacher}_${lang}_${aiRoleFilter}`);
    setAiAnalysis(cached || '');
  }, [selectedSemester.id, selectedRadarTeacher, lang, aiRoleFilter]);

  const teacherCommentsForAI = useMemo(() => {
    if (!selectedRadarTeacher) return [];
    const coTeachIdx = coTeacherIdx;
    const commIdx = commentIdx;
    return rows
      .filter(row => {
        const evaluatedPerson = String(row[coTeachIdx] || '').trim();
        return selectedRadarTeacher === 'All' || evaluatedPerson === selectedRadarTeacher;
      })
      .map(row => row[commIdx])
      .filter(Boolean)
      .map(comment => String(comment).trim())
      .filter(comment => comment.length > 5);
  }, [rows, selectedRadarTeacher, coTeacherIdx, commentIdx]);

  const runAiAnalysis = async () => {
    if (isAiAnalyzing) return;
    setIsAiAnalyzing(true);
    setAiAnalysis('');
    
    // Prepare aspect scores
    const aspectScores = aspectPerformanceData.map(d => ({
      aspect: d.originalName,
      score: d.A
    }));

    try {
      const authHeaders = await getAuthHeaders();
      const response = await fetch('/api/analyze-teacher', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders
        },
        body: JSON.stringify({
          teacherName: selectedRadarTeacher === 'All' ? 'All Teachers (Overview)' : selectedRadarTeacher,
          averageScores: aspectScores,
          comments: teacherCommentsForAI,
          lang,
          role: aiRoleFilter
        })
      });

      if (response.status === 401) {
        setAiAnalysis(lang === 'th' 
          ? '🔒 เซสชันการเข้าสู่ระบบหมดอายุ กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่อีกครั้ง' 
          : '🔒 Session expired or unauthorized. Please log out and sign in again.');
        return;
      }

      if (!response.ok) {
        throw new Error('API failed');
      }

      const result = await response.json();
      const analysisText = result.analysis || 'No analysis generated.';
      setAiAnalysis(analysisText);
      localStorage.setItem(`workloop_ai_analysis_${selectedSemester.id}_${selectedRadarTeacher}_${lang}_${aiRoleFilter}`, analysisText);
    } catch (err) {
      console.error(err);
      setAiAnalysis(lang === 'th' ? '❌ ขออภัย เกิดข้อผิดพลาดในการวิเคราะห์ด้วยระบบ AI กรุณาลองใหม่อีกครั้ง' : '❌ Sorry, an error occurred during AI analysis. Please try again.');
    } finally {
      setIsAiAnalyzing(false);
    }
  };

  // Extract all images from cells
  const evaluationImagesList = useMemo(() => {
    if (!data || !rows.length) return [];
    
    const isImageOrFileUrlLocal = (value: string): boolean => {
      if (!value || typeof value !== 'string') return false;
      const lower = value.trim().toLowerCase();
      if (lower.includes('/drive/folders/') || lower.includes('/folders/')) return false;
      const isDirectImage = /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(lower);
      const isGoogleDriveLink = lower.includes('drive.google.com') || (lower.includes('docs.google.com') && !lower.includes('spreadsheets'));
      const isCommonLink = lower.startsWith('http') && (lower.includes('uc?id=') || lower.includes('open?id=') || lower.includes('file/d/') || lower.includes('/d/'));
      return isDirectImage || isGoogleDriveLink || isCommonLink;
    };

    const getGoogleDriveFullUrlLocal = (url: string): string => {
      if (!url || typeof url !== 'string') return url;
      const lower = url.trim().toLowerCase();
      if (!lower.includes('drive.google.com')) return url;
      if (lower.includes('/drive/folders/') || lower.includes('/folders/')) return url;
      
      let fileId = '';
      const fileIdMatch = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      if (fileIdMatch && fileIdMatch[1]) {
        fileId = fileIdMatch[1];
      } else {
        const idMatch = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
        if (idMatch && idMatch[1]) {
          fileId = idMatch[1];
        }
      }
      
      if (fileId) {
        return `https://lh3.googleusercontent.com/d/${fileId}=w1000`;
      }
      return url;
    };

    const list: Array<{
      url: string;
      thumbnail: string;
      fullUrl: string;
      header: string;
      teacher: string;
      evaluator: string;
      date: string;
      comment: string;
      rowNum: number;
    }> = [];

    rows.forEach((row, rowIndex) => {
      const teacherVal = row[teacherIdx] || row[coTeacherIdx] || 'N/A';
      const evaluatorVal = row[evaluatorIdx] || row[userIdx] || row[finalUserIdx] || 'Anonymous';
      const dateVal = row[dateIdx] || 'N/A';
      const commentVal = row[commentIdx] || '';

      row.forEach((cell, cellIndex) => {
        const cellStr = String(cell).trim();
        const urlRegex = /(https?:\/\/[^\s]+)/gi;
        const matches = cellStr.match(urlRegex);
        if (matches) {
          matches.forEach(url => {
            if (isImageOrFileUrlLocal(url)) {
              let thumb = url;
              const lower = url.toLowerCase();
              if (lower.includes('drive.google.com') && !lower.includes('/drive/folders/') && !lower.includes('/folders/')) {
                let fileId = '';
                const fileIdMatch = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
                if (fileIdMatch && fileIdMatch[1]) {
                  fileId = fileIdMatch[1];
                } else {
                  const idMatch = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
                  if (idMatch && idMatch[1]) {
                    fileId = idMatch[1];
                  }
                }
                if (fileId) {
                  thumb = `https://lh3.googleusercontent.com/d/${fileId}=w400`;
                }
              }

              list.push({
                url,
                thumbnail: thumb,
                fullUrl: getGoogleDriveFullUrlLocal(url),
                header: headers[cellIndex] || 'Image',
                teacher: teacherVal,
                evaluator: evaluatorVal,
                date: dateVal,
                comment: commentVal,
                rowNum: rowIndex + 1
              });
            }
          });
        }
      });
    });

    return list;
  }, [data, rows, headers, teacherIdx, coTeacherIdx, evaluatorIdx, userIdx, finalUserIdx, dateIdx, commentIdx]);

  // Unified images list combining spreadsheet-extracted files and drive folder files
  const unifiedImagesList = useMemo(() => {
    const list = [...evaluationImagesList];

    // Collect all unique spreadsheet teacher names to dynamically match filenames
    const spreadsheetTeachersList = Array.from(new Set(
      rows.map(row => {
        const tVal = String(row[coTeacherIdx] || row[teacherIdx] || '').trim();
        return tVal;
      }).filter(Boolean)
    )) as string[];

    if (viewMode === 'student' || viewMode === 'teacher') {
      studentDriveImages.forEach(dfi => {
        // Find teacher in file name
        let matchedTeacher = 'All';
        const fNameLower = (dfi.comment || '').toLowerCase(); // filename was saved in dfi.comment
        
        for (const tName of spreadsheetTeachersList) {
          if (tName && tName !== 'N/A' && tName !== '-' && tName !== 'All') {
            if (fNameLower.includes(tName.toLowerCase())) {
              matchedTeacher = tName;
              break;
            }
            const parts = tName.toLowerCase().split(/\s+/);
            for (const part of parts) {
              if (part.length >= 3 && fNameLower.includes(part)) {
                matchedTeacher = tName;
                break;
              }
            }
          }
        }

        const itemWithTeacher = {
          ...dfi,
          teacher: matchedTeacher
        };

        if (!list.some(item => item.url === dfi.url)) {
          list.push(itemWithTeacher);
        }
      });
    }

    return list;
  }, [evaluationImagesList, studentDriveImages, viewMode, rows, coTeacherIdx, teacherIdx]);

  // Find unique teacher names with images
  const galleryTeachers = useMemo(() => {
    const set = new Set<string>();
    unifiedImagesList.forEach(item => {
      if (item.teacher && item.teacher !== 'N/A') {
        set.add(item.teacher);
      }
    });
    return Array.from(set).sort();
  }, [unifiedImagesList]);

  // Find unique dates from image attachments
  const galleryDates = useMemo(() => {
    const set = new Set<string>();
    unifiedImagesList.forEach(item => {
      if (item.date && item.date !== 'N/A') {
        set.add(item.date);
      }
    });
    // Descending sort to show most recent dates first
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [unifiedImagesList]);

  // Filtered gallery images
  const filteredGalleryImages = useMemo(() => {
    return unifiedImagesList.filter(item => {
      const matchTeacher = selectedGalleryTeacher === 'All' || item.teacher === selectedGalleryTeacher;
      const matchDate = selectedGalleryDate === 'All' || item.date === selectedGalleryDate;
      const searchLower = searchGalleryQuery.toLowerCase().trim();
      
      if (!searchLower) return matchTeacher && matchDate;
      
      const matchQuery = 
        item.teacher.toLowerCase().includes(searchLower) ||
        item.evaluator.toLowerCase().includes(searchLower) ||
        item.comment.toLowerCase().includes(searchLower) ||
        item.header.toLowerCase().includes(searchLower) ||
        item.date.toLowerCase().includes(searchLower);
        
      return matchTeacher && matchDate && matchQuery;
    });
  }, [unifiedImagesList, selectedGalleryTeacher, selectedGalleryDate, searchGalleryQuery]);


  // Daily teacher data aggregation
  const dailyTeacherData = rows.reduce((acc: any, row, rowIndex) => {
    let dateStr = row[dateIdx] || '';
    if (!dateStr) return acc;
    let normalizedDate = normalizeDateStr(dateStr);
    
    const evaluator = row[evaluatorIdx] || 'Unknown';
    const coTeacher = row[coTeacherIdx] || 'Unknown';
    const teacher = coTeacher;
    const comment = row[commentIdx];

    // Filter logic
    const matchesEvaluator = selectedEvaluator === 'All' || evaluator === selectedEvaluator;
    const matchesCoTeacher = selectedCoTeacher === 'All' || coTeacher === selectedCoTeacher;
    if (!matchesEvaluator || !matchesCoTeacher) return acc;
    
    if (!acc[normalizedDate]) acc[normalizedDate] = { teachers: {}, comments: [] };
    if (!acc[normalizedDate].teachers[teacher]) {
      acc[normalizedDate].teachers[teacher] = { scores: {}, count: 0 };
    }
    
    aspectIndices.forEach(idx => {
      const score = mapRatingToScore(row[idx]);
      if (score > 0) {
        const aspectName = headers[idx];
        acc[normalizedDate].teachers[teacher].scores[aspectName] = (acc[normalizedDate].teachers[teacher].scores[aspectName] || 0) + score;
      }
    });
    
    acc[normalizedDate].teachers[teacher].count += 1;
    if (comment && comment.length > 3) {
      acc[normalizedDate].comments.push({ rowNum: rowIndex + 1, teacher, text: comment });
    }
    
    return acc;
  }, {});

  // Monthly teacher data aggregation
  const monthlyTeacherData = rows.reduce((acc: any, row) => {
    let dateStr = row[dateIdx] || '';
    if (!dateStr) return acc;
    let normalized = normalizeDateStr(dateStr);
    const date = new Date(normalized);
    if (isNaN(date.getTime())) return acc;
    const monthStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    
    const evaluator = row[evaluatorIdx] || 'Unknown';
    const coTeacher = row[coTeacherIdx] || 'Unknown';
    const teacher = coTeacher;
    const comment = row[commentIdx];

    // Filter logic
    const matchesEvaluator = selectedEvaluator === 'All' || evaluator === selectedEvaluator;
    const matchesCoTeacher = selectedCoTeacher === 'All' || coTeacher === selectedCoTeacher;
    if (!matchesEvaluator || !matchesCoTeacher) return acc;
    
    if (!acc[monthStr]) acc[monthStr] = { teachers: {}, comments: [] };
    if (!acc[monthStr].teachers[teacher]) {
      acc[monthStr].teachers[teacher] = { scores: {}, count: 0 };
    }
    
    aspectIndices.forEach(idx => {
      const score = mapRatingToScore(row[idx]);
      if (score > 0) {
        const aspectName = headers[idx];
        acc[monthStr].teachers[teacher].scores[aspectName] = (acc[monthStr].teachers[teacher].scores[aspectName] || 0) + score;
      }
    });
    
    acc[monthStr].teachers[teacher].count += 1;
    if (comment && comment.length > 5) {
      acc[monthStr].comments.push({ teacher, text: comment });
    }
    
    return acc;
  }, {});

  const sortedMonths = Object.keys(monthlyTeacherData).sort((a, b) => b.localeCompare(a));

  // Teacher specific activity tracking data
  const trackerTeachersList = Array.from(new Set(rows.map(r => String(r[evaluatorIdx] || '').trim()).filter(Boolean))).sort();
  
  const trackerTeacherActivityData = useMemo(() => {
    const dailyCounts: Record<string, number> = {};
    const todayStr = new Date().toISOString().split('T')[0];
    const weekStart = getStartOfWeek(todayStr);
    const monthStart = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-01`;

    rows.forEach(row => {
      const rowEvaluator = String(row[evaluatorIdx] || '').trim();
      const matchesTeacher = selectedTrackerTeacher === 'All' || rowEvaluator === selectedTrackerTeacher;

      if (matchesTeacher) {
        let dateStr = row[dateIdx] || 'Unknown';
        let normalizedDate = normalizeDateStr(dateStr);
        
        let include = false;
        if (trackerTimeFilter === 'All') include = true;
        else if (trackerTimeFilter === 'Today') include = normalizedDate === todayStr;
        else if (trackerTimeFilter === 'Weekly') include = normalizedDate >= weekStart;
        else if (trackerTimeFilter === 'Monthly') include = normalizedDate >= monthStart;

        if (include) {
          dailyCounts[normalizedDate] = (dailyCounts[normalizedDate] || 0) + 1;
        }
      }
    });

    return Object.entries(dailyCounts)
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [rows, selectedTrackerTeacher, trackerTimeFilter, dateIdx, evaluatorIdx]);

  const trackerBreakdown = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    const weekStart = getStartOfWeek(todayStr);
    const monthStart = new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0') + '-01';
    const byEval: Record<string, number> = {};
    const byForeign: Record<string, number> = {};
    rows.forEach((row: any) => {
      const ev = String(row[evaluatorIdx] || '').trim();
      if (selectedTrackerTeacher !== 'All' && ev !== selectedTrackerTeacher) return;
      const nd = normalizeDateStr(String(row[dateIdx] || ''));
      let include = false;
      if (trackerTimeFilter === 'All') include = true;
      else if (trackerTimeFilter === 'Today') include = nd === todayStr;
      else if (trackerTimeFilter === 'Weekly') include = nd >= weekStart;
      else if (trackerTimeFilter === 'Monthly') include = nd >= monthStart;
      if (!include) return;
      const evKey = ev || '-';
      byEval[evKey] = (byEval[evKey] || 0) + 1;
      const fo = String(row[coTeacherIdx] || '').trim() || '-';
      byForeign[fo] = (byForeign[fo] || 0) + 1;
    });
    const toArr = (o: Record<string, number>) => Object.entries(o).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
    return { byEval: toArr(byEval), byForeign: toArr(byForeign) };
  }, [rows, selectedTrackerTeacher, trackerTimeFilter, dateIdx, evaluatorIdx, coTeacherIdx]);

  useEffect(() => {
    if (selectedTrackerTeacher !== 'All' && trackerTeachersList.length > 0 && !trackerTeachersList.includes(selectedTrackerTeacher)) {
      setSelectedTrackerTeacher('All');
    }
  }, [trackerTeachersList, selectedTrackerTeacher]);

  const numericIndices = useMemo(() => {
    return headers.reduce((acc: number[], header, idx) => {
      const isNumeric = rows.some(row => !isNaN(Number(row[idx]?.replace(/[^0-9.-]+/g, ""))) && row[idx] !== "");
      if (isNumeric) acc.push(idx);
      return acc;
    }, []);
  }, [headers, rows]);

  // Removed old indicatorAnalysisData that focused on a single indicator per teacher
  // It has been replaced by the one above that shows all indicators' averages.

  const chartData = useMemo(() => {
    return rows.slice(0, 10).map((row, idx) => {
      const entry: any = { name: row[0] || `Row ${idx + 1}` };
      numericIndices.forEach(valIdx => {
        const val = Number(row[valIdx]?.replace(/[^0-9.-]+/g, ""));
        if (!isNaN(val)) {
          entry[headers[valIdx]] = val;
        }
      });
      return entry;
    });
  }, [rows, numericIndices, headers]);

  const aspectPerformanceData = useMemo(() => {
    if (!rows.length || !aspectIndices.length) return [];
    
    const todayStr = new Date().toISOString().split('T')[0];
    const weekStartCurrent = getStartOfWeek(todayStr);
    const monthStartCurrent = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-01`;

    const filteredRadarRows = rows.filter(row => {
      // Teacher filter
      const evaluatedPerson = String(row[coTeacherIdx] || '').trim();
      const matchesTeacher = selectedRadarTeacher === 'All' || evaluatedPerson === selectedRadarTeacher;
      if (!matchesTeacher) return false;

      // Date filter
      const dateStr = row[dateIdx] || '';
      const normalized = normalizeDateStr(dateStr);
      
      if (radarTimeFilter === 'All') return true;
      if (radarTimeFilter === 'Today') return normalized === todayStr;
      if (radarTimeFilter === 'Weekly') return normalized >= weekStartCurrent;
      if (radarTimeFilter === 'Monthly') return normalized >= monthStartCurrent;
      return true;
    });

    if (!filteredRadarRows.length) return [];

    const seenSubjects = new Map<string, number>();
    return aspectIndices.map((idx, index) => {
      let total = 0;
      let count = 0;
      filteredRadarRows.forEach(row => {
        const score = mapRatingToScore(row[idx]);
        if (score > 0) {
          total += score;
          count++;
        }
      });
      
      const aspectName = headers[idx];
      const baseSubject = translateAspect(aspectName, lang) || `${lang === 'th' ? 'หัวข้อ' : 'Criterion'} ${index + 1}`;
      const seenCount = (seenSubjects.get(baseSubject) || 0) + 1;
      seenSubjects.set(baseSubject, seenCount);
      const uniqueSubject = seenCount > 1 ? `${baseSubject} (${seenCount})` : baseSubject;
      return {
        idx,
        originalName: aspectName,
        subject: uniqueSubject,
        full: uniqueSubject,
        A: count > 0 ? parseFloat((total / count).toFixed(2)) : 0,
        fullMark: 10,
        color: DIMENSION_ACTIVE_COLORS[index % DIMENSION_ACTIVE_COLORS.length],
        softColor: DIMENSION_SOFT_COLORS[index % DIMENSION_SOFT_COLORS.length],
        activeColor: DIMENSION_ACTIVE_COLORS[index % DIMENSION_ACTIVE_COLORS.length]
      };
    }).filter(d => d.A > 0);
  }, [rows, aspectIndices, headers, lang, radarTimeFilter, selectedRadarTeacher, dateIdx, coTeacherIdx]);

  const overallRatingLevel = useMemo(() => {
    if (!aspectPerformanceData.length) return null;
    const sum = aspectPerformanceData.reduce((acc, curr) => acc + curr.A, 0);
    const avg = sum / aspectPerformanceData.length;
    
    if (avg >= 9.0) {
      return {
        score: avg.toFixed(2),
        label: lang === 'th' ? 'ดีมาก' : 'Excellent',
        bg: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20 dark:bg-emerald-500/20 dark:text-emerald-400',
        dotColor: 'bg-emerald-500',
        textTheme: 'text-emerald-600 dark:text-emerald-400',
        description: lang === 'th' ? 'ผลสัมฤทธิ์ดีเยี่ยม ครูต่างชาติเรียนรู้เร็วและรักษามาตรฐานได้เป็นอย่างดี' : 'Outstanding output, the teacher learns quickly and retains high standards.'
      };
    } else if (avg >= 7.0) {
      return {
        score: avg.toFixed(2),
        label: lang === 'th' ? 'ดี' : 'Good',
        bg: 'bg-blue-500/10 text-blue-500 border-blue-500/20 dark:bg-blue-500/20 dark:text-blue-400',
        dotColor: 'bg-blue-500',
        textTheme: 'text-blue-600 dark:text-blue-400',
        description: lang === 'th' ? 'ผลปฏิบัติงานดีเป็นไปตามความคาดหวัง ขอแนะนำให้รักษามาตรฐานนี้ไว้' : 'Performs well and meets general expectations. Keep up the great standards!'
      };
    } else if (avg >= 5.0) {
      return {
        score: avg.toFixed(2),
        label: lang === 'th' ? 'พอใช้' : 'Fair',
        bg: 'bg-amber-500/10 text-amber-500 border-amber-500/20 dark:bg-amber-500/20 dark:text-amber-400',
        dotColor: 'bg-amber-500',
        textTheme: 'text-amber-600 dark:text-amber-400',
        description: lang === 'th' ? 'ผลงานอยู่ในเกณฑ์ยอมรับได้ ควรส่งเสริมทักษะเพิ่มเติมเพื่อพัฒนาทักษะการสอน' : 'Acceptable performance, but additional constructive support and training will help.'
      };
    } else if (avg >= 3.0) {
      return {
        score: avg.toFixed(2),
        label: lang === 'th' ? 'ปรับปรุง' : 'Needs Improvement',
        bg: 'bg-orange-500/10 text-orange-500 border-orange-500/20 dark:bg-orange-500/20 dark:text-orange-400',
        dotColor: 'bg-orange-500',
        textTheme: 'text-orange-600 dark:text-orange-400',
        description: lang === 'th' ? 'ผลปฏิบัติงานควรได้รับการส่งเสริมเพื่อพัฒนา ควรปรึกษาทีมเพื่อหาทางร่วมแก้ไข' : 'Needs structured professional feedback to support improvements in performance.'
      };
    } else {
      return {
        score: avg.toFixed(2),
        label: lang === 'th' ? 'ควรปรับปรุงอย่างเร่งด่วน' : 'Urgent Improvement Needed',
        bg: 'bg-rose-500/10 text-rose-500 border-rose-500/20 dark:bg-rose-500/20 dark:text-rose-400',
        dotColor: 'bg-rose-500',
        textTheme: 'text-rose-600 dark:text-rose-400',
        description: lang === 'th' ? 'ผลงานต่ำกว่าเกณฑ์ขั้นต่ำอย่างมีนัยสำคัญ จำเป็นต้องช่วยเหลือและประเมินใหม่อย่างเร่งด่วน' : 'Significantly below minimum criteria. Requires immediate mentoring and evaluation.'
      };
    }
  }, [aspectPerformanceData, lang]);

  const selectedAspectDetailedEvaluations = useMemo(() => {
    if (!selectedAspectDetail || !rows.length) return { list: [], breakdown: { excellent: 0, good: 0, fair: 0, improvement: 0, urgent: 0, total: 0 } };
    
    const todayStr = new Date().toISOString().split('T')[0];
    const weekStartCurrent = getStartOfWeek(todayStr);
    const monthStartCurrent = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-01`;

    const filteredRadarRows = rows.filter(row => {
      // Teacher filter
      const evaluatedPerson = String(row[coTeacherIdx] || '').trim();
      const matchesTeacher = selectedRadarTeacher === 'All' || evaluatedPerson === selectedRadarTeacher;
      if (!matchesTeacher) return false;

      // Date filter
      const dateStr = row[dateIdx] || '';
      const normalized = normalizeDateStr(dateStr);
      
      if (radarTimeFilter === 'All') return true;
      if (radarTimeFilter === 'Today') return normalized === todayStr;
      if (radarTimeFilter === 'Weekly') return normalized >= weekStartCurrent;
      if (radarTimeFilter === 'Monthly') return normalized >= monthStartCurrent;
      return true;
    });

    const aspectIdx = selectedAspectDetail.idx;
    
    // Breakdown storage
    const breakdown = {
      excellent: 0,
      good: 0,
      fair: 0,
      improvement: 0,
      urgent: 0,
      total: 0
    };

    const list = filteredRadarRows.map(row => {
      const score = mapRatingToScore(row[aspectIdx]);
      if (score === 0) return null;
      
      const evaluator = row[evaluatorIdx] || 'Anonymous';
      const coTeacher = row[coTeacherIdx] || 'Unknown';
      const comment = row[commentIdx] || '';
      const dateStr = row[dateIdx] || 'Unknown Date';

      // Increment breakdown
      breakdown.total++;
      if (score >= 9.0) breakdown.excellent++;
      else if (score >= 7.0) breakdown.good++;
      else if (score >= 5.0) breakdown.fair++;
      else if (score >= 3.0) breakdown.improvement++;
      else breakdown.urgent++;

      return {
        rowNum: rows.indexOf(row) + 1,
        score,
        evaluator,
        coTeacher,
        comment,
        date: dateStr
      };
    }).filter((e): e is { rowNum: number; score: number; evaluator: string; coTeacher: string; comment: string; date: string } => e !== null);

    return {
      list,
      breakdown
    };
  }, [rows, selectedAspectDetail, selectedRadarTeacher, radarTimeFilter, coTeacherIdx, dateIdx, evaluatorIdx, commentIdx]);

  useEffect(() => {
    if (!loading || data) {
      dismissBootSplash();
    }
  }, [loading, data]);

  if (loading && !data) {
    if (isBootSplashVisible()) return null;
    return <WorkLoopLoader lang={lang} theme={theme} appName={t.appName} fullScreen />;
  }

  // Notification bell: after 16:00 on weekdays, lists the foreign teachers scheduled today who are still not evaluated
  const alert16 = (() => {
    if (viewMode !== 'teacher' || !missingEvalInfo || missingEvalInfo.missing.length === 0) return null;
    const dow = now.getDay();
    if (dow === 0 || dow === 6 || now.getHours() < 16) return null;
    const todayStr = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    if (selectedDailyDate !== todayStr) return null;
    return { todayStr, count: missingEvalInfo.missing.length, names: missingEvalInfo.missing.map((x: any) => String(x.name)), items: missingEvalInfo.missing as any[] };
  })();

  return (
    <div className={cn("h-screen w-full font-sans flex flex-row overflow-hidden transition-colors duration-500 antialiased bg-transparent relative z-10", 
      theme === 'dark' ? "text-white" : "text-slate-900"
    )}>
      {/* Background Animated Blobs for an ultra-premium glassmorphic layout identical to the mockup */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none -z-20 bg-transparent opacity-[0.32] saturate-75">
        {/* Blob 1 */}
        <motion.div
          animate={{
            x: [0, 100, -50, 0],
            y: [0, -120, 80, 0],
            scale: [1, 1.25, 0.85, 1],
          }}
          transition={{
            duration: 25,
            repeat: Infinity,
            ease: "easeInOut"
          }}
          className={cn("absolute top-[10%] left-[15%] w-[450px] h-[450px] rounded-full blur-[130px] opacity-80 transition-colors duration-1000", currentThemeVibe.blob1)}
        />
        {/* Blob 2 */}
        <motion.div
          animate={{
            x: [0, -120, 80, 0],
            y: [0, 100, -90, 0],
            scale: [1, 0.8, 1.2, 1],
          }}
          transition={{
            duration: 30,
            repeat: Infinity,
            ease: "easeInOut"
          }}
          className={cn("absolute bottom-[10%] right-[5%] w-[520px] h-[520px] rounded-full blur-[140px] opacity-85 transition-colors duration-1000", currentThemeVibe.blob2)}
        />
        {/* Blob 3 */}
        <motion.div
          animate={{
            x: [0, 60, -80, 0],
            y: [0, 90, -50, 0],
            scale: [1, 1.15, 0.9, 1],
          }}
          transition={{
            duration: 22,
            repeat: Infinity,
            ease: "easeInOut"
          }}
          className={cn("absolute top-[45%] left-[-8%] w-[380px] h-[380px] rounded-full blur-[120px] opacity-75 transition-colors duration-1000", currentThemeVibe.blob3)}
        />
        {/* Blob 4 */}
        <motion.div
          animate={{
            x: [0, -60, 100, 0],
            y: [0, -70, 80, 0],
            scale: [1, 1.3, 0.75, 1],
          }}
          transition={{
            duration: 28,
            repeat: Infinity,
            ease: "easeInOut"
          }}
          className={cn("absolute top-[3%] right-[22%] w-[420px] h-[420px] rounded-full blur-[125px] opacity-80 transition-colors duration-1000", currentThemeVibe.blob4)}
        />
      </div>

      {/* Sidebar (Desktop xl+ only; Mobile & iPad use bottom navigation bar) */}
      <aside className={cn(
        sidebarCollapsed ? "xl:w-24 px-1" : "xl:w-64",
        "hidden xl:flex w-0 flex-col border-r transition-all duration-500 shrink-0 overflow-hidden relative",
        theme === 'dark' ? "bg-slate-950/[0.08] backdrop-blur-lg border-slate-800/20" : "bg-white/[0.08] backdrop-blur-lg border-white/[0.12]"
      )}>
        <div className="p-2 sm:p-3 md:p-4 lg:p-6 flex items-center justify-between gap-1 overflow-hidden relative">
          <div className="flex items-center gap-1.5 lg:gap-3 justify-center w-full sm:justify-start">
            <div className="relative w-8 h-8 lg:w-10 lg:h-10 shrink-0 rounded-xl lg:rounded-2xl shadow-lg shadow-purple-300/60">
              <WorkLoopLogo className="w-full h-full" />
              {/* Live-sync status dot for iPad/tablet (replaces header LIVE badge below xl) */}
              <span
                className="xl:hidden absolute -top-0.5 -right-0.5 z-10 flex h-[0.4rem] w-[0.4rem]"
                title={isSyncing ? t.liveSyncing : t.liveSyncActive}
                role="status"
                aria-label={isSyncing ? t.liveSyncing : t.liveSyncActive}
              >
                <span className={cn("absolute inline-flex h-full w-full rounded-full", isSyncing ? "wl-status-halo-sync bg-sky-400" : "wl-status-halo bg-emerald-400")}></span>
                <span className={cn("relative inline-flex rounded-full h-[0.4rem] w-[0.4rem] ring-1 ring-white/95 dark:ring-slate-900", isSyncing ? "wl-status-dot-sync bg-sky-500" : "wl-status-dot bg-emerald-500")}></span>
              </span>
            </div>
            {!sidebarCollapsed && (
              <div className="hidden sm:flex flex-col min-w-0">
                <span
                  aria-label={t.appName}
                  className="inline-flex items-baseline font-medium text-purple-700 dark:text-white tracking-tight leading-none text-xs md:text-sm lg:text-lg whitespace-nowrap select-none"
                >
                  {Array.from(String(t.appName)).map((ch, i) =>
                    ch === 'o' && i >= 4 ? (
                      <span key={i} aria-hidden="true" className="wl-mini-eye" />
                    ) : (
                      <span key={i} aria-hidden="true">{ch}</span>
                    )
                  )}
                </span>
                <span className={cn("text-[5px] md:text-[5.4px] lg:text-[6px] font-bold tracking-tight whitespace-nowrap", theme === 'dark' ? "text-slate-500" : "text-slate-400")}>กลุ่มสาระการเรียนรู้ภาษาต่างประเทศ</span>
              </div>
            )}
          </div>
          
          {/* Desktop Collapse Arrow Trigger Button (Hidden on Mobile) */}
          {!sidebarCollapsed && (
            <button 
              onClick={() => setSidebarCollapsed(true)}
              className={cn(
                "hidden sm:flex p-1 rounded-xl border transition-all text-slate-400 hover:text-purple-600 active:scale-95 cursor-pointer",
                theme === 'dark' ? "bg-slate-900 border-slate-800 hover:bg-slate-800" : "bg-white border-purple-100 hover:bg-purple-50"
              )}
              title="Collapse Sidebar"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {sidebarCollapsed && (
          <div className="hidden sm:flex justify-center pb-3 mb-3">
            <button 
              onClick={() => setSidebarCollapsed(false)}
              className={cn(
                "p-1.5 rounded-xl border transition-all text-pink-500 hover:text-pink-600 active:scale-95 cursor-pointer",
                theme === 'dark' ? "bg-slate-900 border-slate-800 hover:bg-slate-800" : "bg-white border-purple-100 hover:bg-purple-50"
              )}
              title="Expand Sidebar"
            >
              <ChevronLeft className="w-3.5 h-3.5 rotate-180" />
            </button>
          </div>
        )}

        <div className="px-1.5 sm:px-2 md:px-3 lg:px-4 mb-3 sm:mb-4 lg:mb-6">
          <div className={cn(
            "flex p-0.5 gap-0.5 lg:gap-1 rounded-full border transition-all duration-300", 
            sidebarCollapsed ? "flex-col items-center w-fit mx-auto" : "flex-col lg:flex-row max-sm:w-fit max-sm:mx-auto",
            theme === 'dark' ? "bg-slate-900/40 border-slate-800" : "bg-violet-50/60 border-violet-100/50 backdrop-blur-md"
          )}>
            <button 
              onClick={() => setViewMode('teacher')}
              className={cn(
                "w-full lg:flex-1 px-1.5 py-1.5 text-[10px] sm:text-[11px] lg:text-[10px] font-black rounded-full transition-all flex items-center justify-center lg:justify-center gap-2 lg:gap-1 shadow-xs min-w-0 overflow-hidden cursor-pointer",
              sidebarCollapsed ? "!w-8 !h-8 !p-0 lg:!flex-none" : "max-sm:!w-8 max-sm:!h-8 max-sm:!p-0",
                viewMode === 'teacher' 
                  ? (theme === 'dark' ? "bg-slate-700 text-white shadow-sm font-bold" : "bg-white text-violet-600 shadow-sm font-bold") 
                  : (theme === 'dark' ? "text-slate-500 hover:text-slate-400" : "text-violet-500/50 hover:text-violet-600")
              )}
              title={t.teacherMode}
            >
              <UserPen className="w-3.5 h-3.5 shrink-0" />
              {!sidebarCollapsed && <span className="whitespace-nowrap tracking-tight hidden sm:block truncate">{lang === 'th' ? 'ครู' : 'Teacher'}</span>}
            </button>
            <button 
              onClick={() => setViewMode('student')}
              className={cn(
                "w-full lg:flex-1 px-1.5 py-1.5 text-[10px] sm:text-[11px] lg:text-[10px] font-black rounded-full transition-all flex items-center justify-center lg:justify-center gap-2 lg:gap-1 shadow-xs min-w-0 overflow-hidden cursor-pointer",
              sidebarCollapsed ? "!w-8 !h-8 !p-0 lg:!flex-none" : "max-sm:!w-8 max-sm:!h-8 max-sm:!p-0",
                viewMode === 'student' 
                  ? (theme === 'dark' ? "bg-slate-700 text-white shadow-sm font-bold" : "bg-white text-violet-600 shadow-sm font-bold") 
                  : (theme === 'dark' ? "text-slate-500 hover:text-slate-400" : "text-violet-500/50 hover:text-violet-600")
              )}
              title={t.studentMode}
            >
              <UserCheck className="w-3.5 h-3.5 shrink-0" />
              {!sidebarCollapsed && <span className="whitespace-nowrap tracking-tight hidden sm:block truncate">{lang === 'th' ? 'นักเรียน' : 'Student'}</span>}
            </button>
          </div>
        </div>
        
        <nav className="flex-1 px-1 sm:px-2 md:px-3 lg:px-4 space-y-1 md:space-y-1.5 lg:space-y-2 overflow-y-auto custom-scrollbar pb-2">
          
          {!sidebarCollapsed ? (
            <div className={cn("pt-1 pb-1 px-2 md:px-5 lg:px-6 text-[8px] uppercase font-bold tracking-[0.2em] truncate hidden sm:block", theme === 'dark' ? "text-slate-600" : "text-purple-400")}>{lang === 'th' ? 'หลัก' : 'Main'}</div>
          ) : (
            <div aria-hidden="true" className="hidden sm:block my-1.5 mx-3 h-px bg-purple-200/40" />
          )}
          <button 
            onClick={() => setActiveTab('overview')}
            className={cn(
              "w-full p-1.5 sm:p-2 md:p-2.5 lg:p-3 rounded-full flex items-center justify-center transition-all text-left group border border-transparent",
              sidebarCollapsed ? "justify-center" : "sm:justify-start gap-1 sm:gap-2.5 lg:gap-3 sm:px-3.5 lg:px-4",
              activeTab === 'overview' 
                ? (theme === 'dark' ? "bg-purple-500/20 text-purple-200 border border-purple-500/30" : "bg-purple-100/75 text-purple-800 shadow-xs border border-purple-200/70") 
                : (theme === 'dark' ? "text-slate-400 hover:bg-slate-800 hover:text-purple-300" : "text-slate-600 hover:bg-purple-50/80 hover:text-purple-700")
            )}
            title={t.dashboard}
          >
            {!sidebarCollapsed && <div className={cn("w-1 h-3 lg:w-1.5 lg:h-4 rounded-full transition-all hidden sm:block", activeTab === 'overview' ? (theme === 'dark' ? "bg-slate-100" : "bg-purple-500") : "bg-transparent group-hover:bg-purple-200")} />}
            <LayoutDashboard className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5 shrink-0" />
            {!sidebarCollapsed && <span className="text-[9px] md:text-xs lg:text-sm font-bold truncate hidden sm:block">{t.dashboard}</span>}
          </button>

          <button 
            onClick={() => setActiveTab('table')}
            className={cn(
              "w-full p-1.5 sm:p-2 md:p-2.5 lg:p-3 rounded-full flex items-center justify-center transition-all text-left group border border-transparent",
              sidebarCollapsed ? "justify-center" : "sm:justify-start gap-1 sm:gap-2.5 lg:gap-3 sm:px-3.5 lg:px-4",
              activeTab === 'table' 
                ? (theme === 'dark' ? "bg-amber-500/20 text-amber-200 border border-amber-500/30" : "bg-amber-100/75 text-amber-800 shadow-xs border border-amber-200/70") 
                : (theme === 'dark' ? "text-slate-400 hover:bg-slate-800 hover:text-amber-300" : "text-slate-600 hover:bg-amber-50/80 hover:text-amber-700")
            )}
            title={t.spreadsheetView}
          >
            {!sidebarCollapsed && <div className={cn("w-1 h-3 lg:w-1.5 lg:h-4 rounded-full transition-all hidden sm:block", activeTab === 'table' ? "bg-amber-400" : "bg-transparent group-hover:bg-amber-200")} />}
            <TableIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5 shrink-0 text-amber-500" />
            {!sidebarCollapsed && <span className="text-[9px] md:text-xs lg:text-sm font-bold truncate hidden sm:block">{t.spreadsheetView}</span>}
          </button>

          <button 
            onClick={() => setActiveTab('report')}
            className={cn(
              "w-full p-1.5 sm:p-2 md:p-2.5 lg:p-3 rounded-full flex items-center justify-center transition-all text-left group border border-transparent",
              sidebarCollapsed ? "justify-center" : "sm:justify-start gap-1 sm:gap-2.5 lg:gap-3 sm:px-3.5 lg:px-4",
              activeTab === 'report' 
                ? (theme === 'dark' ? "bg-violet-500/20 text-violet-200 border border-violet-500/30" : "bg-violet-100/75 text-violet-800 shadow-xs border border-violet-200/70") 
                : (theme === 'dark' ? "text-slate-400 hover:bg-slate-800 hover:text-violet-300" : "text-slate-600 hover:bg-violet-50/80 hover:text-violet-700")
            )}
            title={lang === 'th' ? 'ศูนย์รายงานผล (PDF รายบุคคล)' : 'Report Center (individual PDF)'}
          >
            {!sidebarCollapsed && <div className={cn("w-1 h-3 lg:w-1.5 lg:h-4 rounded-full transition-all hidden sm:block", activeTab === 'report' ? "bg-violet-500" : "bg-transparent group-hover:bg-violet-300")} />}
            <FileText className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5 shrink-0 text-violet-500" />
            {!sidebarCollapsed && (
              <span className="text-[9px] md:text-xs lg:text-sm font-bold truncate tracking-tight hidden sm:block">
                {lang === 'th' ? 'ศูนย์รายงานผล' : 'Report Center'}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('care')}
            className={cn(
              "w-full p-1.5 sm:p-2 md:p-2.5 lg:p-3 rounded-full flex items-center justify-center transition-all text-left group border border-transparent",
              sidebarCollapsed ? "justify-center" : "sm:justify-start gap-1 sm:gap-2.5 lg:gap-3 sm:px-3.5 lg:px-4",
              activeTab === 'care'
                ? (theme === 'dark' ? "bg-rose-500/20 text-rose-200 border border-rose-500/30" : "bg-rose-100/75 text-rose-800 shadow-xs border border-rose-200/70")
                : (theme === 'dark' ? "text-slate-400 hover:bg-slate-800 hover:text-rose-300" : "text-slate-600 hover:bg-rose-50/80 hover:text-rose-700")
            )}
            title={lang === 'th' ? 'ดูแลและติดตาม (แจ้งเตือน · เอกสาร · วีซ่า)' : 'Teacher Care (Alerts · Submissions · Visa)'}
          >
            {!sidebarCollapsed && <div className={cn("w-1 h-3 lg:w-1.5 lg:h-4 rounded-full transition-all hidden sm:block", activeTab === 'care' ? "bg-rose-500" : "bg-transparent group-hover:bg-rose-300")} />}
            <HeartHandshake className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5 shrink-0 text-rose-500" />
            {!sidebarCollapsed && (
              <span className="text-[9px] md:text-xs lg:text-sm font-bold truncate tracking-tight hidden sm:block">
                {lang === 'th' ? 'ดูแลและติดตาม' : 'Teacher Care'}
              </span>
            )}
          </button>

          <button 
            onClick={() => setActiveTab('schedule')}
            className={cn(
              "w-full p-1.5 sm:p-2 md:p-2.5 lg:p-3 rounded-full flex items-center justify-center transition-all text-left group border border-transparent",
              sidebarCollapsed ? "justify-center" : "sm:justify-start gap-1 sm:gap-2.5 lg:gap-3 sm:px-3.5 lg:px-4",
              activeTab === 'schedule' 
                ? (theme === 'dark' ? "bg-pink-500/20 text-pink-200 border border-pink-500/30" : "bg-pink-100/75 text-pink-800 shadow-xs border border-pink-200/70") 
                : (theme === 'dark' ? "text-slate-400 hover:bg-slate-800 hover:text-pink-300" : "text-slate-600 hover:bg-pink-50/80 hover:text-pink-700")
            )}
            title={lang === 'th' ? 'ตารางสอน' : 'Schedule'}
          >
            {!sidebarCollapsed && <div className={cn("w-1 h-3 lg:w-1.5 lg:h-4 rounded-full transition-all hidden sm:block", activeTab === 'schedule' ? "bg-pink-500" : "bg-transparent group-hover:bg-pink-300")} />}
            <Calendar className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5 shrink-0 text-pink-500" />
            {!sidebarCollapsed && <span className="text-[9px] md:text-xs lg:text-sm font-bold truncate hidden sm:block">{lang === 'th' ? 'ตารางสอน' : 'Schedule'}</span>}
          </button>


          <button 
            onClick={() => setActiveTab('news')}
            className={cn(
              "w-full p-1.5 sm:p-2 md:p-2.5 lg:p-3 rounded-full flex items-center justify-center transition-all text-left group border border-transparent",
              sidebarCollapsed ? "justify-center" : "sm:justify-start gap-1 sm:gap-2.5 lg:gap-3 sm:px-3.5 lg:px-4",
              activeTab === 'news' ? (theme === 'dark' ? "bg-orange-500/20 text-orange-200 border border-orange-500/30" : "bg-orange-100/75 text-orange-800 shadow-xs border border-orange-200/70") : (theme === 'dark' ? "text-slate-400 hover:bg-slate-800 hover:text-orange-300" : "text-slate-600 hover:bg-orange-50/80 hover:text-orange-700")
            )}
            title={t.newsBoard}
          >
            {!sidebarCollapsed && <div className={cn("w-1 h-3 lg:w-1.5 lg:h-4 rounded-full transition-all hidden sm:block", activeTab === 'news' ? "bg-orange-500" : "bg-transparent group-hover:bg-orange-200")} />}
            <div className="relative shrink-0">
              <Megaphone className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5 text-orange-500" />
              {unreadNews && (
                <span className="absolute -top-1.5 -right-1.5 flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
                </span>
              )}
            </div>
            {!sidebarCollapsed && <span className="text-[9px] md:text-xs lg:text-sm font-bold truncate tracking-tight hidden sm:block">{t.newsBoard}</span>}
          </button>

          {!sidebarCollapsed ? (
            <div className={cn("pt-3 pb-1 px-2 md:px-5 lg:px-6 text-[8px] uppercase font-bold tracking-[0.2em] truncate hidden sm:block", theme === 'dark' ? "text-slate-600" : "text-purple-400")}>{lang === 'th' ? 'ใช้งานประจำ' : 'Daily'}</div>
          ) : (
            <div aria-hidden="true" className="hidden sm:block my-1.5 mx-3 h-px bg-purple-200/40" />
          )}
          <button 
            onClick={() => openEvaluationForm()}
            className={cn(
              "w-full p-1.5 sm:p-2 md:p-2.5 lg:p-3 rounded-full flex items-center justify-center transition-all text-left group border border-transparent text-slate-400 dark:text-slate-500 hover:bg-rose-50 dark:hover:bg-rose-950/20 hover:text-rose-600",
              sidebarCollapsed ? "justify-center" : "sm:justify-start gap-1 sm:gap-2.5 lg:gap-3 sm:px-3.5 lg:px-4"
            )}
            title={lang === 'th' ? 'ลิงก์ประเมินครู' : 'Teacher Evaluation Form'}
          >
            {!sidebarCollapsed && <div className="w-1 h-3 lg:w-1.5 lg:h-4 rounded-full transition-all bg-transparent group-hover:bg-rose-300 hidden sm:block" />}
            <NotebookPen className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5 shrink-0 text-rose-500" />
            {!sidebarCollapsed && <span className="text-[9px] md:text-xs lg:text-sm font-bold truncate hidden sm:block">{lang === 'th' ? 'ฟอร์มประเมิน' : 'Eval Form'}</span>}
            {!sidebarCollapsed && <ExternalLink className="w-2.5 h-2.5 sm:w-3 sm:h-3 ml-auto opacity-0 sm:group-hover:opacity-100 transition-opacity hidden sm:block" />}
          </button>

          <button 
            onClick={() => window.open('https://jvservice.jv.ac.th/login', '_blank')}
            className={cn(
              "w-full p-1.5 sm:p-2 md:p-2.5 lg:p-3 rounded-full flex items-center justify-center transition-all text-left group border border-transparent text-slate-400 dark:text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/25",
              sidebarCollapsed ? "justify-center" : "sm:justify-start gap-1 sm:gap-2.5 lg:gap-3 sm:px-3.5 lg:px-4"
            )}
            title={t.checkAttendance}
          >
            {!sidebarCollapsed && <div className="w-1 h-3 lg:w-1.5 lg:h-4 rounded-full transition-all bg-transparent group-hover:bg-emerald-500 hidden sm:block" />}
            <UserCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            {!sidebarCollapsed && <span className="text-[9px] md:text-xs lg:text-sm font-bold truncate hidden sm:block">{lang === 'th' ? t.checkAttendance : 'Attendance'}</span>}
            {!sidebarCollapsed && <ExternalLink className="w-2.5 h-2.5 sm:w-3 sm:h-3 ml-auto opacity-0 sm:group-hover:opacity-100 transition-opacity hidden sm:block" />}
          </button>

          {!sidebarCollapsed ? (
            <div className={cn("pt-3 pb-1 px-2 md:px-5 lg:px-6 text-[8px] uppercase font-bold tracking-[0.2em] truncate hidden sm:block", theme === 'dark' ? "text-slate-600" : "text-purple-400")}>{lang === 'th' ? 'กิจกรรม' : 'Activities'}</div>
          ) : (
            <div aria-hidden="true" className="hidden sm:block my-1.5 mx-3 h-px bg-purple-200/40" />
          )}
          <button
            onClick={() => setActiveTab('today')}
            className={cn(
              "w-full p-1.5 sm:p-2 md:p-2.5 lg:p-3 rounded-full flex items-center justify-center transition-all text-left group border border-transparent",
              sidebarCollapsed ? "justify-center" : "sm:justify-start gap-1 sm:gap-2.5 lg:gap-3 sm:px-3.5 lg:px-4",
              activeTab === 'today'
                ? (theme === 'dark' ? "bg-sky-500/20 text-sky-200 border border-sky-500/30" : "bg-sky-100/75 text-sky-800 shadow-xs border border-sky-200/70")
                : (theme === 'dark' ? "text-slate-400 hover:bg-slate-800 hover:text-sky-300" : "text-slate-600 hover:bg-sky-50/80 hover:text-sky-700")
            )}
            title={lang === 'th' ? 'งานวันนี้' : 'Today'}
          >
            {!sidebarCollapsed && <div className={cn("w-1 h-3 lg:w-1.5 lg:h-4 rounded-full transition-all hidden sm:block", activeTab === 'today' ? "bg-sky-500" : "bg-transparent group-hover:bg-sky-300")} />}
            <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5 shrink-0 text-sky-500" />
            {!sidebarCollapsed && (
              <span className="text-[9px] md:text-xs lg:text-sm font-bold truncate tracking-tight hidden sm:block">
                {lang === 'th' ? 'งานวันนี้' : 'Today'}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('calendar')}
            className={cn(
              "w-full p-1.5 sm:p-2 md:p-2.5 lg:p-3 rounded-full flex items-center justify-center transition-all text-left group border border-transparent",
              sidebarCollapsed ? "justify-center" : "sm:justify-start gap-1 sm:gap-2.5 lg:gap-3 sm:px-3.5 lg:px-4",
              activeTab === 'calendar'
                ? (theme === 'dark' ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/30" : "bg-emerald-100/75 text-emerald-800 shadow-xs border border-emerald-200/70")
                : (theme === 'dark' ? "text-slate-400 hover:bg-slate-800 hover:text-emerald-300" : "text-slate-600 hover:bg-emerald-50/80 hover:text-emerald-700")
            )}
            title={lang === 'th' ? 'ปฏิทินและกำหนดส่ง' : 'Calendar & Deadlines'}
          >
            {!sidebarCollapsed && <div className={cn("w-1 h-3 lg:w-1.5 lg:h-4 rounded-full transition-all hidden sm:block", activeTab === 'calendar' ? "bg-emerald-500" : "bg-transparent group-hover:bg-emerald-300")} />}
            <Calendar className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5 shrink-0 text-emerald-500" />
            {!sidebarCollapsed && (
              <span className="text-[9px] md:text-xs lg:text-sm font-bold truncate tracking-tight hidden sm:block">
                {lang === 'th' ? 'ปฏิทิน' : 'Calendar'}
              </span>
            )}
          </button>

          

          <button 
            onClick={() => setActiveTab('honor')}
            className={cn(
              "w-full p-1.5 sm:p-2 md:p-2.5 lg:p-3 rounded-full flex items-center justify-center transition-all text-left group border border-transparent",
              sidebarCollapsed ? "justify-center" : "sm:justify-start gap-1 sm:gap-2.5 lg:gap-3 sm:px-3.5 lg:px-4",
              activeTab === 'honor' 
                ? (theme === 'dark' ? "bg-fuchsia-500/20 text-fuchsia-200 border border-fuchsia-500/30" : "bg-fuchsia-100/75 text-fuchsia-800 shadow-xs border border-fuchsia-200/70") 
                : (theme === 'dark' ? "text-slate-400 hover:bg-slate-800 hover:text-fuchsia-300" : "text-slate-600 hover:bg-fuchsia-50/80 hover:text-fuchsia-700")
            )}
            title={lang === 'th' ? 'ทำเนียบเกียรติยศครู' : 'Teacher Honour Board'}
          >
            {!sidebarCollapsed && <div className={cn("w-1 h-3 lg:w-1.5 lg:h-4 rounded-full transition-all hidden sm:block", activeTab === 'honor' ? "bg-fuchsia-500" : "bg-transparent group-hover:bg-fuchsia-300")} />}
            <Award className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5 shrink-0 text-fuchsia-500" />
            {!sidebarCollapsed && (
              <span className="text-[9px] md:text-xs lg:text-sm font-bold truncate tracking-tight hidden sm:block">
                {lang === 'th' ? 'เกียรติยศครู' : 'Honour Board'}
              </span>
            )}
          </button>

          <button 
            onClick={() => setActiveTab('fun')}
            className={cn(
              "w-full p-1.5 sm:p-2 md:p-2.5 lg:p-3 rounded-full flex items-center justify-center transition-all text-left group border border-transparent",
              sidebarCollapsed ? "justify-center" : "sm:justify-start gap-1 sm:gap-2.5 lg:gap-3 sm:px-3.5 lg:px-4",
              activeTab === 'fun'
                ? (theme === 'dark' ? "bg-teal-500/20 text-teal-200 border border-teal-500/30" : "bg-teal-100/75 text-teal-800 shadow-xs border border-teal-200/70")
                : (theme === 'dark' ? "text-slate-400 hover:bg-slate-800 hover:text-teal-300" : "text-slate-600 hover:bg-teal-50/80 hover:text-teal-700")
            )}
            title={lang === 'th' ? 'ความบันเทิง' : 'Entertainment'}
          >
            {!sidebarCollapsed && <div className={cn("w-1 h-3 lg:w-1.5 lg:h-4 rounded-full transition-all hidden sm:block", activeTab === 'fun' ? "bg-teal-500" : "bg-transparent group-hover:bg-teal-300")} />}
            <Gamepad2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5 shrink-0 text-teal-500" />
            {!sidebarCollapsed && (
              <span className="text-[9px] md:text-xs lg:text-sm font-bold truncate tracking-tight hidden sm:block">
                {lang === 'th' ? 'ความบันเทิง' : 'Entertainment'}
              </span>
            )}
          </button>

          {!sidebarCollapsed ? (
            <div className={cn("pt-3 pb-1 px-2 md:px-5 lg:px-6 text-[8px] uppercase font-bold tracking-[0.2em] truncate hidden sm:block", theme === 'dark' ? "text-slate-600" : "text-purple-400")}>{lang === 'th' ? 'ระบบ' : 'System'}</div>
          ) : (
            <div aria-hidden="true" className="hidden sm:block my-1.5 mx-3 h-px bg-purple-200/40" />
          )}
          {/* admin-only-toolbox */}
{isAdminEmail(user?.email) && (
<button
            onClick={() => setActiveTab('toolbox')}
            className={cn(
              "w-full p-1.5 sm:p-2 md:p-2.5 lg:p-3 rounded-full flex items-center justify-center transition-all text-left group border border-transparent",
              sidebarCollapsed ? "justify-center" : "sm:justify-start gap-1 sm:gap-2.5 lg:gap-3 sm:px-3.5 lg:px-4",
              activeTab === 'toolbox'
                ? (theme === 'dark' ? "bg-indigo-500/20 text-indigo-200 border border-indigo-500/30" : "bg-indigo-100/75 text-indigo-800 shadow-xs border border-indigo-200/70")
                : (theme === 'dark' ? "text-slate-400 hover:bg-slate-800 hover:text-indigo-300" : "text-slate-600 hover:bg-indigo-50/80 hover:text-indigo-700")
            )}
            title={lang === 'th' ? 'เครื่องมือครู (เฉพาะแอดมิน)' : 'Teacher toolbox (admin only)'}
          >
            {!sidebarCollapsed && <div className={cn("w-1 h-3 lg:w-1.5 lg:h-4 rounded-full transition-all hidden sm:block", activeTab === 'toolbox' ? "bg-indigo-500" : "bg-transparent group-hover:bg-indigo-300")} />}
            <FolderOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5 shrink-0 text-indigo-500" />
            {!sidebarCollapsed && (
              <span className="text-[9px] md:text-xs lg:text-sm font-bold truncate tracking-tight hidden sm:block">
                {lang === 'th' ? 'เครื่องมือครู' : 'Toolbox'}
              </span>
            )}
          </button>
)}

          {/* admin-only-ai */}
          {isAdminEmail(user?.email) && (
            <button 
              onClick={() => setActiveTab('ai-chat')}
              className={cn(
                "w-full p-1.5 sm:p-2 md:p-2.5 lg:p-3 rounded-full flex items-center justify-center transition-all text-left group border border-transparent",
                sidebarCollapsed ? "justify-center" : "sm:justify-start gap-1 sm:gap-2.5 lg:gap-3 sm:px-3.5 lg:px-4",
                activeTab === 'ai-chat' 
                  ? (theme === 'dark' ? "bg-blue-500/20 text-blue-200 border border-blue-500/30" : "bg-blue-100/75 text-blue-800 shadow-xs border border-blue-200/70") 
                  : (theme === 'dark' ? "text-slate-400 hover:bg-slate-800 hover:text-blue-300" : "text-slate-600 hover:bg-blue-50/80 hover:text-blue-700")
              )}
              title={lang === 'th' ? 'พูดคุยกับ AI' : 'AI Chatbot'}
            >
              {!sidebarCollapsed && <div className={cn("w-1 h-3 lg:w-1.5 lg:h-4 rounded-full transition-all hidden sm:block", activeTab === 'ai-chat' ? "bg-blue-500" : "bg-transparent group-hover:bg-blue-300")} />}
              <Bot className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5 shrink-0 text-blue-500" />
              {!sidebarCollapsed && (
                <span className="text-[9px] md:text-xs lg:text-sm font-bold truncate tracking-tight hidden sm:block">
                  {lang === 'th' ? 'ผู้ช่วยสอน AI Chat' : 'AI Companion'}
                </span>
              )}
            </button>
          )}

          {/* admin-only-hub */}
{isAdminEmail(user?.email) && (
<button
            type="button"
            onClick={() => setIsManageHubOpen(true)}
            className={cn(
              "w-full p-1.5 sm:p-2 md:p-2.5 lg:p-3 rounded-full flex items-center justify-center transition-all text-left group border border-transparent",
              sidebarCollapsed ? "justify-center" : "sm:justify-start gap-1 sm:gap-2.5 lg:gap-3 sm:px-3.5 lg:px-4",
              theme === 'dark' ? "text-slate-500 hover:bg-slate-800 hover:text-sky-400" : "text-slate-400 hover:bg-sky-50/60 hover:text-sky-600"
            )}
            title={lang === 'th' ? 'ศูนย์จัดการระบบ' : 'Management Hub'}
          >
            {!sidebarCollapsed && <div className="w-1 h-3 lg:w-1.5 lg:h-4 rounded-full transition-all hidden sm:block bg-transparent group-hover:bg-sky-300" />}
            <Layers className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5 shrink-0 text-sky-500" />
            {!sidebarCollapsed && (
              <span className="text-[9px] md:text-xs lg:text-sm font-bold truncate tracking-tight hidden sm:block">
                {lang === 'th' ? 'ศูนย์จัดการระบบ' : 'Management Hub'}
              </span>
            )}
          </button>
)}

          {!sidebarCollapsed ? (
            <div className={cn("pt-3 pb-1 px-2 md:px-5 lg:px-6 text-[8px] uppercase font-bold tracking-[0.2em] truncate hidden sm:block", theme === 'dark' ? "text-slate-600" : "text-purple-400")}>{lang === 'th' ? 'โรงเรียน' : 'School'}</div>
          ) : (
            <div aria-hidden="true" className="hidden sm:block my-1.5 mx-3 h-px bg-purple-200/40" />
          )}
          <button 
            onClick={() => window.open('https://www.cp.ac.th/', '_blank')}
            className={cn(
              "w-full p-1.5 sm:p-2 md:p-2.5 lg:p-3 rounded-full flex items-center justify-center transition-all text-left group border border-transparent transition-colors",
              sidebarCollapsed ? "justify-center" : "sm:justify-start gap-1 sm:gap-2.5 lg:gap-3 sm:px-3.5 lg:px-4",
              theme === 'dark' ? "text-slate-500 hover:bg-slate-800 hover:text-fuchsia-400" : "text-slate-400 hover:bg-fuchsia-50 hover:text-fuchsia-600"
            )}
            title={t.schoolWebsite}
          >
            {!sidebarCollapsed && <div className={cn("w-1 h-3 lg:w-1.5 lg:h-4 rounded-full transition-all bg-transparent hidden sm:block", theme === 'dark' ? "group-hover:bg-fuchsia-500" : "group-hover:bg-fuchsia-200")} />}
            <Globe className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5 shrink-0 text-fuchsia-500" />
            {!sidebarCollapsed && <span className="text-[9px] md:text-xs lg:text-sm font-bold truncate hidden sm:block">{t.schoolWebsite}</span>}
            {!sidebarCollapsed && <ExternalLink className="w-2.5 h-2.5 sm:w-3 sm:h-3 ml-auto opacity-0 sm:group-hover:opacity-100 transition-opacity hidden sm:block" />}
          </button>

          <button 
            onClick={() => window.open('https://www.facebook.com/cpsuksa', '_blank')}
            className={cn(
              "w-full p-1.5 sm:p-2 md:p-2.5 lg:p-3 rounded-full flex items-center justify-center transition-all text-left group border border-transparent transition-colors",
              sidebarCollapsed ? "justify-center" : "sm:justify-start gap-1 sm:gap-2.5 lg:gap-3 sm:px-3.5 lg:px-4",
              theme === 'dark' ? "text-slate-500 hover:bg-slate-800 hover:text-sky-400" : "text-slate-400 hover:bg-sky-50 hover:text-sky-600"
            )}
            title={t.schoolFacebook}
          >
            {!sidebarCollapsed && <div className="w-1 h-3 lg:w-1.5 lg:h-4 rounded-full transition-all bg-transparent group-hover:bg-sky-200 hidden sm:block" />}
            <Facebook className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5 shrink-0 text-sky-500" />
            {!sidebarCollapsed && <span className="text-[9px] md:text-xs lg:text-sm font-bold truncate hidden sm:block">{t.schoolFacebook}</span>}
            {!sidebarCollapsed && <ExternalLink className="w-2.5 h-2.5 sm:w-3 sm:h-3 ml-auto opacity-0 sm:group-hover:opacity-100 transition-opacity hidden sm:block" />}
          </button>

          <button 
            onClick={() => window.open('https://www.facebook.com/profile.php?id=61580354680898', '_blank')}
            className={cn(
              "w-full p-1.5 sm:p-2 md:p-2.5 lg:p-3 rounded-full flex items-center justify-center transition-all text-left group border border-transparent transition-colors",
              sidebarCollapsed ? "justify-center" : "sm:justify-start gap-1 sm:gap-2.5 lg:gap-3 sm:px-3.5 lg:px-4",
              theme === 'dark' ? "text-slate-500 hover:bg-slate-800 hover:text-teal-400" : "text-slate-400 hover:bg-teal-50 hover:text-teal-600"
            )}
            title={t.departmentFacebook}
          >
            {!sidebarCollapsed && <div className="w-1 h-3 lg:w-1.5 lg:h-4 rounded-full transition-all bg-transparent group-hover:bg-teal-200 hidden sm:block" />}
            <Facebook className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5 shrink-0 text-teal-500" />
            {!sidebarCollapsed && <span className="text-[9px] md:text-xs lg:text-sm font-bold truncate hidden sm:block">{t.departmentFacebook}</span>}
            {!sidebarCollapsed && <ExternalLink className="w-2.5 h-2.5 sm:w-3 sm:h-3 ml-auto opacity-0 sm:group-hover:opacity-100 transition-opacity hidden sm:block" />}
          </button>

          
          {!sidebarCollapsed && (
            <div className={cn("pt-4 pb-1 px-2 md:px-5 lg:px-6 text-[8px] uppercase font-bold tracking-[0.2em] truncate hidden sm:block", theme === 'dark' ? "text-slate-600" : "text-purple-300")}>{lang === 'th' ? 'การตั้งค่าระบบ' : 'Preferences'}</div>
          )}

          {/* Sequential Inline Language Tagger */}
          <div className={cn("py-1", sidebarCollapsed ? "px-0" : "px-1.5 sm:px-2.5 md:px-3 lg:px-4")}>
            {!sidebarCollapsed ? (
              <div className={cn("flex flex-col sm:flex-row gap-0.5 sm:gap-1 p-0.5 sm:p-1 rounded-full border", theme === 'dark' ? "bg-slate-900/40 border-slate-800" : "bg-sky-50/60 border-sky-100/50 backdrop-blur-md")}>
                <button 
                  onClick={() => setLang('en')}
                  className={cn(
                    "flex-1 py-1 sm:py-1.5 px-0.5 sm:px-1.5 text-[8.5px] sm:text-[10px] font-bold rounded-full transition-all cursor-pointer flex items-center justify-center",
                    lang === 'en' 
                      ? (theme === 'dark' ? "bg-slate-700 text-white shadow-sm" : "bg-white text-sky-600 shadow-sm") 
                      : (theme === 'dark' ? "text-slate-500 hover:text-slate-300" : "text-sky-500/50 hover:text-sky-600")
                  )}
                >
                  EN
                </button>
                <button 
                  onClick={() => setLang('th')}
                  className={cn(
                    "flex-1 py-1 sm:py-1.5 px-0.5 sm:px-1.5 text-[8.5px] sm:text-[10px] font-bold rounded-full transition-all cursor-pointer flex items-center justify-center",
                    lang === 'th' 
                      ? (theme === 'dark' ? "bg-slate-700 text-white shadow-sm" : "bg-white text-sky-600 shadow-sm") 
                      : (theme === 'dark' ? "text-slate-500 hover:text-slate-300" : "text-sky-500/50 hover:text-sky-600")
                  )}
                >
                  TH
                </button>
              </div>
            ) : (
              <button 
                onClick={() => setLang(lang === 'en' ? 'th' : 'en')}
                className={cn(
                  "w-full p-1.5 sm:p-2 md:p-2.5 lg:p-3 rounded-full flex items-center justify-center transition-all cursor-pointer border border-transparent text-[10px] lg:text-xs font-black leading-none",
                  theme === 'dark' ? "text-slate-500 hover:bg-slate-800 hover:text-purple-400" : "text-slate-400 hover:bg-purple-50 hover:text-purple-600"
                )}
                title={lang === 'en' ? "Change to Thai" : "Change to English"}
              >
                {lang.toUpperCase()}
              </button>
            )}
          </div>

          {/* Sequential Inline Theme Toggler */}
          <div className={cn("py-1", sidebarCollapsed ? "px-0" : "px-1.5 sm:px-2.5 md:px-3 lg:px-4")}>
            {!sidebarCollapsed ? (
              <div className={cn("flex flex-col sm:flex-row gap-0.5 sm:gap-1 p-0.5 sm:p-1 rounded-full border", theme === 'dark' ? "bg-slate-900/40 border-slate-800" : "bg-amber-50/60 border-amber-100/50 backdrop-blur-md")}>
                <button 
                  onClick={() => setTheme('light')}
                  className={cn(
                    "flex-1 py-1 sm:py-1.5 px-0.5 sm:px-1.5 rounded-full transition-all flex items-center justify-center gap-1 font-bold text-[8.5px] sm:text-[10px] cursor-pointer",
                    theme === 'light' 
                      ? "bg-white text-amber-600 shadow-sm" 
                      : "text-amber-500/40 hover:text-amber-600"
                  )}
                  title="Light Mode"
                >
                  <Sun className="w-3 h-3" />
                  <span className="hidden sm:inline">Light</span>
                </button>
                <button 
                  onClick={() => setTheme('dark')}
                  className={cn(
                    "flex-1 py-1 sm:py-1.5 px-0.5 sm:px-1.5 rounded-full transition-all flex items-center justify-center gap-1 font-bold text-[8.5px] sm:text-[10px] cursor-pointer",
                    theme === 'dark' 
                      ? "bg-slate-700 text-white shadow-sm" 
                      : "text-amber-500 hover:text-amber-600"
                  )}
                  title="Dark Mode"
                >
                  <Moon className="w-3 h-3" />
                  <span className="hidden sm:inline">Dark</span>
                </button>
              </div>
            ) : (
              <button 
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                className={cn(
                  "w-full p-1.5 sm:p-2 md:p-2.5 lg:p-3 rounded-full flex items-center justify-center transition-all cursor-pointer border border-transparent",
                  theme === 'dark' ? "text-amber-400 hover:bg-slate-800" : "text-amber-500 hover:bg-amber-50 hover:text-amber-600"
                )}
                title={theme === 'dark' ? "Light Mode" : "Dark Mode"}
              >
                {theme === 'dark' ? <Sun className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5" /> : <Moon className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5" />}
              </button>
            )}
          </div>

          {/* Live Sync Info Block */}
          {!sidebarCollapsed && (
            <div className="px-1.5 sm:px-2.5 md:px-3 lg:px-4 py-1">
              <div className={cn(
                "p-2 sm:p-2.5 rounded-2xl overflow-hidden hidden sm:block",
                theme === 'dark' ? "border bg-slate-900/30 border-slate-800/60" : "border-[2.5px] border-white bg-white/30"
              )}>
                <p className={cn("text-[7.5px] md:text-[8px] font-bold uppercase tracking-widest mb-0.5 truncate", theme === 'dark' ? "text-slate-500" : "text-purple-500/70")}>{t.syncStatus}</p>
                <div className="flex items-center gap-1 sm:gap-1.5">
                  {isSyncing ? (
                    <>
                      <div className="relative flex h-1.5 w-1.5 shrink-0 items-center justify-center">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-1 w-1 bg-amber-500"></span>
                      </div>
                      <p className={cn("text-[7.5px] md:text-[8px] font-bold truncate text-amber-500")}>
                        {lang === 'th' ? 'กำลังซิงค์...' : 'Syncing...'}
                      </p>
                    </>
                  ) : hasSyncError ? (
                    <>
                      <div className="w-1.5 h-1.5 bg-rose-500 rounded-full shadow-xs shadow-rose-500/50" />
                      <p className={cn("text-[7.5px] md:text-[8px] font-bold truncate text-rose-500")}>
                        {lang === 'th' ? 'ซิงค์ล้มเหลว' : 'Sync Error'}
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse shadow-xs shadow-emerald-500/50" />
                      <p className={cn("text-[7.5px] md:text-[8px] font-bold truncate", theme === 'dark' ? "text-slate-200" : "text-slate-700")}>
                        {data?.cachedAt 
                          ? (lang === 'th' ? formatTimeAgo(data.cachedAt) : `Synced ${formatTimeAgo(data.cachedAt)}`)
                          : 'LIVE SYNC OK'}
                      </p>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Sequential Inline Logout Button */}
          <div className="px-1 sm:px-2 py-1">
            <button 
              onClick={() => logout()}
              className={cn(
                "w-full flex items-center justify-center p-1.5 sm:p-2.5 rounded-xl sm:rounded-2xl transition-all font-bold group cursor-pointer",
                sidebarCollapsed ? "justify-center" : "sm:justify-between",
                theme === 'dark' ? "text-slate-500 hover:bg-red-950/30 hover:text-red-400" : "text-slate-400 hover:bg-red-50 hover:text-red-400"
              )}
              title={t.logout}
            >
              <div className="flex items-center gap-1 sm:gap-2.5 overflow-hidden justify-center sm:justify-start">
                <LogOut className="w-3.5 h-3.5 shrink-0 text-red-400" />
                {!sidebarCollapsed && <span className="text-[10px] sm:text-xs group-hover:scale-105 transition-transform truncate hidden sm:block">{t.logout}</span>}
              </div>
              {!sidebarCollapsed && <ChevronRight className="w-2.5 h-2.5 shrink-0 hidden sm:block" />}
            </button>
          </div>
        </nav>
      </aside>

      {/* Main Content */}
      <main className={cn("flex-1 flex flex-col overflow-hidden transition-colors duration-500 bg-transparent")}>
        <header className={cn(
          "h-16 sm:h-24 transition-colors border-b px-2 sm:px-4 lg:px-8 flex items-center justify-between shrink-0 relative z-[50]",
          theme === 'dark' ? "bg-slate-950/[0.08] backdrop-blur-lg border-slate-800/20" : "bg-white/[0.08] backdrop-blur-lg border-white/[0.12]"
        )}>
          {/* Mobile & iPad: app logo + live-sync dot (since sidebar is hidden below xl) */}
          <div className="xl:hidden shrink-0 mr-2 sm:mr-3 relative" aria-label="WorkLoop">
            <WorkLoopLogo className="w-8 h-8 sm:w-9 sm:h-9" />
            {/* Live-sync status dot (replaces the LIVE card on mobile & iPad) */}
            <span
              className="absolute -top-0.5 -right-0.5 z-10 flex h-[0.4rem] w-[0.4rem]"
              title={isSyncing ? t.liveSyncing : t.liveSyncActive}
              role="status"
              aria-label={isSyncing ? t.liveSyncing : t.liveSyncActive}
            >
              <span className={cn("absolute inline-flex h-full w-full rounded-full", isSyncing ? "wl-status-halo-sync bg-sky-400" : "wl-status-halo bg-emerald-400")}></span>
              <span className={cn("relative inline-flex rounded-full h-[0.4rem] w-[0.4rem] ring-1 ring-white/95 dark:ring-slate-900", isSyncing ? "wl-status-dot-sync bg-sky-500" : "wl-status-dot bg-emerald-500")}></span>
            </span>
          </div>
          {/* Mobile: app name with animated eyes */}
          <div className="sm:hidden flex-1 min-w-0 flex flex-col justify-center" aria-label={t.appName + ' · ' + (lang === 'th' ? 'กลุ่มสาระการเรียนรู้ภาษาต่างประเทศ' : 'Foreign Languages Department')}>
            <span className="inline-flex items-baseline text-lg font-medium tracking-tight leading-none select-none" aria-hidden="true">
              {Array.from(String(t.appName)).map((ch, i) => (
                ch === 'o' && i >= 4
                  ? <span key={i} className={cn("wl-mini-eye", theme === 'dark' ? "text-white" : "text-purple-700")} />
                  : <span key={i} className={cn("inline-block", theme === 'dark' ? "text-white" : "text-purple-700")}>{ch}</span>
              ))}
            </span>
            <p className={cn("mt-0.5 text-[7px] font-medium leading-tight truncate", theme === 'dark' ? "text-white" : "text-purple-700")}>{lang === 'th' ? 'กลุ่มสาระการเรียนรู้ภาษาต่างประเทศ' : 'Foreign Languages Department'}</p>
          </div>
          <div className="hidden sm:block min-w-0 flex-1 mr-3 sm:mr-0">
            <h1 className={cn(
              "text-[10px] min-[360px]:text-xs min-[400px]:text-sm sm:text-sm md:text-base lg:text-xl xl:text-2xl font-medium tracking-tight leading-tight transition-colors duration-500 sm:whitespace-normal",
              theme === 'dark' ? "text-white" : "text-purple-900"
            )} title={t.appName + " · " + t.appHeading}><span className={cn(!sidebarCollapsed && "xl:hidden")}><span className={cn("inline-flex items-baseline font-medium tracking-tight leading-none select-none", theme === 'dark' ? "text-white" : "text-purple-700")} aria-label={t.appName}>{Array.from(String(t.appName)).map((ch, i) => (ch === 'o' && i >= 4 ? <span key={i} aria-hidden="true" className="wl-mini-eye" /> : <span key={i} aria-hidden="true">{ch}</span>))}</span><span className="opacity-30 mx-1.5 sm:mx-2 font-normal">|</span></span><span className={cn("font-medium", theme === 'dark' ? "text-white" : "text-purple-700")}>{t.appHeading}</span></h1>
            <div className="flex items-center gap-1 sm:gap-2 mt-0.5 sm:mt-1">
              <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3 mt-0.5 sm:mt-1">
                <div className="flex items-center gap-1 sm:gap-2">
                  <div className={cn("hidden xl:block w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full transition-colors duration-500", 
                    "bg-emerald-400")} 
                  />
                  <p className={cn("text-[8px] sm:text-[10px] font-bold uppercase tracking-widest truncate max-w-[80px] sm:max-w-none", theme === 'dark' ? "text-slate-500" : "text-purple-400/80")}>
                    {viewMode === 'teacher'
                      ? (lang === 'th'
                          ? `ระบบนิเทศและติดตามการสอนครูต่างชาติ · ${semesterLabel(selectedSemester, 'th')}`
                          : `Foreign Teacher Observation & Monitoring · ${semesterLabel(selectedSemester, 'en')}`)
                      : (lang === 'th'
                          ? `ระบบประเมินการสอนโดยผู้เรียน · ${semesterLabel(selectedSemester, 'th')}`
                          : `Student Teaching Evaluation System · ${semesterLabel(selectedSemester, 'en')}`)}
                  </p>
                </div>
              </div>
            </div>
          </div>
          
          <div className="flex items-center gap-1.5 lg:gap-2 flex-wrap sm:flex-nowrap justify-end select-none">
            {/* Semester Selector */}
            <div className="flex items-center gap-1 sm:gap-1.5 shrink min-w-0">
              <select
                value={selectedSemesterId}
                onChange={(e) => setSelectedSemesterId(e.target.value)}
                aria-label={lang === 'th' ? 'เลือกภาคเรียน' : 'Select semester'}
                className={cn(
                  "h-7 px-2 py-0 rounded-full border text-[10px] sm:text-[11px] font-bold transition-all shadow-xs cursor-pointer outline-none max-w-[100px] min-[400px]:max-w-[130px] sm:max-w-[150px] lg:max-w-[190px] truncate",
                  theme === 'dark' 
                    ? "bg-slate-900 border-slate-800 text-slate-200 hover:border-slate-700 focus:border-sky-500" 
                    : "bg-white border-purple-100 text-purple-900 hover:border-purple-200 focus:border-purple-400"
                )}
              >
                {semesters.map((sem, idx) => {
                  const isNewest = idx === 0;
                  const label = semesterLabel(sem, lang) + (isNewest ? (lang === 'th' ? ' (ล่าสุด)' : ' (latest)') : '');
                  return (
                    <option key={sem.id} value={sem.id} className={theme === 'dark' ? "bg-slate-900 text-white" : "bg-white text-slate-900"}>
                      {label}
                    </option>
                  );
                })}
              </select>
              {selectedSemesterId !== latestId && (
                <span className={cn(
                  "px-1.5 sm:px-2 py-0.5 rounded-full text-[8px] sm:text-[9px] font-bold border uppercase tracking-wider whitespace-nowrap shrink-0",
                  theme === 'dark'
                    ? "bg-amber-950/40 border-amber-800/60 text-amber-300"
                    : "bg-amber-50 border-amber-200 text-amber-800"
                )}>
                  {lang === 'th' ? 'ข้อมูลย้อนหลัง' : 'Archived'}
                </span>
              )}
            </div>

            {/* Notification bell (replaces the floating banner that covered the header) */}
            <div className="relative shrink-0">
              <button
                type="button"
                aria-label={lang === 'th' ? 'การแจ้งเตือน' : 'Notifications'}
                title={lang === 'th' ? 'การแจ้งเตือน' : 'Notifications'}
                onClick={() => {
                  const next = !bellOpen;
                  setBellOpen(next);
                  if (next && alert16) {
                    try { localStorage.setItem('wl-alert16', alert16.todayStr); } catch {}
                    setAlertDismissed(alert16.todayStr);
                  }
                }}
                className={cn(
                  "relative h-7 w-7 rounded-full border flex items-center justify-center transition-all shadow-xs cursor-pointer active:scale-95",
                  theme === 'dark' ? "bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700" : "bg-white border-purple-100 text-purple-600 hover:bg-purple-50"
                )}
              >
                <Bell className="w-3 h-3" />
                {alert16 && alertDismissed !== alert16.todayStr && (
                  <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-pink-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-pink-500"></span>
                  </span>
                )}
              </button>
              {bellOpen && typeof document !== 'undefined' && createPortal(
                <>
                  <div className="fixed inset-0 z-[9998] bg-slate-900/10" onClick={() => setBellOpen(false)} />
                  <div
                    role="dialog"
                    data-popup="true"
aria-label={lang === 'th' ? 'การแจ้งเตือน' : 'Notifications'}
                    className={cn(
                      "fixed left-3 right-3 top-14 sm:left-auto sm:right-4 sm:top-16 sm:w-80 z-[9999] rounded-2xl border shadow-xl p-3 text-left max-h-[75vh] overflow-y-auto",
                      theme === 'dark' ? "bg-slate-900 border-slate-700 text-slate-200" : "bg-white border-purple-100 text-slate-800"
                    )}
                    style={{ backgroundColor: theme === 'dark' ? '#0f172a' : '#ffffff', opacity: 1, backdropFilter: 'none', WebkitBackdropFilter: 'none' }}
                  >
                    <div className="text-xs font-black mb-2">{lang === 'th' ? 'การแจ้งเตือน' : 'Notifications'}</div>
                    {alert16 ? (
                      <div className={cn("rounded-xl border p-2.5 text-[11px] font-bold space-y-0.5", theme === 'dark' ? "bg-purple-950/30 border-purple-900/50 text-purple-200" : "bg-purple-50 border-purple-100 text-purple-900")}>
                        <div className="font-black">
                          {lang === 'th' ? 'เลย 16.00 น. แล้ว ยังไม่ได้ประเมิน ' + alert16.count + ' คน' : 'It is past 4 PM — ' + alert16.count + ' not yet evaluated'}
                        </div>
                        {alert16.items.map((x: any, idx: number) => (
<div key={`${x.name}-${idx}`} className={cn("pt-2 mt-2 border-t first:border-t-0 first:pt-0 first:mt-0", theme === 'dark' ? "border-purple-900/50" : "border-purple-200/70")}>
<div className="font-black">{x.name}</div>
<div className="flex flex-wrap gap-1 mt-1">
{x.slots.map((s: any, i: number) => (
<span key={i} className={cn("px-1.5 py-0.5 rounded-md border text-[10px] font-bold", theme === 'dark' ? "border-slate-700 bg-slate-900 text-slate-200" : "border-purple-200 bg-white text-purple-900")}>
{(lang === 'th' ? 'คาบ ' : 'P') + s.p}{s.t ? ' · ' + s.t : ''}{s.c ? ' · ' + s.c : ''}{s.co ? ' · ' + (lang === 'th' ? 'คู่กับ ' : 'with ') + s.co : ''}
</span>
))}
</div>
</div>
))}
                      </div>
                    ) : (
                      <p className={cn("text-[11px] font-semibold py-3 text-center", theme === 'dark' ? "text-slate-400" : "text-slate-500")}>
                        {lang === 'th' ? 'ไม่มีการแจ้งเตือนใหม่' : 'No new notifications'}
                      </p>
                    )}
                  </div>
                </>,
                document.body
              )}
            </div>

            {/* Live Sync Status Indicator Badge (Desktop xl+ only; mobile & iPad show dot on logo) */}
            <div className={cn(
              "hidden xl:flex items-center gap-1.5 px-2 py-1 lg:px-2 lg:py-0.5 rounded-full border text-[9px] lg:text-[10px] font-bold transition-all shadow-xs select-none",
              theme === 'dark' 
                ? "bg-slate-900 border-slate-800 text-slate-300" 
                : "bg-emerald-50 border-emerald-100 text-emerald-800"
            )}>
              <span className="relative flex h-2 w-2">
                <span className={cn(
                  "absolute inline-flex h-full w-full rounded-full opacity-75",
                  isSyncing ? "animate-ping bg-sky-400" : "animate-pulse bg-emerald-400"
                )}></span>
                <span className={cn(
                  "relative inline-flex rounded-full h-2 w-2",
                  isSyncing ? "bg-sky-500" : "bg-emerald-500"
                )}></span>
              </span>
              <span className="font-bold uppercase tracking-wider hidden sm:inline">
                {isSyncing ? t.liveSyncing : t.liveSyncActive}
              </span>
              <span className="text-[8px] lg:text-[9px] opacity-75 hidden xl:inline border-l pl-1.5 border-emerald-200 dark:border-slate-800 font-mono font-medium">
                {new Date(lastSyncChecked).toLocaleTimeString(lang === 'th' ? 'th-TH' : 'en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            </div>

            <button 
              onClick={handleRefreshClick}
              disabled={loading}
              className={cn(
                "relative p-1 px-2 lg:px-2 lg:py-0.5 text-[10px] font-black uppercase tracking-wider rounded-full hidden sm:flex items-center gap-1.5 disabled:opacity-50 transition-all shadow-sm active:scale-95 border cursor-pointer",
                theme === 'dark' ? "bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700" : "bg-white border-purple-100 text-purple-600 hover:bg-purple-50"
              )}
            >
              <RefreshCw className={cn("w-3 h-3", loading && "animate-spin")} />
              <span className="hidden xl:inline">{t.refreshSync}</span>
              {hasSyncError && (
                <span className="absolute -top-1 -right-1 flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500 shadow-[0_0_8px_rgba(239,68,68,0.7)]"></span>
                </span>
              )}
            </button>

            {/* Top Display Zoom Controller for 100% Visibility on All Screen Sizes */}
            <div className={cn(
              "flex items-center p-0.5 lg:p-0.5 rounded-full border gap-0.5 lg:gap-0.5 shadow-xs transition-all", 
              theme === 'dark' ? "bg-slate-800 border-slate-700 text-slate-200" : "bg-teal-50/50 border-teal-100 text-teal-900"
            )}
              title={t.displayZoom}
            >
              <span className="text-[7px] lg:text-[9.5px] font-black uppercase tracking-wider pl-1.5 hidden xl:inline">{t.displayZoom}</span>
              <div className="flex gap-0.5 sm:gap-1 items-center bg-transparent">
                <button
                  onClick={() => setDisplayZoom(prev => Math.max(0.7, parseFloat((prev - 0.05).toFixed(2))))}
                  className={cn(
                    "p-0.5 rounded-full transition-all flex items-center justify-center font-bold cursor-pointer border hover:scale-105 active:scale-95 shadow-2xs",
                    theme === 'dark' 
                      ? "bg-slate-700 hover:bg-slate-600 text-white border-slate-600" 
                      : "bg-white hover:bg-teal-100 text-teal-700 border-teal-200"
                  )}
                  title={t.zoomOut}
                >
                  <ZoomOut className="w-2.5 h-2.5 shrink-0" />
                </button>
                
                <button
                  onClick={() => setDisplayZoom(1.0)}
                  className={cn(
                    "flex px-1 py-0 rounded-md transition-all items-center justify-center font-black text-[9px] cursor-pointer text-center select-none",
                    theme === 'dark'
                      ? "text-slate-200 hover:text-white hover:bg-slate-700"
                      : "text-teal-800 hover:text-teal-950 hover:bg-teal-100"
                  )}
                  title={t.zoomReset}
                >
                  {Math.round(displayZoom * 100)}%
                </button>

                <button
                  onClick={() => setDisplayZoom(prev => Math.min(1.3, parseFloat((prev + 0.05).toFixed(2))))}
                  className={cn(
                    "p-0.5 rounded-full transition-all flex items-center justify-center font-bold cursor-pointer border hover:scale-105 active:scale-95 shadow-2xs",
                    theme === 'dark' 
                      ? "bg-slate-700 hover:bg-slate-600 text-white border-slate-600" 
                      : "bg-white hover:bg-teal-100 text-teal-700 border-teal-200"
                  )}
                  title={t.zoomIn}
                >
                  <ZoomIn className="w-2.5 h-2.5 shrink-0" />
                </button>
              </div>
            </div>





            <div className={cn("hidden xl:block h-7 w-px mx-1.5", theme === 'dark' ? "bg-slate-800" : "bg-purple-100")} />
            <div className="hidden sm:flex items-center gap-2 sm:gap-4 group">
              <div className="text-right hidden xl:block">
                <p className={cn("text-xs font-black leading-none transition-colors", theme === 'dark' ? "text-white" : "text-purple-900")}>{user?.displayName || 'Admin'}</p>
                <p className={cn("text-[10px] mt-1 font-bold transition-colors", theme === 'dark' ? "text-slate-500" : "text-purple-300")}>{user?.email?.split('@')[0]}</p>
              </div>
              <div className={cn(
                "w-7 h-7 sm:w-8 sm:h-8 border-2 rounded-xl flex items-center justify-center shadow-lg overflow-hidden transition-all group-hover:scale-110",
                theme === 'dark' ? "bg-slate-800 border-slate-700 shadow-black/40" : "bg-purple-100 border-white shadow-purple-100"
              )}>
                {user?.photoURL ? <img src={user.photoURL} referrerPolicy="no-referrer" alt="" /> : <span className={cn("text-[10px] sm:text-base font-black", theme === 'dark' ? "text-slate-400" : "text-purple-500")}>AI</span>}
              </div>
            </div>
          </div>
        </header>

        {pullY > 0 && (
          <div className="fixed left-1/2 -translate-x-1/2 z-30 sm:hidden pointer-events-none" style={{ top: 72 + pullY * 0.3, opacity: Math.min(1, pullY / 56) }}>
            <div className="h-8 w-8 rounded-full bg-white shadow-md border border-purple-100 flex items-center justify-center">
              <RefreshCw className={cn("w-4 h-4", pullY >= 56 ? "text-pink-500" : "text-purple-500")} style={{ transform: 'rotate(' + pullY * 4 + 'deg)' }} />
            </div>
          </div>
        )}
        <div
          className={cn("flex-1 overflow-auto overscroll-y-contain p-2 pb-24 sm:p-4 sm:pb-24 lg:p-6 lg:pb-24 xl:pb-6 transition-colors duration-500 bg-transparent relative z-10")}
          onTouchStart={(e) => {
            if (window.innerWidth >= 640) return;
            pullStart.current = e.currentTarget.scrollTop <= 0 ? e.touches[0].clientY : null;
          }}
          onTouchMove={(e) => {
            if (pullStart.current === null) return;
            const dy = e.touches[0].clientY - pullStart.current;
            if (dy > 0 && e.currentTarget.scrollTop <= 0) setPullY(Math.min(dy * 0.5, 80));
            else setPullY(0);
          }}
          onTouchEnd={() => {
            if (pullStart.current !== null && pullY >= 56 && !loading) handleRefreshClick();
            pullStart.current = null;
            setPullY(0);
          }}
          onTouchCancel={() => { pullStart.current = null; setPullY(0); }}
        >
          {/* Live status check banners - Show on critical emergency fallback (when no cache is available and only mock data is shown) only */}
          {data?.isMock && (
            <motion.div 
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              className={cn(
                "mb-6 p-4 sm:p-5 rounded-3xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-lg backdrop-blur-md relative overflow-hidden",
                data.isMock
                  ? (theme === 'dark' ? "bg-red-950/40 border-red-900/50 text-red-100" : "bg-red-50/95 border-red-200 text-red-900")
                  : (theme === 'dark' ? "bg-amber-950/40 border-amber-900/50 text-amber-100" : "bg-amber-50/95 border-amber-200 text-amber-900")
              )}
            >
              {/* Subtle pulsing background glow */}
              <div className={cn("absolute -right-10 -bottom-10 w-40 h-40 rounded-full blur-3xl opacity-20 pointer-events-none", data.isMock ? "bg-red-500 animate-pulse" : "bg-amber-500 animate-pulse")} />

              <div className="flex items-start gap-3.5 z-10 w-full sm:w-auto">
                <div className={cn(
                  "p-2.5 rounded-2xl shrink-0 mt-0.5",
                  data.isMock 
                    ? (theme === 'dark' ? "bg-red-500/10 text-red-400" : "bg-red-100 text-red-600")
                    : (theme === 'dark' ? "bg-amber-500/10 text-amber-400" : "bg-amber-100 text-amber-600")
                )}>
                  <AlertTriangle className="w-5 h-5 animate-pulse" />
                </div>
                <div>
                  <h4 className="font-extrabold text-sm sm:text-base tracking-tight mb-1 flex items-center gap-1.5 flex-wrap">
                    <span>
                      {data.isMock 
                        ? (lang === 'th' ? "กำลังแสดงข้อมูลสำรองชั่วคราว (Offline Backup)" : "Viewing Temporary Backup Data (Offline)")
                        : (lang === 'th' ? "กำลังแสดงข้อมูลเก่าในแคช (Cached Data Snapshot)" : "Viewing Cached Data Snapshot")
                      }
                    </span>
                    <span className={cn(
                      "text-[9px] px-1.5 py-0.5 rounded-full font-bold uppercase tracking-wider",
                      data.isMock
                        ? (theme === 'dark' ? "bg-red-500/20 text-red-400" : "bg-red-200 text-red-800")
                        : (theme === 'dark' ? "bg-amber-500/20 text-amber-400" : "bg-amber-200 text-amber-800")
                    )}>
                      {data.isMock ? "Simulated" : "Cached"}
                    </span>
                  </h4>
                  <p className="text-xs font-medium opacity-85 leading-relaxed max-w-2xl">
                    {data.isMock 
                      ? (lang === 'th' 
                          ? `ระบบไม่สามารถดึงข้อมูลปัจจุบันจาก Google Sheets ของท่านได้เนื่องจากอายุของ Session ยืนยันตัวตน Google หมดอายุ (หรือโครงสร้างสเปรดชีตไม่สำเร็จ) เพื่อความลื่นไหลระบบจึงพึ่งพาข้อมูลตัวอย่างสำรองอยู่ ณ ขณะนี้`
                          : `The system was unable to load real-time sheets data because your Google authentication session is expired. Defaulting to pre-compiled mock data structure.`)
                      : (lang === 'th' 
                          ? `ไม่สามารถเชื่อมต่อดึงข้อมูลล่าสุดพรีวิวแบบเรียลไทม์ได้ และกำลังใช้ข้อมูลที่แคชบันทึกไว้ในอุปกรณ์ล่าสุดของท่านเมื่อสิทธิ์การจำลองข้อมูลถูกต้องเพื่อเป็นประโยชน์หลัก`
                          : `The system cannot establish a fresh live connection with your Google Sheet. Displaying the last successfully fetched offline cache snapshot from local storage.`)
                    }
                  </p>
                  <p className="text-[10px] opacity-60 font-mono mt-1">
                    Error Log: {data.error || 'Unauthorized Google Request (401)'}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center justify-end w-full sm:w-auto gap-2.5 z-10">
                <button
                  onClick={handleReauth}
                  disabled={isReauthorizing}
                  className={cn(
                    "w-full sm:w-auto px-5 py-2.5 text-xs font-black rounded-2xl transition-all shadow-md active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer",
                    data.isMock
                      ? (theme === 'dark' ? "bg-red-500 text-white hover:bg-red-600" : "bg-red-600 text-white hover:bg-red-700")
                      : (theme === 'dark' ? "bg-amber-500 text-slate-900 hover:bg-amber-600" : "bg-amber-600 text-white hover:bg-amber-700")
                  )}
                >
                  <RefreshCw className={cn("w-3.5 h-3.5", isReauthorizing && "animate-spin")} />
                  {lang === 'th' ? "เชื่อมต่อสิทธิ์กูเกิลใหม่ (Re-Login)" : "Re-authenticate with Google"}
                </button>
              </div>
            </motion.div>
          )}

          <AnimatePresence mode="wait">
            {activeTab === 'overview' ? (
              <motion.div 
                key="overview"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="flex flex-col gap-4 sm:gap-5 pb-10"
              >
                {/* Stats Cards Row */}
                <section className="grid grid-cols-3 gap-2.5 sm:gap-5">
                  {[
                    {
                      label: t.totalEntries,
                      value: overviewKpiStats.totalEntries.toLocaleString(),
                      color: "purple",
                      trend: overviewKpiStats.thisWeekCount > 0
                        ? (lang === 'th' ? `+${overviewKpiStats.thisWeekCount.toLocaleString()} ใน 7 วันล่าสุด` : `+${overviewKpiStats.thisWeekCount.toLocaleString()} this week`)
                        : overviewKpiStats.latestDate
                          ? (lang === 'th' ? `ล่าสุด ${overviewKpiStats.latestDate}` : `Latest ${overviewKpiStats.latestDate}`)
                          : '—',
                    },
                    {
                      label: lang === 'th' ? 'คะแนนเฉลี่ยรวม' : 'AVERAGE SCORE',
                      value: overviewKpiStats.avgScore !== null ? overviewKpiStats.avgScore.toFixed(2) : '—',
                      color: "sky",
                      trend: overviewKpiStats.avgScore !== null
                        ? `${ratingLabel(overviewKpiStats.avgScore, lang)} · ${lang === 'th' ? 'เต็ม 5.0' : '/ 5.0'}`
                        : (lang === 'th' ? 'ยังไม่มีคะแนน' : 'No ratings yet'),
                    },
                    {
                      label: lang === 'th' ? 'ครูต่างชาติที่ถูกประเมิน' : 'TEACHERS EVALUATED',
                      value: overviewKpiStats.totalForeign > 0
                        ? `${overviewKpiStats.evaluatedForeign}/${overviewKpiStats.totalForeign}`
                        : `${overviewKpiStats.evaluatedForeign}`,
                      color: "emerald",
                      trend: overviewKpiStats.totalForeign > 0
                        ? (overviewKpiStats.remainingForeign === 0
                          ? (lang === 'th' ? 'ครบทุกคนแล้ว' : 'All evaluated')
                          : (lang === 'th' ? `รอประเมินอีก ${overviewKpiStats.remainingForeign} คน` : `${overviewKpiStats.remainingForeign} not yet evaluated`))
                        : (overviewKpiStats.evaluatedForeign > 0
                          ? (lang === 'th' ? 'คนที่มีข้อมูลประเมิน' : 'Evaluated teachers')
                          : (lang === 'th' ? 'ยังไม่มีข้อมูล' : 'No data yet')),
                    },
                  ].map((stat, i) => (
                    <motion.div
                      key={i}
                      whileHover={{ y: -3, transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] } }}
                      whileTap={{ scale: 0.98 }}
                      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                      className={cn(
                        "px-2.5 py-3 sm:px-4 sm:py-5 rounded-2xl flex flex-col items-center justify-between text-center gap-2 min-h-[140px] sm:min-h-[190px] lg:min-h-[210px] transition-all relative overflow-hidden border group hover:shadow-md",
                        stat.color === 'purple' ? "hover:border-purple-300" : stat.color === 'sky' ? "hover:border-sky-300" : "hover:border-emerald-300",
                        theme === 'dark' ? "bg-slate-950/40 border-slate-800" : "bg-white border-purple-100/80 shadow-sm"
                      )}
                    >
                      
                      <span className={cn("relative text-[8px] sm:text-[10px] font-bold uppercase tracking-wide sm:tracking-[0.16em] max-w-full truncate", stat.color === 'purple' ? "text-purple-500" : stat.color === 'sky' ? "text-sky-500" : "text-emerald-500")}>{stat.label}</span>
                      <motion.span
                        className={cn(
                          "relative text-[clamp(2.5rem,12vw,4rem)] sm:text-7xl md:text-[5.25rem] lg:text-8xl font-extrabold leading-none tracking-tighter tabular-nums",
                          stat.color === 'purple' ? (theme === 'dark' ? "text-purple-300" : "text-purple-900") :
                          stat.color === 'sky' ? (theme === 'dark' ? "text-sky-300" : "text-sky-900") :
                          (theme === 'dark' ? "text-emerald-300" : "text-emerald-900")
                        )}
                      >{stat.value}</motion.span>
                      <span className={cn("relative text-[8px] sm:text-[10px] font-bold max-w-full truncate", stat.color === 'purple' ? "text-purple-400" : stat.color === 'sky' ? "text-sky-400" : "text-emerald-400")}>{stat.trend}</span>
                    </motion.div>
                  ))}
                </section>

                {/* 📌 Dynamic Quick Portals / ระบบอำนวยความสะดวกด่วน */}
                <section className="grid grid-cols-2 gap-3 sm:gap-5">
                  {/* Class Attendance check attendance portal card */}
                  <motion.div
                    whileHover={{ y: -4, transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] } }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => {
                      triggerHaptic();
                      window.open('https://jvservice.jv.ac.th/login', '_blank');
                    }}
                    className={cn(
                      "p-4 sm:p-6 rounded-2xl sm:rounded-3xl cursor-pointer relative overflow-hidden transition-all group flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-3xs",
                      theme === 'dark' 
                        ? "border bg-slate-900 border-slate-800 shadow-emerald-500/5 hover:border-emerald-500/30" 
                        : "border-[2.5px] border-white bg-emerald-50/25 hover:bg-emerald-50/40 hover:border-white shadow-sm shadow-slate-200/50"
                    )}
                  >
                    <div className="flex items-center gap-3 sm:gap-6 z-10 text-left">
                      <div className={cn(
                        "w-11 h-11 sm:w-16 sm:h-16 rounded-2xl sm:rounded-3xl flex items-center justify-center group-hover:scale-105 transition-transform shrink-0",
                        theme === 'dark' ? "bg-emerald-500/15" : "bg-emerald-100/70"
                      )}>
                        <UserCheck className="w-5 h-5 sm:w-8 sm:h-8 text-emerald-500" />
                      </div>
                      <div>
                        <span className={cn("text-[9.5px] sm:text-[11px] font-black uppercase tracking-widest block opacity-70", theme === 'dark' ? "text-emerald-400" : "text-emerald-700")}>
                          {lang === 'th' ? 'ระบบตรวจเช็คเวลาเรียนและเข้าสอน' : 'Class Attendance Portal'}
                        </span>
                        <h4 className={cn("text-[15px] sm:text-[22px] md:text-[24px] lg:text-[26px] font-black tracking-tight leading-tight mt-1", theme === 'dark' ? "text-slate-100" : "text-purple-900")}>
                          {lang === 'th' ? 'เช็คชื่อเข้าชั้นเรียน' : 'Class Attendance'}
                        </h4>
                      </div>
                    </div>
                    <div className={cn(
                      "hidden md:flex w-10 h-10 rounded-full items-center justify-center border transition-all group-hover:translate-x-1 shrink-0",
                      theme === 'dark' ? "border-slate-800 text-slate-500" : "border-slate-200 text-slate-400"
                    )}>
                      <ExternalLink className="w-4 h-4" />
                    </div>
                  </motion.div>

                  {/* Evaluation form portal card */}
                  <motion.div
                    whileHover={{ y: -4, transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] } }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => {
                      triggerHaptic();
                      openEvaluationForm();
                    }}
                    className={cn(
                      "p-4 sm:p-6 rounded-2xl sm:rounded-3xl cursor-pointer relative overflow-hidden transition-all group flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-3xs",
                      theme === 'dark' 
                        ? "border bg-slate-900 border-slate-800 shadow-rose-500/5 hover:border-rose-500/30" 
                        : "border-[2.5px] border-white bg-rose-50/25 hover:bg-rose-50/40 hover:border-white shadow-sm shadow-slate-200/50"
                    )}
                  >
                    <div className="flex items-center gap-3 sm:gap-6 z-10 text-left">
                      <div className={cn(
                        "w-11 h-11 sm:w-16 sm:h-16 rounded-2xl sm:rounded-3xl flex items-center justify-center group-hover:scale-105 transition-transform shrink-0",
                        theme === 'dark' ? "bg-rose-500/15" : "bg-rose-100/70"
                      )}>
                        <NotebookPen className="w-5 h-5 sm:w-8 sm:h-8 text-rose-500" />
                      </div>
                      <div>
                        <span className={cn("text-[9.5px] sm:text-[11px] font-black uppercase tracking-widest block opacity-70", theme === 'dark' ? "text-rose-400" : "text-rose-700")}>
                          {lang === 'th' ? 'การประเมินการจัดการเรียนสอน' : 'Teaching Evaluation'}
                        </span>
                        <h4 className={cn("text-[15px] sm:text-[22px] md:text-[24px] lg:text-[26px] font-black tracking-tight leading-tight mt-1", theme === 'dark' ? "text-slate-100" : "text-purple-900")}>
                          {lang === 'th' ? 'แบบประเมินครู' : 'Evaluation Form'}
                        </h4>
                      </div>
                    </div>
                    <div className={cn(
                      "hidden md:flex w-10 h-10 rounded-full items-center justify-center border transition-all group-hover:translate-x-1 shrink-0",
                      theme === 'dark' ? "border-slate-800 text-slate-500" : "border-slate-200 text-slate-400"
                    )}>
                      <ExternalLink className="w-4 h-4" />
                    </div>
                  </motion.div>
                </section>




                {/* Daily Activity & Activity Count Grouped */}
                {viewMode === 'teacher' && (
                  <section className="grid grid-cols-1 md:grid-cols-2 items-stretch gap-3 sm:gap-5">
                    {/* Daily Activity Block */}
                    <div className={cn(
                      "p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl border transition-all flex flex-col justify-between h-full gap-3",
                      theme === 'dark' ? "bg-slate-900 border-slate-800" : "bg-white border-slate-100 shadow-sm shadow-slate-200/20"
                    )}>
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-1.5">
                          <Activity className="w-3.5 h-3.5 text-sky-500" />
                          <div>
                            <h3 className={cn("text-[9px] font-black uppercase tracking-widest", theme === 'dark' ? "text-white" : "text-slate-900")}>{t.dailyActivity}</h3>
                            <p className={cn("text-[7.2px] font-bold uppercase tracking-tight flex items-center gap-1.5 flex-wrap", theme === 'dark' ? "text-slate-500" : "text-slate-400")}>
                              <span>{t.activityLogs}</span>
                            </p>
                          </div>
                        </div>
                        <MiniDatePicker dark={theme === 'dark'} lang={lang}
                          value={selectedDailyDate || ''}
                          onChange={(v) => setSelectedDailyDate(v)}
                          className={cn(
                            "text-[7.6px] px-3 py-1.5 rounded-2xl border font-extrabold outline-none transition-all cursor-pointer shadow-sm",
                            theme === 'dark' 
                              ? "bg-sky-950/40 border-sky-900/50 text-sky-300 hover:border-sky-500 hover:bg-sky-950/60 focus:ring-2 focus:ring-sky-500/20" 
                              : "bg-sky-50/60 border-sky-200 text-sky-700 hover:bg-sky-50 hover:border-sky-400 focus:border-sky-500 focus:ring-4 focus:ring-sky-500/5"
                          )}
                        />
                      </div>
                      
                      <div className="space-y-2 overflow-y-auto max-h-[90px] pr-1.5 custom-scrollbar flex-1">
                        {selectedDailyDate && dailyActivity[selectedDailyDate] ? (
                          <div className={cn("border-l-2 pl-2 py-0.5", theme === 'dark' ? "border-emerald-500/30" : "border-[#aadfd1]")}>
                            <div className="flex items-center gap-1.5 mb-1.5">
                               <p className={cn("text-[8px] font-black", theme === 'dark' ? "text-slate-500" : "text-slate-500")}>{selectedDailyDate}</p>
                               <span className="text-[7.2px] font-black text-emerald-700 bg-[#daf2ea] px-1 py-0.5 rounded-md border border-[#aadfd1]">
                                 {dailyActivity[selectedDailyDate].size}
                               </span>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {(Array.from(dailyActivity[selectedDailyDate]) as string[]).map(u => (
                                <span key={u} className={cn(
                                  "text-[7.2px] px-1.5 py-0.5 rounded-md font-bold border transition-colors",
                                  theme === 'dark' ? "bg-slate-800 text-slate-300 border-slate-700" : "bg-white text-slate-600 border-slate-200"
                                )}>
                                  {u}
                                </span>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="h-full min-h-[50px] flex items-center justify-center border border-dashed border-slate-100 dark:border-slate-800 rounded-xl">
                            <p className={cn("text-[7.2px] italic font-medium", theme === 'dark' ? "text-slate-700" : "text-slate-400")}>{t.noActivity}</p>
                          </div>
                        )}
                      </div>
                      {missingEvalInfo && missingEvalInfo.total > 0 && (
                        <div>
                          <button
                            type="button"
                            onClick={() => setShowMissingDetail(v => !v)}
                            className={cn(
                              "w-full flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-[8px] font-black transition-all",
                              missingEvalInfo.missing.length === 0
                                ? (theme === 'dark' ? "bg-emerald-950/30 border-emerald-900/50 text-emerald-300" : "bg-emerald-50 border-emerald-200 text-emerald-700")
                                : (theme === 'dark' ? "bg-slate-800 border-slate-700 text-purple-300 hover:border-purple-500" : "bg-purple-50/60 border-purple-100 text-purple-700 hover:border-purple-300")
                            )}
                          >
                            <span>
                              {missingEvalInfo.missing.length === 0
                                ? (lang === 'th' ? 'ประเมินครบตามตารางสอน (' + missingEvalInfo.done.length + '/' + missingEvalInfo.total + ')' : 'All scheduled teachers evaluated (' + missingEvalInfo.done.length + '/' + missingEvalInfo.total + ')')
                                : (lang === 'th' ? 'ยังไม่ถูกประเมิน ' + missingEvalInfo.missing.length + ' จาก ' + missingEvalInfo.total + ' คน — กดดูรายละเอียด' : 'Not yet evaluated: ' + missingEvalInfo.missing.length + ' of ' + missingEvalInfo.total + ' — tap for details')}
                            </span>
                            <span aria-hidden="true">{showMissingDetail ? '▲' : '▼'}</span>
                          </button>
                          {showMissingDetail && (
                            <div className={cn("mt-1.5 space-y-1.5 rounded-xl border p-2 text-[8px]", theme === 'dark' ? "border-slate-800 bg-slate-950/40 text-slate-300" : "border-slate-200 bg-slate-50/60 text-slate-600")}>
                              {missingEvalInfo.all.map((x, idx) => (
                                <div key={`${x.name}-${idx}`} className="flex flex-col gap-0.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-black">{x.name}</span>
                                    <span className={cn("font-black", x.done ? "text-emerald-600" : "text-purple-600")}>
                                      {x.done ? (lang === 'th' ? 'ประเมินแล้ว' : 'Evaluated') : (lang === 'th' ? 'ยังไม่ประเมิน' : 'Not evaluated')}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap gap-1">
                                    {x.slots.map((s, i) => (
                                      <span key={i} className={cn("px-1.5 py-0.5 rounded-md border font-bold", theme === 'dark' ? "border-slate-700 bg-slate-900" : "border-slate-200 bg-white")}>
                                        {(lang === 'th' ? 'คาบ ' : 'P') + s.p}{s.co ? ' · ' + s.co : ''}{s.c ? ' · ' + s.c : ''}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Activity Count Block (10% smaller) */}
                    <div className={cn(
                      "p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl border transition-all flex flex-col justify-between h-full gap-2.5",
                      theme === 'dark' ? "bg-slate-900 border-slate-800" : "bg-white border-slate-100 shadow-sm shadow-slate-200/20"
                    )}>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-1.5">
                        <div className="flex items-center justify-between gap-2 w-full sm:w-auto">
                          <div className="flex items-center gap-2 sm:gap-1.5 min-w-0">
                            <div className={cn("w-7 h-7 sm:w-auto sm:h-auto rounded-xl sm:rounded-none flex items-center justify-center shrink-0", theme === 'dark' ? "bg-purple-500/10 sm:bg-transparent" : "bg-purple-50 sm:bg-transparent")}>
                              <Activity className="w-3.5 h-3.5 text-purple-500" />
                            </div>
                            <div className="min-w-0">
                              <h3 className={cn("text-[10px] font-black uppercase tracking-widest truncate", theme === 'dark' ? "text-white" : "text-slate-900")}>{t.activityCount}</h3>
                              <p className={cn("text-[7.5px] font-bold uppercase tracking-tight truncate", theme === 'dark' ? "text-slate-500" : "text-slate-400")}>{t.teacherActivity}</p>
                            </div>
                          </div>

                          {/* Mobile: clean right-aligned evaluation counter opposite title */}
                          <div className="sm:hidden flex flex-col items-end leading-none shrink-0 pl-2">
                            <span className="text-base font-black tabular-nums text-purple-600 dark:text-purple-400">
                              {trackerTeacherActivityData.reduce((sum, item) => sum + item.count, 0)}
                            </span>
                            <span className="text-[7px] font-black text-purple-400 dark:text-purple-500 uppercase tracking-widest mt-0.5">
                              {t.evaluations}
                            </span>
                          </div>
                        </div>
                        
                        <div className={cn(
                          "grid grid-cols-4 sm:flex w-full sm:w-auto gap-0.5 sm:gap-0 p-0.5 rounded-xl sm:rounded-full border",
                          theme === 'dark' ? "bg-slate-800 border-slate-700" : "bg-slate-50 border-slate-200 shadow-sm"
                        )}>
                          {(['Today', 'Weekly', 'Monthly', 'All'] as const).map((filter) => (
                            <button
                              key={filter}
                              onClick={() => setTrackerTimeFilter(filter)}
                              className={cn(
                                "px-1.5 sm:px-2 py-1.5 sm:py-0.5 text-[8.5px] sm:text-[7.5px] font-black rounded-lg sm:rounded-full transition-all whitespace-nowrap truncate",
                                trackerTimeFilter === filter
                                  ? (theme === 'dark' ? "bg-fuchsia-600 text-white shadow-sm" : "bg-white text-fuchsia-600 shadow-sm")
                                  : (theme === 'dark' ? "text-slate-500 hover:text-slate-300" : "text-slate-400 hover:text-fuchsia-600")
                              )}
                            >
                              {filter === 'Today' ? t.today : filter === 'Weekly' ? t.thisWeek : filter === 'Monthly' ? t.thisMonth : t.all}
                            </button>
                          ))}
                        </div>
                      </div>
                      
                      <div className="flex items-center gap-1.5 w-full mt-auto">
                        <select 
                          value={selectedTrackerTeacher}
                          onChange={(e) => setSelectedTrackerTeacher(e.target.value)}
                          className={cn(
                            "w-full sm:flex-1 h-8 sm:h-auto px-2.5 py-1 rounded-xl sm:rounded-2xl border text-[9.5px] sm:text-[10.5px] font-bold outline-none transition-all shadow-sm truncate",
                            theme === 'dark' 
                              ? "bg-slate-800 border-slate-700 text-white focus:border-amber-500" 
                              : "bg-amber-50/50 border-amber-200 text-amber-900 focus:border-amber-400 focus:ring-4 focus:ring-amber-500/5"
                          )}
                        >
                          <option value="All">{lang === 'th' ? 'ผู้ประเมินทั้งหมด' : 'All Evaluators'}</option>
                          {trackerTeachersList.map(teacher => (
                            <option key={teacher} value={teacher}>{getCleanTeacherName(String(teacher))}</option>
                          ))}
                        </select>

                        <div className="hidden sm:flex flex-1 items-center justify-center gap-1.5 px-2.5 py-1 bg-purple-50 dark:bg-purple-950/25 rounded-xl border border-purple-100 dark:border-purple-900/40 shadow-sm shrink-0 min-w-0">
                          <span className="text-[10px] font-black tabular-nums text-purple-600 dark:text-purple-400 shrink-0">
                             {trackerTeacherActivityData.reduce((sum, item) => sum + item.count, 0)}
                          </span>
                          <span className="text-[7.5px] font-black text-purple-400 dark:text-purple-500 uppercase tracking-widest truncate whitespace-nowrap">
                            {t.evaluations}
                          </span>
                        </div>
                      </div>
                      <div>
                        <button
                          type="button"
                          onClick={() => setShowTrackerDetail(v => !v)}
                          className={cn(
                            "w-full flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-[8px] font-black transition-all",
                            theme === 'dark' ? "bg-slate-800 border-slate-700 text-purple-300 hover:border-purple-500" : "bg-purple-50/60 border-purple-100 text-purple-700 hover:border-purple-300"
                          )}
                        >
                          <span>{lang === 'th' ? 'ดูรายละเอียดตามผู้ประเมินและครูต่างชาติ' : 'Details by evaluator and foreign teacher'}</span>
                          <span aria-hidden="true">{showTrackerDetail ? '▲' : '▼'}</span>
                        </button>
                        {showTrackerDetail && (
                          <div className={cn("mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl border p-2", theme === 'dark' ? "border-slate-800 bg-slate-950/40" : "border-slate-200 bg-slate-50/60")}>
                            {([
                              { title: lang === 'th' ? 'ตามผู้ประเมิน' : 'By evaluator', items: trackerBreakdown.byEval },
                              { title: lang === 'th' ? 'ตามครูต่างชาติ' : 'By foreign teacher', items: trackerBreakdown.byForeign },
                            ]).map(group => (
                              <div key={group.title} className="space-y-1">
                                <p className={cn("text-[8px] font-black uppercase tracking-wide", theme === 'dark' ? "text-slate-400" : "text-slate-500")}>{group.title}</p>
                                {group.items.length === 0 ? (
                                  <p className="text-[8px] italic text-slate-400">{t.noActivity}</p>
                                ) : group.items.map((it, idx) => (
                                  <div key={`${it.name}-${idx}`} className="space-y-0.5">
                                    <div className={cn("flex justify-between gap-2 text-[8px] font-bold", theme === 'dark' ? "text-slate-300" : "text-slate-600")}>
                                      <span className="truncate">{getCleanTeacherName(it.name)}</span>
                                      <span className="shrink-0 font-black text-purple-600">{it.count}</span>
                                    </div>
                                    <div className={cn("h-1.5 rounded-full overflow-hidden", theme === 'dark' ? "bg-slate-800" : "bg-slate-200")}>
                                      <div className="h-full rounded-full bg-purple-500" style={{ width: Math.round((it.count / group.items[0].count) * 100) + '%' }} />
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </section>

                )}

                {/* Evaluation Summary Graphs */}
                {rows.length > 0 && (
                  <section>
                    {/* Performance Radar Chart */}
                    <div className={cn(
                      "w-full p-6 sm:p-8 rounded-2xl sm:rounded-3xl border transition-all flex flex-col items-center relative overflow-hidden",
                      theme === 'dark' ? "bg-slate-900 border-slate-800" : "bg-white border-slate-100 shadow-sm shadow-slate-200/20"
                    )}>
                      <div className={cn("absolute top-0 right-0 w-32 h-32 rounded-full -mr-16 -mt-16 blur-2xl pointer-events-none opacity-20", theme === 'dark' ? "bg-purple-500/10" : "bg-purple-500/10")} />
                      
                      <div className="w-full relative z-10">
                        {isPhoneBento ? (() => {
                          const bentoTile = cn(
                            'rounded-2xl border p-2.5 transition-colors',
                            theme === 'dark'
                              ? 'bg-slate-800/70 border-slate-700/70'
                              : 'bg-white/85 border-purple-100/90 shadow-xs shadow-purple-200/20'
                          );
                          const bentoLabel = (colorLight: string, colorDark: string) => cn(
                            'text-[8.5px] font-black uppercase tracking-wider mb-2 block',
                            theme === 'dark' ? colorDark : colorLight
                          );
                          const teacherOptions = Array.from(new Set(rows.map(r => String(r[coTeacherIdx] || '').trim()).filter(Boolean))).sort();
                          const timeItems: { id: 'Today' | 'Weekly' | 'Monthly' | 'All'; short: string }[] = [
                            { id: 'Today', short: t.today },
                            { id: 'Weekly', short: lang === 'th' ? 'สัปดาห์' : 'Week' },
                            { id: 'Monthly', short: lang === 'th' ? 'เดือน' : 'Month' },
                            { id: 'All', short: t.all },
                          ];
                          const viewItems = [
                            { id: 'both', fullTh: 'แสดงทั้งหมด', fullEn: 'Show Both' },
                            { id: 'overall', fullTh: 'โอเวอร์ออล', fullEn: 'Overall Score' },
                            { id: 'barchart', fullTh: 'กราฟแท่ง', fullEn: 'Bar Chart' },
                          ] as const;

                          const renderTimeRow = () => (
                            <div className={cn('grid grid-cols-4 gap-1 p-0.5 rounded-xl', theme === 'dark' ? 'bg-slate-900/70' : 'bg-slate-50/90')}>
                              {timeItems.map((item) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => setRadarTimeFilter(item.id)}
                                  className={cn(
                                    'py-1.5 px-1 text-[9.5px] font-black rounded-lg transition-all whitespace-nowrap truncate cursor-pointer',
                                    radarTimeFilter === item.id
                                      ? (theme === 'dark' ? 'bg-[#2E1F4F] text-[#DDD6FE] shadow-xs' : 'bg-[#EFE5FF] text-[#6D28D9] shadow-2xs')
                                      : (theme === 'dark' ? 'text-slate-400' : 'text-slate-600')
                                  )}
                                >
                                  {item.short}
                                </button>
                              ))}
                            </div>
                          );

                          const renderTimeGrid2x2 = () => (
                            <div className="grid grid-cols-2 grid-rows-2 gap-1.5 flex-1">
                              {timeItems.map((item) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => setRadarTimeFilter(item.id)}
                                  className={cn(
                                    'py-2 px-1.5 text-[10px] font-black rounded-xl transition-all whitespace-nowrap truncate cursor-pointer flex items-center justify-center',
                                    radarTimeFilter === item.id
                                      ? (theme === 'dark' ? 'bg-[#2E1F4F] text-[#DDD6FE] shadow-xs' : 'bg-[#EFE5FF] text-[#6D28D9] shadow-2xs')
                                      : (theme === 'dark' ? 'bg-slate-900/70 text-slate-300' : 'bg-slate-100/80 text-slate-600')
                                  )}
                                >
                                  {item.short}
                                </button>
                              ))}
                            </div>
                          );

                          const renderViewStack = () => (
                            <div className="flex flex-col gap-1.5 flex-1 justify-between">
                              {viewItems.map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => setRadarDisplayMode(opt.id as any)}
                                  className={cn(
                                    'py-1.5 px-2.5 text-[10px] font-black rounded-xl transition-all whitespace-nowrap truncate cursor-pointer text-center',
                                    radarDisplayMode === opt.id
                                      ? (theme === 'dark' ? 'bg-teal-600/90 text-white shadow-xs' : 'bg-teal-50 text-teal-700 border border-teal-200/80 shadow-2xs')
                                      : (theme === 'dark' ? 'bg-slate-900/70 text-slate-300' : 'bg-slate-100/80 text-slate-600')
                                  )}
                                >
                                  {lang === 'th' ? opt.fullTh : opt.fullEn}
                                </button>
                              ))}
                            </div>
                          );

                          const renderViewTabs = () => (
                            <div className={cn('grid grid-cols-3 gap-1 p-0.5 rounded-xl', theme === 'dark' ? 'bg-slate-900/70' : 'bg-slate-50/90')}>
                              {viewItems.map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => setRadarDisplayMode(opt.id as any)}
                                  className={cn(
                                    'py-1.5 px-1 text-[9.5px] font-black rounded-lg transition-all whitespace-nowrap truncate cursor-pointer',
                                    radarDisplayMode === opt.id
                                      ? (theme === 'dark' ? 'bg-teal-600 text-white shadow-xs' : 'bg-white text-teal-600 shadow-xs')
                                      : (theme === 'dark' ? 'text-slate-400' : 'text-slate-600')
                                  )}
                                >
                                  {lang === 'th' ? opt.fullTh : opt.fullEn}
                                </button>
                              ))}
                            </div>
                          );

                          const renderTeacherSelect = () => (
                            <select
                              value={selectedRadarTeacher}
                              onChange={(e) => setSelectedRadarTeacher(e.target.value)}
                              className={cn(
                                'w-full px-3 rounded-xl border text-[10.5px] font-black outline-none transition-all cursor-pointer h-[34px] truncate',
                                theme === 'dark'
                                  ? 'bg-slate-900/80 border-slate-700 text-white focus:border-rose-500'
                                  : 'bg-rose-50/60 border-rose-200/80 text-rose-700 focus:border-rose-400'
                              )}
                            >
                              <option value="All">{t.allTeachers || 'All Persons'}</option>
                              {teacherOptions.map(name => (
                                <option key={name} value={name}>{getCleanTeacherName(String(name))}</option>
                              ))}
                            </select>
                          );

                          return (
                            <div className="mb-5 space-y-2.5">
                              {/* Title Row */}
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className={cn("w-9 h-9 rounded-2xl flex items-center justify-center shrink-0", theme === 'dark' ? "bg-slate-800" : "bg-purple-50")}>
                                  <BarChart3 className={cn("w-4 h-4", theme === 'dark' ? "text-purple-400" : "text-purple-600")} />
                                </div>
                                <div className="min-w-0">
                                  <h3 className={cn("text-xs font-black uppercase tracking-wider truncate", theme === 'dark' ? "text-white" : "text-slate-900")}>{t.performanceRadar}</h3>
                                  <p className="text-[8px] font-black uppercase text-slate-400 tracking-tight truncate">{viewMode === 'teacher' ? 'Teaching Quality Overview' : 'Foreign Teacher Evaluation'}</p>
                                </div>
                              </div>

                              {/* Bento Box Mobile Filter Layout (Portrait & Landscape) */}
                              {isPhoneLandscape ? (
                                <div className="flex flex-col gap-2 min-w-0">
                                  <div className="grid grid-cols-[1.45fr_1fr] gap-2 items-stretch">
                                    <div className={cn(bentoTile, 'flex flex-col justify-center')}>
                                      <span className={bentoLabel('text-purple-500', 'text-purple-300')}>{lang === 'th' ? 'ช่วงเวลา' : 'Period'}</span>
                                      {renderTimeRow()}
                                    </div>
                                    <div className={cn(bentoTile, 'flex flex-col justify-center')}>
                                      <span className={bentoLabel('text-rose-500', 'text-rose-300')}>{lang === 'th' ? 'ผู้สอน' : 'Teacher'}</span>
                                      {renderTeacherSelect()}
                                    </div>
                                  </div>
                                  <div className={bentoTile}>{renderViewTabs()}</div>
                                </div>
                              ) : (
                                <div className="space-y-2.5">
                                  {/* Row 1: 2-Column Interlocking Bento (Period 2x2 + Display 3-stack) */}
                                  <div className="grid grid-cols-[1.06fr_0.94fr] gap-2.5 items-stretch">
                                    <div className={cn(bentoTile, 'flex flex-col')}>
                                      <span className={bentoLabel('text-purple-500', 'text-purple-300')}>{lang === 'th' ? 'ช่วงเวลา' : 'Period'}</span>
                                      {renderTimeGrid2x2()}
                                    </div>
                                    <div className={cn(bentoTile, 'flex flex-col')}>
                                      <span className={bentoLabel('text-teal-600', 'text-teal-300')}>{lang === 'th' ? 'มุมมอง' : 'Display'}</span>
                                      {renderViewStack()}
                                    </div>
                                  </div>
                                  {/* Row 2: Full-width Teacher Bento Tile */}
                                  <div className={cn(bentoTile, 'flex items-center gap-2.5')}>
                                    <span className={cn('text-[8.5px] font-black uppercase tracking-wider shrink-0 pl-1', theme === 'dark' ? 'text-rose-300' : 'text-rose-500')}>
                                      {lang === 'th' ? 'ผู้สอน' : 'Teacher'}
                                    </span>
                                    <div className="flex-1 min-w-0">
                                      {renderTeacherSelect()}
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })() : (
                        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3.5 xl:gap-4 mb-6 sm:mb-7">
                          {/* Title */}
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={cn("w-10 h-10 rounded-2xl flex items-center justify-center shrink-0", theme === 'dark' ? "bg-slate-800" : "bg-purple-50")}>
                              <BarChart3 className={cn("w-5 h-5", theme === 'dark' ? "text-purple-400" : "text-purple-600")} />
                            </div>
                            <div className="min-w-0">
                              <h3 className={cn("text-sm font-black uppercase tracking-widest", theme === 'dark' ? "text-white" : "text-slate-900")}>{t.performanceRadar}</h3>
                              <p className={cn("text-[8px] font-black uppercase text-slate-400 mt-0.5 tracking-tight")}>{viewMode === 'teacher' ? 'Teaching Quality Overview' : 'Foreign Teacher Evaluation'}</p>
                            </div>
                          </div>

                          {/* Filter Controls: strictly 1 balanced full-width row on iPad (sm..lg), inline row on desktop (xl+) */}
                          <div className="xl:ml-auto flex flex-wrap sm:flex-nowrap items-center gap-2 md:gap-2.5 min-w-0">
                            {/* Date Filter */}
                            <div className={cn(
                              "flex p-0.5 rounded-full border shrink-0",
                              theme === 'dark' ? "bg-slate-800 border-slate-700" : "bg-slate-50 border-slate-200 shadow-sm"
                            )}>
                              {(['Today', 'Weekly', 'Monthly', 'All'] as const).map((filter) => (
                                <button
                                  key={filter}
                                  onClick={() => setRadarTimeFilter(filter)}
                                  className={cn(
                                    "px-2 md:px-2.5 py-1 text-[8px] font-black rounded-full transition-all whitespace-nowrap",
                                    radarTimeFilter === filter
                                      ? (theme === 'dark' ? "bg-indigo-600 text-white shadow-sm" : "bg-white text-indigo-600 shadow-sm")
                                      : (theme === 'dark' ? "text-slate-500 hover:text-slate-300" : "text-slate-400 hover:text-indigo-600")
                                  )}
                                >
                                  {filter === 'Today' ? t.today : filter === 'Weekly' ? t.thisWeek : filter === 'Monthly' ? t.thisMonth : t.all}
                                </button>
                              ))}
                            </div>

                            {/* View Mode Toggle: Overall vs Bar Chart */}
                            <div className={cn(
                              "flex p-0.5 rounded-full border shrink-0",
                              theme === 'dark' ? "bg-slate-800 border-slate-700" : "bg-slate-50 border-slate-200 shadow-sm"
                            )}>
                              {[
                                { id: 'both', labelTh: 'แสดงทั้งหมด', labelEn: 'Show Both' },
                                { id: 'overall', labelTh: 'โอเวอร์ออล', labelEn: 'Overall Score' },
                                { id: 'barchart', labelTh: 'กราฟแท่ง', labelEn: 'Bar Chart' }
                              ].map((option) => (
                                <button
                                  key={option.id}
                                  onClick={() => setRadarDisplayMode(option.id as any)}
                                  className={cn(
                                    "px-2 md:px-2.5 py-1 text-[8px] font-black rounded-full transition-all whitespace-nowrap",
                                    radarDisplayMode === option.id
                                      ? (theme === 'dark' ? "bg-teal-600 text-white shadow-sm" : "bg-white text-teal-600 shadow-sm")
                                      : (theme === 'dark' ? "text-slate-500 hover:text-slate-300" : "text-slate-400 hover:text-teal-600")
                                  )}
                                >
                                  {lang === 'th' ? option.labelTh : option.labelEn}
                                </button>
                              ))}
                            </div>

                            {/* Teacher Filter */}
                            <select 
                              value={selectedRadarTeacher}
                              onChange={(e) => setSelectedRadarTeacher(e.target.value)}
                              className={cn(
                                "px-2.5 md:px-3 rounded-full border text-[8px] font-black outline-none transition-all shadow-sm cursor-pointer h-[26px] min-w-[100px] md:min-w-[120px] max-w-[155px] md:max-w-[190px] truncate sm:ml-auto xl:ml-0 shrink-0",
                                theme === 'dark' 
                                  ? "bg-slate-800 border-slate-700 text-white focus:border-rose-500" 
                                  : "bg-rose-50/50 border-rose-200 text-rose-700 focus:border-rose-400 focus:ring-4 focus:ring-rose-500/5"
                              )}
                            >
                              <option value="All">{t.allTeachers || 'All Persons'}</option>
                              {Array.from(new Set(rows.map(r => String(r[coTeacherIdx] || '').trim()).filter(Boolean))).sort().map(name => (
                                <option key={name} value={name}>{getCleanTeacherName(String(name))}</option>
                              ))}
                            </select>
                          </div>
                        </div>
                        )}
                      </div>
                      
                      <div className="w-full relative z-10">
                        {aspectPerformanceData.length > 0 ? (
                          <div className="w-full flex flex-col lg:flex-row gap-6 items-stretch">
                            {/* Left Pillar: Overall Highlight */}
                            {overallRatingLevel && (radarDisplayMode === 'both' || radarDisplayMode === 'overall') && (
                              <div className={cn(
                                "w-full p-6 sm:p-8 rounded-[2rem] border flex flex-col justify-between transition-all select-none shadow-sm",
                                radarDisplayMode === 'overall' ? "max-w-lg mx-auto min-h-[320px]" : "lg:w-[350px] shrink-0",
                                theme === 'dark' 
                                  ? "bg-slate-950/40 border-slate-800" 
                                  : "bg-slate-50/70 border-slate-100/50"
                              )}>
                                <div className="space-y-4">
                                  <div>
                                    <span className={cn(
                                      "text-[9px] font-black uppercase tracking-widest block mb-1",
                                      theme === 'dark' ? "text-slate-500" : "text-slate-400"
                                    )}>
                                      {lang === 'th' ? 'ระดับผลงานโดยรวม' : 'Overall Work Level'}
                                    </span>
                                    <div className="flex items-baseline gap-2">
                                      <span className={cn(
                                        "text-4xl font-extrabold tracking-tight",
                                        theme === 'dark' ? "text-white" : "text-slate-900"
                                      )}>
                                        {overallRatingLevel.score}
                                      </span>
                                      <span className={cn(
                                        "text-xs font-bold",
                                        theme === 'dark' ? "text-slate-500" : "text-slate-400"
                                      )}>
                                        / 10
                                      </span>
                                    </div>
                                  </div>

                                  <div className={cn(
                                    "inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl border text-xs font-black tracking-wide",
                                    overallRatingLevel.bg
                                  )}>
                                    <span className={cn("w-2 h-2 rounded-full animate-pulse", overallRatingLevel.dotColor)} />
                                    {overallRatingLevel.label}
                                  </div>

                                  <p className={cn(
                                    "text-[11px] font-semibold leading-relaxed",
                                    theme === 'dark' ? "text-slate-400" : "text-slate-600"
                                  )}>
                                    {overallRatingLevel.description}
                                  </p>
                                </div>

                                <div className={cn(
                                  "mt-6 pt-6 border-t flex items-center justify-between text-[10px] font-bold",
                                  theme === 'dark' ? "border-slate-800 text-slate-500" : "border-slate-200/60 text-slate-400"
                                )}>
                                  <span>{lang === 'th' ? 'ผู้ถูกประเมิน:' : 'Evaluated Person:'}</span>
                                  <span className={cn(
                                    "font-black truncate max-w-[180px]",
                                    theme === 'dark' ? "text-slate-300" : "text-slate-700"
                                  )}>
                                    {selectedRadarTeacher === 'All' 
                                      ? (lang === 'th' ? 'ครูทั้งหมด' : 'All Teachers') 
                                      : selectedRadarTeacher}
                                  </span>
                                </div>
                              </div>
                            )}

                            {/* Right Pillar: Horizontal Bar Chart */}
                            {(radarDisplayMode === 'both' || radarDisplayMode === 'barchart') && (
                              <div className="w-full lg:flex-1 h-[250px] sm:h-[285px] lg:h-[320px] min-w-0">
                                <ResponsiveContainer width="100%" height="100%">
                                  <BarChart 
                                    data={aspectPerformanceData} 
                                    layout="vertical"
                                    onMouseLeave={() => setHoveredAspectIndex(null)}
                                    margin={{ 
                                      top: 5, 
                                      right: isMobile ? 15 : 30, 
                                      left: isMobile ? 5 : (isTablet ? 15 : 40), 
                                      bottom: 5 
                                    }}
                                  >
                                    <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} stroke={theme === 'dark' ? "#1e293b" : "#f1f5f9"} />
                                    <XAxis 
                                      type="number" 
                                      domain={[0, 10]} 
                                      hide 
                                    />
                                    <YAxis 
                                      dataKey="subject" 
                                      type="category" 
                                      width={isMobile ? 115 : (isTablet ? 165 : 225)}
                                      axisLine={false}
                                      tickLine={false}
                                      tick={{ fontSize: isMobile ? 6 : (isTablet ? 7 : 8), fontWeight: 900, fill: theme === 'dark' ? '#94a3b8' : '#64748b' }}
                                      tickFormatter={(value) => value}
                                    />
                                    <Tooltip 
                                      cursor={{ fill: 'transparent' }}
                                      allowEscapeViewBox={{ x: false, y: false }}
                                      wrapperStyle={{
                                        maxWidth: isMobile ? 'calc(100% - 12px)' : '280px',
                                        zIndex: 40,
                                        pointerEvents: 'none',
                                      }}
                                      content={({ active, payload }) => {
                                        if (!active || !payload || !payload.length) return null;
                                        const item = payload[0]?.payload;
                                        const scoreVal = payload[0]?.value;
                                        if (!item) return null;
                                        return (
                                          <div
                                            className={cn(
                                              "rounded-xl border shadow-lg px-3 py-2 sm:px-3.5 sm:py-2.5 max-w-[210px] sm:max-w-[270px] whitespace-normal break-words",
                                              theme === 'dark'
                                                ? "bg-slate-900/95 border-slate-700/80 text-slate-100"
                                                : "bg-white/95 border-purple-100/80 text-slate-800"
                                            )}
                                          >
                                            <p className="text-[10px] sm:text-[11px] font-black leading-snug whitespace-normal break-words">
                                              {item.full || item.subject}
                                            </p>
                                            <div className="mt-1.5 flex items-center gap-1.5 text-[10px] sm:text-[11px] font-black tabular-nums">
                                              <span
                                                className="inline-block w-2 h-2 rounded-full shrink-0"
                                                style={{ backgroundColor: item.activeColor || item.color }}
                                              />
                                              <span className={theme === 'dark' ? "text-slate-400" : "text-slate-500"}>Score :</span>
                                              <span style={{ color: item.activeColor || item.color }}>{scoreVal} / 10</span>
                                            </div>
                                          </div>
                                        );
                                      }}
                                    />
                                    <Bar 
                                      dataKey="A" 
                                      radius={(isMobile || isPhoneLandscape) ? [0, 6, 6, 0] : (isTablet ? [0, 8, 8, 0] : [0, 10, 10, 0])} 
                                      barSize={(isMobile || isPhoneLandscape) ? 12 : (isTablet ? 15 : 22)}
                                      animationDuration={1500}
                                      onMouseEnter={(_data, idx) => setHoveredAspectIndex(idx)}
                                      onMouseLeave={() => setHoveredAspectIndex(null)}
                                    >
                                      {aspectPerformanceData.map((entry, index) => {
                                        const isHighlighted = hoveredAspectIndex === index || selectedAspectDetail?.idx === entry.idx;
                                        return (
                                          <Cell 
                                            key={`cell-${index}`} 
                                            fill={isHighlighted ? entry.activeColor : entry.softColor}
                                            fillOpacity={hoveredAspectIndex !== null && !isHighlighted ? 0.7 : 1}
                                            cursor="pointer"
                                            style={{ transition: 'fill 200ms ease, fill-opacity 200ms ease' }}
                                            onClick={() => setSelectedAspectDetail(entry)}
                                          />
                                        );
                                      })}
                                    </Bar>
                                  </BarChart>
                                </ResponsiveContainer>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="h-[320px] w-full flex flex-col items-center justify-center gap-3 select-none">
                            <div
                              className={cn(
                                "w-14 h-14 rounded-full flex items-center justify-center border",
                                theme === 'dark'
                                  ? "bg-white/[0.04] border-white/[0.08] text-slate-400"
                                  : "bg-slate-900/[0.03] border-slate-900/[0.07] text-slate-400"
                              )}
                            >
                              <Inbox className="w-6 h-6" strokeWidth={1.6} />
                            </div>
                            <p
                              className={cn(
                                "text-xs font-semibold tracking-wider uppercase",
                                theme === 'dark' ? "text-slate-400" : "text-slate-400"
                              )}
                            >
                              {t.noActivity || 'No Data Available'}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Aspect Detail Popup Modal - Rendered via Portal at z-[9999] to prevent header/top-bar clipping */}
                    <AnimatePresence>
                      {selectedAspectDetail && typeof document !== 'undefined' && createPortal(
                        <motion.div
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-md overflow-y-auto"
                          onClick={() => setSelectedAspectDetail(null)}
                        >
                          <motion.div
                            initial={{ scale: 0.95, y: 15 }}
                            animate={{ scale: 1, y: 0 }}
                            exit={{ scale: 0.95, y: 15 }}
                            className={cn(
                              "rounded-[2.5rem] shadow-2xl w-full max-w-2xl max-h-[88vh] overflow-hidden border flex flex-col my-auto relative z-10",
                              theme === 'dark' ? "bg-slate-900 border-slate-800 text-white" : "bg-white border-slate-100 text-slate-900"
                            )}
                            onClick={(e) => e.stopPropagation()}
                          >
                            {/* Header with Aspect Theme Color Accent */}
                            <div 
                              className="p-6 sm:p-8 text-white relative shrink-0"
                              style={{ backgroundColor: selectedAspectDetail.color }}
                            >
                              <button 
                                onClick={() => setSelectedAspectDetail(null)}
                                className="absolute top-6 right-6 w-10 h-10 rounded-full bg-black/10 flex items-center justify-center hover:bg-black/25 transition-all text-white"
                              >
                                <X className="w-5 h-5" />
                              </button>
                              
                              <div className="flex items-center gap-3 mb-2">
                                <span className="text-[10px] font-black uppercase tracking-widest bg-white/20 px-2.5 py-1 rounded-full text-white">
                                  {lang === 'th' ? 'รายละเอียดหัวข้อการประเมิน' : 'Evaluation Dimension Details'}
                                </span>
                              </div>
                              
                              <h3 className="text-xl sm:text-2xl font-black leading-tight pr-10 text-white">
                                {selectedAspectDetail.full}
                              </h3>
                              <p className="text-white/80 text-[10px] mt-1.5 font-bold flex items-center gap-2">
                                 <span>{lang === 'th' ? 'ประเภท:' : 'Type:'} {viewMode === 'teacher' ? (lang === 'th' ? 'ประเมินการปฏิบัติงานครู' : 'Teaching Quality') : (lang === 'th' ? 'ผลประเมินครูจากต่างชาติ' : 'Teacher Evaluations')}</span>
                                 <span>•</span>
                                 <span>{lang === 'th' ? 'ผู้ประเมินสำหรับ:' : 'Evaluated For:'} {selectedRadarTeacher === 'All' ? (lang === 'th' ? 'ครูทุกคน' : 'All Teachers') : selectedRadarTeacher}</span>
                              </p>
                            </div>

                            {/* Scrollable Content inside the Modal */}
                            <div className="p-6 sm:p-8 overflow-y-auto space-y-6 flex-1 min-h-0 custom-scrollbar">
                              
                              {/* Main summary grid */}
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                {/* Score pill */}
                                <div className={cn(
                                  "p-5 rounded-[2rem] flex flex-col items-center justify-center border",
                                  theme === 'dark' ? "bg-slate-950/40 border-slate-800" : "bg-slate-50 border-slate-100/60"
                                )}>
                                  <span className={cn(
                                    "text-[10px] uppercase font-black tracking-widest block mb-1",
                                    theme === 'dark' ? "text-slate-500" : "text-slate-400"
                                  )}>
                                    {lang === 'th' ? 'คะแนนเฉลี่ยรวม' : 'Average Rating'}
                                  </span>
                                  <div className="flex items-baseline gap-1">
                                    <span className="text-4xl font-black tracking-tight" style={{ color: selectedAspectDetail.color }}>
                                      {selectedAspectDetail.A}
                                    </span>
                                    <span className={cn("text-xs font-bold", theme === 'dark' ? "text-slate-500" : "text-slate-400")}>
                                      / 10
                                    </span>
                                  </div>
                                  <span className={cn(
                                    "text-[10px] font-extrabold mt-2 px-3 py-1 rounded-full border",
                                    theme === 'dark' ? "bg-slate-900 border-slate-800 text-slate-300" : "bg-white border-slate-100 text-slate-600"
                                  )}>
                                    {lang === 'th' ? 'ระดับ:' : 'Grade:'} {getRatingLabel(selectedAspectDetail.A, lang)}
                                  </span>
                                </div>

                                {/* Total Evaluations */}
                                <div className={cn(
                                  "p-5 rounded-[2rem] flex flex-col items-center justify-center border",
                                  theme === 'dark' ? "bg-slate-950/40 border-slate-800" : "bg-slate-50 border-slate-100/60"
                                )}>
                                  <span className={cn(
                                    "text-[10px] uppercase font-black tracking-widest block mb-1",
                                    theme === 'dark' ? "text-slate-500" : "text-slate-400"
                                  )}>
                                    {lang === 'th' ? 'การประเมินทั้งหมดในหัวข้อนี้' : 'Total Evaluated In Header'}
                                  </span>
                                  <span className={cn("text-4xl font-extrabold tracking-tight", theme === 'dark' ? "text-white" : "text-slate-800")}>
                                    {selectedAspectDetailedEvaluations.breakdown.total}
                                  </span>
                                  <span className={cn(
                                    "text-[10px] font-extrabold mt-2 px-3 py-1 rounded-full border",
                                    theme === 'dark' ? "bg-slate-900 border-slate-800 text-slate-300" : "bg-white border-slate-100 text-slate-600"
                                  )}>
                                    {lang === 'th' ? 'รายการที่มีคะแนนบันทึก' : 'Evaluations recorded'}
                                  </span>
                                </div>
                              </div>

                              {/* Distribution breakdown chart */}
                              <div className="space-y-3">
                                <h4 className={cn("text-xs font-black uppercase tracking-wider", theme === 'dark' ? "text-slate-400" : "text-slate-500")}>
                                  {lang === 'th' ? 'สัดส่วนคะแนนที่ได้รับ' : 'Score Tier Distribution'}
                                </h4>
                                
                                <div className="space-y-2">
                                  {[
                                    { name: lang === 'th' ? 'ดีเยี่ยม (Excellent / 9-10)' : 'Excellent (9-10)', count: selectedAspectDetailedEvaluations.breakdown.excellent, color: 'bg-emerald-500' },
                                    { name: lang === 'th' ? 'ดี (Good / 7-8)' : 'Good (7-8)', count: selectedAspectDetailedEvaluations.breakdown.good, color: 'bg-blue-500' },
                                    { name: lang === 'th' ? 'พอใช้ (Fair / 5-6)' : 'Fair (5-6)', count: selectedAspectDetailedEvaluations.breakdown.fair, color: 'bg-amber-500' },
                                    { name: lang === 'th' ? 'ปรับปรุง (Needs Improvement / 3-4)' : 'Needs Improvement (3-4)', count: selectedAspectDetailedEvaluations.breakdown.improvement, color: 'bg-orange-500' },
                                    { name: lang === 'th' ? 'เร่งด่วน (Urgent / 1-2)' : 'Urgent (1-2)', count: selectedAspectDetailedEvaluations.breakdown.urgent, color: 'bg-rose-500' },
                                  ].map((tier, index) => {
                                    const pct = selectedAspectDetailedEvaluations.breakdown.total > 0 
                                      ? (tier.count / selectedAspectDetailedEvaluations.breakdown.total) * 100 
                                      : 0;
                                    return (
                                      <div key={index} className="space-y-1">
                                        <div className="flex justify-between text-[11px] font-bold items-center">
                                          <span className={theme === 'dark' ? "text-slate-300" : "text-slate-600"}>{tier.name}</span>
                                          <span className={theme === 'dark' ? "text-slate-400" : "text-slate-500"}>
                                            {tier.count} {lang === 'th' ? 'ครั้ง' : 'times'} ({pct.toFixed(0)}%)
                                          </span>
                                        </div>
                                        <div className={cn("w-full h-2 rounded-full", theme === 'dark' ? "bg-slate-800" : "bg-slate-100")}>
                                          <motion.div 
                                            initial={{ width: 0 }}
                                            animate={{ width: `${pct}%` }}
                                            transition={{ duration: 0.8, ease: "easeOut" }}
                                            className={cn("h-full rounded-full", tier.color)} 
                                          />
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>

                              {/* Qualitative Evaluation Feedback list specifically for this aspect */}
                              <div className="space-y-3">
                                <h4 className={cn("text-xs font-black uppercase tracking-wider", theme === 'dark' ? "text-slate-400" : "text-slate-500")}>
                                  {lang === 'th' ? 'บันทึกความคิดเห็นและการประเมินรายบุคคล' : 'Individual Evaluation Feedback & Detailed Scores'}
                                </h4>
                                
                                {selectedAspectDetailedEvaluations.list.length > 0 ? (
                                  <div className="space-y-3 max-h-[220px] overflow-y-auto pr-1 select-text scrollbar-thin scrollbar-thumb-purple-205">
                                    {selectedAspectDetailedEvaluations.list.map((evalItem, itemIdx) => {
                                      const cRowNum = evalItem.rowNum;
                                      const isLiked = commentLikes.some(l => l.rowNum === cRowNum && l.userId === user?.uid);
                                      const likeCount = commentLikes.filter(l => l.rowNum === cRowNum).length;
                                      
                                      return (
                                        <div 
                                          key={itemIdx}
                                          className={cn(
                                            "p-4 rounded-2xl border transition-all text-xs space-y-3 relative group/eval",
                                            theme === 'dark' ? "bg-slate-950/20 border-slate-800 hover:border-slate-700" : "bg-slate-50/50 border-slate-100/40 hover:bg-slate-50"
                                          )}
                                        >
                                          <div className="flex justify-between items-start gap-2">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                              <span className={cn(
                                                "px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wide",
                                                theme === 'dark' ? "bg-slate-800 text-slate-300" : "bg-white text-slate-600 border border-slate-200/50"
                                              )}>
                                                {evalItem.date}
                                              </span>
                                              <span className={cn("text-[10px] font-bold text-slate-400")}>
                                                {lang === 'th' ? `โดย: ${evalItem.evaluator}` : `By: ${evalItem.evaluator}`}
                                              </span>
                                              <span className={cn("text-[10px] font-bold text-slate-400")}>
                                                {lang === 'th' ? `ถึง: ${evalItem.coTeacher}` : `To: ${evalItem.coTeacher}`}
                                              </span>
                                            </div>
                                            <div className="flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black" style={{ backgroundColor: `${selectedAspectDetail.color}15`, color: selectedAspectDetail.color }}>
                                              <span>★ {evalItem.score} / 10</span>
                                            </div>
                                          </div>
                                          
                                          <div className="flex justify-between items-end gap-4">
                                            <div className="flex-1">
                                              {evalItem.comment ? (
                                                <p className={cn(
                                                  "italic leading-relaxed font-semibold font-sans border-l-2 pl-3 py-0.5",
                                                  theme === 'dark' ? "text-slate-300 border-slate-700" : "text-slate-600 border-slate-200"
                                                )}>
                                                  "{evalItem.comment}"
                                                </p>
                                              ) : (
                                                <p className="text-slate-400 italic leading-relaxed text-[11px]">
                                                  {lang === 'th' ? 'ไม่มีข้อคิดเห็นเพิ่มเติมที่กรอกมา' : 'No comments matching evaluation recorded'}
                                                </p>
                                              )}
                                            </div>
                                            
                                            {evalItem.comment && cRowNum && (
                                              <button
                                                onClick={() => toggleCommentLike(cRowNum)}
                                                className={cn(
                                                  "flex items-center gap-1.5 px-2.5 py-1 rounded-full transition-all text-[9.5px] font-black shrink-0 active:scale-95",
                                                  isLiked
                                                    ? "bg-rose-50 dark:bg-rose-950/35 text-rose-500 border border-rose-100 dark:border-rose-900/30"
                                                    : "bg-slate-100/40 dark:bg-slate-800/30 text-slate-400 border border-transparent hover:text-slate-500 hover:bg-slate-100"
                                                )}
                                              >
                                                <Heart className={cn("w-3.5 h-3.5 transition-transform duration-300", isLiked ? "fill-rose-500 text-rose-500 scale-110" : "text-slate-400")} />
                                                {likeCount > 0 && <span>{likeCount}</span>}
                                              </button>
                                            )}
                                          </div>

                                          {/* Emoji Reactions below detailed evaluation comments */}
                                          {evalItem.comment && cRowNum && (
                                            <div className="flex flex-wrap gap-1 items-center mt-2 pt-2 border-t border-slate-100/35 dark:border-slate-900/30">
                                              {['👍', '❤️', '😄', '🎉', '😮', '😢'].map(emoji => {
                                                const emojiReactions = reactions.filter(
                                                  r => r.targetId === getCommentTargetId(cRowNum) && r.targetType === 'comment' && r.emoji === emoji
                                                );
                                                const hasReacted = emojiReactions.some(r => r.userId === user?.uid);
                                                if (emojiReactions.length === 0) return null;
                                                return (
                                                  <button
                                                    key={emoji}
                                                    onClick={() => toggleReaction(getCommentTargetId(cRowNum), 'comment', emoji)}
                                                    className={cn(
                                                      "flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold border transition-all active:scale-95",
                                                      hasReacted
                                                        ? "bg-purple-100 dark:bg-purple-950/40 text-purple-700 border-purple-200 dark:border-purple-800"
                                                        : "bg-slate-100/50 dark:bg-slate-800/20 text-slate-400 border-transparent hover:bg-slate-100"
                                                    )}
                                                  >
                                                    <span>{emoji}</span>
                                                    <span>{emojiReactions.length}</span>
                                                  </button>
                                                );
                                              })}
                                              
                                              {/* Reaction selector popover on hover */}
                                              <div className="relative group/comm-emo inline-block">
                                                <button className="w-5 h-5 flex items-center justify-center rounded-full text-[9px] font-bold border border-dashed border-slate-200 dark:border-slate-800 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95">
                                                  +😊
                                                </button>
                                                <div className={cn(
                                                  "absolute bottom-full left-0 mb-1 hidden group-hover/comm-emo:flex items-center gap-1 p-1 rounded-full border shadow-lg z-20 transition-all",
                                                  theme === 'dark' ? "bg-slate-900 border-slate-800 shadow-black" : "bg-white border-slate-100 shadow-slate-200"
                                                )}>
                                                  {['👍', '❤️', '😄', '🎉', '😮', '😢'].map(emoji => {
                                                    const hasReacted = reactions.some(
                                                      r => r.targetId === getCommentTargetId(cRowNum) && r.targetType === 'comment' && r.emoji === emoji && r.userId === user?.uid
                                                    );
                                                    return (
                                                      <button
                                                        key={emoji}
                                                        onClick={() => toggleReaction(getCommentTargetId(cRowNum), 'comment', emoji)}
                                                        className={cn(
                                                          "w-5 h-5 flex items-center justify-center rounded-full text-[10px] transition-transform hover:scale-125 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95",
                                                          hasReacted ? "bg-purple-100/50 dark:bg-purple-950/30" : ""
                                                        )}
                                                      >
                                                        {emoji}
                                                      </button>
                                                    );
                                                  })}
                                                </div>
                                              </div>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  <div className={cn(
                                    "p-8 text-center rounded-2xl border border-dashed text-xs font-bold",
                                    theme === 'dark' ? "border-slate-800 text-slate-500" : "border-slate-200 text-slate-400"
                                  )}>
                                    {lang === 'th' ? 'ไม่มีบันทึกข้อเสนอแนะเพิ่มเติมสำหรับหมวดหมู่นี้' : 'No personal specific comments found for this theme'}
                                  </div>
                                )}
                              </div>

                            </div>

                            {/* Footer info block */}
                            <div className={cn(
                              "px-6 sm:px-8 py-5 border-t flex justify-end shrink-0 whitespace-nowrap",
                              theme === 'dark' ? "bg-slate-950 border-slate-800/80" : "bg-slate-50 border-slate-100"
                            )}>
                              <button
                                onClick={() => setSelectedAspectDetail(null)}
                                className="px-6 py-2 rounded-2xl text-white font-black hover:opacity-90 transition-all text-xs"
                                style={{ backgroundColor: selectedAspectDetail.color }}
                              >
                                {lang === 'th' ? 'ปิดหน้าต่าง' : 'Close Details'}
                              </button>
                            </div>
                          </motion.div>
                        </motion.div>,
                        document.body
                      )}
                    </AnimatePresence>
                  </section>
                )}

                {/* AI-Driven Advisor & Strengths Section */}
                <section className={cn(
                  "relative overflow-hidden w-full p-4 sm:p-8 rounded-2xl sm:rounded-3xl border transition-all flex flex-col",
                  theme === 'dark'
                    ? "bg-slate-900/40 border-purple-900/20 shadow-xs"
                    : "bg-white border-purple-100/80 shadow-sm"
                )}>
                  {/* Glowing neon bg decoration (dark mode only to keep light card crisp white) */}
                  {theme === 'dark' && (
                    <>
                      <div className="absolute top-0 right-0 w-64 h-64 bg-fuchsia-500/5 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20 opacity-40 animate-pulse" />
                      <div className="absolute bottom-0 left-0 w-48 h-48 bg-purple-500/5 rounded-full blur-2xl pointer-events-none -ml-16 -mb-16 opacity-30" />
                    </>
                  )}

                  <div className="relative z-10 w-full">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 mb-4 sm:mb-6">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={cn("w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl flex items-center justify-center shadow-md shrink-0", theme === 'dark' ? "bg-slate-800 border border-slate-700 text-fuchsia-400" : "bg-purple-50 text-purple-600 border border-purple-100")}>
                          <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-fuchsia-500" />
                        </div>
                        <div className="min-w-0">
                          <h3 className={cn("text-xs sm:text-sm font-black uppercase tracking-widest truncate", theme === 'dark' ? "text-white" : "text-purple-950")}>
                            {lang === 'th' ? 'วิเคราะห์จุดเด่นและคำแนะนำ' : 'Strengths & Recommendations'}
                          </h3>
                          <p className={cn("text-[8.5px] font-black uppercase tracking-wide mt-1", theme === 'dark' ? "text-slate-500" : "text-slate-400")}>
                            {lang === 'th' ? 'เจาะลึกศักยภาพและแนวทางการพัฒนารายบุคคล' : 'Tailored professional coaching, pedagogical advice, and strengths discovery'}
                          </p>
                        </div>
                      </div>

                      {/* Desktop/Tablet: Target badge + Analyze CTA */}
                      <div className="hidden sm:flex flex-wrap items-center gap-2.5 shrink-0">
                        <span className={cn("text-[9px] font-black uppercase tracking-wider py-1.5 px-3 rounded-full border shadow-2xs", theme === 'dark' ? "bg-slate-950/40 border-slate-800 text-slate-300" : "bg-white border-slate-100 text-slate-600")}>
                          {lang === 'th' ? 'เป้าหมาย:' : 'Target:'} <strong className="text-purple-600 dark:text-purple-400 font-black">{selectedRadarTeacher === 'All' ? (lang === 'th' ? 'ครูทุกคน' : 'All Teachers') : selectedRadarTeacher}</strong>
                        </span>
                        
                        <button
                          onClick={runAiAnalysis}
                          disabled={isAiAnalyzing || aspectPerformanceData.length === 0}
                          className={cn(
                            "px-4 py-2 font-black text-xs rounded-2xl flex items-center gap-2 transition-all active:scale-95 disabled:opacity-40 select-none shadow-md cursor-pointer",
                            theme === 'dark' 
                              ? "bg-purple-600 hover:bg-purple-500 text-white shadow-purple-950/30" 
                              : "bg-purple-600 hover:bg-purple-700 text-white shadow-purple-200"
                          )}
                        >
                          <Sparkles className={cn("w-3.5 h-3.5 animate-pulse", isAiAnalyzing && "animate-spin")} />
                          {isAiAnalyzing ? (lang === 'th' ? 'ระบบกำลังวิเคราะห์...' : 'Analysing with AI...') : (lang === 'th' ? 'วิเคราะห์ด้วย AI' : 'Analyse with AI')}
                        </button>
                      </div>
                    </div>

                    {/* Controls Bar: Mobile full-width structured stack / Desktop inline row */}
                    <div className={cn(
                      "flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-3 mb-4 sm:mb-5 pb-4 sm:pb-5 border-b",
                      theme === 'dark' ? "border-slate-800/40" : "border-purple-100"
                    )}>
                      {/* Label row: on mobile shows Perspective label (left) + Target pill (right) */}
                      <div className="flex items-center justify-between gap-2 sm:w-auto">
                        <span className={cn("text-[9.5px] sm:text-xs font-black uppercase tracking-wider shrink-0", theme === 'dark' ? "text-slate-400" : "text-purple-950")}>
                          {lang === 'th' ? 'มุมมองผู้เสนอแนะ:' : 'Analysis Perspective:'}
                        </span>
                        <span className={cn("sm:hidden text-[8.5px] font-black uppercase tracking-wider py-1 px-2.5 rounded-full border shadow-2xs truncate max-w-[56%]", theme === 'dark' ? "bg-slate-950/50 border-slate-800 text-slate-300" : "bg-purple-50/70 border-purple-100 text-slate-600")}>
                          {lang === 'th' ? 'เป้าหมาย:' : 'Target:'} <strong className="text-purple-600 dark:text-purple-400 font-black">{selectedRadarTeacher === 'All' ? (lang === 'th' ? 'ครูทุกคน' : 'All Teachers') : selectedRadarTeacher}</strong>
                        </span>
                      </div>

                      {/* Segmented Toggle: full-width 50/50 grid on mobile, inline on sm+ */}
                      <div className={cn(
                        "grid grid-cols-2 sm:inline-flex w-full sm:w-auto p-1 rounded-xl sm:rounded-full border gap-1",
                        theme === 'dark' ? "bg-slate-950/50 border-slate-800/80" : "bg-purple-50/70 border-purple-100"
                      )}>
                        <button
                          type="button"
                          onClick={() => setAiRoleFilter('foreign')}
                          className={cn(
                            "px-3 sm:px-4 py-2 sm:py-1.5 rounded-lg sm:rounded-full font-bold text-[10px] sm:text-xs transition-all cursor-pointer text-center truncate",
                            aiRoleFilter === 'foreign'
                              ? (theme === 'dark' ? "bg-purple-600/40 text-purple-200 border border-purple-500/20 shadow-xs" : "bg-purple-600 text-white shadow-sm")
                              : (theme === 'dark' ? "text-slate-400 hover:text-slate-200" : "text-purple-600 hover:text-purple-800")
                          )}
                        >
                          {lang === 'th' ? 'ในฐานะครูต่างชาติ' : 'As Foreign Teacher'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setAiRoleFilter('coteacher')}
                          className={cn(
                            "px-3 sm:px-4 py-2 sm:py-1.5 rounded-lg sm:rounded-full font-bold text-[10px] sm:text-xs transition-all cursor-pointer text-center truncate",
                            aiRoleFilter === 'coteacher'
                              ? (theme === 'dark' ? "bg-purple-600/40 text-purple-200 border border-purple-500/20 shadow-xs" : "bg-purple-600 text-white shadow-sm")
                              : (theme === 'dark' ? "text-slate-400 hover:text-slate-200" : "text-purple-600 hover:text-purple-800")
                          )}
                        >
                          {lang === 'th' ? 'ในฐานะครูสอนร่วม' : 'As Thai Co-teacher'}
                        </button>
                      </div>

                      {/* Mobile Primary CTA: full-width centered button directly below perspective */}
                      <button
                        onClick={runAiAnalysis}
                        disabled={isAiAnalyzing || aspectPerformanceData.length === 0}
                        className={cn(
                          "sm:hidden w-full py-2.5 px-4 font-black text-xs rounded-xl flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-40 select-none shadow-md cursor-pointer",
                          theme === 'dark'
                            ? "bg-purple-600 hover:bg-purple-500 text-white shadow-purple-950/30"
                            : "bg-purple-600 hover:bg-purple-700 text-white shadow-purple-200"
                        )}
                      >
                        <Sparkles className={cn("w-3.5 h-3.5 animate-pulse", isAiAnalyzing && "animate-spin")} />
                        {isAiAnalyzing ? (lang === 'th' ? 'ระบบกำลังวิเคราะห์...' : 'Analysing with AI...') : (lang === 'th' ? 'วิเคราะห์ด้วย AI' : 'Analyse with AI')}
                      </button>
                    </div>

                    {/* AI Output Result Box */}
                    <div className={cn(
                      "rounded-3xl border p-5 sm:p-7 min-h-[140px] flex flex-col justify-center transition-all text-left",
                      theme === 'dark' 
                        ? "bg-slate-950/60 border-slate-800/50" 
                        : "bg-slate-50/70 border-purple-100/80"
                    )}>
                      {isAiAnalyzing ? (
                        <div className="flex flex-col items-center justify-center gap-4 py-8">
                          <div className="relative">
                            <div className="w-12 h-12 rounded-full border-4 border-fuchsia-500/15 border-t-fuchsia-500 animate-spin" />
                            <Sparkles className="w-5 h-5 text-fuchsia-500 absolute inset-0 m-auto animate-pulse" />
                          </div>
                          <div className="text-center space-y-1">
                            <p className={cn("text-xs font-black tracking-tight", theme === 'dark' ? "text-slate-200" : "text-purple-900")}>
                              {lang === 'th' ? 'กำลังป้อนข้อมูลเข้าโมเดลและประมวลผลข้อเสนอแนะ...' : 'Processing pedagogical dimensions and observations comments...'}
                            </p>
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest animate-pulse">
                              {lang === 'th' ? 'โปรดรอสักครู่ ระบบกำลังถอดรหัสจุดเด่นรายบุคคล' : 'Synthesizing professional recommendations based on observations'}
                            </p>
                          </div>
                        </div>
                      ) : aiAnalysis ? (
                        <div className="space-y-4 max-h-[500px] overflow-y-auto pr-2 custom-scrollbar text-left font-semibold">
                          <div className="flex items-center justify-between border-b pb-2 mb-2 dark:border-slate-800">
                            <span className="text-[9.5px] font-black text-fuchsia-500 dark:text-fuchsia-400 uppercase tracking-widest flex items-center gap-1.5">
                              <Sparkles className="w-3 h-3 text-fuchsia-500 animate-spin-slow" />
                              {lang === 'th' ? 'รายงานการวิเคราะห์จากระบบปัญญาประดิษฐ์' : 'Pedagogical feedback report from AI advisor'}
                            </span>
                            <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 hidden sm:inline">
                              {lang === 'th' ? 'ตามข้อมูลสถิติประเมินและการกรอกแบบฟอร์มเชิงคุณภาพ' : 'Based on average ratings of 5 aspects and observer comments'}
                            </span>
                          </div>
                          
                          <div className="space-y-3 prose max-w-none prose-sm dark:prose-invert">
                            {/* Format AI texts using simple custom renderer helper */}
                            {aiAnalysis.split('\n').map((line, idx) => {
                              const trimmed = line.trim();
                              if (!trimmed) return <div key={idx} className="h-1" />;
                              
                              // Check for titles
                              if (trimmed.startsWith('###')) {
                                return (
                                  <h4 key={idx} className="text-sm font-black mt-4 mb-2 text-purple-950 dark:text-purple-300 uppercase tracking-wider flex items-center gap-2">
                                    <span className="w-1.5 h-3 bg-fuchsia-500 rounded-full inline-block shrink-0" />
                                    {trimmed.replace('###', '').trim()}
                                  </h4>
                                );
                              }
                              if (trimmed.startsWith('##') || trimmed.startsWith('#')) {
                                return (
                                  <h4 key={idx} className="text-base font-black mt-5 mb-2.5 text-purple-950 dark:text-purple-100 uppercase tracking-wide flex items-center gap-2">
                                    <span className="w-2 h-4 bg-purple-500 rounded-full inline-block shrink-0" />
                                    {trimmed.replace(/^#+/, '').trim()}
                                  </h4>
                                );
                              }
                              
                              // Bullet point
                              if (trimmed.startsWith('-') || trimmed.startsWith('*')) {
                                const cleanContent = trimmed.replace(/^[-*]\s*/, '').replace(/\*\*(.*?)\*\*/g, '$1');
                                const bBold = trimmed.match(/\*\*(.*?)\*\*/);
                                if (bBold && bBold[1]) {
                                  const boldPart = bBold[1];
                                  const normalPart = cleanContent.replace(boldPart, '');
                                  return (
                                    <div key={idx} className="flex gap-2 py-1 items-start text-xs leading-relaxed">
                                      <span className="text-fuchsia-500 font-extrabold shrink-0 mt-0.5">✦</span>
                                      <p className={theme === 'dark' ? "text-slate-300" : "text-slate-700"}>
                                        <strong className="text-purple-950 dark:text-purple-300 font-black">{boldPart}</strong>
                                        {normalPart}
                                      </p>
                                    </div>
                                  );
                                }
                                return (
                                  <div key={idx} className="flex gap-2 py-1 items-start text-xs leading-relaxed">
                                    <span className="text-fuchsia-500 font-extrabold shrink-0 mt-0.5">✦</span>
                                    <p className={theme === 'dark' ? "text-slate-300" : "text-slate-700"}>{cleanContent}</p>
                                  </div>
                                );
                              }
                              
                              return (
                                <p 
                                  key={idx} 
                                  className={cn("text-xs leading-relaxed py-1 font-semibold", theme === 'dark' ? "text-slate-300" : "text-slate-700")}
                                >
                                  {trimmed.split(/\*\*(.*?)\*\*/g).map((part, pIdx) =>
                                    pIdx % 2 === 1 ? (
                                      <strong key={pIdx} className="text-purple-950 dark:text-fuchsia-300 font-black">{part}</strong>
                                    ) : (
                                      part
                                    )
                                  )}
                                </p>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center justify-center text-center py-6">
                          <Sparkles className={cn("w-9 h-9 mb-3.5 opacity-25 animate-pulse", theme === 'dark' ? "text-slate-400" : "text-purple-300")} />
                          <p className={cn("text-xs font-black", theme === 'dark' ? "text-slate-400" : "text-purple-900/60")}>
                            {lang === 'th' ? 'ยังไม่ได้เริ่มการวิเคราะห์ด้วยระบบ AI สำหรับผู้สอนนี้' : 'No pedagogical report compiled yet for this selection.'}
                          </p>
                          <p className="text-[10px] mt-1.5 font-bold text-slate-400 leading-relaxed max-w-[340px]">
                            {lang === 'th' 
                              ? `กด "วิเคราะห์ด้วย AI" เพื่อดูจุดเด่นและคำแนะนำ · ${teacherCommentsForAI.length} ความคิดเห็น`
                              : `Tap "Analyse with AI" for coaching insights · ${teacherCommentsForAI.length} comments`}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </section>





                <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
                  <div className={cn(
                    "p-5 rounded-[2.5rem] shadow-sm flex flex-col lg:col-span-2 transition-colors",
                    theme === 'dark' ? "bg-slate-900 border border-slate-800" : "bg-white border border-slate-100 shadow-slate-200/50"
                  )}>
                    <div className="flex items-center justify-between mb-6">
                      <div>
                        <h3 className={cn("text-sm font-black leading-tight", theme === 'dark' ? "text-slate-100" : "text-slate-900 uppercase tracking-widest")}>{t.qualitativeFeedback}</h3>
                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mt-1">{t.recentComments}</p>
                      </div>
                      <Activity className={cn("w-4 h-4", theme === 'dark' ? "text-purple-500" : "text-purple-400")} />
                    </div>
                    
                    <div className="flex-1 overflow-y-auto max-h-[300px] pr-2 custom-scrollbar">
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {sortedDates.slice(0, 9).map(date => {
                          const comments = dailyTeacherData[date]?.comments || [];
                          if (comments.length === 0) return null;
                          
                          return (
                            <div key={date} className="space-y-2">
                              <p className={cn("text-[9px] font-black uppercase tracking-widest opacity-50 px-1", theme === 'dark' ? "text-slate-500" : "text-slate-400")}>{date}</p>
                              <div className="space-y-2">
                                {comments.map((c: any, i: number) => {
                                  const cRowNum = c.rowNum;
                                  const isLiked = commentLikes.some(l => l.rowNum === cRowNum && l.userId === user?.uid);
                                  const likeCount = commentLikes.filter(l => l.rowNum === cRowNum).length;
                                  
                                  return (
                                    <div key={i} className={cn(
                                      "p-4 border rounded-[2rem] transition-all hover:border-purple-200 shadow-sm relative group/comment",
                                      theme === 'dark' ? "bg-slate-950 border-slate-800" : "bg-slate-50/50 border-slate-100"
                                    )}>
                                      <p className={cn("text-[10px] font-medium italic leading-relaxed mb-3", theme === 'dark' ? "text-slate-300" : "text-slate-700")}>"{c.text}"</p>
                                      <div className="flex items-center justify-between gap-2 mt-1">
                                        <div className="flex items-center gap-2">
                                          <div className="w-4 h-[1px] bg-sky-200" />
                                          <p className="text-[9px] text-sky-500 font-black uppercase tracking-widest">
                                            {getCleanTeacherName(c.teacher)}
                                          </p>
                                        </div>
                                        
                                        {cRowNum && (
                                          <button
                                            onClick={() => toggleCommentLike(cRowNum)}
                                            className={cn(
                                              "flex items-center gap-1.5 px-2.5 py-1 rounded-full transition-all text-[10px] font-black active:scale-90",
                                              isLiked
                                                ? "bg-rose-50 dark:bg-rose-950/30 text-rose-500 border border-rose-100 dark:border-rose-900/40"
                                                : "bg-slate-100/50 dark:bg-slate-800/40 text-slate-400 border border-transparent hover:text-slate-500 hover:bg-slate-100"
                                            )}
                                          >
                                            <Heart className={cn("w-3.5 h-3.5 transition-transform duration-300", isLiked ? "fill-rose-500 text-rose-500 scale-110" : "text-slate-400")} />
                                            {likeCount > 0 && <span className="text-[10px]">{likeCount}</span>}
                                          </button>
                                        )}
                                      </div>

                                      {/* Emoji Reactions below daily teacher comments */}
                                      {cRowNum && (
                                        <div className="flex flex-wrap gap-1 items-center mt-3 pt-2.5 border-t border-slate-100/30 dark:border-slate-900/30">
                                          {['👍', '❤️', '😄', '🎉', '😮', '😢'].map(emoji => {
                                            const emojiReactions = reactions.filter(
                                              r => r.targetId === getCommentTargetId(cRowNum) && r.targetType === 'comment' && r.emoji === emoji
                                            );
                                            const hasReacted = emojiReactions.some(r => r.userId === user?.uid);
                                            if (emojiReactions.length === 0) return null;
                                            return (
                                              <button
                                                key={emoji}
                                                onClick={() => toggleReaction(getCommentTargetId(cRowNum), 'comment', emoji)}
                                                className={cn(
                                                  "flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[9px] font-bold border transition-all active:scale-95",
                                                  hasReacted
                                                    ? "bg-purple-100 dark:bg-purple-950/40 text-purple-700 border-purple-200"
                                                    : "bg-slate-100/50 dark:bg-slate-800/10 text-slate-400 border-transparent hover:bg-slate-100"
                                                )}
                                              >
                                                <span>{emoji}</span>
                                                <span className="text-[8.5px]">{emojiReactions.length}</span>
                                              </button>
                                            );
                                          })}
                                          
                                          {/* Reaction selector popover on hover */}
                                          <div className="relative group/comm-emo inline-block">
                                            <button className="w-5 h-5 flex items-center justify-center rounded-full text-[9px] font-bold border border-dashed border-slate-200 dark:border-slate-800 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95">
                                              +😊
                                            </button>
                                            <div className={cn(
                                              "absolute bottom-full left-0 mb-1 hidden group-hover/comm-emo:flex items-center gap-1 p-1 rounded-full border shadow-lg z-20 transition-all",
                                              theme === 'dark' ? "bg-slate-900 border-slate-800 shadow-black" : "bg-white border-slate-100 shadow-slate-200"
                                            )}>
                                              {['👍', '❤️', '😄', '🎉', '😮', '😢'].map(emoji => {
                                                const hasReacted = reactions.some(
                                                  r => r.targetId === getCommentTargetId(cRowNum) && r.targetType === 'comment' && r.emoji === emoji && r.userId === user?.uid
                                                );
                                                return (
                                                  <button
                                                    key={emoji}
                                                    onClick={() => toggleReaction(getCommentTargetId(cRowNum), 'comment', emoji)}
                                                    className={cn(
                                                      "w-5 h-5 flex items-center justify-center rounded-full text-[10px] transition-transform hover:scale-125 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95",
                                                      hasReacted ? "bg-purple-100/50 dark:bg-purple-950/30" : ""
                                                    )}
                                                  >
                                                    {emoji}
                                                  </button>
                                                );
                                              })}
                                            </div>
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      {Object.values(dailyTeacherData).every((d: any) => d.comments.length === 0) && (
                        <div className="h-full flex flex-col items-center justify-center text-center py-20">
                          <p className="text-[10px] font-black text-slate-300 uppercase tracking-widest tracking-[0.3em]">{t.noFeedback}</p>
                        </div>
                      )}
                    </div>
                  </div>
                </section>

                {/* Images Gallery Section */}
                <section className={cn(
                  "space-y-4 sm:space-y-8 p-4 sm:p-8 rounded-3xl sm:rounded-[2.5rem] border transition-all shadow-sm",
                  theme === 'dark' ? "bg-slate-900 border-slate-800" : "bg-white border-slate-100"
                )}>
                  <div className="flex items-start sm:items-center justify-between gap-2.5 sm:gap-4">
                    <div className="space-y-1 min-w-0 flex-1">
                      <h2 className={cn("text-base sm:text-2xl font-black tracking-tight flex items-center gap-2 sm:gap-4 transition-colors leading-tight", theme === 'dark' ? "text-slate-100" : "text-purple-900")}>
                        <ImageIcon className="w-5 h-5 sm:w-8 sm:h-8 text-emerald-500 shrink-0" />
                        <span className="truncate">{t.evaluationImages}</span>
                      </h2>
                      <p className={cn("text-[10px] sm:text-xs font-bold transition-colors leading-snug", theme === 'dark' ? "text-slate-500" : "text-slate-400")}>
                        {lang === 'th' ? "รูปภาพและหลักฐานจากการส่งแบบประเมินห้องเรียน" : "Images and support materials from classroom evaluations"}
                      </p>
                    </div>
                    
                    <div className="flex h-fit items-center gap-2 shrink-0">
                      <div className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-extrabold text-[9.5px] sm:text-xs px-2.5 py-1 sm:px-4 sm:py-2 rounded-full border border-emerald-500/20 whitespace-nowrap tabular-nums">
                        {lang === 'th' ? `ทั้งหมด ${filteredGalleryImages.length} รูป` : `Total ${filteredGalleryImages.length} images`}
                      </div>
                    </div>
                  </div>

                  {/* Always Visible Filter Bar */}
                      {/* Filter Bar */}
                      <div className={cn(
                        "p-3 sm:p-6 rounded-2xl sm:rounded-[2rem] border transition-all flex flex-col xl:flex-row xl:items-center gap-2.5 sm:gap-4 shadow-sm",
                        theme === 'dark' ? "bg-slate-900 border-slate-800" : "bg-white border-slate-100"
                      )}>
                        <div className="flex-1 relative">
                          <Search className={cn("absolute left-3.5 sm:left-4 top-1/2 -translate-y-1/2 w-3.5 h-3.5 sm:w-4 sm:h-4 transition-colors", theme === 'dark' ? "text-slate-700" : "text-slate-300")} />
                          <input 
                            type="text"
                            value={searchGalleryQuery}
                            onChange={(e) => setSearchGalleryQuery(e.target.value)}
                            placeholder={lang === 'th' ? "ค้นหาจากชื่อครู, ผู้ประเมิน, ความคิดเห็น..." : "Search by teacher, evaluator, comment..."}
                            className={cn(
                              "w-full pl-9 sm:pl-12 pr-4 py-2.5 sm:py-3 border rounded-xl text-[11px] sm:text-xs font-bold outline-none transition-all shadow-inner",
                              theme === 'dark' 
                                ? "bg-slate-950 border-slate-800 text-slate-100 placeholder:text-slate-700 focus:bg-slate-900 focus:border-indigo-500" 
                                : "bg-white border-slate-200 text-indigo-900 placeholder:text-slate-300 focus:border-indigo-400 hover:border-indigo-300 focus:ring-4 focus:ring-indigo-500/5"
                            )}
                          />
                          {searchGalleryQuery && (
                            <button 
                              onClick={() => setSearchGalleryQuery('')}
                              className="absolute right-3.5 sm:right-4 top-1/2 -translate-y-1/2 text-[9px] font-black tracking-widest text-orange-500 hover:text-orange-600 cursor-pointer"
                            >
                              {t.clear}
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-2 sm:flex sm:flex-row gap-2 sm:gap-4 items-stretch sm:items-center w-full sm:w-auto">
                          {/* Teacher Filter */}
                          <div className="relative flex items-center sm:gap-3 w-full sm:w-auto min-w-0">
                            <Filter className={cn("w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 transition-colors absolute left-2.5 sm:static pointer-events-none", theme === 'dark' ? "text-orange-400" : "text-orange-500")} />
                            <select
                              value={selectedGalleryTeacher}
                              onChange={(e) => setSelectedGalleryTeacher(e.target.value)}
                              className={cn(
                                "w-full sm:w-auto pl-7 pr-2 sm:px-4 py-2.5 sm:py-3 border rounded-xl text-[10.5px] sm:text-xs font-bold outline-none cursor-pointer transition-all min-w-0 sm:min-w-[185px] shadow-sm truncate",
                                theme === 'dark' 
                                  ? "bg-slate-950 border-slate-800 text-slate-100 focus:bg-slate-900 focus:border-orange-500" 
                                  : "bg-orange-50/50 hover:bg-orange-100/50 border-orange-200 text-orange-950 focus:border-orange-400 hover:border-orange-300 focus:ring-4 focus:ring-orange-500/5"
                              )}
                            >
                              <option value="All">{lang === 'th' ? 'ครูทุกคน' : 'All Teachers'}</option>
                              {galleryTeachers.map(name => (
                                <option key={name} value={name}>{getCleanTeacherName(name)}</option>
                              ))}
                            </select>
                          </div>

                          {/* Date Filter */}
                          <div className="relative flex items-center sm:gap-3 w-full sm:w-auto min-w-0">
                            <Calendar className={cn("w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 transition-colors absolute left-2.5 sm:static pointer-events-none", theme === 'dark' ? "text-teal-400" : "text-teal-500")} />
                            <select
                              value={selectedGalleryDate}
                              onChange={(e) => setSelectedGalleryDate(e.target.value)}
                              className={cn(
                                "w-full sm:w-auto pl-7 pr-2 sm:px-4 py-2.5 sm:py-3 border rounded-xl text-[10.5px] sm:text-xs font-bold outline-none cursor-pointer transition-all min-w-0 sm:min-w-[155px] shadow-sm truncate",
                                theme === 'dark' 
                                  ? "bg-slate-950 border-slate-800 text-slate-100 focus:bg-slate-900 focus:border-teal-500" 
                                  : "bg-teal-50/50 hover:bg-teal-100/50 border-teal-200 text-teal-950 focus:border-teal-400 hover:border-teal-300 focus:ring-4 focus:ring-teal-500/5"
                              )}
                            >
                              <option value="All">{lang === 'th' ? 'ทุกวันที่' : 'All Dates'}</option>
                              {galleryDates.map(dStr => (
                                <option key={dStr} value={dStr}>{dStr}</option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>

                      {!(selectedGalleryTeacher !== 'All' || selectedGalleryDate !== 'All' || searchGalleryQuery.trim() !== '') ? (
                        /* Ask user to select filter first */
                        <motion.div 
                          layout
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          className={cn(
                            "group p-6 sm:p-12 rounded-2xl sm:rounded-[2rem] border border-dashed text-center transition-all",
                            theme === 'dark' ? "bg-slate-900/40 border-slate-800" : "bg-slate-50 border-slate-200"
                          )}
                        >
                          <div className="mx-auto w-12 h-12 sm:w-16 sm:h-16 rounded-full bg-emerald-100 dark:bg-emerald-950/50 flex items-center justify-center mb-3 sm:mb-4">
                            <Filter className="w-6 h-6 sm:w-8 sm:h-8 text-emerald-500" />
                          </div>
                          <h3 className={cn("text-sm sm:text-base font-black tracking-tight mb-1", theme === 'dark' ? "text-slate-200" : "text-purple-950")}>
                            {lang === 'th' ? 'เลือกตัวกรองเพื่อดูรูปภาพ' : 'Select a filter to view images'}
                          </h3>
                          <p className={cn("text-[11px] sm:text-xs font-bold transition-colors max-w-sm mx-auto", theme === 'dark' ? "text-slate-500" : "text-slate-400")}>
                            {lang === 'th' 
                              ? 'เลือกครู วันที่ หรือค้นหาด้านบน' 
                              : 'Choose a teacher, date, or search above.'}
                          </p>
                        </motion.div>
                      ) : filteredGalleryImages.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 sm:gap-8 transition-all">
                          {filteredGalleryImages.map((item, index) => (
                            <motion.div
                              key={index}
                              layout
                              whileHover={typeof window !== 'undefined' && window.matchMedia('(hover: hover)').matches ? { y: -4, transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] } } : undefined}
                              onClick={() => setSelectedGalleryImageItem(item)}
                              className={cn(
                                "group cursor-pointer border rounded-[2rem] overflow-hidden transition-all shadow-sm hover:shadow-xl flex flex-col",
                                theme === 'dark' ? "bg-slate-900 border-slate-800" : "bg-white border-slate-100"
                              )}
                            >
                              <div className="aspect-[4/3] w-full overflow-hidden relative bg-slate-100 dark:bg-slate-950 flex items-center justify-center border-b border-slate-50 dark:border-slate-800/10">
                                <SecureDriveImage 
                                  src={item.thumbnail}
                                  accessToken={accessToken}
                                  referrerPolicy="no-referrer"
                                  alt={item.header}
                                  className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500 ease-out"
                                  loading="lazy"
                                />
                                <div className="absolute top-4 left-4 bg-purple-900/85 backdrop-blur-md text-white text-[9px] font-black uppercase tracking-widest px-3 py-1 rounded-full shadow-md border border-white/20">
                                  {item.header}
                                </div>
                              </div>

                              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                                <div>
                                  <div className="flex items-center gap-2 mb-2">
                                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                                    <span className={cn("text-[9px] font-black uppercase tracking-widest", theme === 'dark' ? "text-slate-500" : "text-slate-400")}>
                                      {lang === 'th' ? 'ครูผู้สอน' : 'TEACHER'}
                                    </span>
                                  </div>
                                  <h3 className={cn("text-sm font-black leading-tight tracking-tight line-clamp-1 transition-colors", theme === 'dark' ? "text-slate-100" : "text-purple-900")}>
                                    {getCleanTeacherName(item.teacher)}
                                  </h3>
                                </div>

                                <p className={cn("text-[10px] font-bold leading-relaxed line-clamp-2 transition-colors", theme === 'dark' ? "text-slate-500" : "text-slate-600")}>
                                  {item.comment || (lang === 'th' ? '(ไม่มีความคิดเห็นเพิ่มเติม)' : '(No comments provided)')}
                                </p>

                                <div className={cn("flex items-center justify-between border-t pt-3.5 mt-2 transition-colors text-[9px] font-black uppercase tracking-widest", theme === 'dark' ? "border-slate-800/80 text-slate-500" : "border-slate-100 text-slate-400")}>
                                  <span className="truncate max-w-[120px]">By {item.evaluator}</span>
                                  <span className="shrink-0">{item.date}</span>
                                </div>
                              </div>
                            </motion.div>
                          ))}
                        </div>
                      ) : (
                        <div className={cn("border border-dashed rounded-[2.5rem] p-24 text-center transition-colors", theme === 'dark' ? "bg-slate-900/50 border-slate-800" : "bg-white/50 border-slate-100")}>
                          <ImageIcon className={cn("w-14 h-14 mx-auto mb-4 transition-colors", theme === 'dark' ? "text-slate-800" : "text-slate-200")} />
                          <p className={cn("text-xs font-black uppercase tracking-widest transition-colors", theme === 'dark' ? "text-slate-700" : "text-slate-300")}>
                            {lang === 'th' ? 'ไม่พบรูปภาพตามเงื่อนไขที่เลือก' : 'No images match the criteria'}
                          </p>
                        </div>
                      )}
                </section>

               </motion.div>
             ) : activeTab === 'table' ? (
              /* Spreadsheet View */
              <motion.div 
                key="table"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="flex flex-col gap-12 pb-10"
              >
                <div id="spreadsheet-section"></div>
                
                {/* 1. แดชบอร์ดสรุปตัวเลขสำคัญ (Summary Stats Dashboard) */}
                <motion.div
                  id="dashboard-stats-summary"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={cn(
                    "p-6 sm:p-8 rounded-2xl sm:rounded-[3rem] shadow-sm flex flex-col gap-8 transition-colors relative overflow-hidden",
                    theme === 'dark' ? "bg-slate-900 border border-slate-800" : "bg-white border border-purple-50 shadow-slate-200/50"
                  )}
                >
                  {/* Decorative background visual */}
                  <div className="absolute right-0 top-0 w-80 h-80 bg-gradient-to-br from-amber-500/6 to-purple-500/6 rounded-full blur-3xl pointer-events-none" />

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-dashed pb-5 border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-3">
                      <div className={cn("w-11 h-11 rounded-2xl flex items-center justify-center shrink-0", theme === 'dark' ? "bg-amber-500/15 text-amber-300" : "bg-amber-50 text-amber-600")}>
                        <Activity className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className={cn("text-base font-black leading-snug transition-colors", theme === 'dark' ? "text-slate-100" : "text-purple-900")}>
                          {lang === 'th' ? 'สรุปสถิติสำคัญ' : 'Statistics Dashboard'}
                        </h2>
                        <span className="text-[11px] font-bold leading-normal px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300 border border-amber-200/80 dark:border-amber-500/25 inline-block mt-1">
                          {lang === 'th' ? 'รวมข้อมูลประเมินครู & แบบสะท้อนคิดของนักเรียน' : 'Includes FT Performance & Student Feedbacks'}
                        </span>
                      </div>
                    </div>

                    {/* Action buttons */}
                    <div className="flex items-center gap-2 print:hidden shrink-0">
                      <button
                        onClick={() => handleExportAsImage('dashboard-stats-summary', `Complete_Summary_Report`)}
                        className={cn(
                          "px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 border cursor-pointer hover:scale-[1.02] active:scale-95",
                          theme === 'dark' 
                            ? "bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700 hover:text-white" 
                            : "bg-white border-amber-200/80 text-amber-800 hover:bg-amber-50 shadow-xs"
                        )}
                      >
                        <ImageIcon className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        <span>{lang === 'th' ? 'ส่งออกเป็นรูปภาพ' : 'Export PNG'}</span>
                      </button>

                      <button
                        onClick={() => {
                          const doc = new jsPDF('portrait');
                          doc.setFontSize(16);
                          doc.text('Teacher & Student Statistics Summary Report', 14, 20);
                          doc.setFontSize(10);
                          doc.text(`Generated on: ${new Date().toLocaleString()}`, 14, 28);
                          
                          doc.text('1. Foreign Teacher Performance Statistics (FT Observation)', 14, 38);
                          const cleanTeacherTopEvaluator = translateThaiToEnglishForPDF(teacherStats.topEvaluator);
                          const cleanTeacherTopTeacher = translateThaiToEnglishForPDF(teacherStats.topTeacher);
                          
                          doc.text(`Total Records: ${teacherStats.total}  |  Average Score: ${teacherStats.averageScore.toFixed(2)}  |  Top Evaluator: ${cleanTeacherTopEvaluator}`, 14, 44);
                          
                          autoTable(doc, {
                            startY: 48,
                            head: [['Teacher Performance Metric', 'Statistical Value']],
                            body: [
                              ['Total Teaching Observations', `${teacherStats.total} entries`],
                              ['Average Evaluation Score', `${teacherStats.averageScore.toFixed(2)} / 10.00`],
                              ['Most Observed Teacher', cleanTeacherTopTeacher],
                              ['Top Evaluator (Submitter)', cleanTeacherTopEvaluator],
                              ['Quality Distribution (Excellent/Good/Fair)', `${teacherStats.excellentCount} / ${teacherStats.goodCount} / ${teacherStats.fairCount} entries`],
                              ['Latest Observation Timestamp', teacherStats.latestTime]
                            ],
                            theme: 'grid',
                            headStyles: { fillColor: [147, 51, 234] }
                          });

                          const nextY = (doc as any).lastAutoTable.finalY + 15;
                          doc.text('2. Student Reflection & Feedback Statistics', 14, nextY);
                          const cleanStudentTopEvaluator = translateThaiToEnglishForPDF(studentStats.topEvaluator);
                          const cleanStudentTopTeacher = translateThaiToEnglishForPDF(studentStats.topTeacher);
                          
                          doc.text(`Total Records: ${studentStats.total}  |  Average Score: ${studentStats.averageScore.toFixed(2)}  |  Top Student Writer: ${cleanStudentTopEvaluator}`, 14, nextY + 6);

                          autoTable(doc, {
                            startY: nextY + 10,
                            head: [['Student & Subject Metric', 'Statistical Value']],
                            body: [
                              ['Total Student Feedbacks', `${studentStats.total} entries`],
                              ['Average Satisfaction Score', `${studentStats.averageScore.toFixed(2)} / 10.00`],
                              ['Most Feedbacked Teacher/Subject', cleanStudentTopTeacher],
                              ['Top Student Commentator', cleanStudentTopEvaluator],
                              ['Learning Level (Excellent/Good/Fair)', `${studentStats.excellentCount} / ${studentStats.goodCount} / ${studentStats.fairCount} entries`],
                              ['Latest Feedback Timestamp', studentStats.latestTime]
                            ],
                            theme: 'grid',
                            headStyles: { fillColor: [16, 185, 129] }
                          });
                          
                          requestExport({
                            filename: 'Complete_Stats_Report.pdf',
                            blob: doc.output('blob'),
                            title: lang === 'th' ? 'ตัวอย่างรายงานสถิติก่อนดาวน์โหลด (PDF)' : 'Statistics report preview before download (PDF)',
                            previewRows: [
                              ['Teacher Performance Metric', 'Statistical Value'],
                              ['Total Teaching Observations', teacherStats.total + ' entries'],
                              ['Average Evaluation Score', teacherStats.averageScore.toFixed(2) + ' / 10.00'],
                              ['Most Observed Teacher', cleanTeacherTopTeacher],
                              ['Top Evaluator (Submitter)', cleanTeacherTopEvaluator],
                              ['Total Student Feedbacks', studentStats.total + ' entries'],
                              ['Average Satisfaction Score', studentStats.averageScore.toFixed(2) + ' / 10.00'],
                              ['Most Feedbacked Teacher/Subject', cleanStudentTopTeacher]
                            ]
                          });
                        }}
                        className={cn(
                          "px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 border cursor-pointer hover:scale-[1.02] active:scale-95",
                          theme === 'dark' 
                            ? "bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700 hover:text-white" 
                            : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50 shadow-sm"
                        )}
                      >
                        <FileText className="w-3.5 h-3.5 text-purple-500" />
                        <span>{lang === 'th' ? 'ส่งออก PDF' : 'Export Dual PDF Report'}</span>
                      </button>
                    </div>
                  </div>

                  {/* SECTION 1: TEACHER OBSERVATION STATS */}
                  <div className="flex flex-col gap-4">
                    <div className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-full bg-purple-500" />
                      <h3 className={cn("text-xs sm:text-sm font-black uppercase tracking-wider", theme === 'dark' ? "text-purple-300" : "text-purple-900")}>
                        {lang === 'th' ? '1. ส่วนสถิติประเมินการสอนของครูต่างชาติ (FT observation stats)' : '1. Foreign Teacher Performance (Observation Analytics)'}
                      </h3>
                    </div>

                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
                      {/* Stat Card 1 - Total */}
                      <div className={cn(
                        "p-4 rounded-xl flex flex-col justify-between gap-2 min-h-[122px] transition-all relative border hover:border-purple-500/30 hover:shadow-md",
                        theme === 'dark' ? "bg-slate-950/40 border-slate-800" : "bg-white border-purple-100/80 shadow-sm"
                      )}>
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider leading-snug">
                          {lang === 'th' ? 'การประเมินการปฏิบัติงานทั้งหมด' : 'Total Observations'}
                        </span>
                        <div className="flex items-baseline gap-2">
                          <span className={cn("text-2xl sm:text-3xl font-black leading-none", theme === 'dark' ? "text-purple-300" : "text-purple-900")}>
                            {teacherStats.total}
                          </span>
                          <span className="text-xs text-slate-400 font-bold leading-snug">{lang === 'th' ? 'รายการ' : 'records'}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-bold leading-snug break-words">
                          {lang === 'th' ? 'อัปเดตล่าสุด: ' : 'Latest: '}{teacherStats.latestTime !== '-' ? teacherStats.latestTime.split(' ')[0] : '-'}
                        </div>
                      </div>

                      {/* Stat Card 2 - Average Rating */}
                      <div className={cn(
                        "p-4 rounded-xl flex flex-col justify-between gap-2 min-h-[122px] transition-all relative border hover:border-purple-500/30 hover:shadow-md",
                        theme === 'dark' ? "bg-slate-950/40 border-slate-800" : "bg-white border-purple-100/80 shadow-sm"
                      )}>
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider leading-snug">
                          {lang === 'th' ? 'คะแนนระดับการสอนเฉลี่ย' : 'Teaching Avg Rating'}
                        </span>
                        <div className="flex items-baseline gap-2">
                          <span className={cn("text-2xl sm:text-3xl font-black leading-none text-amber-500")}>
                            {teacherStats.averageScore > 0 ? teacherStats.averageScore.toFixed(2) : '-'}
                          </span>
                          <span className="text-xs text-slate-400 font-bold leading-snug">/ 10.00</span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold leading-snug flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-amber-400 inline shrink-0" />
                          <span className="break-words">
                            {teacherStats.averageScore >= 8.33 ? (lang === 'th' ? 'ยอดเยี่ยมมาก' : 'Excellent') : 
                             teacherStats.averageScore >= 5.83 ? (lang === 'th' ? 'อยู่ตามเกณฑ์มาตรฐาน' : 'Meets standard') : 
                             teacherStats.averageScore > 0 ? (lang === 'th' ? 'พอใช้ตามระเบียบ' : 'Fair') : '-'}
                          </span>
                        </div>
                      </div>

                      {/* Stat Card 3 - Top Foreign Teacher */}
                      <div className={cn(
                        "p-4 rounded-xl flex flex-col justify-between gap-2 min-h-[122px] transition-all relative border hover:border-purple-500/30 hover:shadow-md",
                        theme === 'dark' ? "bg-slate-950/40 border-slate-800" : "bg-white border-purple-100/80 shadow-sm"
                      )}>
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider leading-snug">
                          {lang === 'th' ? 'ครูต่างชาติที่มีกิจกรรมสูงสุด' : 'Most Observed Teacher'}
                        </span>
                        <div className="flex flex-col justify-center py-0.5">
                          <h4 className={cn("text-xs sm:text-[13px] font-black leading-snug break-words", theme === 'dark' ? "text-slate-200" : "text-purple-950")}>
                            {getCleanTeacherName(teacherStats.topTeacher)}
                          </h4>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold leading-snug break-words">
                          {lang === 'th' ? 'ได้รับการนิเทศการสอนบ่อยที่สุด' : 'Most records submission volume'}
                        </p>
                      </div>

                      {/* Stat Card 4 - Quality Level Distribution */}
                      <div className={cn(
                        "p-4 rounded-xl flex flex-col justify-between gap-2 min-h-[122px] transition-all relative border hover:border-purple-500/30 hover:shadow-md",
                        theme === 'dark' ? "bg-slate-950/40 border-slate-800" : "bg-white border-purple-100/80 shadow-sm"
                      )}>
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider leading-snug">
                          {lang === 'th' ? 'สัดส่วนประเมินการสอน' : 'Teaching Level Distribution'}
                        </span>
                        <div className="flex flex-col gap-1.5 text-[11px] font-bold leading-snug">
                          <div className="flex items-center justify-between">
                            <span className="text-lime-600 dark:text-lime-400">{lang === 'th' ? 'ดีมาก (Excellent)' : 'Excellent'}</span>
                            <span className={theme === 'dark' ? "text-slate-300" : "text-slate-700"}>{teacherStats.excellentCount}</span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-amber-500">{lang === 'th' ? 'ดี (Good)' : 'Good'}</span>
                            <span className={theme === 'dark' ? "text-slate-300" : "text-slate-700"}>{teacherStats.goodCount}</span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-orange-500">{lang === 'th' ? 'พอใช้ (Fair)' : 'Fair'}</span>
                            <span className={theme === 'dark' ? "text-slate-300" : "text-slate-700"}>{teacherStats.fairCount}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* SECTION 2: STUDENT FEEDBACK STATS */}
                  <div className="flex flex-col gap-4 border-t border-dashed border-slate-200 dark:border-slate-800 pt-6">
                    <div className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                      <h3 className={cn("text-xs sm:text-sm font-black uppercase tracking-wider leading-snug", theme === 'dark' ? "text-emerald-300" : "text-emerald-900")}>
                        {lang === 'th' ? '2. ส่วนสถิติสะท้อนคิดและผลตอบรับของนักเรียน (Student feedback stats)' : '2. Student Feedback & Learning Satisfaction (Reflective Analytics)'}
                      </h3>
                    </div>

                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
                      {/* Stat Card 1 - Total */}
                      <div className={cn(
                        "p-4 rounded-xl flex flex-col justify-between gap-2 min-h-[122px] transition-all relative border hover:border-emerald-500/30 hover:shadow-md",
                        theme === 'dark' ? "bg-slate-950/40 border-slate-800" : "bg-white border-purple-100/80 shadow-sm"
                      )}>
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider leading-snug">
                          {lang === 'th' ? 'จำนวนสะท้อนคิดสะสม' : 'Total Feedbacks'}
                        </span>
                        <div className="flex items-baseline gap-2">
                          <span className={cn("text-2xl sm:text-3xl font-black leading-none", theme === 'dark' ? "text-emerald-300" : "text-emerald-900")}>
                            {studentStats.total}
                          </span>
                          <span className="text-xs text-slate-400 font-bold leading-snug">{lang === 'th' ? 'รายการ' : 'records'}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-bold leading-snug break-words">
                          {lang === 'th' ? 'อัปเดตล่าสุด: ' : 'Latest: '}{studentStats.latestTime !== '-' ? studentStats.latestTime.split(' ')[0] : '-'}
                        </div>
                      </div>

                      {/* Stat Card 2 - Average Rating */}
                      <div className={cn(
                        "p-4 rounded-xl flex flex-col justify-between gap-2 min-h-[122px] transition-all relative border hover:border-emerald-500/30 hover:shadow-md",
                        theme === 'dark' ? "bg-slate-950/40 border-slate-800" : "bg-white border-purple-100/80 shadow-sm"
                      )}>
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider leading-snug">
                          {lang === 'th' ? 'คะแนนความเข้าใจและความสุขเฉลี่ย' : 'Learning Avg Score'}
                        </span>
                        <div className="flex items-baseline gap-2">
                          <span className={cn("text-2xl sm:text-3xl font-black leading-none text-amber-500")}>
                            {studentStats.averageScore > 0 ? studentStats.averageScore.toFixed(2) : '-'}
                          </span>
                          <span className="text-xs text-slate-400 font-bold leading-snug">/ 10.00</span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold leading-snug flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-amber-400 inline shrink-0" />
                          <span className="break-words">
                            {studentStats.averageScore >= 8.33 ? (lang === 'th' ? 'เข้าใจดีเยี่ยม' : 'Excellent understanding') : 
                             studentStats.averageScore >= 5.83 ? (lang === 'th' ? 'เรียนรู้ได้ดีตามเกณฑ์' : 'Good standard') : 
                             studentStats.averageScore > 0 ? (lang === 'th' ? 'พอใช้รับมือได้' : 'Developing') : '-'}
                          </span>
                        </div>
                      </div>

                      {/* Stat Card 3 - Top Foreign Teacher (Evaluated by Student) */}
                      <div className={cn(
                        "p-4 rounded-xl flex flex-col justify-between gap-2 min-h-[122px] transition-all relative border hover:border-emerald-500/30 hover:shadow-md",
                        theme === 'dark' ? "bg-slate-950/40 border-slate-800" : "bg-white border-purple-100/80 shadow-sm"
                      )}>
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider leading-snug">
                          {lang === 'th' ? 'วิชาที่มีกระแสสะท้อนคิดหลัก' : 'Most Active Subject'}
                        </span>
                        <div className="flex flex-col justify-center py-0.5">
                          <h4 className={cn("text-xs sm:text-[13px] font-black leading-snug break-words", theme === 'dark' ? "text-slate-200" : "text-emerald-950")}>
                            {studentStats.topTeacher}
                          </h4>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold leading-snug break-words">
                          {lang === 'th' ? 'นักเรียนเขียนแสดงความคิดเห็นสูงสุด' : 'Highest student review counts'}
                        </p>
                      </div>

                      {/* Stat Card 4 - Quality Level Distribution */}
                      <div className={cn(
                        "p-4 rounded-xl flex flex-col justify-between gap-2 min-h-[122px] transition-all relative border hover:border-emerald-500/30 hover:shadow-md",
                        theme === 'dark' ? "bg-slate-950/40 border-slate-800" : "bg-white border-purple-100/80 shadow-sm"
                      )}>
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider leading-snug">
                          {lang === 'th' ? 'สัดส่วนประเมินฝั่งผู้เรียน' : 'Learning Satisfaction Levels'}
                        </span>
                        <div className="flex flex-col gap-1.5 text-[11px] font-bold leading-snug">
                          <div className="flex items-center justify-between">
                            <span className="text-lime-500">{lang === 'th' ? 'เข้าใจมาก (Excellent)' : 'Excellent'}</span>
                            <span className={theme === 'dark' ? "text-slate-300" : "text-slate-700"}>{studentStats.excellentCount}</span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-yellow-500">{lang === 'th' ? 'พอเข้าใจ (Good)' : 'Good'}</span>
                            <span className={theme === 'dark' ? "text-slate-300" : "text-slate-700"}>{studentStats.goodCount}</span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-orange-400">{lang === 'th' ? 'ต้องปรับปรุง (Fair)' : 'Developing'}</span>
                            <span className={theme === 'dark' ? "text-slate-300" : "text-slate-700"}>{studentStats.fairCount}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </motion.div>

                {/* 2. ระบบค้นหาและตัวกรองข้อมูลขั้นสูง */}
                <motion.div 
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={cn(
                    "px-4 sm:px-10 py-4 sm:py-8 rounded-2xl sm:rounded-[3rem] shadow-sm flex flex-col gap-4 sm:gap-6 transition-colors",
                    theme === 'dark' ? "bg-slate-900 border border-slate-800" : "bg-white border border-purple-50 shadow-slate-200/50"
                  )}
                >
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 sm:gap-4 w-full">
                      <span className={cn("text-base sm:text-lg font-black transition-colors shrink-0 order-1", theme === 'dark' ? "text-slate-100" : "text-purple-900")}>
                        {t.spreadsheetView}
                      </span>

                      <div className="relative group w-full sm:flex-1 sm:max-w-xs md:max-w-sm order-3 sm:order-2">
                        <Search className={cn("absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none z-10 transition-colors", theme === 'dark' ? "text-slate-400 group-focus-within:text-lime-400" : "text-lime-500 group-focus-within:text-lime-600")} />
                        <input 
                          type="text" 
                          placeholder={t.searchPlaceholder}
                          value={filterQuery}
                          onChange={(e) => setFilterQuery(e.target.value)}
                          className={cn(
                            "pl-10 pr-4 py-2.5 rounded-full text-xs font-bold outline-none w-full transition-all shadow-sm",
                            theme === 'dark' 
                              ? "bg-slate-800 border border-slate-700 text-slate-100 placeholder:text-slate-500 focus:ring-4 focus:ring-lime-500/10 focus:border-lime-500/50" 
                              : "bg-white border border-slate-100 text-lime-950 placeholder:text-slate-400 focus:ring-4 focus:ring-lime-500/5 focus:border-lime-400"
                          )}
                        />
                      </div>

                      {/* Advanced filter toggler button (top-right on mobile, flush right on sm+) */}
                      <button 
                        onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
                        className={cn(
                          "order-2 sm:order-3 sm:ml-auto shrink-0 whitespace-nowrap flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-full text-[11px] sm:text-xs font-bold transition-all shadow-sm border cursor-pointer hover:opacity-90 active:scale-95",
                          showAdvancedFilters 
                            ? (theme === 'dark' ? "bg-purple-500/20 text-purple-400 border-purple-500/40" : "bg-purple-100 text-purple-700 border-purple-300")
                            : (theme === 'dark' ? "bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700" : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100")
                        )}
                      >
                        <Filter className="w-3.5 h-3.5 text-lime-500 shrink-0" />
                        <span>{lang === 'th' ? 'ตัวกรองขั้นสูง' : 'Advanced Filters'}</span>
                        {showAdvancedFilters ? <ChevronUp className="w-3.5 h-3.5 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    </div>

                    {/* Indicator tags */}
                    {(filterQuery || advTeacherFilter !== 'All' || advClassroomFilter !== 'All' || advQualityFilter !== 'All' || advStartDate || advEndDate) && (
                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold">
                        {filterQuery && (
                          <span className="px-2.5 py-1 rounded-lg bg-lime-500/10 text-lime-500 border border-lime-500/10">
                            {lang === 'th' ? `ค้นหาคำ: "${filterQuery}"` : `Keyword: "${filterQuery}"`}
                          </span>
                        )}
                        {advTeacherFilter !== 'All' && (
                          <span className="px-2.5 py-1 rounded-lg bg-purple-500/10 text-purple-500 border border-purple-500/10">
                            {lang === 'th' ? `ครู: ${advTeacherFilter}` : `Teacher: ${advTeacherFilter}`}
                          </span>
                        )}
                        {advClassroomFilter !== 'All' && (
                          <span className="px-2.5 py-1 rounded-lg bg-blue-500/10 text-blue-500 border border-blue-500/10">
                            {lang === 'th' ? `ชั้นเรียน: ${advClassroomFilter}` : `Class: ${advClassroomFilter}`}
                          </span>
                        )}
                        {advQualityFilter !== 'All' && (
                          <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-500 border border-amber-500/10">
                            {lang === 'th' ? `ระดับสัมฤทธิ์: ${advQualityFilter}` : `Rating: ${advQualityFilter}`}
                          </span>
                        )}
                        {(advStartDate || advEndDate) && (
                          <span className="px-2.5 py-1 rounded-lg bg-teal-500/10 text-teal-500 border border-teal-500/10">
                            {lang === 'th' ? `ช่วงวันที่` : `Date Range`}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Expandable Advanced Filters container */}
                  <AnimatePresence>
                    {showAdvancedFilters && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden border-t border-slate-100 dark:border-slate-800 pt-5 mt-1"
                      >
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                          {/* Teacher Dropdown */}
                          <div className="flex flex-col gap-1.5">
                            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                              {lang === 'th' ? 'เลือกครูต่างชาติ (Foreign Teacher)' : 'Select Foreign Teacher'}
                            </label>
                            <select
                              value={advTeacherFilter}
                              onChange={(e) => setAdvTeacherFilter(e.target.value)}
                              className={cn(
                                "p-2.5 rounded-xl text-xs font-bold outline-none border cursor-pointer w-full transition-all",
                                theme === 'dark' 
                                  ? "bg-slate-800 border-slate-700 text-slate-100 focus:border-purple-500" 
                                  : "bg-slate-50 border-slate-100 text-slate-700 focus:border-purple-400 focus:bg-white"
                              )}
                            >
                              <option value="All">{lang === 'th' ? 'ครูทั้งหมด (All Teachers)' : 'All Teachers'}</option>
                              {uniqueTeachers.map(name => (
                                <option key={name} value={name}>{getCleanTeacherName(name)}</option>
                              ))}
                            </select>
                          </div>

                          {/* Classroom Dropdown */}
                          <div className="flex flex-col gap-1.5">
                            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                              {lang === 'th' ? 'ระดับชั้น (Grade)' : 'Select Grade'}
                            </label>
                            <select
                              value={advClassroomFilter}
                              onChange={(e) => setAdvClassroomFilter(e.target.value)}
                              className={cn(
                                "p-2.5 rounded-xl text-xs font-bold outline-none border cursor-pointer w-full transition-all",
                                theme === 'dark' 
                                  ? "bg-slate-800 border-slate-700 text-slate-100 focus:border-purple-500" 
                                  : "bg-slate-50 border-slate-100 text-slate-700 focus:border-purple-400 focus:bg-white"
                              )}
                            >
                              <option value="All">{lang === 'th' ? 'ระดับชั้นทั้งหมด (All Grade)' : 'All Grade'}</option>
                              {uniqueClassrooms.map(room => (
                                <option key={room} value={room}>{room}</option>
                              ))}
                            </select>
                          </div>

                          {/* Evaluator Dropdown */}
                          <div className="flex flex-col gap-1.5">
                            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                              {viewMode === 'teacher' 
                                ? (lang === 'th' ? 'ครูผู้ร่วมประเมิน (Evaluator)' : 'Select Evaluator')
                                : (lang === 'th' ? 'ชั้นเรียน / ห้องเรียน (Classroom)' : 'Select Classroom')}
                            </label>
                            <select
                              value={advEvaluatorFilter}
                              onChange={(e) => setAdvEvaluatorFilter(e.target.value)}
                              className={cn(
                                "p-2.5 rounded-xl text-xs font-bold outline-none border cursor-pointer w-full transition-all",
                                theme === 'dark' 
                                  ? "bg-slate-800 border-slate-700 text-slate-100 focus:border-purple-500" 
                                  : "bg-slate-50 border-slate-100 text-slate-700 focus:border-purple-400 focus:bg-white"
                              )}
                            >
                              <option value="All">
                                {viewMode === 'teacher' 
                                  ? (lang === 'th' ? 'ผู้ประเมินทุกคน (All Evaluators)' : 'All Evaluators')
                                  : (lang === 'th' ? 'ห้องทั้งหมด (All Classroom)' : 'All Classroom')}
                              </option>
                              {uniqueEvaluatorsOrStudents.map(name => (
                                <option key={name} value={name}>{name}</option>
                              ))}
                            </select>
                          </div>

                          {/* Quality Level Selector */}
                          <div className="flex flex-col gap-1.5">
                            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                              {lang === 'th' ? 'คัดกรองระดับคุณภาพ (Quality Rating)' : 'Filter Quality Rating'}
                            </label>
                            <select
                              value={advQualityFilter}
                              onChange={(e) => setAdvQualityFilter(e.target.value)}
                              className={cn(
                                "p-2.5 rounded-xl text-xs font-bold outline-none border cursor-pointer w-full transition-all",
                                theme === 'dark' 
                                  ? "bg-slate-800 border-slate-700 text-slate-100 focus:border-purple-500" 
                                  : "bg-slate-50 border-slate-100 text-slate-700 focus:border-purple-400 focus:bg-white"
                              )}
                            >
                              <option value="All">{lang === 'th' ? 'ระดับคุณภาพทั้งหมด' : 'All Quality Ratings'}</option>
                              <option value="ดีมาก">{lang === 'th' ? 'ดีมาก (Excellent)' : 'Excellent'}</option>
                              <option value="ดี">{lang === 'th' ? 'ดี (Good)' : 'Good'}</option>
                              <option value="พอใช้">{lang === 'th' ? 'พอใช้ (Fair)' : 'Fair'}</option>
                            </select>
                          </div>

                          {/* Date Range Start */}
                          <div className="flex flex-col gap-1.5">
                            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                              {lang === 'th' ? 'เริ่มต้นวันที่ (Start Date)' : 'Start Date (YYYY-MM-DD)'}
                            </label>
                            <MiniDatePicker dark={theme === 'dark'} lang={lang}
                              value={advStartDate}
                              onChange={(v) => setAdvStartDate(v)}
                              className={cn(
                                "p-2.5 rounded-xl text-xs font-bold outline-none border cursor-pointer w-full transition-all",
                                theme === 'dark' 
                                  ? "bg-slate-800 border-slate-700 text-slate-100 focus:border-purple-500" 
                                  : "bg-slate-50 border-slate-100 text-slate-700 focus:border-purple-400 focus:bg-white"
                              )}
                            />
                          </div>

                          {/* Date Range End */}
                          <div className="flex flex-col gap-1.5">
                            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                              {lang === 'th' ? 'สิ้นสุดวันที่ (End Date)' : 'End Date (YYYY-MM-DD)'}
                            </label>
                            <MiniDatePicker dark={theme === 'dark'} lang={lang}
                              value={advEndDate}
                              onChange={(v) => setAdvEndDate(v)}
                              className={cn(
                                "p-2.5 rounded-xl text-xs font-bold outline-none border cursor-pointer w-full transition-all",
                                theme === 'dark' 
                                  ? "bg-slate-800 border-slate-700 text-slate-100 focus:border-purple-500" 
                                  : "bg-slate-50 border-slate-100 text-slate-700 focus:border-purple-400 focus:bg-white"
                              )}
                            />
                          </div>
                        </div>

                        {/* Reset Buttons */}
                        <div className="flex items-center justify-end gap-3 mt-6 pt-4 border-t border-dashed border-slate-100 dark:border-slate-800">
                          <button
                            onClick={() => {
                              setFilterQuery('');
                              setAdvTeacherFilter('All');
                              setAdvClassroomFilter('All');
                              setAdvEvaluatorFilter('All');
                              setAdvQualityFilter('All');
                              setAdvStartDate('');
                              setAdvEndDate('');
                            }}
                            className={cn(
                              "px-5 py-2 rounded-full text-xs font-bold transition-all cursor-pointer hover:opacity-95",
                              theme === 'dark' 
                                ? "bg-slate-800 text-slate-200 hover:bg-slate-700 hover:text-white" 
                                : "bg-purple-50 text-purple-700 hover:bg-purple-100"
                            )}
                          >
                            {lang === 'th' ? 'ล้างตัวกรองทั้งหมด' : 'Reset All Filters'}
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
                {/* Teacher Spreadsheet */}
                <motion.div 
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={cn(
                    "rounded-2xl sm:rounded-[3rem] overflow-hidden shadow-sm flex flex-col min-h-[400px] transition-colors",
                    theme === 'dark' ? "bg-slate-900 border border-slate-800" : "bg-white border border-purple-100 shadow-slate-200",
                    printingSectionId === 'teacher' ? 'printable-target' : ''
                  )}
                >
                  {/* Print Only Title Block */}
                  <div className="hidden print:flex flex-col items-center justify-center text-center pb-6 border-b border-slate-300 w-full mb-6">
                    <h2 className="text-xl font-bold text-slate-900">
                      {lang === 'th' ? 'รายงานข้อมูลสรุปผลการจัดการเรียนรู้ของครูผู้สอน' : 'Teacher Performance Evaluation Data Summary Report'}
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      {lang === 'th' ? `พิมพ์เมื่อ: ${new Date().toLocaleDateString('th-TH')} โรงเรียนระเบียบเกณฑ์` : `Printed on: ${new Date().toLocaleDateString()} WorkLoop System`}
                    </p>
                  </div>

                  <div className={cn(
                    "px-4 sm:px-10 py-3.5 sm:py-6 border-b flex flex-row items-center justify-between gap-2 sm:gap-4 transition-colors",
                    theme === 'dark' ? "bg-slate-950/40 border-slate-800" : "bg-purple-50/30 border-purple-50"
                  )}>
                    <div className="flex items-center gap-2.5 sm:gap-4 min-w-0 flex-1">
                      <div className="w-8 h-8 rounded-xl bg-purple-500 flex items-center justify-center text-white shrink-0">
                        <LayoutDashboard className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className={cn("text-[9px] sm:text-xs font-black uppercase tracking-widest truncate", theme === 'dark' ? "text-purple-400" : "text-purple-700")}>{t.teacherMode}</h3>
                        <p className="text-[9px] font-bold text-slate-400 truncate">Teacher Performance Data</p>
                      </div>
                    </div>
                    
                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 print:hidden">
                      {/* Download Excel */}
                      <button 
                        onClick={() => handleExportCustom(teacherData, 'excel', 'Teacher_Performance_Data')}
                        title={lang === 'th' ? "ดาวน์โหลดไฟล์ Excel (.xlsx)" : "Download Excel file (.xlsx)"}
                        className={cn(
                          "p-1.5 sm:p-2 rounded-xl transition-all flex items-center gap-1.5 text-xs font-bold cursor-pointer",
                          theme === 'dark' ? "bg-slate-800 text-purple-400 hover:text-white" : "bg-purple-50 text-purple-600 hover:bg-purple-100 shadow-sm"
                        )}
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        <span className="hidden md:inline">{lang === 'th' ? 'Excel' : 'Excel'}</span>
                      </button>

                      {/* Download CSV */}
                      <button 
                        onClick={() => handleExportCustom(teacherData, 'csv', 'Teacher_Performance_Data')}
                        title={lang === 'th' ? "ดาวน์โหลดไฟล์ CSV (.csv)" : "Download CSV file (.csv)"}
                        className={cn(
                          "p-1.5 sm:p-2 rounded-xl transition-all flex items-center gap-1.5 text-xs font-bold cursor-pointer",
                          theme === 'dark' ? "bg-slate-800 text-purple-400 hover:text-white" : "bg-purple-50 text-purple-600 hover:bg-purple-100 shadow-sm"
                        )}
                      >
                        <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        <span className="hidden md:inline">{lang === 'th' ? 'CSV' : 'CSV'}</span>
                      </button>

                      {/* Print button */}
                      <button 
                        onClick={() => triggerPrintSpreadsheet('teacher')}
                        title={lang === 'th' ? "สั่งพิมพ์ตารางนี้" : "Print this table"}
                        className={cn(
                          "p-1.5 sm:p-2 rounded-xl transition-all flex items-center gap-1.5 text-xs font-bold cursor-pointer",
                          theme === 'dark' ? "bg-slate-800 text-purple-400 hover:text-white" : "bg-purple-50 text-purple-700 hover:bg-purple-100 shadow-sm"
                        )}
                      >
                        <Printer className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        <span className="hidden md:inline">{lang === 'th' ? 'พิมพ์' : 'Print'}</span>
                      </button>

                      {/* External spreadsheet link */}
                      <button 
                        onClick={() => window.open(`https://docs.google.com/spreadsheets/d/${teacherId}`, '_blank')}
                        title={lang === 'th' ? "เปิดดูบน Google Sheets รายละเอียดทั้งหมด" : "Open raw Google Sheets"}
                        className={cn(
                          "p-1.5 sm:p-2 rounded-xl transition-all flex items-center gap-1.5 text-xs font-bold cursor-pointer",
                          theme === 'dark' ? "bg-slate-800 text-slate-400 hover:text-white" : "bg-white text-slate-500 hover:text-purple-600 shadow-sm border border-slate-100"
                        )}
                      >
                        <ExternalLink className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        <span className="hidden md:inline">{lang === 'th' ? 'ดูชีตจริง' : 'Sheets'}</span>
                      </button>
                    </div>
                  </div>
                  
                  <div className="flex-1 overflow-auto custom-scrollbar max-h-[600px]">
                    <SpreadsheetTable 
                      data={filteredTeacherData || teacherData} 
                      filterQuery="" 
                      theme={theme} 
                      accentColor="purple"
                      lang={lang}
                      accessToken={accessToken}
                    />
                  </div>
                </motion.div>

                {/* Student Spreadsheet */}
                <motion.div 
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.1 }}
                  className={cn(
                    "rounded-[3rem] overflow-hidden shadow-sm flex flex-col min-h-[400px] transition-colors",
                    theme === 'dark' ? "bg-slate-900 border border-slate-800" : "bg-white border border-emerald-100 shadow-slate-200",
                    printingSectionId === 'student' ? 'printable-target' : ''
                  )}
                >
                  {/* Print Only Title Block */}
                  <div className="hidden print:flex flex-col items-center justify-center text-center pb-6 border-b border-slate-300 w-full mb-6">
                    <h2 className="text-xl font-bold text-slate-900">
                      {lang === 'th' ? 'รายงานบันทึกประเมินผลการเรียนรู้และชิ้นงานของนักเรียน' : 'Student Assignment Status Data Summary Report'}
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      {lang === 'th' ? `พิมพ์เมื่อ: ${new Date().toLocaleDateString('th-TH')} โรงเรียนระเบียบเกณฑ์` : `Printed on: ${new Date().toLocaleDateString()} WorkLoop System`}
                    </p>
                  </div>

                  <div className={cn(
                    "px-4 sm:px-10 py-3.5 sm:py-6 border-b flex flex-row items-center justify-between gap-2 sm:gap-4 transition-colors",
                    theme === 'dark' ? "bg-slate-950/40 border-slate-800" : "bg-emerald-50/30 border-emerald-50"
                  )}>
                    <div className="flex items-center gap-2.5 sm:gap-4 min-w-0 flex-1">
                      <div className="w-8 h-8 rounded-xl bg-emerald-500 flex items-center justify-center text-white shrink-0">
                        <UserCheck className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className={cn("text-[9px] sm:text-xs font-black uppercase tracking-widest truncate", theme === 'dark' ? "text-emerald-400" : "text-emerald-700")}>{t.studentMode}</h3>
                        <p className="text-[9px] font-bold text-slate-400 truncate">Student Assignment Data</p>
                      </div>
                    </div>
                    
                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 print:hidden">
                      {/* Download Excel */}
                      <button 
                        onClick={() => handleExportCustom(studentData, 'excel', 'Student_Assignment_Data')}
                        title={lang === 'th' ? "ดาวน์โหลดไฟล์ Excel (.xlsx)" : "Download Excel file (.xlsx)"}
                        className={cn(
                          "p-1.5 sm:p-2 rounded-xl transition-all flex items-center gap-1.5 text-xs font-bold cursor-pointer",
                          theme === 'dark' ? "bg-slate-800 text-emerald-400 hover:text-white" : "bg-emerald-50 text-emerald-600 hover:bg-emerald-100 shadow-sm"
                        )}
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        <span className="hidden md:inline">{lang === 'th' ? 'Excel' : 'Excel'}</span>
                      </button>

                      {/* Download CSV */}
                      <button 
                        onClick={() => handleExportCustom(studentData, 'csv', 'Student_Assignment_Data')}
                        title={lang === 'th' ? "ดาวน์โหลดไฟล์ CSV (.csv)" : "Download CSV file (.csv)"}
                        className={cn(
                          "p-1.5 sm:p-2 rounded-xl transition-all flex items-center gap-1.5 text-xs font-bold cursor-pointer",
                          theme === 'dark' ? "bg-slate-800 text-emerald-400 hover:text-white" : "bg-emerald-50 text-emerald-600 hover:bg-emerald-100 shadow-sm"
                        )}
                      >
                        <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        <span className="hidden md:inline">{lang === 'th' ? 'CSV' : 'CSV'}</span>
                      </button>

                      {/* Print button */}
                      <button 
                        onClick={() => triggerPrintSpreadsheet('student')}
                        title={lang === 'th' ? "สั่งพิมพ์ตารางนี้" : "Print this table"}
                        className={cn(
                          "p-1.5 sm:p-2 rounded-xl transition-all flex items-center gap-1.5 text-xs font-bold cursor-pointer",
                          theme === 'dark' ? "bg-slate-800 text-emerald-400 hover:text-white" : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 shadow-sm"
                        )}
                      >
                        <Printer className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        <span className="hidden md:inline">{lang === 'th' ? 'พิมพ์' : 'Print'}</span>
                      </button>

                      {/* External spreadsheet link */}
                      <button 
                        onClick={() => window.open(`https://docs.google.com/spreadsheets/d/${studentId}/edit?resourcekey=&gid=${studentGid || ''}#gid=${studentGid || ''}`, '_blank')}
                        title={lang === 'th' ? "เปิดดูบน Google Sheets รายละเอียดทั้งหมด" : "Open raw Google Sheets"}
                        className={cn(
                          "p-1.5 sm:p-2 rounded-xl transition-all flex items-center gap-1.5 text-xs font-bold cursor-pointer",
                          theme === 'dark' ? "bg-slate-800 text-slate-400 hover:text-white" : "bg-white text-slate-500 hover:text-emerald-600 shadow-sm border border-slate-100"
                        )}
                      >
                        <ExternalLink className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        <span className="hidden md:inline">{lang === 'th' ? 'ดูชีตจริง' : 'Sheets'}</span>
                      </button>
                    </div>
                  </div>
                  
                  <div className="flex-1 overflow-auto custom-scrollbar max-h-[600px]">
                    <SpreadsheetTable 
                      data={filteredStudentData || studentData} 
                      filterQuery="" 
                      theme={theme} 
                      accentColor="emerald"
                      lang={lang}
                      accessToken={accessToken}
                    />
                  </div>
                </motion.div>

              </motion.div>
            ) : activeTab === 'fun' ? (
              /* Entertainment Tab: bubble pop mini game */
              <motion.div
                key="fun"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="w-full"
              >
                <BubbleGame theme={theme} lang={lang} />
              </motion.div>
            ) : activeTab === 'scrollbar' ? (
              /* Candy Scrollbar Playground Tab */
              <motion.div 
                key="scrollbar"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="w-full"
              >
                <CandyScrollbarPlayground theme={theme} lang={lang} />
              </motion.div>
            ) : activeTab === 'schedule' ? (
              /* Class Schedule Viewer Tab */
              <motion.div 
                key="schedule"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="flex flex-col gap-12 pb-10"
              >
                <div id="schedule-section"></div>
                <ScheduleViewer 
                  scheduleData={scheduleData}
                  loading={scheduleLoading || loading}
                  onRefresh={handleRefreshClick}
                  lang={lang}
                  theme={theme}
                  semesterId={selectedSemester.id}
                  accessToken={accessToken}
                  user={user}
                />
              </motion.div>
            ) : activeTab === 'report' ? (
              /* Individual report requests (PDF) */
              <motion.div 
                key="report"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              >
                <ReportPanel
                  teacherData={teacherData}
                  studentData={studentData}
                  scheduleData={scheduleData}
                  lang={lang}
                  theme={theme}
                  semesterLabel={semesterLabel(selectedSemester, lang)}
                  normalizeDate={normalizeDateStr}
                  semesters={semesters}
                  accessToken={accessToken}
                  currentSemesterId={selectedSemesterId}
                  user={user}
                />
              </motion.div>
            ) : activeTab === 'care' ? (
              /* Teacher Care Hub: Early Warning Alerts + Academic Submissions + Visa/Permit/Contract */
              <motion.div
                key="care"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              >
                <TeacherCareHub
                  teacherData={teacherData}
                  studentData={studentData}
                  scheduleData={scheduleData}
                  normalizeDate={normalizeDateStr}
                  semesterId={selectedSemester.id}
                  semesterLabelText={semesterLabel(selectedSemester, lang)}
                  lang={lang}
                  theme={theme}
                  user={user}
                  accessToken={accessToken}
                  onOpenReportCenter={() => setActiveTab('report')}
                  initialSubTab={urlDeepLink.view === 'worklog' ? 'worklog' : undefined}
                  initialTeacherKey={urlDeepLink.teacher || undefined}
                  initialMonthKey={urlDeepLink.month || undefined}
                />
              </motion.div>
            ) : activeTab === 'today' ? (
              <motion.div key="today" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }} className="flex flex-col gap-6 pb-10">
                <TodayPanel info={missingEvalInfo} dateStr={selectedDailyDate} events={schoolEvents} theme={theme} lang={lang} onEval={() => openEvaluationForm()} onAttend={() => window.open('https://jvservice.jv.ac.th/login', '_blank')} onOpenCalendar={() => setActiveTab('calendar')} showCalendar={true} user={user} scheduleData={scheduleData} />
              </motion.div>
            ) : activeTab === 'calendar' ? (
              <motion.div key="calendar" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }} className="flex flex-col gap-6 pb-10">
                <SchoolCalendarPanel events={schoolEvents} error={schoolEventsError} theme={theme} lang={lang} admin={true} user={user} accessToken={accessToken} />
              </motion.div>
            ) : activeTab === 'toolbox' && isAdminEmail(user?.email) ? (
              <motion.div key="toolbox" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }} className="flex flex-col gap-6 pb-10">
                <AdminToolbox
                  teacherData={teacherData}
                  scheduleData={scheduleData}
                  normalizeDate={normalizeDateStr}
                  semesterLabelText={semesterLabel(selectedSemester, lang)}
                  semesterId={selectedSemester.id}
                  teacherSheetId={selectedSemester.teacherSheetId}
                  accessToken={accessToken}
                  onSyncedToSheet={handleRefreshClick}
                  theme={theme}
                  lang={lang}
                  user={user}
                />
              </motion.div>
            ) : activeTab === 'honor' ? (
              /* Teacher Honor System Tab */
              <motion.div 
                key="honor"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="flex flex-col gap-12 pb-10"
              >
                <div id="honor-section"></div>
                <div className="flex flex-col gap-8 text-left">
                  <div className={cn("rounded-2xl sm:rounded-[2rem] border p-4 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4", theme === 'dark' ? "bg-slate-900 border-slate-800" : "bg-white border-fuchsia-100/80 shadow-sm")}>
                    <div className="flex items-start gap-3 sm:gap-4">
                      <span className={cn("w-10 h-10 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center shrink-0", theme === 'dark' ? "bg-fuchsia-500/15 text-fuchsia-300" : "bg-fuchsia-50 text-fuchsia-600")}><Award className="w-5 h-5" /></span>
                      <div>
                        <h2 className={cn("text-lg sm:text-2xl font-black tracking-tight transition-colors", theme === 'dark' ? "text-slate-100" : "text-purple-900")}>
                          <span className="sm:hidden">{lang === 'th' ? 'ทำเนียบเกียรติยศครู' : 'Evaluator Hall of Fame'}</span><span className="hidden sm:inline">{lang === 'th' ? 'ทำเนียบเกียรติยศครูผู้ร่วมประเมิน' : 'Academic Evaluator Hall of Fame'}</span>
                        </h2>
                        <p className={cn("text-[10px] sm:text-xs font-semibold mt-1", theme === 'dark' ? "text-slate-400" : "text-slate-500")}>
                          <span className="sm:hidden">{lang === 'th' ? 'ระดับยศวัดจากจำนวนการประเมิน' : 'Ranks by evaluations done'}</span><span className="hidden sm:inline">{lang === 'th' ? 'ระดับยศเกียรติยศวัดจากความถี่ในการกรอกแบบประเมินและนิเทศการสอนครูต่างชาติ' : 'Gameplay Honor Ranks earned based on professional teaching evaluation form completions'}</span>
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-stretch">
                    {/* Left Column: Rank Framework explanation */}
                    <div className={cn(
                      "p-6 sm:p-8 rounded-[2rem] sm:rounded-[2.5rem] border flex flex-col gap-6",
                      theme === 'dark' ? "bg-slate-900 border-slate-800" : "bg-white border-purple-50 shadow-xs"
                    )}>
                      <div>
                        <h3 className={cn("text-xs sm:text-sm font-black uppercase tracking-wider mb-2", theme === 'dark' ? "text-white" : "text-purple-950")}>
                          {lang === 'th' ? 'ระบบระดับชั้นเกียรติยศครู' : 'Gameplay Rank Framework'}
                        </h3>
                        <p className={cn("text-[10px] sm:text-xs font-bold transition-colors leading-relaxed", theme === 'dark' ? "text-slate-400" : "text-slate-500")}>
                          <span className="sm:hidden">{lang === 'th' ? 'ประเมินสม่ำเสมอ ระดับยิ่งสูงขึ้น' : 'More reviews, higher rank'}</span><span className="hidden sm:inline">{lang === 'th' ? 'ครูผู้มีส่วนร่วมในการประเมินและสะท้อนผลการสอนอย่างสม่ำเสมอ' : 'Every supportive review completed elevates the observer across strict gameplay league ranking tiers:'}</span>
                        </p>
                      </div>

                      <div className="space-y-3.5">
                        {/* Legendary Rank */}
                        <div className={cn("p-4 rounded-xl border flex items-center gap-3.5 transition-all text-left", theme === 'dark' ? "bg-purple-950/20 border-purple-500/25 text-purple-200 hover:bg-purple-950/30" : "bg-purple-50/70 border-purple-200/80 text-purple-700 hover:bg-purple-100/30 shadow-3xs")}>
                          <div className={cn("w-10 h-10 sm:w-11 sm:h-11 rounded-lg flex items-center justify-center shrink-0 shadow-3xs", theme === 'dark' ? "bg-purple-950/60 border border-purple-800/20 text-purple-300" : "bg-purple-100/60 text-purple-600 border border-purple-200/60")}>
                            <Gem className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-[11px] font-black uppercase tracking-wide">
                              Legendary
                            </p>
                            <p className={cn("text-[9.5px]/none mt-1.5 truncate font-bold text-slate-400 dark:text-slate-500")}>
                              <span className="sm:hidden">{lang === 'th' ? 'ตำนานแห่งการประเมิน' : 'Master of loops'}</span><span className="hidden sm:inline">{lang === 'th' ? 'ผู้เป็นตำนานแห่งการประเมินวิชาชีพ' : 'Celestial master of pedagogical loops'}</span>
                            </p>
                          </div>
                        </div>

                        {/* Champion Rank */}
                        <div className={cn("p-4 rounded-xl border flex items-center gap-3.5 transition-all text-left", theme === 'dark' ? "bg-amber-950/20 border-amber-500/25 text-amber-200 hover:bg-amber-950/30" : "bg-amber-50/70 border-amber-200/80 text-amber-700 hover:bg-amber-100/30 shadow-3xs")}>
                          <div className={cn("w-10 h-10 sm:w-11 sm:h-11 rounded-lg flex items-center justify-center shrink-0 shadow-3xs", theme === 'dark' ? "bg-amber-950/60 border border-amber-800/20 text-amber-300" : "bg-amber-100/60 text-amber-600 border border-amber-200/60")}>
                            <Trophy className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-[11px] font-black uppercase tracking-wide">
                              Champion
                            </p>
                            <p className={cn("text-[9.5px]/none mt-1.5 truncate font-bold text-slate-400 dark:text-slate-500")}>
                              <span className="sm:hidden">{lang === 'th' ? 'ผู้ขับเคลื่อนการสะท้อนผล' : 'Growth advocate'}</span><span className="hidden sm:inline">{lang === 'th' ? 'ผู้ขับเคลื่อนหลักในการสะท้อนผลลัพธ์' : 'Vanguard advocate for teacher growth'}</span>
                            </p>
                          </div>
                        </div>

                        {/* Knight Rank */}
                        <div className={cn("p-4 rounded-xl border flex items-center gap-3.5 transition-all text-left", theme === 'dark' ? "bg-sky-950/20 border-sky-500/25 text-sky-200 hover:bg-sky-950/30" : "bg-sky-50/70 border-sky-200/80 text-sky-700 hover:bg-sky-100/30 shadow-3xs")}>
                          <div className={cn("w-10 h-10 sm:w-11 sm:h-11 rounded-lg flex items-center justify-center shrink-0 shadow-3xs", theme === 'dark' ? "bg-sky-950/60 border border-sky-800/20 text-sky-300" : "bg-sky-100/60 text-sky-600 border border-sky-200/60")}>
                            <Shield className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-[11px] font-black uppercase tracking-wide">
                              Knight
                            </p>
                            <p className={cn("text-[9.5px]/none mt-1.5 truncate font-bold text-slate-400 dark:text-slate-500")}>
                              <span className="sm:hidden">{lang === 'th' ? 'อัศวินผู้รักงานนิเทศ' : 'Standards guardian'}</span><span className="hidden sm:inline">{lang === 'th' ? 'อัศวินวิชาการ มีใจรักงานนิเทศก์' : 'Honourable evaluator protecting standards'}</span>
                            </p>
                          </div>
                        </div>

                        {/* Novice Rank */}
                        <div className={cn("p-4 rounded-xl border flex items-center gap-3.5 transition-all text-left", theme === 'dark' ? "bg-emerald-950/20 border-emerald-500/25 text-emerald-200 hover:bg-emerald-950/30" : "bg-emerald-50/70 border-emerald-200/80 text-emerald-700 hover:bg-emerald-100/30 shadow-3xs")}>
                          <div className={cn("w-10 h-10 sm:w-11 sm:h-11 rounded-lg flex items-center justify-center shrink-0 shadow-3xs", theme === 'dark' ? "bg-emerald-950/60 border border-emerald-800/20 text-emerald-300" : "bg-emerald-100/60 text-emerald-600 border border-emerald-200/60")}>
                            <Award className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-[11px] font-black uppercase tracking-wide">
                              Novice
                            </p>
                            <p className={cn("text-[9.5px]/none mt-1.5 truncate font-bold text-slate-400 dark:text-slate-500")}>
                              <span className="sm:hidden">{lang === 'th' ? 'ผู้เริ่มเรียนรู้การสะท้อนคิด' : 'Co-eval starter'}</span><span className="hidden sm:inline">{lang === 'th' ? 'ผู้สังเกตและเริ่มเรียนรู้สิ่งสะท้อนคิด' : 'Sentinel initiating co-evaluations'}</span>
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Right Columns: Leaderboard table list */}
                    <div className={cn(
                      "lg:col-span-2 p-4 sm:p-8 rounded-[2rem] sm:rounded-[2.5rem] border flex flex-col gap-4 sm:gap-6",
                      theme === 'dark' ? "bg-slate-900 border-slate-800" : "bg-white border-purple-50 shadow-xs"
                    )}>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <h3 className={cn("text-[10px] sm:text-sm font-black uppercase tracking-wider", theme === 'dark' ? "text-white" : "text-purple-950")}>
                          {lang === 'th' ? 'อันดับสุดยอดครูนิเทศก์การจัดกิจกรรมการเรียนรู้' : 'Honourable Leaderboard & Rankings'}
                        </h3>
                        <span className="text-[7.5px] sm:text-[8.5px] font-black px-2 py-0.5 sm:px-2.5 sm:py-1 bg-fuchsia-500/10 text-fuchsia-500 rounded-full border border-fuchsia-500/20 uppercase tracking-widest self-start">
                          {lang === 'th' ? 'อัปเดตแบบเรียลไทม์' : 'Live spreadsheet synced'}
                        </span>
                      </div>

                      {honorLeaderboard.length > 0 ? (
                        <div className="overflow-x-auto rounded-[1.5rem] border border-slate-100 dark:border-slate-800/80">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className={theme === 'dark' ? "bg-slate-950 border-b border-slate-800 text-slate-400" : "bg-purple-50/50 border-b border-purple-100 text-purple-950"}>
                                <th className="p-2 sm:p-4 text-[8px] sm:text-[10px] font-black uppercase tracking-wider text-center w-12 sm:w-16">{lang === 'th' ? 'อันดับ' : 'Rank'}</th>
                                <th className="p-2 sm:p-4 text-[8px] sm:text-[10px] font-black uppercase tracking-wider">{lang === 'th' ? 'ครู' : 'Teachers'}</th>
                                <th className="p-2 sm:p-4 text-[8px] sm:text-[10px] font-black uppercase tracking-wider text-center">{lang === 'th' ? 'จำนวนครั้ง' : 'Submissions'}</th>
                                <th className="p-2 sm:p-4 text-[8px] sm:text-[10px] font-black uppercase tracking-wider text-right">{lang === 'th' ? 'เกียรติยศ' : 'Gameplay Rank'}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {honorLeaderboard.map((item, idx) => {
                                let badgeColors = '';
                                let tierLabel = '';
                                let TierIcon = Award;
                                if (item.rank === 'Legendary') {
                                  badgeColors = theme === 'dark' 
                                    ? 'bg-purple-950/55 text-purple-200 border border-purple-800/60 shadow-xs' 
                                    : 'bg-purple-50 text-purple-700 border border-purple-200';
                                  tierLabel = 'Legendary';
                                  TierIcon = Gem;
                                } else if (item.rank === 'Champion') {
                                  badgeColors = theme === 'dark' 
                                    ? 'bg-amber-950/55 text-amber-200 border border-amber-800/60' 
                                    : 'bg-amber-50 text-amber-700 border border-amber-200';
                                  tierLabel = 'Champion';
                                  TierIcon = Trophy;
                                } else if (item.rank === 'Knight') {
                                  badgeColors = theme === 'dark' 
                                    ? 'bg-sky-950/55 text-sky-200 border border-sky-800/60' 
                                    : 'bg-sky-50 text-sky-700 border border-sky-200';
                                  tierLabel = 'Knight';
                                  TierIcon = Shield;
                                } else {
                                  badgeColors = theme === 'dark' 
                                    ? 'bg-emerald-950/55 text-emerald-300 border border-emerald-800/60' 
                                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200';
                                  tierLabel = 'Novice';
                                  TierIcon = Award;
                                }

                                return (
                                  <motion.tr 
                                    key={`${item.name}-${idx}`}
                                    initial={{ opacity: 0, x: -10 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    transition={{ delay: Math.min(idx * 0.05, 0.5) }}
                                    className={cn(
                                      "border-b transition-colors text-[10px] sm:text-xs font-bold",
                                      theme === 'dark' ? "border-slate-800 hover:bg-slate-800/20 text-slate-300" : "border-slate-100 hover:bg-slate-100/30 text-slate-700",
                                      idx === 0 && (theme === 'dark' ? "bg-fuchsia-500/5 text-fuchsia-200" : "bg-fuchsia-50/20 text-fuchsia-950")
                                    )}
                                  >
                                    <td className="p-2 sm:p-4 text-center font-black">
                                      {idx + 1 === 1 ? (
                                        <span className="inline-flex items-center justify-center gap-1">
                                          <Crown className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0" />
                                          <span>1</span>
                                        </span>
                                      ) : idx + 1 === 2 ? (
                                        <span className="inline-flex items-center justify-center gap-1">
                                          <Star className="w-3.5 h-3.5 text-amber-400 dark:text-amber-300 shrink-0" />
                                          <span>2</span>
                                        </span>
                                      ) : idx + 1 === 3 ? (
                                        <span className="inline-flex items-center justify-center gap-1">
                                          <Star className="w-3.5 h-3.5 text-amber-400/80 dark:text-amber-300/80 shrink-0" />
                                          <span>3</span>
                                        </span>
                                      ) : (
                                        idx + 1
                                      )}
                                    </td>
                                    <td className="p-2 sm:p-4 font-black max-w-[70px] sm:max-w-none truncate whitespace-nowrap" title={item.name}>
                                      {item.name}
                                    </td>
                                    <td className="p-2 sm:p-4 text-center font-black text-blue-500 dark:text-blue-400">
                                      {item.count} <span className="text-[7.5px] sm:text-xs text-slate-400 dark:text-slate-500 font-normal">{lang === 'th' ? 'ครั้ง' : 'subs'}</span>
                                    </td>
                                    <td className="p-2 sm:p-4 text-right">
                                      <span className={cn("w-[92px] sm:w-[112px] h-[22px] sm:h-[26px] px-2 rounded-full text-[7.5px] sm:text-[9px] font-black inline-flex items-center justify-center gap-1 sm:gap-1.5 uppercase tracking-wider whitespace-nowrap align-middle", badgeColors)}>
                                        <TierIcon className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
                                        <span>{tierLabel}</span>
                                      </span>
                                    </td>
                                  </motion.tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className={cn("border border-dashed rounded-[2rem] p-12 text-center transition-colors", theme === 'dark' ? "bg-slate-950/20 border-slate-800" : "bg-slate-50/30 border-purple-100")}>
                          <Award className={cn("w-10 h-10 mx-auto mb-3 text-slate-400 animate-pulse")} />
                          <p className="text-[11px] font-black tracking-wider uppercase text-slate-400">
                            {lang === 'th' ? 'ไม่มีสถิติผู้บันทึกการส่งฟอร์ม' : 'No evaluation submissions found to rank yet'}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
            ) : activeTab === 'news' ? (
              /* News Board View */
              <motion.div 
                key="news"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="flex flex-col gap-12 pb-10"
              >
                <div id="news-board-section"></div>
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
                  <div className="xl:col-span-12 flex flex-col gap-6">
                    <div className={cn("rounded-2xl sm:rounded-[2rem] border p-4 sm:p-6 flex items-center justify-between gap-4", theme === 'dark' ? "bg-slate-900 border-slate-800" : "bg-white border-orange-100/80 shadow-sm")}>
                      <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                        <span className={cn("w-10 h-10 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center shrink-0", theme === 'dark' ? "bg-orange-500/15 text-orange-300" : "bg-orange-50 text-orange-600")}><Megaphone className="w-5 h-5" /></span>
                        <div className="min-w-0">
                          <h2 className={cn("text-xl sm:text-2xl font-black tracking-tight transition-colors truncate", theme === 'dark' ? "text-slate-100" : "text-purple-900")}>
                            {t.newsBoard}
                          </h2>
                          <p className={cn("text-[11px] sm:text-xs font-semibold mt-0.5 truncate", theme === 'dark' ? "text-slate-400" : "text-slate-500")}>
                            {lang === 'th' ? `ประกาศและข่าวสารสำคัญของกลุ่มสาระ (${news.length} ประกาศ)` : `Department announcements & updates (${news.length} posts)`}
                          </p>
                        </div>
                      </div>
                    </div>
                    
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                      <div className={cn("space-y-6 max-h-[600px] overflow-y-auto custom-scrollbar", news.length > 0 && "pr-4")}>
                        {news.map((post, idx) => (
                          <motion.div 
                            key={post.id || `news-${idx}`}
                            layout
                            className={cn(
                              "p-5 sm:p-6 rounded-2xl sm:rounded-[2.5rem] border shadow-sm transition-all hover:shadow-lg relative",
                              theme === 'dark' 
                                ? (post.important ? "bg-slate-900 border-orange-900/50 shadow-orange-500/5" : "bg-slate-900 border-slate-800")
                                : (post.important ? "bg-white border-orange-200 border-2" : "bg-white border-slate-50")
                            )}
                          >
                            {post.important && (
                              <div className="absolute top-4 right-6 bg-orange-500 text-white text-[9px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full shadow-md">
                                {t.important}
                              </div>
                            )}
                            <h3 className={cn("text-lg font-black leading-tight mb-2 pr-12 transition-colors", theme === 'dark' ? "text-slate-200" : "text-purple-900")}>{post.title}</h3>
                            <p className={cn("text-xs font-bold leading-relaxed mb-6 whitespace-pre-wrap transition-colors", theme === 'dark' ? "text-slate-500" : "text-slate-600")}>{post.content}</p>
                            
                            {/* Reactions Area */}
                            <div className="flex flex-wrap gap-1.5 items-center my-4 pr-12">
                              {['👍', '❤️', '😄', '🎉', '😮', '😢'].map(emoji => {
                                const emojiReactions = reactions.filter(
                                  r => r.targetId === post.id && r.targetType === 'news' && r.emoji === emoji
                                );
                                const hasReacted = emojiReactions.some(r => r.userId === user?.uid);
                                if (emojiReactions.length === 0) return null;
                                return (
                                  <button
                                    key={emoji}
                                    onClick={() => toggleReaction(post.id, 'news', emoji)}
                                    className={cn(
                                      "flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border transition-all active:scale-95",
                                      hasReacted
                                        ? "bg-purple-100/85 hover:bg-purple-200 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800"
                                        : "bg-slate-50 hover:bg-slate-100 text-slate-500 border-slate-100 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-800"
                                    )}
                                  >
                                    <span>{emoji}</span>
                                    <span className="text-[10px]">{emojiReactions.length}</span>
                                  </button>
                                );
                              })}
                              
                              {/* Add Reaction Button */}
                              <div className="relative group/emojipanel">
                                <button className={cn(
                                  "w-7 h-7 flex items-center justify-center rounded-full text-[10px] font-bold border border-dashed transition-all active:scale-95",
                                  theme === 'dark'
                                    ? "border-slate-800 text-slate-500 hover:text-slate-300 hover:bg-slate-800"
                                    : "border-slate-200 text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                                )}>
                                  +😊
                                </button>
                                
                                {/* Hover Panel */}
                                <div className={cn(
                                  "absolute bottom-full left-0 mb-1 hidden group-hover/emojipanel:flex items-center gap-1.5 p-1.5 rounded-full border shadow-xl z-20 transition-all",
                                  theme === 'dark' ? "bg-slate-900 border-slate-800 shadow-black" : "bg-white border-slate-100 shadow-slate-200"
                                )}>
                                  {['👍', '❤️', '😄', '🎉', '😮', '😢'].map(emoji => {
                                    const emojiReactions = reactions.filter(
                                      r => r.targetId === post.id && r.targetType === 'news' && r.emoji === emoji
                                    );
                                    const hasReacted = emojiReactions.some(r => r.userId === user?.uid);
                                    return (
                                      <button
                                        key={emoji}
                                        onClick={() => toggleReaction(post.id, 'news', emoji)}
                                        className={cn(
                                          "w-7 h-7 flex items-center justify-center rounded-full text-xs transition-transform hover:scale-125 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95",
                                          hasReacted ? "bg-purple-100/50 dark:bg-purple-950/30" : ""
                                        )}
                                      >
                                        {emoji}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>

                            <div className={cn("flex items-center justify-between border-t pt-4 transition-colors", theme === 'dark' ? "border-slate-800 shadow-black/20" : "border-slate-50 pt-4")}>
                               <div className="flex items-center gap-2">
                                  <div className={cn("w-6 h-6 rounded-lg flex items-center justify-center text-[8px] font-black transition-colors", theme === 'dark' ? "bg-slate-800 text-purple-400" : "bg-purple-100 text-purple-600")}>
                                     {post.authorName[0]}
                                  </div>
                                  <p className={cn("text-[9px] font-black transition-colors", theme === 'dark' ? "text-slate-400" : "text-purple-900")}>{post.authorName}</p>
                               </div>
                               <p className={cn("text-[8px] font-bold uppercase tracking-widest transition-colors", theme === 'dark' ? "text-slate-700" : "text-slate-300")}>
                                 {post.createdAt instanceof Timestamp ? post.createdAt.toDate().toLocaleDateString() : 'Just now'}
                               </p>
                            </div>
                            {(isAdminEmail(user?.email) || (!!post.authorId && post.authorId === user?.uid)) && (
                              <div className="mt-3 pt-3 border-t border-dashed border-slate-200/40">
                                {editNewsId === post.id ? (
                                  <div className="flex flex-col gap-2">
                                    <input
                                      type="text"
                                      maxLength={200}
                                      value={editNewsDraft.title}
                                      onChange={(e) => setEditNewsDraft({ ...editNewsDraft, title: e.target.value })}
                                      className={cn("w-full px-3 py-2 rounded-xl border text-xs font-bold", theme === 'dark' ? "bg-slate-800 border-slate-700 text-slate-100" : "bg-white border-purple-200 text-purple-950")}
                                    />
                                    <textarea
                                      maxLength={5000}
                                      value={editNewsDraft.content}
                                      onChange={(e) => setEditNewsDraft({ ...editNewsDraft, content: e.target.value })}
                                      className={cn("w-full px-3 py-2 rounded-xl border text-xs font-bold min-h-[90px]", theme === 'dark' ? "bg-slate-800 border-slate-700 text-slate-100" : "bg-white border-purple-200 text-purple-950")}
                                    />
                                    <div className="flex items-center gap-3">
                                      <button type="button" disabled={newsBusy} onClick={() => handleSaveNewsEdit(post.id)} className="text-xs font-black text-purple-600">{lang === 'th' ? 'บันทึก' : 'Save'}</button>
                                      <button type="button" onClick={() => setEditNewsId(null)} className="text-xs font-bold text-slate-400">{lang === 'th' ? 'ยกเลิก' : 'Cancel'}</button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-3">
                                    <button type="button" onClick={() => { setConfirmDelNewsId(null); setEditNewsId(post.id); setEditNewsDraft({ title: post.title, content: post.content }); }} className="text-xs font-bold text-purple-500">{lang === 'th' ? 'แก้ไข' : 'Edit'}</button>
                                    {confirmDelNewsId === post.id ? (
                                      <>
                                        <button type="button" disabled={newsBusy} onClick={() => handleDeleteNews(post.id)} className="text-xs font-black text-rose-500">{lang === 'th' ? 'ยืนยันลบ' : 'Confirm delete'}</button>
                                        <button type="button" onClick={() => setConfirmDelNewsId(null)} className="text-xs font-bold text-slate-400">{lang === 'th' ? 'ยกเลิก' : 'Cancel'}</button>
                                      </>
                                    ) : (
                                      <button type="button" onClick={() => setConfirmDelNewsId(post.id)} className="text-xs font-bold text-slate-400 hover:text-rose-500">{lang === 'th' ? 'ลบ' : 'Delete'}</button>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </motion.div>
                        ))}
                        {news.length === 0 && (
                          <div className={cn("border border-dashed rounded-[2.5rem] p-10 sm:p-20 text-center transition-colors lg:h-full flex flex-col items-center justify-center", theme === 'dark' ? "bg-slate-900 border-slate-800" : "bg-white border-orange-200/70")}>
                            <Megaphone className={cn("w-12 h-12 mx-auto mb-4 transition-colors", theme === 'dark' ? "text-orange-400/50" : "text-orange-300")} />
                            <p className={cn("text-xs font-black uppercase tracking-widest transition-colors", theme === 'dark' ? "text-slate-400" : "text-slate-500")}>{t.noNews}</p>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col">
                        <div className={cn(
                          "p-6 sm:p-8 rounded-2xl sm:rounded-[2.5rem] border shadow-sm transition-colors sticky top-0",
                          theme === 'dark' ? "bg-slate-900 border-slate-800 shadow-orange-500/5" : "bg-white border-orange-100 shadow-slate-200"
                        )}>
                          <h3 className={cn("text-lg font-black tracking-tight mb-6 flex items-center gap-3 transition-colors", theme === 'dark' ? "text-slate-200" : "text-purple-900")}>
                            <PlusCircle className="w-5 h-5 text-orange-500" />
                            {t.postNews}
                          </h3>
                          <div className="grid grid-cols-2 gap-4 mb-4">
                            <input 
                              type="text"
                              value={newPost.title}
                              onChange={(e) => setNewPost({ ...newPost, title: e.target.value })}
                              placeholder={t.newsTitle}
                              className={cn(
                                "col-span-2 px-5 py-3 border rounded-2xl text-xs font-bold outline-none transition-all",
                                theme === 'dark' 
                                  ? "bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-400 focus:border-orange-400" 
                                  : "bg-white border-orange-200/70 text-purple-900 placeholder:text-slate-400 focus:border-orange-400"
                              )}
                            />
                            <textarea 
                              rows={4}
                              value={newPost.content}
                              onChange={(e) => setNewPost({ ...newPost, content: e.target.value })}
                              placeholder={t.newsContent}
                              className={cn(
                                "col-span-2 px-5 py-3 border rounded-2xl text-xs font-bold outline-none transition-all resize-none",
                                theme === 'dark' 
                                  ? "bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-400 focus:border-orange-400" 
                                  : "bg-white border-orange-200/70 text-purple-900 placeholder:text-slate-400 focus:border-orange-400"
                              )}
                            />
                          </div>
                          <div className="flex items-center gap-4">
                            <button 
                              onClick={() => setNewPost({ ...newPost, important: !newPost.important })}
                              className={cn(
                                "flex-1 p-3 sm:p-4 rounded-[2rem] border flex items-center justify-center gap-2 transition-all cursor-pointer",
                                newPost.important 
                                  ? "bg-orange-500 border-orange-500 text-white shadow-sm" 
                                  : (theme === 'dark' ? "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700" : "bg-white border-orange-200 text-orange-700 hover:bg-orange-50")
                              )}
                            >
                              <Bell className="w-4 h-4" />
                              <span className="text-[10px] font-black uppercase tracking-widest">{t.important}</span>
                            </button>
                            <button 
                              onClick={handlePostNews}
                              disabled={isPostingNews}
                              className={cn(
                                "flex-[2] p-3 sm:p-4 rounded-xl sm:rounded-2xl flex items-center justify-center gap-2 transition-all font-black text-[10px] uppercase tracking-widest cursor-pointer shadow-sm",
                                theme === 'dark' ? "bg-orange-600 text-white hover:bg-orange-500" : "bg-orange-600 text-white hover:bg-orange-700"
                              )}
                            >
                              {isPostingNews ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                              {t.postNews}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            ) : activeTab === 'ai-chat' && isAdminEmail(user?.email) ? (
              <motion.div 
                key="ai-chat"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="w-full pb-10"
              >
                <AIChatbot 
                  theme={theme}
                  lang={lang}
                  teacherData={teacherData}
                  studentData={studentData}
                  scheduleData={scheduleData}
                  news={news}
                  semester={chatbotSemester}
                  semesterLabel={semesterLabel(selectedSemester, lang)}
                  semesterId={selectedSemester.id}
                />
              </motion.div>
            ) : null}

          </AnimatePresence>


        </div>
      </main>

      {/* News Popup Modal */}
      <AnimatePresence>
        {showNewsPopup && typeof document !== 'undefined' && news.filter(n => n.important).slice(0, 1).map(post => createPortal(
          <motion.div
            key="popup"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] flex items-center justify-center p-6 bg-purple-900/40 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-white rounded-[3rem] shadow-2xl w-full max-w-lg overflow-hidden border border-purple-100"
            >
              <div className="bg-orange-500 p-8 text-white relative">
                <button 
                  onClick={() => setShowNewsPopup(false)}
                  className="absolute top-6 right-6 w-10 h-10 rounded-full bg-black/10 flex items-center justify-center hover:bg-black/20 transition-all"
                >
                  <X className="w-5 h-5" />
                </button>
                <div className="flex items-center gap-4 mb-4">
                  <div className="w-12 h-12 bg-white/20 rounded-2xl flex items-center justify-center">
                    <Bell className="w-6 h-6 animate-bounce" />
                  </div>
                  <h3 className="text-xl font-black tracking-tight">{t.announcement}</h3>
                </div>
                <h4 className="text-2xl font-black leading-tight">{post.title}</h4>
              </div>
              <div className="p-10">
                <div className="prose prose-slate max-w-none mb-10">
                  <p className="text-slate-600 font-bold leading-relaxed whitespace-pre-wrap">{post.content}</p>
                </div>
                <div className="flex items-center justify-between border-t border-slate-50 pt-8">
                  <div>
                    <p className="text-[10px] text-slate-300 font-black uppercase tracking-widest mb-1">Author</p>
                    <p className="text-xs font-black text-purple-900">{post.authorName}</p>
                  </div>
                  <button 
                    onClick={() => setShowNewsPopup(false)}
                    className="px-8 py-3 bg-purple-900 text-white rounded-full font-black text-xs uppercase tracking-widest hover:bg-black transition-all shadow-lg active:scale-95"
                  >
                    {t.close}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>,
          document.body
        ))}
      </AnimatePresence>

      <AnimatePresence>
        {notification && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 50, scale: 0.9 }}
            data-popup="true"
            role="status"
className={cn(
              "fixed bottom-20 left-3 right-3 xl:bottom-6 sm:left-auto sm:right-4 sm:max-w-xs z-50 rounded-2xl border shadow-xl px-3 py-2.5 flex items-center gap-2 text-xs",
              notification.type === 'success'
                ? (theme === 'dark' ? "border-emerald-500/40 text-emerald-300" : "border-emerald-200 text-emerald-800")
                : (theme === 'dark' ? "border-rose-500/40 text-rose-300" : "border-rose-300 text-rose-900")
            )}
            style={{ backgroundColor: theme === 'dark' ? '#0f172a' : (notification.type === 'success' ? '#ecfdf5' : '#fff1f2'), opacity: 1, backdropFilter: 'none', WebkitBackdropFilter: 'none' }}
          >
            {notification.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            <span className="font-bold leading-snug break-words">{notification.text}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Visible sheet-loading error (shows which sheet failed and why) */}
      {syncErrorDetail && (
        <div role="alert" data-popup="alert" className="fixed bottom-20 xl:bottom-6 left-3 right-3 sm:left-auto sm:right-4 sm:max-w-md z-[9998] rounded-2xl border border-rose-300 bg-rose-50 text-rose-900 p-3 text-xs shadow-xl">
          <div className="font-bold mb-1">{lang === 'th' ? 'โหลดข้อมูลชีทไม่สำเร็จ' : 'Could not load sheet data'}</div>
          <div className="break-words">{syncErrorDetail}</div>
          <button onClick={() => setSyncErrorDetail('')} className="mt-2 underline font-bold cursor-pointer">{lang === 'th' ? 'ปิด' : 'Dismiss'}</button>
        </div>
      )}

      {/* Admin Manage Semesters Modal */}
      {/* Manage hub: required links for everyone, admin tools for admins */}
      {isManageHubOpen && isAdminEmail(user?.email) && createPortal(
        <>
          <div className="fixed inset-0 z-[9998] bg-slate-900/30 backdrop-blur-sm" onClick={() => setIsManageHubOpen(false)} />
          <div
            className="fixed z-[9999] left-3 right-3 top-1/2 -translate-y-1/2 sm:left-1/2 sm:right-auto sm:w-[440px] sm:-translate-x-1/2 max-h-[85vh] overflow-y-auto rounded-3xl border p-4 sm:p-5 shadow-2xl"
            style={{ background: theme === 'dark' ? '#110d29' : '#faf5ff', borderColor: theme === 'dark' ? 'rgba(148,163,184,0.2)' : 'rgba(216,180,254,0.5)' }}
          >
            {(() => {
              const th = lang === 'th';
              const dark = theme === 'dark';
              const evalUrl = getEvaluationFormUrl(selectedSemester);
              const studentFormUrl = (selectedSemester as any)?.studentFormUrl || '';
              const attendanceUrl = (selectedSemester as any)?.attendanceUrl || 'https://jvservice.jv.ac.th/login';
              const extraLinks: { label: string; url: string }[] = ((selectedSemester as any)?.extraLinks || []);
              const sheetT = teacherId ? 'https://docs.google.com/spreadsheets/d/' + teacherId : '';
              const sheetS = studentId ? 'https://docs.google.com/spreadsheets/d/' + studentId + '/edit' : '';
              const open = (url: string) => { if (url) window.open(url, '_blank', 'noopener,noreferrer'); };
              const row = (key: string, Icon: any, color: string, title: string, sub: string, onClick: () => void, disabled = false) => (
                <button
                  key={key}
                  type="button"
                  disabled={disabled}
                  onClick={onClick}
                  className={cn(
                    "w-full flex items-center gap-3 p-3 rounded-2xl border text-left transition-all active:scale-[0.98]",
                    disabled ? "opacity-50 cursor-not-allowed" : (dark ? "hover:bg-white/10" : "hover:bg-white"),
                    dark ? "border bg-white/5 border-white/10" : "border-[2.5px] border-white bg-white/70"
                  )}
                >
                  <span className={cn("w-9 h-9 rounded-xl flex items-center justify-center shrink-0", dark ? "bg-white/10" : "bg-purple-50")}><Icon className={cn("w-4 h-4", color)} /></span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-xs font-black truncate", dark ? "text-slate-100" : "text-purple-950")}>{title}</span>
                    <span className={cn("block text-[10px] font-medium truncate", dark ? "text-slate-400" : "text-slate-500")}>{sub}</span>
                  </span>
                  {!disabled && <ExternalLink className="w-3 h-3 shrink-0 opacity-40" />}
                </button>
              );
              const head = (s: string) => <p className={cn("px-1 pt-3 pb-1.5 text-[9px] font-black uppercase tracking-[0.18em]", dark ? "text-slate-500" : "text-purple-400")}>{s}</p>;
              return (
                <>
                  <div className="flex items-center justify-between mb-1">
                    <h3 className={cn("text-base font-black tracking-tight", dark ? "text-slate-100" : "text-purple-900")}>{th ? 'ศูนย์จัดการระบบ' : 'Management Hub'}</h3>
                    <button type="button" aria-label={th ? 'ปิด' : 'Close'} onClick={() => setIsManageHubOpen(false)} className={cn("p-1.5 rounded-full active:scale-95", dark ? "bg-white/10 text-purple-200" : "bg-purple-50 text-purple-700")}><X className="w-4 h-4" /></button>
                  </div>

                  {head(th ? 'ลิงก์ที่จำเป็น' : 'Essential links')}
                  <div className="space-y-2">
                    {row('f-teacher', NotebookPen, 'text-rose-500', th ? 'ฟอร์มประเมินครู' : 'Teacher evaluation form', evalUrl ? (th ? 'ตามภาคเรียนที่เลือก' : 'For the selected semester') : (th ? 'ยังไม่ได้ตั้งลิงก์ ตั้งได้ที่ จัดการภาคเรียน' : 'Not set. Set it in Semester management'), () => open(evalUrl), !evalUrl)}
                    {row('f-student', NotebookPen, 'text-pink-500', th ? 'ฟอร์มประเมินนักเรียน' : 'Student evaluation form', studentFormUrl ? (th ? 'ตามภาคเรียนที่เลือก' : 'For the selected semester') : (th ? 'ยังไม่ได้ตั้งลิงก์ ตั้งได้ที่ จัดการภาคเรียน' : 'Not set. Set it in Semester management'), () => open(studentFormUrl), !studentFormUrl)}
                    {row('f-attend', UserCheck, 'text-emerald-500', th ? 'ระบบเช็คชื่อ' : 'Attendance system', (() => { try { return new URL(attendanceUrl).hostname; } catch { return attendanceUrl; } })(), () => open(attendanceUrl))}
                    {extraLinks.map((x, i) => row('x-' + i, ExternalLink, 'text-purple-500', x.label, (() => { try { return new URL(x.url).hostname; } catch { return x.url; } })(), () => open(x.url)))}
                    {row('s-teacher', FileSpreadsheet, 'text-amber-500', th ? 'ชีทข้อมูลครู' : 'Teacher data sheet', th ? 'Google Sheets ของภาคเรียนที่เลือก' : 'Google Sheet of the selected semester', () => open(sheetT), !sheetT)}
                    {row('s-student', FileSpreadsheet, 'text-orange-500', th ? 'ชีทข้อมูลนักเรียน' : 'Student data sheet', th ? 'Google Sheets ของภาคเรียนที่เลือก' : 'Google Sheet of the selected semester', () => open(sheetS), !sheetS)}
                  </div>

                  {head(th ? 'โรงเรียน' : 'School')}
                  <div className="space-y-2">
                    {row('w-school', Globe, 'text-blue-500', th ? 'เว็บไซต์โรงเรียน' : 'School website', 'cp.ac.th', () => open('https://www.cp.ac.th/'))}
                    {row('w-fb', Facebook, 'text-sky-500', th ? 'Facebook โรงเรียน' : 'School Facebook', 'facebook.com/cpsuksa', () => open('https://www.facebook.com/cpsuksa'))}
                    {row('w-dept', Facebook, 'text-indigo-500', th ? 'Facebook กลุ่มสาระ' : 'Department Facebook', th ? 'กลุ่มสาระการเรียนรู้ภาษาต่างประเทศ' : 'Foreign Languages Department', () => open('https://www.facebook.com/profile.php?id=61580354680898'))}
                  </div>

                  {isAdminEmail(user?.email) && (
                    <>
                      {head(th ? 'ภาคเรียน (แอดมิน)' : 'Semesters (admin)')}
                      <div className="space-y-2">
                        {allSemesters.map((sem: any) => {
                          const active = sem.id === selectedSemesterId;
                          return (
                            <div key={sem.id} className={cn("flex items-center gap-2 p-2.5 rounded-2xl border", active ? (dark ? "bg-purple-500/15 border-purple-400/30" : "bg-purple-50 border-purple-200") : (dark ? "bg-white/5 border-white/10" : "bg-white/70 border-purple-100/70"))}>
                              <button type="button" onClick={() => { setSelectedSemesterId(sem.id); }} className="flex-1 min-w-0 text-left px-1">
                                <span className={cn("block text-xs font-black truncate", dark ? "text-slate-100" : "text-purple-950")}>{semesterLabel(sem, lang as any)}</span>
                                <span className={cn("block text-[10px] font-medium truncate", dark ? "text-slate-400" : "text-slate-500")}>{active ? (th ? 'กำลังใช้งาน' : 'In use') : (th ? 'แตะเพื่อเลือก' : 'Tap to select')}</span>
                              </button>
                              <button type="button" onClick={() => { setManageEditId(sem.id); setIsManageHubOpen(false); setIsManageSemestersOpen(true); }} className={cn("px-3 py-1.5 rounded-xl text-[10px] font-black active:scale-95", dark ? "bg-white/10 text-purple-200" : "bg-purple-100 text-purple-700")}>{th ? 'แก้ไข' : 'Edit'}</button>
                            </div>
                          );
                        })}
                        {row('a-sem', Layers, 'text-sky-500', th ? 'จัดการภาคเรียน' : 'Semester management', th ? 'เพิ่มภาคเรียนใหม่ ชีทข้อมูล โฟลเดอร์รูป และลิงก์ต่างๆ' : 'Add semesters, sheets, image folders and links', () => { setManageEditId(null); setIsManageHubOpen(false); setIsManageSemestersOpen(true); })}
                      </div>
                    </>
                  )}
                </>
              );
            })()}
          </div>
        </>,
        document.body
      )}

      <ManageSemestersModal
        isOpen={isManageSemestersOpen}
        onClose={() => { setIsManageSemestersOpen(false); setManageEditId(null); }}
        startInEditId={manageEditId}
        theme={theme}
        lang={lang}
        accessToken={accessToken}
        semesters={allSemesters}
        user={user}
        onSelectSemester={(id) => {
          setSelectedSemesterId(id);
          setIsManageSemestersOpen(false);
        }}
        selectedSemesterId={selectedSemesterId}
      />

      {/* Evaluation Image Detailed Inspector Lightbox Modal */}
      <AnimatePresence>
        {selectedGalleryImageItem && typeof document !== 'undefined' && createPortal(
          <motion.div
            key="gallery-lightbox"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-md overflow-y-auto"
            onClick={() => setSelectedGalleryImageItem(null)}
          >
            <motion.div
              initial={{ scale: 0.95, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 20 }}
              className={cn(
                "w-full max-w-5xl rounded-[2.5rem] md:rounded-[3rem] shadow-2xl overflow-y-auto md:overflow-hidden flex flex-col md:flex-row border max-h-[96vh] md:max-h-[85vh]",
                theme === 'dark' ? "bg-slate-900 border-slate-800" : "bg-white border-purple-100"
              )}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Image Container (Left/Top) */}
              <div className="md:flex-[3] w-full bg-slate-950 flex items-center justify-center relative p-3 min-h-[220px] sm:min-h-[300px] md:min-h-0 overflow-hidden group shrink-0">
                <SecureDriveImage 
                  src={selectedGalleryImageItem.fullUrl}
                  accessToken={accessToken}
                  referrerPolicy="no-referrer"
                  alt={selectedGalleryImageItem.header}
                  className="max-w-full max-h-[42vh] md:max-h-[75vh] object-contain rounded-2xl"
                />
                <button 
                  onClick={() => setSelectedGalleryImageItem(null)}
                  className="absolute top-4 left-4 w-10 h-10 rounded-full bg-black/40 text-white flex items-center justify-center hover:bg-black/60 transition-all z-10"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Info Details Panel (Right/Bottom) */}
              <div className={cn(
                "md:flex-[2] p-6 sm:p-8 md:p-10 flex flex-col justify-between overflow-y-auto max-h-none md:max-h-none border-t md:border-t-0 md:border-l",
                theme === 'dark' ? "bg-slate-900 border-slate-800" : "bg-white border-purple-50"
              )}>
                <div className="space-y-6">
                  <div>
                    <span className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full border border-emerald-500/20">
                      {selectedGalleryImageItem.header}
                    </span>
                    <h3 className={cn("text-2xl font-black tracking-tight mt-3 transition-colors", theme === 'dark' ? "text-slate-100" : "text-purple-900")}>
                      {getCleanTeacherName(selectedGalleryImageItem.teacher)}
                    </h3>
                    <p className={cn("text-[10px] font-black uppercase tracking-widest transition-colors mt-0.5", theme === 'dark' ? "text-slate-600" : "text-slate-400")}>
                      {lang === 'th' ? `ข้อมูลจากการประเมิน แถวที่ ${selectedGalleryImageItem.rowNum}` : `Evaluation record from Row ${selectedGalleryImageItem.rowNum}`}
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div className={cn("p-4 rounded-2xl transition-colors", theme === 'dark' ? "bg-slate-950/60" : "bg-slate-50")}>
                      <span className={cn("text-[9px] font-black uppercase tracking-widest block mb-1.5", theme === 'dark' ? "text-slate-500" : "text-slate-400")}>
                        {lang === 'th' ? 'ผู้ประเมิน' : 'Evaluator'}
                      </span>
                      <p className={cn("text-xs font-black transition-colors", theme === 'dark' ? "text-slate-200" : "text-purple-950")}>
                        {selectedGalleryImageItem.evaluator}
                      </p>
                    </div>

                    <div className={cn("p-4 rounded-2xl transition-colors", theme === 'dark' ? "bg-slate-950/60" : "bg-slate-50")}>
                      <span className={cn("text-[9px] font-black uppercase tracking-widest block mb-1.5", theme === 'dark' ? "text-slate-500" : "text-slate-400")}>
                        {lang === 'th' ? 'วันที่ประเมิน' : 'Evaluation Date'}
                      </span>
                      <p className={cn("text-xs font-black transition-colors", theme === 'dark' ? "text-slate-200" : "text-purple-950")}>
                        {selectedGalleryImageItem.date}
                      </p>
                    </div>

                    <div className={cn("p-4 rounded-2xl transition-colors relative group/gallery-comment", theme === 'dark' ? "bg-slate-950/60" : "bg-slate-50")}>
                      <div className="flex justify-between items-start">
                        <span className={cn("text-[9px] font-black uppercase tracking-widest block mb-1.5", theme === 'dark' ? "text-slate-500" : "text-slate-400")}>
                          {lang === 'th' ? 'ความคิดเห็น / ข้อเสนอแนะ' : 'Comments & Suggestions'}
                        </span>
                        {selectedGalleryImageItem.rowNum && (
                          <button
                            onClick={() => toggleCommentLike(selectedGalleryImageItem.rowNum)}
                            className={cn(
                              "flex items-center gap-1.5 px-2.5 py-1 rounded-full transition-all text-[10px] font-black active:scale-95",
                              commentLikes.some(l => l.rowNum === selectedGalleryImageItem.rowNum && l.userId === user?.uid)
                                ? "bg-rose-50 dark:bg-rose-950/40 text-rose-500 border border-rose-100 dark:border-rose-900/30"
                                : "bg-white dark:bg-slate-800 text-slate-400 border border-slate-200/50 dark:border-transparent hover:text-slate-500 hover:bg-slate-100"
                            )}
                          >
                            <Heart className={cn("w-3.5 h-3.5 transition-transform duration-300", 
                              commentLikes.some(l => l.rowNum === selectedGalleryImageItem.rowNum && l.userId === user?.uid) 
                                ? "fill-rose-500 text-rose-500 scale-110" 
                                : "text-slate-400"
                            )} />
                            {commentLikes.filter(l => l.rowNum === selectedGalleryImageItem.rowNum).length > 0 && (
                              <span>{commentLikes.filter(l => l.rowNum === selectedGalleryImageItem.rowNum).length}</span>
                            )}
                          </button>
                        )}
                      </div>
                      <p className={cn("text-xs font-bold leading-relaxed whitespace-pre-wrap transition-colors mt-1", theme === 'dark' ? "text-slate-300" : "text-slate-700")}>
                        {selectedGalleryImageItem.comment || (lang === 'th' ? '(ไม่มีความคิดเห็นเพิ่มเติม)' : '(No comments provided)')}
                      </p>

                      {/* Emoji Reactions for gallery comments */}
                      {selectedGalleryImageItem.rowNum && (
                        <div className="flex flex-wrap gap-1 items-center mt-3 pt-2.5 border-t border-slate-100/30 dark:border-slate-900/30">
                          {['👍', '❤️', '😄', '🎉', '😮', '😢'].map(emoji => {
                            const emojiReactions = reactions.filter(
                              r => r.targetId === getCommentTargetId(selectedGalleryImageItem.rowNum) && r.targetType === 'comment' && r.emoji === emoji
                            );
                            const hasReacted = emojiReactions.some(r => r.userId === user?.uid);
                            if (emojiReactions.length === 0) return null;
                            return (
                              <button
                                key={emoji}
                                onClick={() => toggleReaction(getCommentTargetId(selectedGalleryImageItem.rowNum), 'comment', emoji)}
                                className={cn(
                                  "flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[9px] font-bold border transition-all active:scale-95",
                                  hasReacted
                                    ? "bg-purple-100 dark:bg-purple-950/40 text-purple-700 border-purple-200"
                                    : "bg-slate-100/50 dark:bg-slate-800/10 text-slate-400 border-transparent hover:bg-slate-100"
                                )}
                              >
                                <span>{emoji}</span>
                                <span className="text-[8.5px]">{emojiReactions.length}</span>
                              </button>
                            );
                          })}
                          
                          {/* Reaction selector popover on hover */}
                          <div className="relative group/gallery-emo inline-block">
                            <button className="w-5 h-5 flex items-center justify-center rounded-full text-[9px] font-bold border border-dashed border-slate-200 dark:border-slate-800 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95">
                              +😊
                            </button>
                            <div className={cn(
                              "absolute bottom-full left-0 mb-1 hidden group-hover/gallery-emo:flex items-center gap-1 p-1 rounded-full border shadow-lg z-20 transition-all",
                              theme === 'dark' ? "bg-slate-900 border-slate-800 shadow-black" : "bg-white border-slate-100 shadow-slate-200"
                            )}>
                              {['👍', '❤️', '😄', '🎉', '😮', '😢'].map(emoji => {
                                const hasReacted = reactions.some(
                                  r => r.targetId === getCommentTargetId(selectedGalleryImageItem.rowNum) && r.targetType === 'comment' && r.emoji === emoji && r.userId === user?.uid
                                );
                                return (
                                  <button
                                    key={emoji}
                                    onClick={() => toggleReaction(getCommentTargetId(selectedGalleryImageItem.rowNum), 'comment', emoji)}
                                    className={cn(
                                      "w-5 h-5 flex items-center justify-center rounded-full text-[10px] transition-transform hover:scale-125 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95",
                                      hasReacted ? "bg-purple-100/50 dark:bg-purple-950/30" : ""
                                    )}
                                  >
                                    {emoji}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="pt-8 flex flex-col gap-3">
                  <button 
                    onClick={() => setSelectedGalleryImageItem(null)}
                    className={cn(
                      "w-full py-3.5 rounded-xl font-black text-[10px] uppercase tracking-wider text-center transition-all",
                      theme === 'dark' ? "bg-slate-800 text-slate-300 hover:bg-slate-700" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    )}
                  >
                    {t.close}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>,
          document.body
        )}
      </AnimatePresence>

      {/* Mobile & iPad Bottom Navigation Bar */}
      {(() => {
        const showSmTabs = windowWidth >= 640;
        const showMdTabs = windowWidth >= 768;
        const showLgTabs = windowWidth >= 1024;
        const isMoreTabActive =
          showMoreMobileMenu ||
          (activeTab !== 'overview' &&
            activeTab !== 'table' &&
            activeTab !== 'schedule' &&
            activeTab !== 'news' &&
            !(showSmTabs && (activeTab === 'report' || activeTab === 'today')) &&
            !(showMdTabs && (activeTab === 'calendar' || activeTab === 'honor')) &&
            !(showLgTabs && activeTab === 'fun'));

        return (
      <div className={cn(
        "xl:hidden fixed bottom-0 left-0 right-0 h-[68px] z-40 flex items-center justify-center px-2 sm:px-4 md:px-6 pb-1 transition-all duration-500",
        theme === 'dark' 
          ? "bg-[#141629]/88 border-t border-purple-300/15 backdrop-blur-2xl shadow-[0_-4px_24px_rgba(4,6,18,0.45)]" 
          : "bg-white/90 border-t border-purple-200/50 backdrop-blur-2xl shadow-[0_-4px_24px_rgba(92,61,166,0.08)]"
      )}>
        <div className="w-full max-w-5xl mx-auto flex items-center justify-around">
        {/* Tab 1: Home (Overview) */}
        <button
          onClick={() => {
            triggerHaptic();
            setActiveTab('overview');
            setShowMoreMobileMenu(false);
          }}
          className={cn(
            "flex flex-col items-center justify-center gap-1 flex-1 min-w-0 py-1 transition-all duration-300 relative rounded-2xl active:scale-90 [&_svg]:transition-transform [&_svg]:duration-300 [&_svg]:ease-out motion-reduce:[&_svg]:transition-none cursor-pointer",
            activeTab === 'overview' && !showMoreMobileMenu
              ? "text-purple-600 dark:text-purple-300 font-black [&_svg]:-translate-y-1.5 [&_svg]:scale-[1.35]"
              : (theme === 'dark' ? "text-purple-300/40" : "text-purple-950/45")
          )}
        >
          <LayoutDashboard className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
          <span className="text-[9px] sm:text-[10px] tracking-tight font-black truncate max-w-full px-0.5">{lang === 'th' ? 'หน้าหลัก' : 'Home'}</span>
          {activeTab === 'overview' && !showMoreMobileMenu && (
            <motion.div layoutId="mobileTabIndicator" className="absolute -bottom-1 w-1.5 h-1.5 rounded-full bg-purple-500 dark:bg-purple-400" />
          )}
        </button>

        {/* Tab 2: Spreadsheet (Table) */}
        <button
          onClick={() => {
            triggerHaptic();
            setActiveTab('table');
            setShowMoreMobileMenu(false);
          }}
          className={cn(
            "flex flex-col items-center justify-center gap-1 flex-1 min-w-0 py-1 transition-all duration-300 relative rounded-2xl active:scale-90 [&_svg]:transition-transform [&_svg]:duration-300 [&_svg]:ease-out motion-reduce:[&_svg]:transition-none cursor-pointer",
            activeTab === 'table' && !showMoreMobileMenu
              ? "text-amber-600 dark:text-amber-400 font-black [&_svg]:-translate-y-1.5 [&_svg]:scale-[1.35]"
              : (theme === 'dark' ? "text-purple-300/40" : "text-purple-950/45")
          )}
        >
          <TableIcon className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
          <span className="text-[9px] sm:text-[10px] tracking-tight font-black truncate max-w-full px-0.5">{lang === 'th' ? 'ผลประเมิน' : 'Evaluation'}</span>
          {activeTab === 'table' && !showMoreMobileMenu && (
            <motion.div layoutId="mobileTabIndicator" className="absolute -bottom-1 w-1.5 h-1.5 rounded-full bg-amber-500 dark:bg-amber-400" />
          )}
        </button>

        {/* iPad Tab: Report Center (sm+) */}
        <button
          onClick={() => {
            triggerHaptic();
            setActiveTab('report');
            setShowMoreMobileMenu(false);
          }}
          className={cn(
            "hidden sm:flex flex-col items-center justify-center gap-1 flex-1 min-w-0 py-1 transition-all duration-300 relative rounded-2xl active:scale-90 [&_svg]:transition-transform [&_svg]:duration-300 [&_svg]:ease-out motion-reduce:[&_svg]:transition-none cursor-pointer",
            activeTab === 'report' && !showMoreMobileMenu
              ? "text-violet-600 dark:text-violet-300 font-black [&_svg]:-translate-y-1.5 [&_svg]:scale-[1.35]"
              : (theme === 'dark' ? "text-purple-300/40" : "text-purple-950/45")
          )}
        >
          <FileText className="w-5 h-5" />
          <span className="text-[10px] tracking-tight font-black truncate max-w-full px-0.5">{lang === 'th' ? 'รายงานผล' : 'Report'}</span>
          {showSmTabs && activeTab === 'report' && !showMoreMobileMenu && (
            <motion.div layoutId="mobileTabIndicator" className="absolute -bottom-1 w-1.5 h-1.5 rounded-full bg-violet-500 dark:bg-violet-400" />
          )}
        </button>

        {/* Tab 3: Schedule */}
        <button
          onClick={() => {
            triggerHaptic();
            setActiveTab('schedule');
            setShowMoreMobileMenu(false);
          }}
          className={cn(
            "flex flex-col items-center justify-center gap-1 flex-1 min-w-0 py-1 transition-all duration-300 relative rounded-2xl active:scale-90 [&_svg]:transition-transform [&_svg]:duration-300 [&_svg]:ease-out motion-reduce:[&_svg]:transition-none cursor-pointer",
            activeTab === 'schedule' && !showMoreMobileMenu
              ? "text-pink-600 dark:text-pink-400 font-black [&_svg]:-translate-y-1.5 [&_svg]:scale-[1.35]"
              : (theme === 'dark' ? "text-purple-300/40" : "text-purple-950/45")
          )}
        >
          <Calendar className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
          <span className="text-[9px] sm:text-[10px] tracking-tight font-black truncate max-w-full px-0.5">{lang === 'th' ? 'ตารางสอน' : 'Schedule'}</span>
          {activeTab === 'schedule' && !showMoreMobileMenu && (
            <motion.div layoutId="mobileTabIndicator" className="absolute -bottom-1 w-1.5 h-1.5 rounded-full bg-pink-500 dark:bg-pink-400" />
          )}
        </button>

        {/* Tab 4: News (Megaphone) */}
        <button
          onClick={() => {
            triggerHaptic();
            setActiveTab('news');
            setShowMoreMobileMenu(false);
          }}
          className={cn(
            "flex flex-col items-center justify-center gap-1 flex-1 min-w-0 py-1 transition-all duration-300 relative rounded-2xl active:scale-90 [&_svg]:transition-transform [&_svg]:duration-300 [&_svg]:ease-out motion-reduce:[&_svg]:transition-none cursor-pointer",
            activeTab === 'news' && !showMoreMobileMenu
              ? "text-orange-600 dark:text-orange-400 font-black [&_svg]:-translate-y-1.5 [&_svg]:scale-[1.35]"
              : (theme === 'dark' ? "text-purple-300/40" : "text-purple-950/45")
          )}
        >
          <div className="relative">
            <Megaphone className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
            {unreadNews && (
              <span className="absolute -top-1 -right-1 w-2 h-2 bg-red-500 rounded-full border border-white dark:border-slate-900 animate-pulse" />
            )}
          </div>
          <span className="text-[9px] sm:text-[10px] tracking-tight font-black truncate max-w-full px-0.5">{lang === 'th' ? 'ข่าวสาร' : 'News'}</span>
          {activeTab === 'news' && !showMoreMobileMenu && (
            <motion.div layoutId="mobileTabIndicator" className="absolute -bottom-1 w-1.5 h-1.5 rounded-full bg-orange-500 dark:bg-orange-400" />
          )}
        </button>

        {/* iPad Tab: Today (sm+) */}
        <button
          onClick={() => {
            triggerHaptic();
            setActiveTab('today');
            setShowMoreMobileMenu(false);
          }}
          className={cn(
            "hidden sm:flex flex-col items-center justify-center gap-1 flex-1 min-w-0 py-1 transition-all duration-300 relative rounded-2xl active:scale-90 [&_svg]:transition-transform [&_svg]:duration-300 [&_svg]:ease-out motion-reduce:[&_svg]:transition-none cursor-pointer",
            activeTab === 'today' && !showMoreMobileMenu
              ? "text-sky-600 dark:text-sky-400 font-black [&_svg]:-translate-y-1.5 [&_svg]:scale-[1.35]"
              : (theme === 'dark' ? "text-purple-300/40" : "text-purple-950/45")
          )}
        >
          <CheckCircle2 className="w-5 h-5" />
          <span className="text-[10px] tracking-tight font-black truncate max-w-full px-0.5">{lang === 'th' ? 'งานวันนี้' : 'Today'}</span>
          {showSmTabs && activeTab === 'today' && !showMoreMobileMenu && (
            <motion.div layoutId="mobileTabIndicator" className="absolute -bottom-1 w-1.5 h-1.5 rounded-full bg-sky-500 dark:bg-sky-400" />
          )}
        </button>

        {/* iPad Tab: Calendar (md+) */}
        <button
          onClick={() => {
            triggerHaptic();
            setActiveTab('calendar');
            setShowMoreMobileMenu(false);
          }}
          className={cn(
            "hidden md:flex flex-col items-center justify-center gap-1 flex-1 min-w-0 py-1 transition-all duration-300 relative rounded-2xl active:scale-90 [&_svg]:transition-transform [&_svg]:duration-300 [&_svg]:ease-out motion-reduce:[&_svg]:transition-none cursor-pointer",
            activeTab === 'calendar' && !showMoreMobileMenu
              ? "text-emerald-600 dark:text-emerald-400 font-black [&_svg]:-translate-y-1.5 [&_svg]:scale-[1.35]"
              : (theme === 'dark' ? "text-purple-200/55" : "text-purple-950/55")
          )}
        >
          <Calendar className="w-5 h-5" />
          <span className="text-[10px] tracking-tight font-black truncate max-w-full px-0.5">{lang === 'th' ? 'ปฏิทิน' : 'Calendar'}</span>
          {showMdTabs && activeTab === 'calendar' && !showMoreMobileMenu && (
            <motion.div layoutId="mobileTabIndicator" className="absolute -bottom-1 w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
          )}
        </button>

        {/* iPad Tab: Honor (md+) */}
        <button
          onClick={() => {
            triggerHaptic();
            setActiveTab('honor');
            setShowMoreMobileMenu(false);
          }}
          className={cn(
            "hidden md:flex flex-col items-center justify-center gap-1 flex-1 min-w-0 py-1 transition-all duration-300 relative rounded-2xl active:scale-90 [&_svg]:transition-transform [&_svg]:duration-300 [&_svg]:ease-out motion-reduce:[&_svg]:transition-none cursor-pointer",
            activeTab === 'honor' && !showMoreMobileMenu
              ? "text-fuchsia-600 dark:text-fuchsia-400 font-black [&_svg]:-translate-y-1.5 [&_svg]:scale-[1.35]"
              : (theme === 'dark' ? "text-purple-300/40" : "text-purple-950/45")
          )}
        >
          <Award className="w-5 h-5" />
          <span className="text-[10px] tracking-tight font-black truncate max-w-full px-0.5">{lang === 'th' ? 'เกียรติยศ' : 'Honour'}</span>
          {showMdTabs && activeTab === 'honor' && !showMoreMobileMenu && (
            <motion.div layoutId="mobileTabIndicator" className="absolute -bottom-1 w-1.5 h-1.5 rounded-full bg-fuchsia-500 dark:bg-fuchsia-400" />
          )}
        </button>

        {/* iPad Landscape Tab: Fun (lg+) */}
        <button
          onClick={() => {
            triggerHaptic();
            setActiveTab('fun');
            setShowMoreMobileMenu(false);
          }}
          className={cn(
            "hidden lg:flex flex-col items-center justify-center gap-1 flex-1 min-w-0 py-1 transition-all duration-300 relative rounded-2xl active:scale-90 [&_svg]:transition-transform [&_svg]:duration-300 [&_svg]:ease-out motion-reduce:[&_svg]:transition-none cursor-pointer",
            activeTab === 'fun' && !showMoreMobileMenu
              ? "text-teal-600 dark:text-teal-400 font-black [&_svg]:-translate-y-1.5 [&_svg]:scale-[1.35]"
              : (theme === 'dark' ? "text-purple-300/40" : "text-purple-950/45")
          )}
        >
          <Gamepad2 className="w-5 h-5" />
          <span className="text-[10px] tracking-tight font-black truncate max-w-full px-0.5">{lang === 'th' ? 'บันเทิง' : 'Fun'}</span>
          {showLgTabs && activeTab === 'fun' && !showMoreMobileMenu && (
            <motion.div layoutId="mobileTabIndicator" className="absolute -bottom-1 w-1.5 h-1.5 rounded-full bg-teal-500 dark:bg-teal-400" />
          )}
        </button>

        {/* Tab Last: More (MoreHorizontal) */}
        <button
          onClick={() => {
            triggerHaptic();
            setShowMoreMobileMenu(!showMoreMobileMenu);
          }}
          className={cn(
            "flex flex-col items-center justify-center gap-1 flex-1 min-w-0 py-1 transition-all duration-300 relative rounded-2xl active:scale-90 [&_svg]:transition-transform [&_svg]:duration-300 [&_svg]:ease-out motion-reduce:[&_svg]:transition-none cursor-pointer",
            isMoreTabActive
              ? "text-fuchsia-600 dark:text-fuchsia-400 font-black [&_svg]:-translate-y-1.5 [&_svg]:scale-[1.35]"
              : (theme === 'dark' ? "text-purple-300/40" : "text-purple-950/45")
          )}
        >
          <MoreHorizontal className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
          <span className="text-[9px] sm:text-[10px] tracking-tight font-black truncate max-w-full px-0.5">{lang === 'th' ? 'เพิ่มเติม' : 'More'}</span>
          {isMoreTabActive && (
            <motion.div layoutId="mobileTabIndicator" className="absolute -bottom-1 w-1.5 h-1.5 rounded-full bg-fuchsia-500 dark:bg-fuchsia-400" />
          )}
        </button>
        </div>
      </div>
        );
      })()}

      {/* Mobile & iPad "More" Drawer Menu Sheet */}
      <AnimatePresence>
        {showMoreMobileMenu && (
          <React.Fragment key="mobile-more-drawer">
            {/* Backdrop overlay */}
            <motion.div
              key="mobile-more-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                triggerHaptic();
                setShowMoreMobileMenu(false);
              }}
              className="xl:hidden fixed inset-0 z-45 bg-black/40 backdrop-blur-xs"
            />

            {/* Drawer panel */}
            <motion.div
              key="mobile-more-panel"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 220 }}
              className={cn(
                "xl:hidden fixed bottom-[68px] left-0 right-0 sm:max-w-2xl sm:mx-auto z-50 rounded-t-[2.5rem] border-t sm:border-x p-6 max-h-[80vh] overflow-y-auto pb-12 transition-all duration-500",
                theme === 'dark' 
                  ? "bg-[#110d29]/95 border-slate-900/50 text-white shadow-[0_-15px_40px_rgba(17,13,41,0.6)] backdrop-blur-3xl" 
                  : "bg-[#f2ebfa]/95 border-purple-100/40 text-purple-950 shadow-[0_-15px_40px_rgba(235,215,253,0.5)] backdrop-blur-3xl"
              )}
            >
              {/* Aesthetic Grab Bar handle */}
              <div className="w-12 h-1.5 bg-purple-200 dark:bg-purple-900/30 rounded-full mx-auto mb-6" />

              {/* Drawer Title & Header */}
              <div className="flex items-center justify-between mb-5">
                <h3 className={cn("font-black text-xs uppercase tracking-widest", theme === 'dark' ? "text-purple-300" : "text-purple-900")}>
                  {lang === 'th' ? 'เมนูและฟังก์ชันเพิ่มเติม' : 'More Features'}
                </h3>
                <button
                  onClick={() => {
                    triggerHaptic();
                    setShowMoreMobileMenu(false);
                  }}
                  className={cn(
                    "p-1.5 rounded-full active:scale-95 transition-all",
                    theme === 'dark' ? "bg-purple-950/40 hover:bg-purple-900/40 text-purple-300" : "bg-purple-50 hover:bg-purple-100 text-purple-800"
                  )}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Grid Layout Shortcuts (identical to LINE Wallet / mini app service widgets) */}
              {(() => {
const th = lang === 'th';
const admin = isAdminEmail(user?.email);
const base = "p-3 rounded-2xl flex flex-col items-center justify-center text-center gap-1.5 border transition-all active:scale-95 duration-300 flex-1 min-w-0 h-[72px]";
const idle = theme === 'dark' ? "bg-white/5 border-white/5 text-purple-200 hover:bg-white/10" : "bg-white/55 border-white/55 text-purple-950 hover:bg-white/80 shadow-3xs";
type It = { key: string; icon: any; ic: string; label: string; on?: string; active?: boolean; run: () => void; dot?: boolean };
const tile = (i: It) => {
const Icon = i.icon;
return (
<button key={i.key} type="button" onClick={() => { triggerHaptic(); i.run(); setShowMoreMobileMenu(false); }} className={cn(base, "relative overflow-hidden", i.active ? i.on : idle)}>
<Icon className={cn("w-4 h-4", i.ic)} />
<span className="text-[9px] font-black leading-tight">{i.label}</span>
{i.dot && <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-pink-500 animate-pulse" />}
</button>
);
};
const profile = (
<div key="profile" className={cn("p-3 rounded-2xl flex flex-col items-center justify-center text-center gap-1 border border-transparent flex-1 min-w-0 h-[72px]", theme === 'dark' ? "bg-slate-950/20" : "bg-purple-950/5")}>
<div className="w-5 h-5 rounded-full overflow-hidden bg-purple-200 dark:bg-purple-950 border border-white/20">
{user?.photoURL ? <img src={user.photoURL} referrerPolicy="no-referrer" className="w-full h-full object-cover" alt="" /> : <span className="text-[7px] font-black text-purple-700 dark:text-purple-300">{(user?.displayName || 'A').charAt(0).toUpperCase()}</span>}
</div>
<span className="text-[8px] font-black leading-tight max-w-[70px] truncate">{user?.displayName || 'Admin'}</span>
</div>
);
const groups: { key: string; title: string; span2?: boolean; nodes: any[] }[] = [
{ key: 'main', title: th ? 'หลัก' : 'Main', nodes: [
...(admin ? [profile] : []),
tile({ key: 'report', icon: FileText, ic: 'text-violet-500', label: th ? 'ศูนย์รายงาน' : 'Report Center', on: "bg-violet-500/12 border-violet-400/35 text-violet-700 dark:text-violet-300 shadow-xs", active: activeTab === 'report', run: () => setActiveTab('report') }),
tile({ key: 'care', icon: HeartHandshake, ic: 'text-rose-500', label: th ? 'ดูแลและติดตาม' : 'Teacher Care', on: "bg-rose-500/12 border-rose-400/35 text-rose-700 dark:text-rose-300 shadow-xs", active: activeTab === 'care', run: () => setActiveTab('care') })] },
{ key: 'daily', title: th ? 'งานประจำวัน' : 'Daily', nodes: [
tile({ key: 'eval', icon: NotebookPen, ic: 'text-rose-500', label: th ? 'ฟอร์มประเมิน' : 'Eval Form', run: () => openEvaluationForm() }),
tile({ key: 'attend', icon: UserCheck, ic: 'text-emerald-500', label: th ? 'เช็คชื่อ' : 'Attendance', run: () => window.open('https://jvservice.jv.ac.th/login', '_blank') })] },
{ key: 'plan', title: th ? 'วางแผน' : 'Plan', nodes: [
tile({ key: 'today', icon: CheckCircle2, ic: 'text-sky-500', label: th ? 'งานวันนี้' : 'Today', on: "bg-sky-500/12 border-sky-400/35 text-sky-700 dark:text-sky-300 shadow-xs", active: activeTab === 'today', run: () => setActiveTab('today') }),
tile({ key: 'cal', icon: Calendar, ic: 'text-emerald-500', label: th ? 'ปฏิทิน' : 'Calendar', on: "bg-emerald-500/12 border-emerald-400/35 text-emerald-700 dark:text-emerald-300 shadow-xs", active: activeTab === 'calendar', run: () => setActiveTab('calendar') })] },
{ key: 'act', title: th ? 'กิจกรรม' : 'Activities', nodes: [
tile({ key: 'honor', icon: Award, ic: 'text-fuchsia-500', label: th ? 'เกียรติยศ' : 'Honour', on: "bg-fuchsia-500/12 border-fuchsia-400/35 text-fuchsia-700 dark:text-fuchsia-300 shadow-xs", active: activeTab === 'honor', run: () => setActiveTab('honor') }),
tile({ key: 'fun', icon: Gamepad2, ic: 'text-teal-500', label: th ? 'บันเทิง' : 'Fun', on: "bg-teal-500/12 border-teal-400/35 text-teal-700 dark:text-teal-300 shadow-xs", active: activeTab === 'fun', run: () => setActiveTab('fun') })] },
...(admin ? [{ key: 'sys', title: th ? 'ระบบ (แอดมิน)' : 'System (admin)', span2: true, nodes: [
tile({ key: 'tools', icon: FolderOpen, ic: 'text-indigo-500', label: th ? 'เครื่องมือครู' : 'Toolbox', on: "bg-indigo-500/12 border-indigo-400/35 text-indigo-700 dark:text-indigo-300 shadow-xs", active: activeTab === 'toolbox', run: () => setActiveTab('toolbox') }),
tile({ key: 'ai', icon: Bot, ic: 'text-blue-500', label: th ? 'พูดคุย AI' : 'AI Chat', on: "bg-blue-500/12 border-blue-400/35 text-blue-700 dark:text-blue-300 shadow-xs", active: activeTab === 'ai-chat', run: () => setActiveTab('ai-chat') }),
tile({ key: 'hub', icon: Layers, ic: 'text-purple-500', label: th ? 'ศูนย์จัดการระบบ' : 'Management Hub', run: () => setIsManageHubOpen(true) })] }] : []),
{ key: 'school', title: th ? 'โรงเรียน' : 'School', span2: true, nodes: [
tile({ key: 'web', icon: ExternalLink, ic: 'text-blue-500', label: th ? 'เว็บโรงเรียน' : 'School', run: () => window.open('https://www.cp.ac.th/', '_blank') }),
tile({ key: 'fb', icon: Facebook, ic: 'text-sky-500', label: th ? 'FB โรงเรียน' : 'School FB', run: () => window.open('https://www.facebook.com/cpsuksa', '_blank') }),
tile({ key: 'dfb', icon: Facebook, ic: 'text-teal-500', label: th ? 'FB กลุ่มสาระ' : 'Dept FB', run: () => window.open('https://www.facebook.com/profile.php?id=61580354680898', '_blank') })] },
];
return (
<div className="grid grid-cols-2 gap-x-2 gap-y-3 mb-4">
{groups.map(g => (
<div key={g.key} className={g.span2 ? "col-span-2" : ""}>
<div className={cn("text-[9px] font-black uppercase tracking-[0.18em] pb-1.5 text-left", theme === 'dark' ? "text-slate-500" : "text-purple-400")}>{g.title}</div>
<div className="flex gap-1.5">{g.nodes}</div>
</div>
))}
</div>
);
})()}

{/* Quick settings list */}
              <div className="space-y-3">
                {/* Language Switcher and Theme Toggle Row */}
                <div className="flex items-center gap-2">
                  {/* Language Selector */}
                  <div className={cn(
                    "flex-1 flex items-center justify-between p-1 rounded-2xl border gap-1 h-11",
                    theme === 'dark' ? "bg-slate-950/30 border-white/5" : "bg-purple-950/5 border-purple-50"
                  )}>
                    <button
                      onClick={() => {
                        triggerHaptic();
                        setLang('en');
                      }}
                      className={cn(
                        "flex-1 h-full rounded-xl text-[10px] font-black flex items-center justify-center transition-all text-center cursor-pointer",
                        lang === 'en'
                          ? (theme === 'dark' ? "bg-purple-600/90 text-white shadow-sm" : "bg-white text-purple-600 shadow-3xs")
                          : (theme === 'dark' ? "text-purple-300/40" : "text-purple-950/45")
                      )}
                    >
                      EN
                    </button>
                    <button
                      onClick={() => {
                        triggerHaptic();
                        setLang('th');
                      }}
                      className={cn(
                        "flex-1 h-full rounded-xl text-[10px] font-black flex items-center justify-center transition-all text-center cursor-pointer",
                        lang === 'th'
                          ? (theme === 'dark' ? "bg-purple-600/90 text-white shadow-sm" : "bg-white text-purple-600 shadow-3xs")
                          : (theme === 'dark' ? "text-purple-300/40" : "text-purple-950/45")
                      )}
                    >
                      TH
                    </button>
                  </div>

                  {/* Dark Mode Switcher */}
                  <div className={cn(
                    "flex-1 flex items-center justify-between p-1 rounded-2xl border gap-1 h-11",
                    theme === 'dark' ? "bg-slate-950/30 border-white/5" : "bg-purple-950/5 border-purple-50"
                  )}>
                    <button
                      onClick={() => {
                        triggerHaptic();
                        setTheme('light');
                      }}
                      className={cn(
                        "flex-1 h-full rounded-xl text-[10px] font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer",
                        theme === 'light'
                          ? "bg-white text-amber-600 shadow-3xs"
                          : "text-purple-300/40"
                      )}
                    >
                      <Sun className="w-3.5 h-3.5 text-amber-500" />
                      <span className="uppercase text-[9px]">Light</span>
                    </button>
                    <button
                      onClick={() => {
                        triggerHaptic();
                        setTheme('dark');
                      }}
                      className={cn(
                        "flex-1 h-full rounded-xl text-[10px] font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer",
                        theme === 'dark'
                          ? "bg-purple-600/90 text-white shadow-sm"
                          : "text-purple-950/45"
                      )}
                    >
                      <Moon className="w-3.5 h-3.5 text-purple-300" />
                      <span className="uppercase text-[9px]">Dark</span>
                    </button>
                  </div>
                </div>

                {/* Fullscreen Mode Quick Toggle */}
                <button
                  onClick={toggleFullscreen}
                  className={cn(
                    "w-full h-11 rounded-2xl flex items-center justify-between px-3.5 border transition-all text-left font-black text-xs active:scale-95 cursor-pointer",
                    theme === 'dark' ? "bg-slate-950/30 border-white/5 text-purple-300 hover:text-white" : "bg-purple-950/5 border-purple-50 text-purple-900"
                  )}
                >
                  <div className="flex items-center gap-2">
                    <Maximize className="w-3.5 h-3.5 text-purple-500" />
                    <span>{lang === 'th' ? 'แสดงผลเต็มจอ (Fullscreen)' : 'Fullscreen App Mode'}</span>
                  </div>
                  <div className={cn(
                    "text-[8px] sm:text-[9px] px-2.5 py-0.5 rounded-full font-black uppercase tracking-wider",
                    isFullscreen 
                      ? "bg-emerald-500/10 text-emerald-500 border border-emerald-500/20" 
                      : (theme === 'dark' ? "bg-slate-800 text-slate-400" : "bg-slate-100 text-slate-500")
                  )}>
                    {isFullscreen ? (lang === 'th' ? 'เปิดอยู่' : 'Active') : (lang === 'th' ? 'ปิดอยู่' : 'Inactive')}
                  </div>
                </button>

                <div className={cn(
                  "flex items-center justify-between p-1 rounded-2xl border gap-2 h-11",
                  theme === 'dark' ? "bg-slate-950/30 border-white/5" : "bg-purple-950/5 border-purple-50"
                )}>
                  <button
                    onClick={() => {
                      triggerHaptic();
                      setViewMode('teacher');
                    }}
                    className={cn(
                      "flex-1 h-full rounded-xl text-[11px] font-black font-sans flex items-center justify-center gap-1.5 transition-all text-center",
                      viewMode === 'teacher'
                        ? (theme === 'dark' ? "bg-purple-600/90 text-white shadow-sm" : "bg-white text-purple-600 shadow-3xs")
                        : "text-slate-500 dark:text-slate-400"
                    )}
                  >
                    <UserPen className="w-3.5 h-3.5" />
                    {lang === 'th' ? 'ระบบผู้สอน' : 'TEACHER'}
                  </button>
                  <button
                    onClick={() => {
                      triggerHaptic();
                      setViewMode('student');
                    }}
                    className={cn(
                      "flex-1 h-full rounded-xl text-[11px] font-black font-sans flex items-center justify-center gap-1.5 transition-all text-center",
                      viewMode === 'student'
                        ? (theme === 'dark' ? "bg-indigo-600/90 text-white shadow-sm" : "bg-white text-indigo-600 shadow-3xs")
                        : "text-slate-500 dark:text-slate-400"
                    )}
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    {lang === 'th' ? 'ระบบผู้เรียน' : 'STUDENT'}
                  </button>
                </div>

                {/* Data source link (moved from the page header) */}
                <a
                  href={spreadsheetLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    "w-full h-11 rounded-2xl flex items-center justify-between px-3.5 border transition-all text-left font-black text-xs active:scale-95 cursor-pointer",
                    theme === 'dark' ? "bg-slate-950/30 border-white/5 text-sky-300 hover:text-white" : "bg-sky-50/70 border-sky-100 text-sky-700"
                  )}
                >
                  <div className="flex items-center gap-2">
                    <Database className="w-3.5 h-3.5 text-sky-500" />
                    <span>{viewMode === 'teacher' ? 'Source: Teacher Observations' : 'Source: Student Evaluations'}</span>
                  </div>
                  <ExternalLink className="w-3 h-3 text-sky-500" />
                </a>

                {/* Logout button */}
                <button
                  onClick={() => {
                    triggerHaptic();
                    logout();
                  }}
                  className="w-full py-3 rounded-2xl bg-red-500/10 dark:bg-red-950/20 text-red-500 dark:text-red-400 font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-2 border border-red-500/15 hover:bg-red-500 hover:text-white active:scale-95 transition-all"
                >
                  <LogOut className="w-4 h-4" />
                  {lang === 'th' ? 'ออกจากระบบ' : 'Logout'}
                </button>
              </div>
            </motion.div>
          </React.Fragment>
        )}
      </AnimatePresence>
      {/* 16:00 reminder now lives in the header notification bell */}
      {/* Quick help bot (no AI): answers from the data already loaded in the app. Admins also get a shortcut to the AI chat. */}
      <div ref={quickBoundsRef} aria-hidden="true" className="fixed inset-0 pointer-events-none" />
      {(activeTab !== 'ai-chat' || isAdminEmail(user?.email)) && (
        <motion.div
          drag
          dragConstraints={quickBoundsRef}
          dragMomentum={false}
          dragElastic={0.08}
          onDragStart={() => { quickDragged.current = true; }}
          onDragEnd={() => { setTimeout(() => { quickDragged.current = false; }, 120); }}
          style={{ touchAction: 'none' }}
          className={cn("fixed right-3 lg:right-6 z-40 flex flex-col items-end gap-2", activeTab === 'ai-chat' ? "bottom-44 lg:bottom-28" : "bottom-24 lg:bottom-6")}>
          {quickOpen && (() => {
            const th = lang === 'th';
            const R: any[] = rows as any[];
            const norm = (s: string) => String(s || '').toLowerCase().replace(/\b(mr|mrs|ms|miss|dr)\b\.?/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
            const isThai = (s: string) => /[฀-๿]/.test(s);
            const thaiShort = (n: string) => 'ครู' + n.replace(/^(นางสาว|น\.ส\.|นาย|นาง|ครู|ดร\.?|อาจารย์)\s*/, '').trim().split(/\s+/)[0];
            const shortName = (n: string) => (isThai(n) ? thaiShort(n) : n);
            const dayOrder = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์'];
            const dayEn: Record<string, string> = { 'จันทร์': 'Mon', 'อังคาร': 'Tue', 'พุธ': 'Wed', 'พฤหัส': 'Thu', 'ศุกร์': 'Fri' };
            const dLabel = (k: string) => (th ? (k === 'พฤหัส' ? 'พฤหัสบดี' : k) : (dayEn[k] || k));
            const todayKey = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์'][new Date().getDay()];
            const count = (idx: number) => {
              const mp = new Map<string, number>();
              R.forEach(r => { const k = String(r[idx] || '').trim(); if (k) mp.set(k, (mp.get(k) || 0) + 1); });
              return Array.from(mp.entries()).sort((a, b) => b[1] - a[1]);
            };
            const dates: string[] = R.map(r => normalizeDateStr(String(r[dateIdx] || ''))).filter((d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
            const info = missingEvalInfo;
            const slotText = (x: any) => x.slots.map((sl: any) => (th ? 'คาบ ' : 'P') + sl.p + (sl.co ? ' ' + sl.co : '')).join(', ');
            // ---- schedule records from the schedule sheet ----
            const sv: any[][] = (((scheduleData as any)?.values) || []) as any[][];
            const sh: string[] = (sv[0] || []).map((h: any) => String(h || '').trim());
            const ix = (re: RegExp) => sh.findIndex((h: string) => re.test(h));
            const nI = ix(/ชื่อ-?สกุล|ชื่อครู|teacher|name/i), dI = ix(/^(วัน|day)/i), tyI = ix(/ประเภท|type/i), pI = ix(/คาบ|period/i);
            const tmI = ix(/เวลา|time/i), cI = ix(/^(ชั้น|class)/i), cdI = ix(/รหัสวิชา/), sjI = ix(/ชื่อวิชา|subject/i);
            type Rec = { name: string; day: string; p: number; time: string; cls: string; subj: string; code: string; teach: boolean };
            const recs: Rec[] = [];
            if (nI !== -1 && dI !== -1 && pI !== -1) {
              sv.slice(1).forEach((r: any[]) => {
                const name = String(r?.[nI] ?? '').trim();
                if (!name) return;
                const ty = tyI === -1 ? '' : String(r?.[tyI] ?? '').trim();
                recs.push({
                  name,
                  day: String(r?.[dI] ?? '').replace(/^วัน/, '').trim(),
                  p: parseInt(String(r?.[pI] ?? '')) || 0,
                  time: tmI === -1 ? '' : String(r?.[tmI] ?? '').trim(),
                  cls: cI === -1 ? '' : String(r?.[cI] ?? '').trim(),
                  subj: sjI === -1 ? '' : String(r?.[sjI] ?? '').trim(),
                  code: cdI === -1 ? '' : String(r?.[cdI] ?? '').trim(),
                  teach: !ty || ty === 'สอน',
                });
              });
            }
            const names = Array.from(new Set(recs.map(r => r.name))).sort((a, b) => (Number(isThai(a)) - Number(isThai(b))) || a.localeCompare(b));
            const classes = Array.from(new Set(recs.filter(r => r.teach && r.cls).map(r => r.cls))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
            const coMap = new Map<string, string[]>();
            recs.forEach(r => {
              if (!r.teach || !isThai(r.name) || !r.code.includes('*')) return;
              const k = r.day + '|' + r.p + '|' + r.cls;
              const a = coMap.get(k) || [];
              const sn = thaiShort(r.name);
              if (!a.includes(sn)) a.push(sn);
              coMap.set(k, a);
            });
            const coOf = (r: Rec) => (isThai(r.name) ? '' : (coMap.get(r.day + '|' + r.p + '|' + r.cls) || []).join(', '));
            const cleanCode = (c: string) => c.replace(/\*+\s*$/, '').trim();
            const daysSel = (dk: string) => (dk === 'all' ? dayOrder : [dk === 'today' ? todayKey : dk]);
            // ---- which question? (typed text is parsed into the same kinds as the buttons) ----
            const qs: [string, string][] = [
              ['missing', th ? 'วันนี้ใครยังไม่ถูกประเมิน' : 'Who is not yet evaluated today?'],
              ['today', th ? 'ตารางสอนครูต่างชาติวันนี้' : 'Foreign teachers scheduled today'],
              ['tSched', th ? 'ตารางสอนของครู…' : 'Teacher timetable…'],
              ['tFree', th ? 'คาบว่างของครู…' : 'Free periods of…'],
              ['tCo', th ? 'ครูคู่สอนของ…' : 'Co-teacher of…'],
              ['tEval', th ? 'ครู… ถูกประเมินล่าสุดเมื่อไหร่' : 'Latest evaluation of…'],
              ['cSched', th ? 'ห้องเรียน… เรียนอะไรบ้าง' : 'Class timetable…'],
              ['times', th ? 'เวลาของแต่ละคาบ' : 'Period times'],
              ['total', th ? 'ประเมินไปแล้วกี่ครั้ง' : 'How many evaluations in total?'],
              ['month', th ? 'เดือนนี้ประเมินกี่ครั้ง' : 'Evaluations this month'],
              ['byTeacher', th ? 'แต่ละคนถูกประเมินกี่ครั้ง' : 'Evaluations per person'],
              ['byEvaluator', th ? 'ผู้ประเมินแต่ละคนประเมินกี่ครั้ง' : 'Evaluations per evaluator'],
              ['last', th ? 'ประเมินครั้งล่าสุดเมื่อไหร่' : 'When was the latest evaluation?'],
            ];
            let kind: string | null = quickQ;
            let tName = quickTeacher, cls = quickClass, dayK = quickDay;
            let unknown = false;
            if (quickAsk) {
              const tx = quickAsk.toLowerCase();
              const cm = quickAsk.match(/(\d)\s*\/\s*(\d{1,2})/);
              cls = cm ? cm[1] + '/' + cm[2] : '';
              dayK = tx.includes('วันนี้') || tx.includes('today') ? 'today' : (dayOrder.find(k => tx.includes(k)) || 'all');
              let best = '', bestLen = 0;
              names.forEach(n => {
                const toks = isThai(n) ? [thaiShort(n).replace(/^ครู/, '')] : norm(n).split(' ').filter(w => w.length >= 3);
                toks.forEach(w => { if (w && tx.includes(w.toLowerCase()) && w.length > bestLen) { best = n; bestLen = w.length; } });
              });
              tName = best;
              const wantFree = /ว่าง|free/.test(tx), wantCo = /คู่|ร่วม|co-?teach|partner/.test(tx), wantTime = /เวลา|กี่โมง|time/.test(tx), wantEval = /ประเมิน|evaluat/.test(tx);
              if (tName && wantFree) kind = 'tFree';
              else if (tName && wantCo) kind = 'tCo';
              else if (tName && wantEval) kind = 'tEval';
              else if (tName) kind = 'tSched';
              else if (cls) kind = 'cSched';
              else if (wantTime) kind = 'times';
              else if (/ใครยังไม่|ยังไม่ถูกประเมิน|not yet/.test(tx)) kind = 'missing';
              else if (/กี่ครั้ง|how many/.test(tx)) kind = 'total';
              else { kind = null; unknown = true; }
            }
            let lines: string[] = [];
            const dayLabel = (th ? 'วันที่ ' : 'Date ') + selectedDailyDate;
            const needTeacher = ['tSched', 'tFree', 'tCo', 'tEval'].includes(kind || '');
            const needClass = kind === 'cSched';
            if (unknown && isAdminEmail(user?.email)) {
              lines = [];
            } else if (unknown) {
              lines = [th ? 'ยังไม่เข้าใจคำถาม ลองพิมพ์ชื่อครู ห้อง (เช่น 1/2) หรือวัน หรือเลือกจากปุ่มด้านบน' : 'Sorry, I did not understand. Try a teacher name, a class (e.g. 1/2) or a day, or use the buttons.'];
            } else if (needTeacher && !tName) {
              lines = [th ? 'เลือกครูก่อน' : 'Please choose a teacher.'];
            } else if (needClass && !cls) {
              lines = [th ? 'เลือกห้องเรียนก่อน' : 'Please choose a class.'];
            } else if (kind === 'missing') {
              if (!info) lines = [th ? 'ไม่มีข้อมูลตารางสอนของวันนี้ (ใช้ได้ในโหมดครู)' : 'No schedule data for this day (teacher mode only).'];
              else if (info.missing.length === 0) lines = [dayLabel, (th ? 'ประเมินครบแล้ว ' : 'All evaluated ') + info.done.length + '/' + info.total];
              else lines = [dayLabel, ...info.missing.map((x: any) => x.name + ': ' + slotText(x))];
            } else if (kind === 'today') {
              if (!info || info.all.length === 0) lines = [th ? 'วันนี้ไม่มีครูต่างชาติที่มีคาบสอน' : 'No foreign teachers scheduled.'];
              else lines = [dayLabel, ...info.all.map((x: any) => (x.done ? '✅ ' : '⏳ ') + x.name + ': ' + slotText(x))];
            } else if (kind === 'tSched') {
              daysSel(dayK).forEach(k => {
                const items = recs.filter(r => r.name === tName && r.teach && r.day.startsWith(k)).sort((a, b) => a.p - b.p);
                if (items.length) lines.push(dLabel(k) + ': ' + items.map(r => (th ? 'คาบ ' : 'P') + r.p + (r.cls ? ' ' + r.cls : '') + (r.code ? ' ' + cleanCode(r.code) : '') + (coOf(r) ? ' · ' + coOf(r) : '')).join(' | '));
              });
              lines = [shortName(tName), ...(lines.length ? lines : [th ? 'ไม่พบคาบสอนในวันที่เลือก' : 'No classes on the selected day.'])];
            } else if (kind === 'tFree') {
              daysSel(dayK).forEach(k => {
                const used = new Set(recs.filter(r => r.name === tName && r.day.startsWith(k)).map(r => r.p));
                const free = [1, 2, 3, 4, 5, 6, 7, 8].filter(p => !used.has(p));
                lines.push(dLabel(k) + ': ' + (free.length ? free.map(p => (th ? 'คาบ ' : 'P') + p).join(', ') : (th ? 'ไม่มีคาบว่าง' : 'none')));
              });
              lines = [shortName(tName), ...lines];
            } else if (kind === 'tCo') {
              const mine = recs.filter(r => r.name === tName && r.teach);
              if (isThai(tName)) {
                mine.filter(r => r.code.includes('*')).sort((a, b) => dayOrder.findIndex(k => a.day.startsWith(k)) - dayOrder.findIndex(k => b.day.startsWith(k)) || a.p - b.p).forEach(r => {
                  const fo = Array.from(new Set(recs.filter(x => x.teach && !isThai(x.name) && x.day === r.day && x.p === r.p && x.cls === r.cls).map(x => x.name)));
                  lines.push(r.day + ' ' + (th ? 'คาบ ' : 'P') + r.p + ' ' + r.cls + ': ' + (fo.join(', ') || '-'));
                });
              } else {
                mine.sort((a, b) => dayOrder.findIndex(k => a.day.startsWith(k)) - dayOrder.findIndex(k => b.day.startsWith(k)) || a.p - b.p).forEach(r => {
                  lines.push(r.day + ' ' + (th ? 'คาบ ' : 'P') + r.p + ' ' + r.cls + ': ' + (coOf(r) || '-'));
                });
              }
              lines = [shortName(tName), ...(lines.length ? lines : [th ? 'ไม่พบข้อมูลคู่สอน' : 'No co-teaching data.'])];
            } else if (kind === 'tEval') {
              const key = norm(tName);
              const mineRows = key ? R.filter(r => { const ev = norm(String(r[coTeacherIdx] || '')); return ev && (ev === key || ev.includes(key) || key.includes(ev)); }) : [];
              const ds = mineRows.map(r => normalizeDateStr(String(r[dateIdx] || ''))).filter((d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
              lines = [shortName(tName), (th ? 'ถูกประเมิน ' : 'Evaluated ') + mineRows.length + (th ? ' ครั้ง' : ' time(s)') + (ds.length ? (th ? ' · ล่าสุด ' : ' · latest ') + ds[ds.length - 1] : '')];
            } else if (kind === 'cSched') {
              daysSel(dayK).forEach(k => {
                const items = recs.filter(r => r.teach && r.cls === cls && r.day.startsWith(k)).sort((a, b) => a.p - b.p);
                if (items.length) lines.push(dLabel(k) + ': ' + items.map(r => (th ? 'คาบ ' : 'P') + r.p + ' ' + (cleanCode(r.code) || r.subj) + ' (' + shortName(r.name) + ')').join(' | '));
              });
              lines = [(th ? 'ห้อง ' : 'Class ') + cls, ...(lines.length ? lines : [th ? 'ไม่พบคาบเรียนในวันที่เลือก' : 'No classes on the selected day.'])];
            } else if (kind === 'times') {
              const mp = new Map<number, string>();
              recs.forEach(r => { if (r.p && r.time && !mp.has(r.p)) mp.set(r.p, r.time); });
              lines = Array.from(mp.entries()).sort((a, b) => a[0] - b[0]).map(([p, tm]) => (th ? 'คาบ ' : 'P') + p + ': ' + tm);
            } else if (kind === 'total') {
              lines = [(th ? 'ทั้งหมด ' : 'Total: ') + R.length + (th ? ' ครั้ง' : '')];
            } else if (kind === 'month') {
              const now = new Date();
              const ym = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
              lines = [(th ? 'เดือนนี้ ' : 'This month: ') + dates.filter(d => d.slice(0, 7) === ym).length + (th ? ' ครั้ง' : '')];
            } else if (kind === 'byTeacher') {
              lines = count(coTeacherIdx).map(([k, n]) => k + ': ' + n + (th ? ' ครั้ง' : ''));
            } else if (kind === 'byEvaluator') {
              lines = count(evaluatorIdx).map(([k, n]) => k + ': ' + n + (th ? ' ครั้ง' : ''));
            } else if (kind === 'last') {
              const d = dates[dates.length - 1];
              lines = d ? [(th ? 'ล่าสุดวันที่ ' : 'Latest: ') + d + ' (' + dates.filter(x => x === d).length + (th ? ' ครั้งในวันนั้น)' : ' that day)')] : [];
            }
            const hasAnswer = !!(kind || unknown);
            if (hasAnswer && lines.length === 0 && !(unknown && isAdminEmail(user?.email))) lines = [th ? 'ยังไม่มีข้อมูล' : 'No data yet.'];
            const selCls = cn("rounded-xl border px-2 py-1 text-[11px] font-bold outline-none max-w-full", theme === 'dark' ? "bg-slate-800 border-slate-600 text-slate-100" : "bg-white border-purple-200 text-slate-800");
            const showDay = ['tSched', 'tFree', 'cSched'].includes(quickQ || '') && !quickAsk;
            return (
              <div data-solid="chat" className={cn("w-[min(92vw,22rem)] max-h-[70vh] overflow-y-auto rounded-3xl border shadow-xl p-3 space-y-2", theme === 'dark' ? "bg-slate-900 border-slate-700 text-slate-100" : "bg-white border-purple-100 text-slate-800")}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-xs flex items-center gap-1">{isAdminEmail(user?.email) && <Sparkles className="w-3.5 h-3.5 text-purple-500" />}{th ? 'ถามด่วน' : 'Quick help'}{isAdminEmail(user?.email) && <span className="px-1.5 py-0.5 rounded-md bg-purple-600 text-white text-[9px] font-black">AI</span>}</span>
                  <div className="flex items-center gap-1.5">
                    {isAdminEmail(user?.email) && (
                      <button type="button" onClick={() => { setQuickOpen(false); setActiveTab('ai-chat'); }} className="px-2.5 py-1 rounded-full bg-purple-600 text-white text-[11px] font-black active:scale-95"><span className="inline-flex items-center gap-1"><Bot className="w-3.5 h-3.5" />{th ? 'ถาม AI' : 'Ask AI'}</span></button>
                    )}
                    <button type="button" onClick={() => setQuickOpen(false)} className="text-xs font-black px-2 opacity-60 hover:opacity-100" aria-label="Close">✕</button>
                  </div>
                </div>
                {isAdminEmail(user?.email) ? (
                  <p className={cn("text-[10.5px] leading-snug font-bold rounded-xl px-2.5 py-1.5", theme === 'dark' ? "bg-slate-800 text-slate-300" : "bg-purple-50 text-purple-800")}>
                    {th ? 'ถามเรื่องตารางสอน คาบว่าง ครูคู่สอน เวลาคาบ และจำนวนการประเมิน ตอบจากข้อมูลในชีทโดยตรง ส่วนคำถามอื่นๆ ให้ AI ช่วยตอบ (ส่งข้อมูลตารางสอนและผลประเมินของภาคเรียนที่เลือกให้ AI ประกอบการตอบ) AI อาจตอบผิดได้ ควรตรวจสอบก่อนใช้งาน' : 'Timetable, free periods, co-teachers, period times and evaluation counts are answered straight from the sheets. Anything else is answered by AI, which receives the selected semester\'s schedule and evaluation data. AI can be wrong, so double-check before relying on it.'}
                  </p>
                ) : (
                  <p className={cn("text-[10.5px] leading-snug font-bold rounded-xl px-2.5 py-1.5", theme === 'dark' ? "bg-slate-800 text-slate-300" : "bg-purple-50 text-purple-800")}>
                  {th
                    ? 'ตอบจากข้อมูลในชีทตารางสอนและชีทการประเมินของภาคเรียนที่เลือกเท่านั้น เช่น ตารางสอน คาบว่าง ครูคู่สอน เวลาคาบ และจำนวนการประเมิน ไม่ใช้ AI และไม่แสดงคะแนนหรือความคิดเห็นรายบุคคล'
                    : 'Answers come only from the schedule and evaluation sheets of the selected semester: timetables, free periods, co-teachers, period times and evaluation counts. No AI, and no individual scores or comments.'}
                </p>
                )}
                <form className="flex gap-1.5" onSubmit={(ev) => { ev.preventDefault(); if (quickInput.trim()) { setQuickAsk(quickInput.trim()); setQuickQ(null); } }}>
                  <input value={quickInput} onChange={(ev) => setQuickInput(ev.target.value)} placeholder={isAdminEmail(user?.email) ? (th ? 'ถามได้ทุกเรื่อง เช่น ห้อง 1/2 วันพุธ หรือร่างข้อความ' : 'Ask anything, e.g. class 1/2 Wednesday') : (th ? 'พิมพ์ถาม เช่น ห้อง 1/2 วันพุธ' : 'Type, e.g. class 1/2 Wednesday')} className={cn("flex-1 min-w-0 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold outline-none", theme === 'dark' ? "bg-slate-800 border-slate-600 text-slate-100" : "bg-white border-purple-200 text-slate-800")} />
                  <button type="submit" className="px-3 py-1.5 rounded-xl bg-purple-600 text-white text-[11px] font-black active:scale-95">{th ? 'ถาม' : 'Ask'}</button>
                </form>
                <select
                  value={quickAsk ? '' : (quickQ || '')}
                  onChange={(ev) => { setQuickQ(ev.target.value || null); setQuickAsk(''); }}
                  className={cn("w-full rounded-xl border px-2.5 py-1.5 text-[11px] font-bold outline-none", theme === 'dark' ? "bg-slate-800 border-slate-600 text-slate-100" : "bg-white border-purple-200 text-slate-800")}
                >
                  <option value="">{th ? 'เลือกจากตัวอย่างคำถาม…' : 'Pick an example question…'}</option>
                  {qs.map(([id, label]) => (
                    <option key={id} value={id}>{label}</option>
                  ))}
                </select>
                {!quickAsk && (['tSched', 'tFree', 'tCo', 'tEval'].includes(quickQ || '') || quickQ === 'cSched') && (
                  <div className="flex flex-wrap gap-1.5">
                    {quickQ === 'cSched' ? (
                      <select value={quickClass} onChange={(ev) => setQuickClass(ev.target.value)} className={selCls}>
                        <option value="">{th ? 'เลือกห้อง' : 'Choose class'}</option>
                        {classes.map(c => (<option key={c} value={c}>{c}</option>))}
                      </select>
                    ) : (
                      <select value={quickTeacher} onChange={(ev) => setQuickTeacher(ev.target.value)} className={selCls}>
                        <option value="">{th ? 'เลือกครู' : 'Choose teacher'}</option>
                        {names.map(n => (<option key={n} value={n}>{shortName(n)}</option>))}
                      </select>
                    )}
                    {showDay && (
                      <select value={quickDay} onChange={(ev) => setQuickDay(ev.target.value)} className={selCls}>
                        <option value="today">{th ? 'วันนี้' : 'Today'}</option>
                        <option value="all">{th ? 'ทั้งสัปดาห์' : 'Whole week'}</option>
                        {dayOrder.map(k => (<option key={k} value={k}>{dLabel(k)}</option>))}
                      </select>
                    )}
                  </div>
                )}
                {hasAnswer && lines.length > 0 && (
                  <div className={cn("rounded-2xl p-2.5 text-[11px] font-bold space-y-1", theme === 'dark' ? "bg-slate-800" : "bg-slate-50")}>
                    {lines.map((l, i) => (<div key={i}>{l}</div>))}
                  </div>
                )}
                {unknown && !!quickAsk && isAdminEmail(user?.email) && (
                  <QuickAiAnswer question={quickAsk} lang={lang} theme={theme} semester={chatbotSemester} ctx={{ semester: semesterLabel(selectedSemester, lang), teacherEvaluation: teacherData || null, studentEvaluation: studentData || null, schedule: scheduleData || null, newsAnnouncements: news || null }} />
                )}
              </div>
            );
          })()}
          <>
            <style>{`.wl-orb{background:none;border:none;cursor:grab;padding:0;display:block;-webkit-tap-highlight-color:transparent}
.wl-orb .bloom-container{position:relative;transition:all .2s ease-in-out;display:flex;align-items:center;gap:9px;padding:5px 17px 5px 5px;border-radius:999px;background:linear-gradient(60deg,rgba(221,214,254,.62) 0%,rgba(252,231,243,.62) 100%);-webkit-backdrop-filter:blur(12px) saturate(160%);backdrop-filter:blur(12px) saturate(160%);border:1px solid rgba(255,255,255,.75);box-shadow:rgba(167,139,250,.32) 0 8px 22px,inset 0 1px 2px rgba(255,255,255,.9)}
.dark .wl-orb .bloom-container{background:linear-gradient(60deg,rgba(139,92,246,.32) 0%,rgba(236,72,153,.26) 100%);border-color:rgba(255,255,255,.22);box-shadow:rgba(139,92,246,.35) 0 8px 22px,inset 0 1px 2px rgba(255,255,255,.25)}
.wl-orb .pill-label{font-size:14px;font-weight:700;letter-spacing:.01em;white-space:nowrap;color:#7c3aed;text-shadow:0 1px 0 rgba(255,255,255,.7);pointer-events:none;user-select:none}
.dark .wl-orb .pill-label{color:#f3e8ff;text-shadow:none}
.dark .wl-orb .button-container-main{border-color:rgba(255,255,255,.4);box-shadow:inset 0 0 6px rgba(236,72,153,.25)}
.wl-orb .button-container-main{width:40px;flex-shrink:0;aspect-ratio:1;border-radius:50%;overflow:hidden;position:relative;display:grid;place-content:center;border:2px solid rgba(255,255,255,.7);box-shadow:inset 0 0 6px rgba(167,139,250,.25);transform:rotate(-45deg);transition:all .5s ease-in-out}
.wl-orb .button-inner{height:26px;aspect-ratio:1;border-radius:50%;position:relative;box-shadow:rgba(167,139,250,.35) -4px 3px 6px 0;transition:all .5s ease-in-out}
.wl-orb .back{position:absolute;inset:0;border-radius:50%;background:linear-gradient(60deg,rgb(221,214,254) 0%,rgb(252,231,243) 100%)}
.wl-orb .front{position:absolute;inset:3px;border-radius:50%;background:linear-gradient(60deg,rgb(167,139,250) 0%,rgb(249,168,212) 100%);display:grid;place-content:center}
.wl-orb .svg{stroke:#fff;fill:none;opacity:.9;width:13px;height:13px;transform:rotate(45deg);transition:all .2s ease-in}
.wl-orb .button-glass{position:absolute;inset:0;background:linear-gradient(90deg,rgba(255,255,255,0) 0%,rgba(255,255,255,.888) 100%);transform:translate(0%,-50%) rotate(0deg);transform-origin:bottom center;transition:all .5s ease-in-out}
.wl-orb .bloom{height:1px;width:1px;position:absolute;background:white}
.wl-orb .bloom1{top:4px;right:8px;box-shadow:rgba(255,255,255,.8) 0 0 4px 4px,rgba(255,255,255,.8) 0 0 8px 8px}
.wl-orb .bloom2{bottom:4px;left:8px;box-shadow:rgba(255,255,255,.4) 0 0 4px 4px,rgba(255,255,255,.4) 0 0 12px 8px}
.wl-orb .bloom-container:hover{transform:scale(1.1)}
.wl-orb .bloom-container:hover .button-glass{transform:translate(0%,-40%)}
.wl-orb .bloom-container:hover .svg{opacity:1;filter:drop-shadow(0 0 4px white)}
.wl-orb:active{cursor:grabbing}
.wl-orb .bloom-container:active{transform:scale(.92)}
.wl-orb .bloom-container:active .button-inner{transform:scale(1.2)}`}</style>
            <div
              className="flex items-center gap-2"
              onMouseEnter={() => setQuickHover(true)}
              onMouseLeave={() => setQuickHover(false)}
            >
              <AnimatePresence>
                {false && (quickHint || quickHover) && !quickOpen && (
                  <motion.span
                    key="quick-hint"
                    initial={{ opacity: 0, x: 8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 8 }}
                    transition={{ duration: 0.25 }}
                    className={cn(
                      "pointer-events-none select-none whitespace-nowrap rounded-full px-2 py-0.5 text-[9px] font-medium",
                      theme === 'dark' ? "bg-white/10 text-purple-200" : "bg-white/60 text-purple-500"
                    )}
                  >
                    {lang === 'th' ? 'ถามด่วน' : 'Ask'}
                  </motion.span>
                )}
              </AnimatePresence>
            <button
              type="button"
              onClick={() => { if (quickDragged.current) return; setQuickOpen(v => !v); }}
              className="wl-orb"
              aria-label={lang === 'th' ? 'ถามด่วน' : 'Quick help'}
              title={lang === 'th' ? 'ถามด่วน' : 'Quick help'}
            >
              <span className="bloom-container">
                <span className="button-container-main">
                  <span className="button-inner">
                    <span className="back" />
                    <span className="front"><Search className="svg" /></span>
                  </span>
                </span>
                <span className="pill-label">{isAdminEmail(user?.email) ? (lang === 'th' ? 'ถาม AI' : 'Ask AI') : (lang === 'th' ? 'ถามด่วน' : 'Ask')}</span>
              </span>
            </button>
            </div>
          </>
        </motion.div>
      )}
    </div>
  );
}
