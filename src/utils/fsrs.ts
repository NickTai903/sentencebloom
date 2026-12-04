import { MistakeRecord, QuizMode, ReviewSchedule, ReviewStatus } from '../types/domain';

export interface FsrsUpdateInput {
  mistake: MistakeRecord;
  isCorrect: boolean;
  quizMode: QuizMode;
  responseTimeMs: number;
  nowIso?: string;
}

export interface FsrsUpdateResult {
  updatedMistake: MistakeRecord;
  updatedSchedule: Omit<ReviewSchedule, 'created_at' | 'updated_at'>;
  masteryDelta: number;
  intervalDays: number;
  retrievability: number;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function toDateKey(isoDate: string): string {
  return isoDate.slice(0, 10);
}

/**
 * FSRS-style exponential forgetting curve retrievability: R(t, S) = exp(ln(0.9) * t / S)
 */
export function computeRetrievability(elapsedDays: number, stability: number): number {
  if (stability <= 0) return 0;
  if (elapsedDays <= 0) return 1;
  return clamp(Math.exp((Math.log(0.9) * elapsedDays) / stability), 0, 1);
}

export function checkMasteryEligibility(params: {
  correctDates: string[];
  completedTyping: boolean;
  completedApplication: boolean;
  completedModes: string[];
  masteryLevel: number;
}): boolean {
  const uniqueDays = new Set(params.correctDates);
  return (
    uniqueDays.size >= 2 &&
    params.completedTyping &&
    params.completedApplication &&
    params.completedModes.length >= 2 &&
    params.masteryLevel >= 80
  );
}

/**
 * Updates FSRS stability, difficulty, mastery, and next review timestamp.
 * Guarantees:
 * - Answering wrong lowers mastery, increases difficulty, shortens stability, and schedules quick retry.
 * - Answering right once NEVER marks a mistake as 'mastered'.
 * - Mastery requires multi-day spaced success + self-typed input + new-context application + multi-format accuracy.
 * - Mastered items still receive periodic spot-check intervals.
 */
export function scheduleMistakeReview(input: FsrsUpdateInput): FsrsUpdateResult {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const todayKey = toDateKey(nowIso);
  const m = input.mistake;

  const prevStability = m.stability > 0 ? m.stability : 1.0;
  const prevDifficulty = m.difficulty > 0 ? m.difficulty : 5.0;
  const prevMastery = clamp(m.mastery_level ?? 0, 0, 100);

  const lastReviewedMs = m.last_reviewed_at ? Date.parse(m.last_reviewed_at) : Date.parse(nowIso);
  const elapsedDays = Math.max(0, (Date.parse(nowIso) - lastReviewedMs) / (1000 * 60 * 60 * 24));
  const retrievability = computeRetrievability(elapsedDays, prevStability);

  const isSelfTyped = input.quizMode === 'translation' || input.quizMode === 'typing_correction';
  const isNewApp = input.quizMode === 'new_application';
  const isMultipleChoiceOnly = input.quizMode === 'multiple_choice';

  const modeWeight = isNewApp ? 1.35 : isSelfTyped ? 1.2 : isMultipleChoiceOnly ? 0.65 : 1.0;
  const speedBonus = input.responseTimeMs < 12000 ? 1.08 : input.responseTimeMs > 45000 ? 0.9 : 1.0;

  let nextStability = prevStability;
  let nextDifficulty = prevDifficulty;
  let nextMastery = prevMastery;
  let intervalDays = 1;

  const nextCorrectDates = [...(m.correct_dates ?? [])];
  const nextCompletedModes = Array.from(new Set([...(m.completed_modes ?? [])]));
  let completedTyping = Boolean(m.completed_typing);
  let completedApplication = Boolean(m.completed_application);
  let nextMistakeCount = m.mistake_count ?? 1;

  if (input.isCorrect) {
    if (!nextCorrectDates.includes(todayKey)) {
      nextCorrectDates.push(todayKey);
    }
    if (!nextCompletedModes.includes(input.quizMode)) {
      nextCompletedModes.push(input.quizMode);
    }
    if (isSelfTyped) completedTyping = true;
    if (isNewApp) completedApplication = true;

    const gainBase = isMultipleChoiceOnly ? 8 : isNewApp ? 18 : isSelfTyped ? 15 : 12;
    const masteryCapWithoutFullCriteria = isMultipleChoiceOnly ? 65 : 79;

    const eligible = checkMasteryEligibility({
      correctDates: nextCorrectDates,
      completedTyping,
      completedApplication,
      completedModes: nextCompletedModes,
      masteryLevel: prevMastery + gainBase,
    });

    nextMastery = clamp(
      Math.round(prevMastery + gainBase * speedBonus),
      0,
      eligible ? 100 : masteryCapWithoutFullCriteria
    );

    nextDifficulty = clamp(Number((prevDifficulty - 0.35 * modeWeight).toFixed(2)), 1, 10);
    const growthFactor = 1 + (1.4 * modeWeight * speedBonus * (11 - nextDifficulty)) / 10;
    nextStability = Number(clamp(prevStability * growthFactor, 1, 120).toFixed(2));
    intervalDays = Math.max(1, Math.round(nextStability));
  } else {
    nextMistakeCount += 1;
    nextDifficulty = clamp(Number((prevDifficulty + 0.85).toFixed(2)), 1, 10);
    nextStability = Number(clamp(prevStability * 0.45, 0.25, 30).toFixed(2));
    nextMastery = clamp(Math.round(prevMastery - 18), 0, 100);
    // Schedule rapid re-review (6 hours to 1 day)
    intervalDays = nextStability < 0.5 ? 0.25 : 1;
  }

  const eligibleForMastery =
    input.isCorrect &&
    checkMasteryEligibility({
      correctDates: nextCorrectDates,
      completedTyping,
      completedApplication,
      completedModes: nextCompletedModes,
      masteryLevel: nextMastery,
    });

  let reviewStatus: ReviewStatus = 'learning';
  if (!input.isCorrect) {
    reviewStatus = 'learning';
  } else if (eligibleForMastery) {
    reviewStatus = 'mastered';
    // Mastered mistakes still get periodic spot-checks (minimum 21 days)
    intervalDays = Math.max(intervalDays, 21);
  } else if (nextCorrectDates.length >= 1 && nextMastery >= 40) {
    reviewStatus = 'reviewing';
  }

  const nextReviewMs = Date.parse(nowIso) + intervalDays * 24 * 60 * 60 * 1000;
  const nextReviewAt = new Date(nextReviewMs).toISOString();

  const updatedMistake: MistakeRecord = {
    ...m,
    mastery_level: nextMastery,
    review_status: reviewStatus,
    stability: nextStability,
    difficulty: nextDifficulty,
    correct_dates: nextCorrectDates.slice(-30),
    completed_typing: completedTyping,
    completed_application: completedApplication,
    completed_modes: nextCompletedModes.slice(0, 10),
    mistake_count: nextMistakeCount,
    last_reviewed_at: nowIso,
    next_review_at: nextReviewAt,
    updated_at: nowIso,
  };

  const updatedSchedule: Omit<ReviewSchedule, 'created_at' | 'updated_at'> = {
    schedule_id: `sched_${m.mistake_id}`,
    user_id: m.user_id,
    mistake_id: m.mistake_id,
    next_review_at: nextReviewAt,
    interval_days: intervalDays,
    stability: nextStability,
    difficulty: nextDifficulty,
    retrievability: Number(retrievability.toFixed(3)),
    status: reviewStatus === 'mastered' ? 'mastered_check' : input.isCorrect ? 'upcoming' : 'due',
  };

  return {
    updatedMistake,
    updatedSchedule,
    masteryDelta: nextMastery - prevMastery,
    intervalDays,
    retrievability: Number(retrievability.toFixed(3)),
  };
}
