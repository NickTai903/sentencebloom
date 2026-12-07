import { GlassButton } from '@/components/liquid-glass';
import React, { useMemo, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import { toDateKey } from '../utils/fsrs';

export const ReviewCalendarPage: React.FC = () => {
  const { data } = useAppState();
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [selectedDayKey, setSelectedDayKey] = useState(() => toDateKey(new Date().toISOString()));

  const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
  const firstWeekday = new Date(cursor.year, cursor.month, 1).getDay();

  const activityMap = useMemo(() => {
    const map = new Map<
      string,
      { dueCount: number; reviewedCount: number; patternCount: number }
    >();
    const ensure = (k: string) => {
      if (!map.has(k)) map.set(k, { dueCount: 0, reviewedCount: 0, patternCount: 0 });
      return map.get(k)!;
    };

    for (const m of data.mistakes) {
      if (m.next_review_at) {
        ensure(toDateKey(m.next_review_at)).dueCount += 1;
      }
    }
    for (const s of data.studySessions) {
      const entry = ensure(s.date_key);
      entry.reviewedCount += s.reviewed_count;
      entry.patternCount += s.patterns_practiced;
    }
    return map;
  }, [data.mistakes, data.studySessions]);

  const cells: Array<{ day: number | null; key: string }> = [];
  for (let i = 0; i < firstWeekday; i++) {
    cells.push({ day: null, key: `pad_${i}` });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const mm = String(cursor.month + 1).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    cells.push({ day: d, key: `${cursor.year}-${mm}-${dd}` });
  }

  const selectedDueMistakes = data.mistakes.filter(
    (m) => m.next_review_at && toDateKey(m.next_review_at) === selectedDayKey
  );
  const selectedAttempts = data.quizAttempts.filter(
    (a) => toDateKey(a.attempted_at) === selectedDayKey
  );
  const selectedPatterns = data.patternPractices.filter(
    (p) => toDateKey(p.practiced_at) === selectedDayKey
  );

  const prevMonth = () => {
    setCursor((c) =>
      c.month === 0 ? { year: c.year - 1, month: 11 } : { year: c.year, month: c.month - 1 }
    );
  };
  const nextMonth = () => {
    setCursor((c) =>
      c.month === 11 ? { year: c.year + 1, month: 0 } : { year: c.year, month: c.month + 1 }
    );
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-serif-display text-2xl sm:text-3xl font-semibold tracking-tight">
          複習與學習日曆
        </h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          檢視每日 FSRS 排程到期錯題與真實完成的測驗、句型造句紀錄
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Month Grid */}
        <section className="lg:col-span-7 bg-[var(--card)] border border-[var(--border)] rounded-2xl p-3.5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <GlassButton size="md" material="tinted"
              type="button"
              onClick={prevMonth}
              aria-label="上個月"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-[var(--border)] hover:bg-[var(--secondary)] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </GlassButton>
            <div className="font-mono-data text-base font-semibold">
              {cursor.year} 年 {cursor.month + 1} 月
            </div>
            <GlassButton size="md" material="tinted"
              type="button"
              onClick={nextMonth}
              aria-label="下個月"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-[var(--border)] hover:bg-[var(--secondary)] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </GlassButton>
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center text-xs text-[var(--muted-foreground)] font-medium">
            {['日', '一', '二', '三', '四', '五', '六'].map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {cells.map((cell) => {
              if (!cell.day) return <div key={cell.key} className="h-14" />;
              const info = activityMap.get(cell.key);
              const isSelected = selectedDayKey === cell.key;
              return (
                <GlassButton size="sm" material="tinted"
                  key={cell.key}
                  type="button"
                  onClick={() => setSelectedDayKey(cell.key)}
                  className={`w-full min-w-0 !px-0 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-transparent'
                      : 'bg-[var(--background)] border-[var(--border)] hover:bg-[var(--secondary)]/60'
                  }`}
                >
                  <span className="font-mono-data font-medium">{cell.day}</span>
                  {(info?.dueCount || info?.reviewedCount || info?.patternCount) ? (
                    <span className="font-mono-data text-[10px] opacity-85">
                      {info.dueCount > 0 ? `排${info.dueCount}` : ''}
                      {info.reviewedCount > 0 ? ` 複${info.reviewedCount}` : ''}
                    </span>
                  ) : null}
                </GlassButton>
              );
            })}
          </div>
        </section>

        {/* Day Detail Panel */}
        <section className="lg:col-span-5 bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2 border-b border-[var(--border)] pb-3">
            <CalendarIcon className="w-4 h-4" />
            <h2 className="text-base font-semibold font-mono-data">{selectedDayKey}</h2>
          </div>

          <div className="space-y-4 text-sm">
            <div>
              <div className="text-xs font-semibold text-[var(--muted-foreground)] mb-1.5">
                排程到期錯題（{selectedDueMistakes.length} 筆）
              </div>
              {selectedDueMistakes.length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)]">當日無排程到期題目。</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {selectedDueMistakes.map((m) => (
                    <li
                      key={m.mistake_id}
                      className="p-2.5 rounded-lg bg-[var(--background)] border border-[var(--border)]"
                    >
                      <div className="font-medium">{m.chinese_meaning}</div>
                      <div className="font-mono-data text-[var(--muted-foreground)] mt-0.5">
                        {m.corrected_text}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <div className="text-xs font-semibold text-[var(--muted-foreground)] mb-1.5">
                完成測驗與句型紀錄（{selectedAttempts.length + selectedPatterns.length} 筆）
              </div>
              {selectedAttempts.length === 0 && selectedPatterns.length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)]">當日尚未有測驗或句型練習紀錄。</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {selectedAttempts.map((a) => (
                    <li
                      key={a.attempt_id}
                      className="p-2.5 rounded-lg bg-[var(--background)] border border-[var(--border)] flex justify-between gap-2"
                    >
                      <span className="truncate">{a.prompt_text}</span>
                      <span
                        className={
                          a.is_correct ? 'text-[var(--diff-correct-fg)]' : 'text-[var(--diff-error-fg)]'
                        }
                      >
                        {a.is_correct ? '答對' : '待加強'}
                      </span>
                    </li>
                  ))}
                  {selectedPatterns.map((p) => (
                    <li
                      key={p.practice_id}
                      className="p-2.5 rounded-lg bg-[var(--background)] border border-[var(--border)] flex justify-between gap-2"
                    >
                      <span className="truncate">句型：{p.pattern_name}</span>
                      <span>{p.is_passed ? '通過' : '待修正'}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
