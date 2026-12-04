import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from './firebase';
import {
  CorrectionRecord,
  EssayRecord,
  MistakeGroup,
  MistakeRecord,
  NotificationItem,
  PatternPractice,
  QuizAttempt,
  ReviewSchedule,
  SentenceRecord,
  StudySession,
  UserSettings,
} from '../types/domain';

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

export const DEFAULT_USER_SETTINGS = (userId: string): UserSettings => ({
  user_id: userId,
  gsat_exam_date: '',
  daily_goal: 10,
  notifications_enabled: false,
  reminder_time: '20:00',
  reminder_frequency: 'daily',
  theme_mode: 'light',
  reduced_motion: false,
  fcm_token: '',
});

export interface AllUserLearningData {
  settings: UserSettings;
  sentences: SentenceRecord[];
  essays: EssayRecord[];
  corrections: CorrectionRecord[];
  mistakes: MistakeRecord[];
  mistakeGroups: MistakeGroup[];
  quizAttempts: QuizAttempt[];
  reviewSchedules: ReviewSchedule[];
  studySessions: StudySession[];
  notifications: NotificationItem[];
  patternPractices: PatternPractice[];
}

export async function ensureUserProfile(user: {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}): Promise<void> {
  const userPath = `users/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', user.uid));
    if (!snap.exists()) {
      await setDoc(doc(db, 'users', user.uid), {
        uid: user.uid,
        displayName: (user.displayName || '學測戰士').slice(0, 120),
        photoURL: (user.photoURL || '').slice(0, 500),
        role: 'student',
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', user.uid), {
        displayName: (user.displayName || '學測戰士').slice(0, 120),
        photoURL: (user.photoURL || '').slice(0, 500),
        updated_at: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }

  const piiPath = `users/${user.uid}/private/profile`;
  try {
    const piiSnap = await getDoc(doc(db, 'users', user.uid, 'private', 'profile'));
    if (!piiSnap.exists()) {
      await setDoc(doc(db, 'users', user.uid, 'private', 'profile'), {
        uid: user.uid,
        email: (user.email || 'unknown@example.com').slice(0, 200),
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, piiPath);
  }
}

async function queryUserCollection<T>(colName: string, userId: string): Promise<T[]> {
  try {
    const q = query(collection(db, colName), where('user_id', '==', userId));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const normalizeTs = (val: unknown): string => {
        if (typeof val === 'string') return val;
        if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
          return (val as { toDate: () => Date }).toDate().toISOString();
        }
        return new Date().toISOString();
      };
      return {
        ...data,
        created_at: normalizeTs(data.created_at),
        updated_at: normalizeTs(data.updated_at),
      } as unknown as T;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, colName);
  }
}

export async function loadAllUserData(userId: string): Promise<AllUserLearningData> {
  let settings = DEFAULT_USER_SETTINGS(userId);
  try {
    const sSnap = await getDoc(doc(db, 'user_settings', userId));
    if (sSnap.exists()) {
      const d = sSnap.data() as UserSettings;
      settings = { ...settings, ...d };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `user_settings/${userId}`);
  }

  const [
    sentences,
    essays,
    corrections,
    mistakes,
    mistakeGroups,
    quizAttempts,
    reviewSchedules,
    studySessions,
    notifications,
    patternPractices,
  ] = await Promise.all([
    queryUserCollection<SentenceRecord>('sentences', userId),
    queryUserCollection<EssayRecord>('essay_records', userId),
    queryUserCollection<CorrectionRecord>('corrections', userId),
    queryUserCollection<MistakeRecord>('mistakes', userId),
    queryUserCollection<MistakeGroup>('mistake_groups', userId),
    queryUserCollection<QuizAttempt>('quiz_attempts', userId),
    queryUserCollection<ReviewSchedule>('review_schedules', userId),
    queryUserCollection<StudySession>('study_sessions', userId),
    queryUserCollection<NotificationItem>('notifications', userId),
    queryUserCollection<PatternPractice>('pattern_practices', userId),
  ]);

  return {
    settings,
    sentences,
    essays,
    corrections,
    mistakes,
    mistakeGroups,
    quizAttempts,
    reviewSchedules,
    studySessions,
    notifications,
    patternPractices,
  };
}

export async function saveUserSettingsToFirestore(settings: UserSettings): Promise<void> {
  const path = `user_settings/${settings.user_id}`;
  try {
    const existing = await getDoc(doc(db, 'user_settings', settings.user_id));
    if (!existing.exists()) {
      await setDoc(doc(db, 'user_settings', settings.user_id), {
        user_id: settings.user_id,
        gsat_exam_date: (settings.gsat_exam_date || '').slice(0, 20),
        daily_goal: Math.max(1, Math.min(100, settings.daily_goal || 10)),
        notifications_enabled: Boolean(settings.notifications_enabled),
        reminder_time: (settings.reminder_time || '20:30').slice(0, 10),
        reminder_frequency: settings.reminder_frequency || 'daily',
        theme_mode: settings.theme_mode || 'light',
        reduced_motion: Boolean(settings.reduced_motion),
        fcm_token: (settings.fcm_token || '').slice(0, 500),
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'user_settings', settings.user_id), {
        gsat_exam_date: (settings.gsat_exam_date || '').slice(0, 20),
        daily_goal: Math.max(1, Math.min(100, settings.daily_goal || 10)),
        notifications_enabled: Boolean(settings.notifications_enabled),
        reminder_time: (settings.reminder_time || '20:30').slice(0, 10),
        reminder_frequency: settings.reminder_frequency || 'daily',
        theme_mode: settings.theme_mode || 'light',
        reduced_motion: Boolean(settings.reduced_motion),
        fcm_token: (settings.fcm_token || '').slice(0, 500),
        updated_at: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function uploadImageToFirebaseStorage(
  userId: string,
  file: File
): Promise<{ storagePath: string; downloadUrl: string }> {
  const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`.slice(0, 120);
  const storagePath = `users/${userId}/uploads/${safeName}`;
  const storageRef = ref(storage, storagePath);
  await uploadBytes(storageRef, file, { contentType: file.type });
  const downloadUrl = await getDownloadURL(storageRef);
  return { storagePath, downloadUrl };
}

export async function persistCorrectionBundleToFirestore(params: {
  sentence: SentenceRecord;
  correction: CorrectionRecord;
  mistakes: MistakeRecord[];
  schedules: ReviewSchedule[];
  groups: MistakeGroup[];
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'sentences', params.sentence.sentence_id), {
      ...params.sentence,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
    batch.set(doc(db, 'corrections', params.correction.correction_id), {
      ...params.correction,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
    for (const m of params.mistakes) {
      batch.set(doc(db, 'mistakes', m.mistake_id), {
        ...m,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }
    for (const s of params.schedules) {
      batch.set(doc(db, 'review_schedules', s.schedule_id), {
        ...s,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }
    await batch.commit();

    // Sync mistake_groups individually (create or update)
    for (const grp of params.groups) {
      const grpRef = doc(db, 'mistake_groups', grp.group_id);
      const existing = await getDoc(grpRef);
      if (!existing.exists()) {
        await setDoc(grpRef, {
          ...grp,
          mistake_ids: (grp.mistake_ids ?? []).slice(0, 200),
          source_types: (grp.source_types ?? []).slice(0, 10),
          title_zh: (grp.title_zh || '').slice(0, 200),
          created_at: serverTimestamp(),
          updated_at: serverTimestamp(),
        });
      } else {
        await updateDoc(grpRef, {
          mistake_ids: (grp.mistake_ids ?? []).slice(0, 200),
          source_types: (grp.source_types ?? []).slice(0, 10),
          total_occurrences: grp.total_occurrences ?? 0,
          title_zh: (grp.title_zh || '').slice(0, 200),
          updated_at: serverTimestamp(),
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'corrections_bundle');
  }
}

export async function persistEssayBundleToFirestore(params: {
  essay: EssayRecord;
  mistakes: MistakeRecord[];
  schedules: ReviewSchedule[];
  groups: MistakeGroup[];
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'essay_records', params.essay.essay_id), {
      ...params.essay,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
    for (const m of params.mistakes) {
      batch.set(doc(db, 'mistakes', m.mistake_id), {
        ...m,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }
    for (const s of params.schedules) {
      batch.set(doc(db, 'review_schedules', s.schedule_id), {
        ...s,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }
    await batch.commit();

    for (const grp of params.groups) {
      const grpRef = doc(db, 'mistake_groups', grp.group_id);
      const existing = await getDoc(grpRef);
      if (!existing.exists()) {
        await setDoc(grpRef, {
          ...grp,
          mistake_ids: (grp.mistake_ids ?? []).slice(0, 200),
          source_types: (grp.source_types ?? []).slice(0, 10),
          title_zh: (grp.title_zh || '').slice(0, 200),
          created_at: serverTimestamp(),
          updated_at: serverTimestamp(),
        });
      } else {
        await updateDoc(grpRef, {
          mistake_ids: (grp.mistake_ids ?? []).slice(0, 200),
          source_types: (grp.source_types ?? []).slice(0, 10),
          total_occurrences: grp.total_occurrences ?? 0,
          title_zh: (grp.title_zh || '').slice(0, 200),
          updated_at: serverTimestamp(),
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'essay_records');
  }
}

export async function persistQuizAttemptAndReviewToFirestore(params: {
  attempt: QuizAttempt;
  updatedMistake: MistakeRecord;
  updatedSchedule: Omit<ReviewSchedule, 'created_at' | 'updated_at'>;
  session: StudySession;
}): Promise<void> {
  try {
    await setDoc(doc(db, 'quiz_attempts', params.attempt.attempt_id), {
      ...params.attempt,
      created_at: serverTimestamp(),
    });

    await updateDoc(doc(db, 'mistakes', params.updatedMistake.mistake_id), {
      mastery_level: params.updatedMistake.mastery_level,
      review_status: params.updatedMistake.review_status,
      stability: params.updatedMistake.stability,
      difficulty: params.updatedMistake.difficulty,
      correct_dates: (params.updatedMistake.correct_dates ?? []).slice(0, 30),
      completed_typing: Boolean(params.updatedMistake.completed_typing),
      completed_application: Boolean(params.updatedMistake.completed_application),
      completed_modes: (params.updatedMistake.completed_modes ?? []).slice(0, 10),
      mistake_count: params.updatedMistake.mistake_count,
      last_reviewed_at: params.updatedMistake.last_reviewed_at,
      next_review_at: params.updatedMistake.next_review_at,
      group_id: params.updatedMistake.group_id,
      updated_at: serverTimestamp(),
    });

    const schedRef = doc(db, 'review_schedules', params.updatedSchedule.schedule_id);
    const schedSnap = await getDoc(schedRef);
    if (!schedSnap.exists()) {
      await setDoc(schedRef, {
        ...params.updatedSchedule,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    } else {
      await updateDoc(schedRef, {
        next_review_at: params.updatedSchedule.next_review_at,
        interval_days: params.updatedSchedule.interval_days,
        stability: params.updatedSchedule.stability,
        difficulty: params.updatedSchedule.difficulty,
        retrievability: params.updatedSchedule.retrievability,
        status: params.updatedSchedule.status,
        updated_at: serverTimestamp(),
      });
    }

    const sessRef = doc(db, 'study_sessions', params.session.session_id);
    const sessSnap = await getDoc(sessRef);
    if (!sessSnap.exists()) {
      await setDoc(sessRef, {
        ...params.session,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    } else {
      await updateDoc(sessRef, {
        duration_seconds: params.session.duration_seconds,
        reviewed_count: params.session.reviewed_count,
        quizzes_completed: params.session.quizzes_completed,
        patterns_practiced: params.session.patterns_practiced,
        updated_at: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'quiz_attempts');
  }
}

export async function persistPatternPracticeToFirestore(params: {
  practice: PatternPractice;
  session: StudySession;
  newMistake?: MistakeRecord;
  newSchedule?: ReviewSchedule;
  groups?: MistakeGroup[];
}): Promise<void> {
  try {
    await setDoc(doc(db, 'pattern_practices', params.practice.practice_id), {
      ...params.practice,
      created_at: serverTimestamp(),
    });

    const sessRef = doc(db, 'study_sessions', params.session.session_id);
    const sessSnap = await getDoc(sessRef);
    if (!sessSnap.exists()) {
      await setDoc(sessRef, {
        ...params.session,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    } else {
      await updateDoc(sessRef, {
        duration_seconds: params.session.duration_seconds,
        reviewed_count: params.session.reviewed_count,
        quizzes_completed: params.session.quizzes_completed,
        patterns_practiced: params.session.patterns_practiced,
        updated_at: serverTimestamp(),
      });
    }

    if (params.newMistake && params.newSchedule) {
      await setDoc(doc(db, 'mistakes', params.newMistake.mistake_id), {
        ...params.newMistake,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
      await setDoc(doc(db, 'review_schedules', params.newSchedule.schedule_id), {
        ...params.newSchedule,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }

    if (params.groups) {
      for (const grp of params.groups) {
        const grpRef = doc(db, 'mistake_groups', grp.group_id);
        const existing = await getDoc(grpRef);
        if (!existing.exists()) {
          await setDoc(grpRef, {
            ...grp,
            mistake_ids: (grp.mistake_ids ?? []).slice(0, 200),
            source_types: (grp.source_types ?? []).slice(0, 10),
            title_zh: (grp.title_zh || '').slice(0, 200),
            created_at: serverTimestamp(),
            updated_at: serverTimestamp(),
          });
        } else {
          await updateDoc(grpRef, {
            mistake_ids: (grp.mistake_ids ?? []).slice(0, 200),
            source_types: (grp.source_types ?? []).slice(0, 10),
            total_occurrences: grp.total_occurrences ?? 0,
            title_zh: (grp.title_zh || '').slice(0, 200),
            updated_at: serverTimestamp(),
          });
        }
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'pattern_practices');
  }
}

export async function deleteMistakeFromFirestore(mistakeId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'mistakes', mistakeId));
    await deleteDoc(doc(db, 'review_schedules', `sched_${mistakeId}`)).catch(() => undefined);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `mistakes/${mistakeId}`);
  }
}
