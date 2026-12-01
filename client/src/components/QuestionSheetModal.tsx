import React, { useEffect, useState } from 'react';
import { Flag, X } from 'lucide-react';
import { GamepadPageActions, QuestionItem } from '../types';

interface Props {
  open: boolean;
  questions: QuestionItem[];
  currentIndex: number;
  answers: Record<number, { selected: string; isCorrect?: boolean }>;
  onJump: (index: number) => void;
  onClose: () => void;
  onFinishMock?: () => void;
  isMock: boolean;
  registerSheetActions?: (actions: GamepadPageActions | null) => void;
}

export const QuestionSheetModal: React.FC<Props> = ({
  open,
  questions,
  currentIndex,
  answers,
  onJump,
  onClose,
  onFinishMock,
  isMock,
  registerSheetActions,
}) => {
  const [focusedIdx, setFocusedIdx] = useState(currentIndex);

  useEffect(() => {
    if (open) setFocusedIdx(currentIndex);
  }, [open, currentIndex]);

  useEffect(() => {
    if (!open || !registerSheetActions) return;
    const total = questions.length;
    if (!total) return;
    const cols = window.innerWidth >= 640 ? 10 : 6;
    registerSheetActions({
      onLeft: () => setFocusedIdx((i) => (i - 1 + total) % total),
      onRight: () => setFocusedIdx((i) => (i + 1) % total),
      onUp: () => setFocusedIdx((i) => (i - cols + total) % total),
      onDown: () => setFocusedIdx((i) => (i + cols) % total),
      onA: () => {
        onJump(focusedIdx);
        onClose();
      },
      onB: onClose,
      onX: () => {
        if (isMock && onFinishMock) onFinishMock();
      },
    });
    return () => registerSheetActions(null);
  }, [open, questions.length, focusedIdx, isMock]);

  useEffect(() => {
    if (!open) return;
    const total = questions.length;
    if (!total) return;
    const onKey = (e: KeyboardEvent) => {
      const cols = window.innerWidth >= 640 ? 10 : 6;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setFocusedIdx((i) => (i - 1 + total) % total);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setFocusedIdx((i) => (i + 1) % total);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusedIdx((i) => (i - cols + total) % total);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusedIdx((i) => (i + cols) % total);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onJump(focusedIdx);
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, questions.length, focusedIdx]);

  if (!open) return null;

  const answeredCount = Object.keys(answers).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
      style={{ background: 'var(--bg-backdrop)' }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="答题卡"
        className="animate-fade-slide-up w-full max-w-2xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-lg)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-[var(--fg-primary)]">
              答题卡 ({answeredCount}/{questions.length})
            </h3>
            <p className="text-xs text-[var(--fg-muted)]">方向键 / 摇杆选号，Enter / A 跳转 · B / Esc 关闭</p>
          </div>
          <button
            onClick={onClose}
            aria-label="关闭答题卡"
            className="rounded-lg p-2 text-[var(--fg-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--fg-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid max-h-[55vh] grid-cols-6 gap-2 overflow-y-auto p-1 sm:grid-cols-10">
          {questions.map((q, idx) => {
            const ans = answers[q.id];
            const isCurr = idx === currentIndex;
            const isFocus = idx === focusedIdx;
            let cls =
              'border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--fg-secondary)] hover:border-[var(--border-strong)]';
            if (ans) {
              cls = isMock
                ? 'border-[var(--accent-blue)]/45 bg-[var(--accent-blue-soft)] text-[var(--accent-blue)]'
                : ans.isCorrect
                ? 'border-[var(--accent)]/45 bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--danger)]/45 bg-[var(--danger-soft)] text-[var(--danger)]';
            }
            if (isCurr) {
              cls += ' ring-2 ring-[var(--accent-amber)] ring-offset-2 ring-offset-[var(--bg-surface)]';
            }
            if (isFocus) {
              cls += ' outline-2 outline-[var(--accent)] scale-105';
            }
            return (
              <button
                key={q.id}
                onMouseEnter={() => setFocusedIdx(idx)}
                onClick={() => {
                  onJump(idx);
                  onClose();
                }}
                className={`flex h-10 items-center justify-center rounded-lg border text-sm font-bold transition ${cls}`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>

        <div className="mt-5 flex items-center justify-end gap-3 border-t border-[var(--border-subtle)] pt-4">
          <button onClick={onClose} className="ui-btn ui-btn-secondary px-4 py-2">
            继续作答
          </button>
          {isMock && onFinishMock && (
            <button onClick={onFinishMock} className="ui-btn ui-btn-primary px-5 py-2">
              <Flag className="h-4 w-4" />
              立即交卷评分 (X)
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
