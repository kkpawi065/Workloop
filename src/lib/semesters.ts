import { useState, useEffect, useMemo, useRef } from 'react';
import { collection, limit, onSnapshot, query } from 'firebase/firestore';
import { db } from './firebase';
import { fetchSpreadsheetData } from '../services/sheetsService';
import {
  Semester,
  BUILT_IN_SEMESTERS,
  LEGACY_SEMESTER_ID,
  sortSemestersDesc,
  isValidSheetId,
  isValidEvaluationFormUrl,
  isValidHttpsUrl
} from '../constants/semesters';

export function useSemesters(accessToken?: string | null) {
  const [firestoreSemesters, setFirestoreSemesters] = useState<Semester[]>([]);

  useEffect(() => {
    try {
      const semColRef = query(collection(db, 'semesters'), limit(50));
      const unsubscribe = onSnapshot(
        semColRef,
        (snapshot) => {
          const loaded: Semester[] = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data();
            const year = typeof data.year === 'number' ? data.year : parseInt(data.year, 10);
            const term = typeof data.term === 'number' ? data.term : parseInt(data.term, 10);

            if (!Number.isFinite(year) || !Number.isFinite(term) || year <= 0 || term <= 0) {
              return;
            }

            const id = docSnap.id || `${year}-${term}`;
            const teacherSheetId = typeof data.teacherSheetId === 'string' ? data.teacherSheetId : '';
            const studentSheetId = typeof data.studentSheetId === 'string' ? data.studentSheetId : '';
            const scheduleSheetId = typeof data.scheduleSheetId === 'string' ? data.scheduleSheetId : '';

            // Validate mandatory sheet IDs
            if (
              !isValidSheetId(teacherSheetId) ||
              !isValidSheetId(studentSheetId) ||
              !isValidSheetId(scheduleSheetId)
            ) {
              return;
            }

            const sem: Semester = {
              id,
              year,
              term,
              teacherSheetId,
              studentSheetId,
              scheduleSheetId,
              studentGid: data.studentGid !== undefined ? String(data.studentGid) : undefined,
              scheduleGid: data.scheduleGid !== undefined ? String(data.scheduleGid) : undefined,
              studentImagesFolderId:
                typeof data.studentImagesFolderId === 'string' ? data.studentImagesFolderId : undefined,
              teacherImagesFolderId:
                typeof data.teacherImagesFolderId === 'string' ? data.teacherImagesFolderId : undefined,
              evaluationFormUrl:
                typeof data.evaluationFormUrl === 'string' && isValidEvaluationFormUrl(data.evaluationFormUrl)
                  ? data.evaluationFormUrl.trim()
                  : undefined,
              studentFormUrl:
                typeof data.studentFormUrl === 'string' && isValidEvaluationFormUrl(data.studentFormUrl)
                  ? data.studentFormUrl.trim()
                  : undefined,
              attendanceUrl:
                typeof data.attendanceUrl === 'string' && isValidHttpsUrl(data.attendanceUrl)
                  ? data.attendanceUrl.trim()
                  : undefined,
              extraLinks: Array.isArray(data.extraLinks)
                ? data.extraLinks
                    .filter((x: any) => x && typeof x.label === 'string' && typeof x.url === 'string' && isValidHttpsUrl(x.url))
                    .slice(0, 20)
                    .map((x: any) => ({ label: x.label.trim().slice(0, 60), url: x.url.trim() }))
                : undefined,
            };
            loaded.push(sem);
          });
          setFirestoreSemesters(loaded);
        },
        (error) => {
          // Rules for the 'semesters' collection do not exist yet, swallow permission error quietly
          console.warn('Semesters collection read error (continuing with built-in list):', error);
        }
      );
      return () => unsubscribe();
    } catch (e) {
      console.warn('Failed to listen to semesters collection:', e);
    }
  }, []);

  const allSemesters = useMemo(() => {
    const map = new Map<string, Semester>();
    // Built-in list first
    for (const sem of BUILT_IN_SEMESTERS) {
      map.set(sem.id, sem);
    }
    // Firestore overrides built-ins on matching id
    for (const sem of firestoreSemesters) {
      map.set(sem.id, sem);
    }
    const list = Array.from(map.values());
    list.sort(sortSemestersDesc);
    return list;
  }, [firestoreSemesters]);

  // Hide semesters whose teacher sheet exists but has no evaluation rows yet (e.g. a future semester set up in advance).
  // A semester stays visible while it is being checked, when the check fails, and always for the built-in legacy one.
  const [emptyIds, setEmptyIds] = useState<string[]>([]);
  const probedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    allSemesters.forEach((sem) => {
      if (sem.id === LEGACY_SEMESTER_ID) return;
      const key = sem.id + '|' + sem.teacherSheetId;
      if (probedRef.current.has(key)) return;
      probedRef.current.add(key);
      fetchSpreadsheetData(accessToken, sem.teacherSheetId, undefined, false, 'teacher', sem.id)
        .then((res) => {
          if (cancelled) return;
          const checked = !!res && !res.error && !res.isMock && Array.isArray(res.values);
          if (checked && res!.values.slice(1).filter((r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== '')).length === 0) {
            setEmptyIds((prev) => (prev.includes(sem.id) ? prev : [...prev, sem.id]));
          } else {
            setEmptyIds((prev) => prev.filter((id) => id !== sem.id));
          }
        })
        .catch(() => {
          probedRef.current.delete(key);
        });
    });
    return () => {
      cancelled = true;
      // allow re-check if the effect re-runs before the responses arrive
      allSemesters.forEach((sem) => { if (sem.id !== LEGACY_SEMESTER_ID) probedRef.current.delete(sem.id + '|' + sem.teacherSheetId); });
    };
  }, [accessToken, allSemesters]);

  const semesters = useMemo(
    () => allSemesters.filter((s) => s.id === LEGACY_SEMESTER_ID || !emptyIds.includes(s.id)),
    [allSemesters, emptyIds]
  );

  const latestId = semesters[0]?.id || BUILT_IN_SEMESTERS[0].id;

  // The newest semester is always selected when the app opens; nothing is remembered between visits.
  // A semester picked by hand only lasts until the page is closed or reloaded.
  const [userChosenId, setUserChosenId] = useState<string | null>(null);

  const selectedId = useMemo(() => {
    if (userChosenId && semesters.some((s) => s.id === userChosenId)) {
      return userChosenId;
    }
    return latestId;
  }, [semesters, userChosenId, latestId]);

  const setSelectedId = (newId: string) => {
    setUserChosenId(newId);
  };

  const selected = useMemo(() => {
    return semesters.find((s) => s.id === selectedId) || semesters[0] || BUILT_IN_SEMESTERS[0];
  }, [semesters, selectedId]);

  return {
    semesters,
    allSemesters,
    selectedId,
    setSelectedId,
    selected,
    latestId,
  };
}
