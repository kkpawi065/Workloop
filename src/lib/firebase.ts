import { initializeApp } from 'firebase/app';
import { getAuth, signInWithPopup, GoogleAuthProvider, onAuthStateChanged, User } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

// This file is generated or provided by the platform
import firebaseConfig from '../../firebase-applet-config.json';
import { isAllowedEmail } from '../constants/access';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

const provider = new GoogleAuthProvider();
provider.addScope('https://www.googleapis.com/auth/spreadsheets');
provider.addScope('https://www.googleapis.com/auth/drive.readonly');
provider.addScope('https://www.googleapis.com/auth/userinfo.profile');
provider.addScope('https://www.googleapis.com/auth/userinfo.email');
provider.setCustomParameters({ prompt: 'select_account' });

// Flag to indicate if we are in the middle of a sign-in flow.
let isSigningIn = false;
// Cache the access token in memory with fallback to persistent localStorage
let cachedAccessToken: string | null = typeof window !== 'undefined' ? localStorage.getItem('workloop_access_token') : null;

// Google OAuth access tokens last about 1 hour and cannot be refreshed silently. A token older than this is treated as expired,
// so the sign-in screen is shown instead of an empty dashboard.
const ACCESS_TOKEN_MAX_AGE_MS = 50 * 60 * 1000;
const isAccessTokenFresh = (): boolean => {
  try {
    const at = Number(localStorage.getItem('workloop_access_token_at') || 0);
    return at > 0 && Date.now() - at < ACCESS_TOKEN_MAX_AGE_MS;
  } catch {
    return false;
  }
};

// Helper to remove all g_sheet_cache_ and workloop_ai_analysis_ localStorage keys
export const clearWorkloopCaches = () => {
  if (typeof window !== 'undefined' && window.localStorage) {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (key.startsWith('g_sheet_cache_') || key.startsWith('workloop_ai_analysis_'))) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
  }
};

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    // While a popup sign-in is running, googleSignIn stores the token itself; checking now would wrongly sign the user out.
    if (isSigningIn) return;
    if (user && !user.isAnonymous && cachedAccessToken && isAccessTokenFresh() && isAllowedEmail(user.email)) {
      if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
    } else {
      if (user) {
        await auth.signOut().catch(() => {});
      }
      cachedAccessToken = null;
      localStorage.removeItem('workloop_access_token');
      clearWorkloopCaches();
      if (onAuthFailure) onAuthFailure();
    }
  });
};

export const googleSignIn = async (): Promise<{ user: User; accessToken: string } | null> => {
  if (isSigningIn) {
    console.warn('Sign in already in progress. Ignoring duplicate request.');
    return null;
  }
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to get access token from Firebase Auth');
    }

    if (!isAllowedEmail(result.user.email)) {
      await auth.signOut().catch(() => {});
      cachedAccessToken = null;
      localStorage.removeItem('workloop_access_token');
      clearWorkloopCaches();
      const domainErr = new Error('SCHOOL_DOMAIN_ONLY');
      (domainErr as any).code = 'auth/school-domain-only';
      throw domainErr;
    }

    cachedAccessToken = credential.accessToken;
    localStorage.setItem('workloop_access_token', cachedAccessToken);
    try { localStorage.setItem('workloop_access_token_at', String(Date.now())); } catch {}
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (error: any) {
    const errorCode = error?.code || '';
    const errorMsg = error?.message || '';
    if (
      errorCode === 'auth/cancelled-popup-request' ||
      errorCode === 'auth/popup-closed-by-user' ||
      errorCode === 'auth/popup-blocked' ||
      errorMsg.includes('cancelled-popup-request') ||
      errorMsg.includes('popup-closed-by-user') ||
      errorMsg.includes('Pending promise was never set') ||
      errorMsg.includes('INTERNAL ASSERTION FAILED')
    ) {
      console.warn('Firebase login cancelled or popup event resolved:', errorMsg);
      return null;
    }
    console.error('Sign in error:', error);
    throw error;
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

let lastAuthHeaderIssue = '';
export const getLastAuthHeaderIssue = (): string => lastAuthHeaderIssue;

export const getAuthHeaders = async (): Promise<Record<string, string>> => {
  // Wait until Firebase has restored the saved session, otherwise currentUser can still be null right after the page opens.
  try {
    if (typeof (auth as any).authStateReady === 'function') {
      await Promise.race([(auth as any).authStateReady(), new Promise((resolve) => setTimeout(resolve, 5000))]);
    }
  } catch {
    // ignore, fall through to currentUser check
  }
  const currentUser = auth.currentUser;
  if (!currentUser) {
    lastAuthHeaderIssue = 'no Firebase user in this browser session (please sign in again)';
    return {};
  }
  let lastErr: any = null;
  for (const forceRefresh of [false, true]) {
    try {
      const token = await currentUser.getIdToken(forceRefresh);
      if (token) {
        lastAuthHeaderIssue = '';
        return { 'X-Firebase-Token': token };
      }
    } catch (err) {
      lastErr = err;
      console.warn('Failed to retrieve Firebase ID token (forceRefresh=' + forceRefresh + '):', err);
    }
  }
  lastAuthHeaderIssue = 'could not get Firebase ID token: ' + (lastErr?.code || lastErr?.message || 'empty token');
  return {};
};

export const logout = async () => {
  await auth.signOut();
  cachedAccessToken = null;
  localStorage.removeItem('workloop_access_token');
  try { localStorage.removeItem('workloop_access_token_at'); } catch {}
  clearWorkloopCaches();
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): FirestoreErrorInfo {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  return errInfo;
}
