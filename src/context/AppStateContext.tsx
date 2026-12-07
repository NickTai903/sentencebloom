import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  AllUserLearningData,
  DEFAULT_USER_SETTINGS,
  deleteMistakeFromFirestore,
  ensureUserProfile,
  loadAllUserData,
  makeSafeId,
  persistCorrectionBundleToFirestore,
  persistEssayBundleToFirestore,
  persistPatternPracticeToFirestore,
  persistQuizAttemptAndReviewToFirestore,
  saveUserSettingsToFirestore,
} from '../lib/repository';
import { fetchServerHealth, ServerHealthStatus } from '../lib/apiClient';
import {
  CoolEnglishParsedPayload,
  CorrectionRecord,
  EssayRecord,
  MistakeGroup,
  MistakeRecord,
  NotificationItem,
  PatternEvaluationResult,
  PatternPractice,
  PatternPracticeMode,
  QuizAttempt,
  QuizMode,
  ReviewSchedule,
  SentenceRecord,
  SourceType,
  StructuredCorrectionPayload,
  StudySession,
  UserSettings,
} from '../types/domain';
import { scheduleMistakeReview, toDateKey } from '../utils/fsrs';
import { computeContentHash, SCORE_PRACTICE_DISCLAIMER } from '../utils/geminiValidation';
import { buildMistakeGroupsFromMistakes, makeMistakeGroupId } from '../utils/analytics';

export type AuthMode = 'loading' | 'unauthenticated' | 'firebase' | 'local_sandbox';

const SANDBOX_STORAGE_KEY = 'sentencebloom_sandbox_v1';
const SANDBOX_UID = 'local_sandbox_user';

interface AppStateContextValue {
  authMode: AuthMode;
  firebaseUser: User | null;
  activeUserId: string;
  data: AllUserLearningData;
  serverHealth: ServerHealthStatus | null;
  authError: string | null;
  isSyncing: boolean;
  signInWithGoogle: () => Promise<void>;
  enterLocalSandbox: () => void;
  logout: () => Promise<void>;
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  saveCorrectionResult: (params: {
    payload: StructuredCorrectionPayload;
    sourceType: Exclude<SourceType, 'pattern_practice'>;
    teacherReference?: string;
    imageStoragePath?: string;
  }) => Promise<{ duplicate: boolean; sentenceId: string; mistakeCount: number }>;
  saveCoolEnglishEssay: (params: {
    payload: CoolEnglishParsedPayload;
    sourceType?: 'cool_english_essay' | 'manual_entry' | 'gemini_import';
  }) => Promise<{ duplicate: boolean; essayId: string; mistakeCount: number }>;
  recordQuizResult: (params: {
    mistake: MistakeRecord;
    quizMode: QuizMode;
    promptText: string;
    userAnswer: string;
    correctAnswer: string;
    isCorrect: boolean;
    responseTimeMs: number;
    explanationZh: string;
  }) => Promise<{ updatedMistake: MistakeRecord; masteryDelta: number; intervalDays: number }>;
  recordPatternPractice: (params: {
    patternName: string;
    patternFormula: string;
    practiceMode: PatternPracticeMode;
    promptText: string;
    userSentence: string;
    evaluation: PatternEvaluationResult;
    linkedCategory: string;
  }) => Promise<void>;
  deleteMistake: (mistakeId: string) => Promise<void>;
  markNotificationRead: (notificationId: string) => void;
  addLocalStudySeconds: (seconds: number) => void;
  exportBackupJson: () => string;
  importBackupJson: (raw: string) => Promise<{ importedMistakes: number }>;
}

const AppStateContext = createContext<AppStateContextValue | null>(null);

function emptyData(uid: string): AllUserLearningData {
  return {
    settings: DEFAULT_USER_SETTINGS(uid),
    sentences: [],
    essays: [],
    corrections: [],
    mistakes: [],
    mistakeGroups: [],
    quizAttempts: [],
    reviewSchedules: [],
    studySessions: [],
    notifications: [],
    patternPractices: [],
  };
}

function loadSandboxData(): AllUserLearningData {
  try {
    const raw = localStorage.getItem(SANDBOX_STORAGE_KEY);
    if (!raw) return emptyData(SANDBOX_UID);
    const parsed = JSON.parse(raw) as Partial<AllUserLearningData>;
    return {
      ...emptyData(SANDBOX_UID),
      ...parsed,
      settings: {
        ...DEFAULT_USER_SETTINGS(SANDBOX_UID),
        ...(parsed.settings ?? {}),
        user_id: SANDBOX_UID,
      },
    };
  } catch {
    return emptyData(SANDBOX_UID);
  }
}

function saveSandboxData(next: AllUserLearningData) {
  try {
    localStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota edge cases
  }
}

export const AppStateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authMode, setAuthMode] = useState<AuthMode>('loading');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [data, setData] = useState<AllUserLearningData>(() => emptyData(SANDBOX_UID));
  const [serverHealth, setServerHealth] = useState<ServerHealthStatus | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  const activeUserId = firebaseUser?.uid ?? SANDBOX_UID;

  // Check server health
  useEffect(() => {
    fetchServerHealth()
      .then(setServerHealth)
      .catch(() => setServerHealth(null));
  }, []);

  // Theme & Reduced Motion sync
  useEffect(() => {
    const root = document.documentElement;
    const mode = data.settings.theme_mode;
    const prefersDark =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark = mode === 'dark' || (mode === 'system' && prefersDark);
    root.classList.toggle('dark', isDark);
    root.classList.toggle('reduced-motion', Boolean(data.settings.reduced_motion));
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', isDark ? '#141414' : '#FFFFFF');
    }
  }, [data.settings.theme_mode, data.settings.reduced_motion]);

  // Listen to Firebase Auth
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const autostartSandbox = params.get('autostart') === '1';

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setFirebaseUser(user);
        setAuthError(null);
        setIsSyncing(true);
        try {
          await ensureUserProfile({
            uid: user.uid,
            displayName: user.displayName,
            email: user.email,
            photoURL: user.photoURL,
          });
          const loaded = await loadAllUserData(user.uid);
          setData(loaded);
          setAuthMode('firebase');
        } catch (err) {
          setAuthError(
            err instanceof Error ? err.message : '無法同步雲端學習資料庫，請檢查網路連線或權限。'
          );
          setAuthMode('firebase');
        } finally {
          setIsSyncing(false);
        }
      } else {
        setFirebaseUser(null);
        if (autostartSandbox || sessionStorage.getItem('sb_sandbox_active') === '1') {
          setData(loadSandboxData());
          setAuthMode('local_sandbox');
        } else {
          setAuthMode('unauthenticated');
        }
      }
    });

    return () => unsub();
  }, []);

  // Persist local sandbox automatically when active
  useEffect(() => {
    if (authMode === 'local_sandbox') {
      saveSandboxData(data);
    }
  }, [authMode, data]);

  // Generate dynamic notifications from real schedule + settings
  useEffect(() => {
    if (authMode !== 'firebase' && authMode !== 'local_sandbox') return;
    if (!data.settings.notifications_enabled) return;

    const now = Date.now();
    const due = data.mistakes.filter((m) => Date.parse(m.next_review_at) <= now);
    const overdue = data.mistakes.filter(
      (m) => Date.parse(m.next_review_at) < now - 24 * 60 * 60 * 1000
    );

    const newNotifs: NotificationItem[] = [];
    const todayKey = toDateKey(new Date().toISOString());
    if (due.length > 0 && !data.notifications.some((n) => n.notification_id === `due_${todayKey}`)) {
      newNotifs.push({
        notification_id: `due_${todayKey}`,
        user_id: activeUserId,
        type: overdue.length > 0 ? 'overdue_review' : 'due_review',
        title: overdue.length > 0 ? `有 ${overdue.length} 題已過期複習` : `今日待複習 ${due.length} 題`,
        body: `建議於 ${data.settings.reminder_time || '20:00'} 前完成複習，避免遺忘曲線快速下降。`,
        is_read: false,
        scheduled_for: new Date().toISOString(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    }
    if (newNotifs.length > 0) {
      setData((prev) => ({
        ...prev,
        notifications: [...newNotifs, ...prev.notifications].slice(0, 30),
      }));
    }
  }, [authMode, data.mistakes, data.settings.notifications_enabled, data.settings.reminder_time]);

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error ? `Google 登入未完成：${err.message}` : 'Google 登入失敗，請重試。'
      );
    }
  };

  const enterLocalSandbox = () => {
    sessionStorage.setItem('sb_sandbox_active', '1');
    setData(loadSandboxData());
    setAuthMode('local_sandbox');
  };

  const logout = async () => {
    sessionStorage.removeItem('sb_sandbox_active');
    if (firebaseUser) {
      await signOut(auth);
    }
    setFirebaseUser(null);
    setData(emptyData(SANDBOX_UID));
    setAuthMode('unauthenticated');
  };

  const updateSettings = async (patch: Partial<UserSettings>) => {
    const nextSettings: UserSettings = {
      ...data.settings,
      ...patch,
      user_id: activeUserId,
    };
    setData((prev) => ({ ...prev, settings: nextSettings }));
    if (authMode === 'firebase') {
      await saveUserSettingsToFirestore(nextSettings);
    }
  };

  const saveCorrectionResult: AppStateContextValue['saveCorrectionResult'] = async ({
    payload,
    sourceType,
    teacherReference = '',
    imageStoragePath = '',
  }) => {
    const nowIso = new Date().toISOString();
    const contentHash = computeContentHash(`${payload.question_text}::${payload.original_answer}`);
    const existingSentence = data.sentences.find((s) => s.content_hash === contentHash);
    if (existingSentence) {
      return {
        duplicate: true,
        sentenceId: existingSentence.sentence_id,
        mistakeCount: 0,
      };
    }

    const safeSlice = (val: unknown, max: number): string =>
      (typeof val === 'string' ? val : String(val ?? '')).slice(0, max);
    const safeArray = <T,>(val: unknown, max: number): T[] =>
      Array.isArray(val) ? (val as T[]).slice(0, max) : [];

    const sentenceId = makeSafeId('sent');
    const correctionId = makeSafeId('corr');
    const safeQuestion = safeSlice(payload?.question_text, 2000);
    const safeOriginal = safeSlice(payload?.original_answer, 5000).trim()
      ? safeSlice(payload?.original_answer, 5000)
      : 'No original answer provided';
    const safeBasic = safeSlice(payload?.basic_correction, 5000).trim()
      ? safeSlice(payload?.basic_correction, 5000)
      : safeOriginal;
    const safeAdvanced = safeSlice(payload?.advanced_correction || safeBasic, 5000).trim()
      ? safeSlice(payload?.advanced_correction || safeBasic, 5000)
      : safeBasic;
    const safeFeedback = safeSlice(payload?.overall_feedback, 4000);
    const rawScore = payload?.grading?.estimated_score;
    const rawMaxScore = payload?.grading?.max_score;
    const grading = {
      estimated_score:
        typeof rawScore === 'number' && Number.isFinite(rawScore)
          ? Math.max(0, Math.min(100, rawScore))
          : null,
      max_score:
        typeof rawMaxScore === 'number' && Number.isFinite(rawMaxScore)
          ? Math.max(0, Math.min(100, rawMaxScore))
          : null,
      reasoning: safeArray<string>(payload?.grading?.reasoning, 20),
      deduction_reasons: safeArray<string>(payload?.grading?.deduction_reasons, 20),
      priority_improvements: safeArray<string>(payload?.grading?.priority_improvements, 20),
      gsat_reference_answer: safeSlice(payload?.grading?.gsat_reference_answer || safeBasic, 5000),
    };

    const sentence: SentenceRecord = {
      sentence_id: sentenceId,
      user_id: activeUserId,
      source_type: sourceType,
      question_text: safeQuestion,
      original_answer: safeOriginal,
      teacher_reference: safeSlice(teacherReference, 2000),
      image_storage_path: safeSlice(imageStoragePath, 500),
      ocr_confidence: Math.max(0, Math.min(1, Number(payload?.ocr_confidence ?? 1) || 1)),
      low_confidence_tokens: safeArray<string>(payload?.low_confidence_tokens, 50),
      content_hash: contentHash,
      created_at: nowIso,
      updated_at: nowIso,
    };

    const correction: CorrectionRecord = {
      correction_id: correctionId,
      user_id: activeUserId,
      source_sentence_id: sentenceId,
      source_type: sourceType,
      estimated_score: grading.estimated_score,
      max_score: grading.max_score,
      score_disclaimer: SCORE_PRACTICE_DISCLAIMER,
      reasoning: grading.reasoning,
      deduction_reasons: grading.deduction_reasons,
      priority_improvements: grading.priority_improvements,
      gsat_reference_answer: grading.gsat_reference_answer,
      basic_correction: safeBasic,
      advanced_correction: safeAdvanced,
      overall_feedback: safeFeedback,
      is_fully_correct: Boolean(payload?.is_fully_correct),
      created_at: nowIso,
      updated_at: nowIso,
    };

    const newMistakes: MistakeRecord[] = safeArray<StructuredCorrectionPayload['errors'][number]>(
      payload?.errors,
      50
    ).map((errItem) => {
      const category = safeSlice(errItem?.error_category || 'Grammar Error', 80) || 'Grammar Error';
      const expl = safeSlice(errItem?.explanation_zh, 2000).trim() || '請對照正確修改與文法規則進行複習。';
      return {
        mistake_id: makeSafeId('mst'),
        user_id: activeUserId,
        source_sentence_id: sentenceId,
        source_type: sourceType,
        group_id: makeMistakeGroupId(activeUserId, category),
        original_text: safeSlice(safeOriginal, 2000),
        original_segment: safeSlice(errItem?.original_segment, 500),
        corrected_text: safeSlice(safeBasic, 2000),
        corrected_segment: safeSlice(errItem?.corrected_segment, 500),
        advanced_text: safeSlice(safeAdvanced, 2000),
        chinese_meaning: safeQuestion,
        error_category: category,
        sub_category: safeSlice(errItem?.sub_category, 120),
        error_explanation: expl,
        grammar_rule: safeSlice(errItem?.grammar_rule, 1000),
        learning_tip: safeSlice(errItem?.learning_tip, 1000),
        example_sentences: safeArray<{ english: string; chinese: string }>(errItem?.examples, 10),
        confidence: Math.max(0, Math.min(1, Number(errItem?.confidence ?? 0.95) || 0.95)),
        mastery_level: 10,
        review_status: 'new',
        stability: 1.0,
        difficulty: 5.0,
        correct_dates: [],
        completed_typing: false,
        completed_application: false,
        completed_modes: [],
        mistake_count: 1,
        last_reviewed_at: '',
        next_review_at: nowIso,
        created_at: nowIso,
        updated_at: nowIso,
      };
    });

    const newSchedules: ReviewSchedule[] = newMistakes.map((m) => ({
      schedule_id: `sched_${m.mistake_id}`,
      user_id: activeUserId,
      mistake_id: m.mistake_id,
      next_review_at: nowIso,
      interval_days: 0,
      stability: 1.0,
      difficulty: 5.0,
      retrievability: 1.0,
      status: 'due',
      created_at: nowIso,
      updated_at: nowIso,
    }));

    const combinedMistakes = [...newMistakes, ...data.mistakes];
    const nextGroups = buildMistakeGroupsFromMistakes(activeUserId, combinedMistakes, nowIso);

    if (authMode === 'firebase') {
      await persistCorrectionBundleToFirestore({
        sentence,
        correction,
        mistakes: newMistakes,
        schedules: newSchedules,
        groups: nextGroups,
      });
    }

    setData((prev) => ({
      ...prev,
      sentences: [sentence, ...prev.sentences],
      corrections: [correction, ...prev.corrections],
      mistakes: [...newMistakes, ...prev.mistakes],
      reviewSchedules: [...newSchedules, ...prev.reviewSchedules],
      mistakeGroups: nextGroups,
    }));

    return {
      duplicate: false,
      sentenceId,
      mistakeCount: newMistakes.length,
    };
  };

  const saveCoolEnglishEssay: AppStateContextValue['saveCoolEnglishEssay'] = async ({
    payload,
    sourceType = 'cool_english_essay',
  }) => {
    const safeSlice = (val: unknown, max: number): string =>
      (typeof val === 'string' ? val : String(val ?? '')).slice(0, max);
    const safeArray = <T,>(val: unknown, max: number): T[] =>
      Array.isArray(val) ? (val as T[]).slice(0, max) : [];

    const safeTitle = safeSlice(payload?.title || 'Cool English 作文批改紀錄', 300) || 'Cool English 作文批改紀錄';
    const safeOriginalEssay = safeSlice(payload?.original_essay, 15000);
    if (!safeOriginalEssay.trim()) {
      throw new Error('缺少有效的原始英文作文內容，請重新執行解析或貼上作文原文。');
    }
    const safeCorrectedEssay = safeSlice(payload?.corrected_essay || safeOriginalEssay, 15000);
    const safeErrors = safeArray<CoolEnglishParsedPayload['errors'][number]>(payload?.errors, 50);

    const nowIso = new Date().toISOString();
    const contentHash = computeContentHash(`${safeTitle}::${safeOriginalEssay}`);
    const existingEssay = data.essays.find((e) => e.content_hash === contentHash);
    if (existingEssay) {
      return {
        duplicate: true,
        essayId: existingEssay.essay_id,
        mistakeCount: 0,
      };
    }

    const essayId = makeSafeId('essay');
    const essay: EssayRecord = {
      essay_id: essayId,
      user_id: activeUserId,
      source_type: sourceType,
      title: safeTitle,
      original_essay: safeOriginalEssay,
      raw_feedback: safeSlice(payload?.raw_feedback, 15000),
      corrected_essay: safeCorrectedEssay,
      comments: safeSlice(payload?.comments, 5000),
      score_summary: safeSlice(payload?.score_summary, 500),
      rubric_dimensions: safeArray<CoolEnglishParsedPayload['rubric_dimensions'][number]>(
        payload?.rubric_dimensions,
        12
      ),
      error_categories: Array.from(
        new Set(safeErrors.map((e) => safeSlice(e?.error_category || 'Grammar Error', 80)))
      ).slice(0, 20),
      suggestions: safeErrors.map((e) => safeSlice(e?.explanation_zh, 2000)).slice(0, 30),
      imported_at: nowIso.slice(0, 10),
      content_hash: contentHash,
      created_at: nowIso,
      updated_at: nowIso,
    };

    const newMistakes: MistakeRecord[] = safeErrors.map((errItem) => {
      const category = safeSlice(errItem?.error_category || 'Grammar Error', 80) || 'Grammar Error';
      const origSentence = safeSlice(errItem?.original_sentence || safeOriginalEssay, 2000) || safeSlice(safeOriginalEssay, 2000);
      const corrSentence = safeSlice(errItem?.corrected_sentence || safeCorrectedEssay, 2000) || origSentence;
      const expl = safeSlice(errItem?.explanation_zh, 2000).trim() || '作文批改建議修正此處用法。';
      return {
        mistake_id: makeSafeId('mst'),
        user_id: activeUserId,
        source_sentence_id: essayId,
        source_type: sourceType,
        group_id: makeMistakeGroupId(activeUserId, category),
        original_text: origSentence,
        original_segment: safeSlice(errItem?.original_segment, 500),
        corrected_text: corrSentence,
        corrected_segment: safeSlice(errItem?.corrected_segment, 500),
        advanced_text: corrSentence,
        chinese_meaning: safeSlice(`[作文：${safeTitle}]`, 2000),
        error_category: category,
        sub_category: safeSlice(errItem?.sub_category, 120),
        error_explanation: expl,
        grammar_rule: safeSlice(errItem?.grammar_rule, 1000),
        learning_tip: safeSlice(errItem?.learning_tip, 1000),
        example_sentences: safeArray<{ english: string; chinese: string }>(errItem?.examples, 10),
        confidence: 0.94,
        mastery_level: 10,
        review_status: 'new',
        stability: 1.0,
        difficulty: 5.0,
        correct_dates: [],
        completed_typing: false,
        completed_application: false,
        completed_modes: [],
        mistake_count: 1,
        last_reviewed_at: '',
        next_review_at: nowIso,
        created_at: nowIso,
        updated_at: nowIso,
      };
    });

    const newSchedules: ReviewSchedule[] = newMistakes.map((m) => ({
      schedule_id: `sched_${m.mistake_id}`,
      user_id: activeUserId,
      mistake_id: m.mistake_id,
      next_review_at: nowIso,
      interval_days: 0,
      stability: 1.0,
      difficulty: 5.0,
      retrievability: 1.0,
      status: 'due',
      created_at: nowIso,
      updated_at: nowIso,
    }));

    const combinedMistakes = [...newMistakes, ...data.mistakes];
    const nextGroups = buildMistakeGroupsFromMistakes(activeUserId, combinedMistakes, nowIso);

    if (authMode === 'firebase') {
      await persistEssayBundleToFirestore({
        essay,
        mistakes: newMistakes,
        schedules: newSchedules,
        groups: nextGroups,
      });
    }

    setData((prev) => ({
      ...prev,
      essays: [essay, ...prev.essays],
      mistakes: [...newMistakes, ...prev.mistakes],
      reviewSchedules: [...newSchedules, ...prev.reviewSchedules],
      mistakeGroups: nextGroups,
    }));

    return {
      duplicate: false,
      essayId,
      mistakeCount: newMistakes.length,
    };
  };

  const recordQuizResult: AppStateContextValue['recordQuizResult'] = async ({
    mistake,
    quizMode,
    promptText,
    userAnswer,
    correctAnswer,
    isCorrect,
    responseTimeMs,
    explanationZh,
  }) => {
    const nowIso = new Date().toISOString();
    const todayKey = toDateKey(nowIso);
    const fsrs = scheduleMistakeReview({
      mistake,
      isCorrect,
      quizMode,
      responseTimeMs,
      nowIso,
    });

    const attempt: QuizAttempt = {
      attempt_id: makeSafeId('att'),
      user_id: activeUserId,
      mistake_id: mistake.mistake_id,
      quiz_mode: quizMode,
      prompt_text: (promptText || '英文複習測驗').slice(0, 2000),
      user_answer: (userAnswer || '').slice(0, 2000),
      correct_answer: (correctAnswer || mistake.corrected_text || 'N/A').slice(0, 2000),
      is_correct: isCorrect,
      response_time_ms: Math.max(0, Math.round(responseTimeMs)),
      explanation_zh: (explanationZh || '').slice(0, 2000),
      mastery_before: mistake.mastery_level,
      mastery_after: fsrs.updatedMistake.mastery_level,
      attempted_at: nowIso,
      created_at: nowIso,
    };

    const existingSess = data.studySessions.find((s) => s.date_key === todayKey);
    const safeSessionUid = activeUserId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60) || 'anon';
    const updatedSession: StudySession = existingSess
      ? {
          ...existingSess,
          duration_seconds: existingSess.duration_seconds + Math.max(15, Math.round(responseTimeMs / 1000)),
          reviewed_count: existingSess.reviewed_count + 1,
          quizzes_completed: existingSess.quizzes_completed + 1,
          updated_at: nowIso,
        }
      : {
          session_id: `sess_${safeSessionUid}_${todayKey}`.slice(0, 128),
          user_id: activeUserId,
          date_key: todayKey,
          duration_seconds: Math.max(30, Math.round(responseTimeMs / 1000)),
          reviewed_count: 1,
          quizzes_completed: 1,
          patterns_practiced: 0,
          created_at: nowIso,
          updated_at: nowIso,
        };

    if (authMode === 'firebase') {
      await persistQuizAttemptAndReviewToFirestore({
        attempt,
        updatedMistake: fsrs.updatedMistake,
        updatedSchedule: fsrs.updatedSchedule,
        session: updatedSession,
      });
    }

    setData((prev) => ({
      ...prev,
      mistakes: prev.mistakes.map((m) =>
        m.mistake_id === mistake.mistake_id ? fsrs.updatedMistake : m
      ),
      quizAttempts: [attempt, ...prev.quizAttempts],
      reviewSchedules: [
        {
          ...fsrs.updatedSchedule,
          created_at: nowIso,
          updated_at: nowIso,
        },
        ...prev.reviewSchedules.filter((s) => s.schedule_id !== fsrs.updatedSchedule.schedule_id),
      ],
      studySessions: [
        updatedSession,
        ...prev.studySessions.filter((s) => s.date_key !== todayKey),
      ],
    }));

    return {
      updatedMistake: fsrs.updatedMistake,
      masteryDelta: fsrs.masteryDelta,
      intervalDays: fsrs.intervalDays,
    };
  };

  const recordPatternPractice: AppStateContextValue['recordPatternPractice'] = async ({
    patternName,
    patternFormula,
    practiceMode,
    promptText,
    userSentence,
    evaluation,
    linkedCategory,
  }) => {
    const nowIso = new Date().toISOString();
    const todayKey = toDateKey(nowIso);

    const safeSlice = (val: unknown, max: number): string =>
      (typeof val === 'string' ? val : String(val ?? '')).slice(0, max);

    const practice: PatternPractice = {
      practice_id: makeSafeId('pat'),
      user_id: activeUserId,
      pattern_name: safeSlice(patternName, 200),
      pattern_formula: safeSlice(patternFormula, 300),
      practice_mode: practiceMode,
      prompt_text: safeSlice(promptText, 2000),
      user_sentence: safeSlice(userSentence, 2000),
      is_passed: Boolean(evaluation?.is_passed),
      feedback_zh: safeSlice(evaluation?.feedback_zh, 3000),
      corrected_sentence: safeSlice(evaluation?.corrected_sentence || userSentence, 2000),
      linked_error_category: safeSlice(linkedCategory, 80),
      practiced_at: nowIso,
      created_at: nowIso,
    };

    const existingSess = data.studySessions.find((s) => s.date_key === todayKey);
    const safeSessionUid = activeUserId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60) || 'anon';
    const updatedSession: StudySession = existingSess
      ? {
          ...existingSess,
          duration_seconds: existingSess.duration_seconds + 90,
          patterns_practiced: existingSess.patterns_practiced + 1,
          updated_at: nowIso,
        }
      : {
          session_id: `sess_${safeSessionUid}_${todayKey}`.slice(0, 128),
          user_id: activeUserId,
          date_key: todayKey,
          duration_seconds: 90,
          reviewed_count: 0,
          quizzes_completed: 0,
          patterns_practiced: 1,
          created_at: nowIso,
          updated_at: nowIso,
        };

    let newMistake: MistakeRecord | undefined;
    let newSchedule: ReviewSchedule | undefined;
    let nextGroups: MistakeGroup[] | undefined;

    if (!evaluation?.is_passed && evaluation?.extracted_error) {
      const cat =
        safeSlice(
          evaluation.extracted_error.error_category || linkedCategory || 'Sentence Structure',
          80
        ) || 'Sentence Structure';
      const mId = makeSafeId('mst');
      const expl =
        safeSlice(evaluation.extracted_error.explanation_zh, 2000).trim() ||
        '請核對目標句型結構與文法重點。';
      newMistake = {
        mistake_id: mId,
        user_id: activeUserId,
        source_sentence_id: practice.practice_id,
        source_type: 'pattern_practice',
        group_id: makeMistakeGroupId(activeUserId, cat),
        original_text: safeSlice(userSentence, 2000) || 'N/A',
        original_segment: safeSlice(evaluation.extracted_error.original_segment, 500),
        corrected_text: safeSlice(evaluation.corrected_sentence || userSentence, 2000) || 'N/A',
        corrected_segment: safeSlice(evaluation.extracted_error.corrected_segment, 500),
        advanced_text: safeSlice(evaluation.corrected_sentence || userSentence, 2000),
        chinese_meaning: safeSlice(`[句型練習：${patternName}] ${promptText}`, 2000),
        error_category: cat,
        sub_category: safeSlice(patternName, 120),
        error_explanation: expl,
        grammar_rule: safeSlice(evaluation.extracted_error.grammar_rule, 1000),
        learning_tip: safeSlice(`建議複習句型公式：${patternFormula}`, 1000),
        example_sentences: [],
        confidence: 0.92,
        mastery_level: 10,
        review_status: 'new',
        stability: 1.0,
        difficulty: 5.5,
        correct_dates: [],
        completed_typing: false,
        completed_application: false,
        completed_modes: [],
        mistake_count: 1,
        last_reviewed_at: '',
        next_review_at: nowIso,
        created_at: nowIso,
        updated_at: nowIso,
      };
      newSchedule = {
        schedule_id: `sched_${mId}`,
        user_id: activeUserId,
        mistake_id: mId,
        next_review_at: nowIso,
        interval_days: 0,
        stability: 1.0,
        difficulty: 5.5,
        retrievability: 1.0,
        status: 'due',
        created_at: nowIso,
        updated_at: nowIso,
      };
      nextGroups = buildMistakeGroupsFromMistakes(
        activeUserId,
        [newMistake, ...data.mistakes],
        nowIso
      );
    }

    if (authMode === 'firebase') {
      await persistPatternPracticeToFirestore({
        practice,
        session: updatedSession,
        newMistake,
        newSchedule,
        groups: nextGroups,
      });
    }

    setData((prev) => ({
      ...prev,
      patternPractices: [practice, ...prev.patternPractices],
      studySessions: [
        updatedSession,
        ...prev.studySessions.filter((s) => s.date_key !== todayKey),
      ],
      mistakes: newMistake ? [newMistake, ...prev.mistakes] : prev.mistakes,
      reviewSchedules: newSchedule ? [newSchedule, ...prev.reviewSchedules] : prev.reviewSchedules,
      mistakeGroups: nextGroups ?? prev.mistakeGroups,
    }));
  };

  const deleteMistake = async (mistakeId: string) => {
    if (authMode === 'firebase') {
      await deleteMistakeFromFirestore(mistakeId);
    }
    const nowIso = new Date().toISOString();
    setData((prev) => {
      const remaining = prev.mistakes.filter((m) => m.mistake_id !== mistakeId);
      return {
        ...prev,
        mistakes: remaining,
        reviewSchedules: prev.reviewSchedules.filter((s) => s.mistake_id !== mistakeId),
        mistakeGroups: buildMistakeGroupsFromMistakes(activeUserId, remaining, nowIso),
      };
    });
  };

  const markNotificationRead = (notificationId: string) => {
    setData((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.notification_id === notificationId ? { ...n, is_read: true } : n
      ),
    }));
  };

  const addLocalStudySeconds = (seconds: number) => {
    const nowIso = new Date().toISOString();
    const todayKey = toDateKey(nowIso);
    setData((prev) => {
      const existing = prev.studySessions.find((s) => s.date_key === todayKey);
      const nextSess: StudySession = existing
        ? { ...existing, duration_seconds: existing.duration_seconds + seconds, updated_at: nowIso }
        : {
            session_id: `sess_${todayKey}`,
            user_id: activeUserId,
            date_key: todayKey,
            duration_seconds: seconds,
            reviewed_count: 0,
            quizzes_completed: 0,
            patterns_practiced: 0,
            created_at: nowIso,
            updated_at: nowIso,
          };
      return {
        ...prev,
        studySessions: [nextSess, ...prev.studySessions.filter((s) => s.date_key !== todayKey)],
      };
    });
  };

  const exportBackupJson = () => {
    return JSON.stringify(
      {
        app: 'SentenceBloom',
        exportedAt: new Date().toISOString(),
        data,
      },
      null,
      2
    );
  };

  const importBackupJson = async (raw: string) => {
    const parsed = JSON.parse(raw) as { app?: string; data?: Partial<AllUserLearningData> };
    if (!parsed || parsed.app !== 'SentenceBloom' || !parsed.data) {
      throw new Error('備份檔案格式不正確，必須為 SentenceBloom 匯出檔。');
    }
    const incomingMistakes = Array.isArray(parsed.data.mistakes) ? parsed.data.mistakes : [];
    const existingIds = new Set(data.mistakes.map((m) => m.mistake_id));
    const uniqueNew = incomingMistakes.filter((m) => !existingIds.has(m.mistake_id));
    setData((prev) => ({
      ...prev,
      mistakes: [...uniqueNew, ...prev.mistakes],
      essays: Array.isArray(parsed.data?.essays)
        ? [...parsed.data.essays.filter((e) => !prev.essays.some((x) => x.essay_id === e.essay_id)), ...prev.essays]
        : prev.essays,
    }));
    return { importedMistakes: uniqueNew.length };
  };

  return (
    <AppStateContext.Provider
      value={{
        authMode,
        firebaseUser,
        activeUserId,
        data,
        serverHealth,
        authError,
        isSyncing,
        signInWithGoogle,
        enterLocalSandbox,
        logout,
        updateSettings,
        saveCorrectionResult,
        saveCoolEnglishEssay,
        recordQuizResult,
        recordPatternPractice,
        deleteMistake,
        markNotificationRead,
        addLocalStudySeconds,
        exportBackupJson,
        importBackupJson,
      }}
    >
      {children}
    </AppStateContext.Provider>
  );
};

export function useAppState() {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState must be used within AppStateProvider');
  return ctx;
}
