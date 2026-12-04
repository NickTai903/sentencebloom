import {
  ERROR_CATEGORY_LABELS_ZH,
  EssayRecord,
  MistakeGroup,
  MistakeRecord,
  PatternPractice,
  QuizAttempt,
  SourceType,
  StudySession,
} from '../types/domain';
import { toDateKey } from './fsrs';

export interface TopWeaknessSummary {
  category: string;
  labelZh: string;
  count: number;
  repeatedCount: number;
  unmasteredCount: number;
  accuracyPct: number | null;
  sources: SourceType[];
  isCrossSource: boolean;
}

export interface DashboardMetrics {
  gsatDaysRemaining: number | null;
  dueTodayCount: number;
  completedTodayCount: number;
  unmasteredCount: number;
  totalMistakesCount: number;
  translationReviewCount: number;
  essayWeaknessCount: number;
  patternPracticeCount: number;
  weeklyStudyMinutes: number;
}

export function calculateDaysUntilExam(examDateStr: string, nowDate = new Date()): number | null {
  if (!examDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(examDateStr)) {
    return null;
  }
  const [y, m, d] = examDateStr.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const today = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const diffDays = Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  return diffDays;
}

export function computeDashboardMetrics(params: {
  gsatExamDate: string;
  mistakes: MistakeRecord[];
  quizAttempts: QuizAttempt[];
  studySessions: StudySession[];
  patternPractices: PatternPractice[];
  nowIso?: string;
}): DashboardMetrics {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const todayKey = toDateKey(nowIso);
  const nowMs = Date.parse(nowIso);

  const dueTodayCount = params.mistakes.filter(
    (m) => Date.parse(m.next_review_at) <= nowMs
  ).length;

  const todaySession = params.studySessions.find((s) => s.date_key === todayKey);
  const completedTodayAttempts = params.quizAttempts.filter(
    (a) => toDateKey(a.attempted_at) === todayKey
  ).length;
  const completedTodayCount = Math.max(todaySession?.reviewed_count ?? 0, completedTodayAttempts);

  const unmastered = params.mistakes.filter((m) => m.review_status !== 'mastered');
  const translationReviewCount = unmastered.filter(
    (m) => m.source_type === 'exam_translation' || m.source_type === 'gemini_import' || m.source_type === 'manual_entry'
  ).length;
  const essayWeaknessCount = unmastered.filter(
    (m) => m.source_type === 'cool_english_essay'
  ).length;

  const sevenDaysAgoMs = nowMs - 7 * 24 * 60 * 60 * 1000;
  const weeklySeconds = params.studySessions
    .filter((s) => Date.parse(`${s.date_key}T00:00:00Z`) >= sevenDaysAgoMs)
    .reduce((sum, s) => sum + (s.duration_seconds || 0), 0);

  return {
    gsatDaysRemaining: calculateDaysUntilExam(params.gsatExamDate, new Date(nowIso)),
    dueTodayCount,
    completedTodayCount,
    unmasteredCount: unmastered.length,
    totalMistakesCount: params.mistakes.length,
    translationReviewCount,
    essayWeaknessCount,
    patternPracticeCount: params.patternPractices.length,
    weeklyStudyMinutes: Math.round(weeklySeconds / 60),
  };
}

export function analyzeCrossSourceWeaknesses(params: {
  mistakes: MistakeRecord[];
  quizAttempts: QuizAttempt[];
}): TopWeaknessSummary[] {
  const byCategory = new Map<string, MistakeRecord[]>();
  for (const m of params.mistakes) {
    const list = byCategory.get(m.error_category) ?? [];
    list.push(m);
    byCategory.set(m.error_category, list);
  }

  const attemptsByMistakeId = new Map<string, QuizAttempt[]>();
  for (const att of params.quizAttempts) {
    const list = attemptsByMistakeId.get(att.mistake_id) ?? [];
    list.push(att);
    attemptsByMistakeId.set(att.mistake_id, list);
  }

  const summaries: TopWeaknessSummary[] = [];
  for (const [category, items] of byCategory.entries()) {
    const sourceSet = new Set<SourceType>();
    let repeatedCount = 0;
    let unmasteredCount = 0;
    let totalAttempts = 0;
    let correctAttempts = 0;

    for (const item of items) {
      sourceSet.add(item.source_type);
      repeatedCount += Math.max(0, (item.mistake_count ?? 1) - 1);
      if (item.review_status !== 'mastered') unmasteredCount += 1;
      const atts = attemptsByMistakeId.get(item.mistake_id) ?? [];
      totalAttempts += atts.length;
      correctAttempts += atts.filter((a) => a.is_correct).length;
    }

    const hasTranslation =
      sourceSet.has('exam_translation') || sourceSet.has('gemini_import') || sourceSet.has('manual_entry');
    const hasEssay = sourceSet.has('cool_english_essay');

    summaries.push({
      category,
      labelZh: ERROR_CATEGORY_LABELS_ZH[category] ?? category,
      count: items.length,
      repeatedCount,
      unmasteredCount,
      accuracyPct: totalAttempts > 0 ? Math.round((correctAttempts / totalAttempts) * 100) : null,
      sources: Array.from(sourceSet),
      isCrossSource: hasTranslation && hasEssay,
    });
  }

  return summaries.sort((a, b) => {
    const scoreA = a.unmasteredCount * 3 + a.count * 2 + a.repeatedCount;
    const scoreB = b.unmasteredCount * 3 + b.count * 2 + b.repeatedCount;
    return scoreB - scoreA;
  });
}

export function makeMistakeGroupId(userId: string, category: string): string {
  const safeUid = (userId || 'anon').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'anon';
  const slug = (category || 'grammar_error')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'grammar_error';
  return `grp_${safeUid}_${slug}`.slice(0, 128);
}

export function buildMistakeGroupsFromMistakes(
  userId: string,
  mistakes: MistakeRecord[],
  nowIso: string
): MistakeGroup[] {
  const byCategory = new Map<string, MistakeRecord[]>();
  for (const m of mistakes) {
    const arr = byCategory.get(m.error_category) ?? [];
    arr.push(m);
    byCategory.set(m.error_category, arr);
  }

  const groups: MistakeGroup[] = [];
  for (const [category, items] of byCategory.entries()) {
    const sourceTypes = Array.from(new Set(items.map((i) => i.source_type))).slice(0, 10);
    const totalOccurrences = items.reduce((sum, i) => sum + (i.mistake_count || 1), 0);
    groups.push({
      group_id: makeMistakeGroupId(userId, category),
      user_id: userId,
      error_category: category.slice(0, 80),
      title_zh: `${ERROR_CATEGORY_LABELS_ZH[category] ?? category}弱點群組`.slice(0, 200),
      mistake_ids: items.map((i) => i.mistake_id).slice(0, 200),
      source_types: sourceTypes,
      total_occurrences: totalOccurrences,
      created_at: nowIso,
      updated_at: nowIso,
    });
  }
  return groups;
}

export function generateTodayAdviceFromRealData(params: {
  mistakes: MistakeRecord[];
  essays: EssayRecord[];
  quizAttempts: QuizAttempt[];
  patternPractices: PatternPractice[];
  nowIso?: string;
}): string {
  const nowMs = Date.parse(params.nowIso ?? new Date().toISOString());
  if (params.mistakes.length === 0 && params.essays.length === 0) {
    return '尚未累積錯誤紀錄。建議先前往「AI 批改」上傳一張學測翻譯照片，或匯入 Cool English 作文批改，建立個人化錯題庫。';
  }

  const dueCount = params.mistakes.filter((m) => Date.parse(m.next_review_at) <= nowMs).length;
  const weaknesses = analyzeCrossSourceWeaknesses({
    mistakes: params.mistakes,
    quizAttempts: params.quizAttempts,
  });
  const top = weaknesses[0];
  const crossSource = weaknesses.find((w) => w.isCrossSource);

  const parts: string[] = [];
  if (dueCount > 0) {
    parts.push(`今日有 ${dueCount} 題已達間隔複習時機，建議優先至「複習中心」完成主動回憶。`);
  } else {
    parts.push('今日到期錯題已清空，可前往「測驗中心」進行新語境應用或錯題抽考。');
  }

  if (crossSource) {
    parts.push(
      `系統發現「${crossSource.labelZh}」同時出現在翻譯與作文中（共 ${crossSource.count} 筆），建議透過「新句型應用」將該文法實際寫入新句子。`
    );
  } else if (top) {
    parts.push(
      `目前最需補強的弱點為「${top.labelZh}」（尚未掌握 ${top.unmasteredCount} 題），複習時請特別留意詞性與句型結構。`
    );
  }

  if (params.patternPractices.length === 0 && params.mistakes.length > 0) {
    parts.push('你尚未進行「新句型應用」練習，完成一次造句應用是達成錯題精熟的必要條件。');
  }

  return parts.join(' ');
}
