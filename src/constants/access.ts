export const ALLOWED_EMAIL_DOMAINS: string[] = ['cp.ac.th'];
export const ALLOWED_EMAILS: string[] = ['kkpawi065@gmail.com'];
export const ADMIN_EMAILS: string[] = ['kkpawi065@gmail.com'];

export function isAllowedEmail(email: string | null | undefined): boolean {
  if (!email || typeof email !== 'string') return false;
  const lower = email.trim().toLowerCase();
  if (ALLOWED_EMAILS.map(e => e.toLowerCase()).includes(lower)) {
    return true;
  }
  const parts = lower.split('@');
  if (parts.length === 2) {
    const domain = parts[1];
    return ALLOWED_EMAIL_DOMAINS.map(d => d.toLowerCase()).includes(domain);
  }
  return false;
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email || typeof email !== 'string') return false;
  const lower = email.trim().toLowerCase();
  return ADMIN_EMAILS.map(e => e.toLowerCase()).includes(lower);
}

