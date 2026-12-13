import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function cleanSemesterText(str: string | undefined | null): string {
  if (!str || typeof str !== 'string') return '';
  return str
    .replace(/\(\s*การตอบกลับ[^)]*\)/g, '')
    .replace(/ภาคเรียนที่\s*\d+\/\d+/gi, '')
    .replace(/Semester\s*\d+\/\d+/gi, '')
    // Lookahead and non-digit prefix capture prevent stripping '1/2569' inside full dates (e.g., '21/1/2569') without lookbehind (Safari <16.4 compatibility)
    .replace(/(^|[^\d/])1\/2569(?![\d/])/gi, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
