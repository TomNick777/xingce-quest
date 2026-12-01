import React from 'react';
import { Trophy } from 'lucide-react';
import { AchievementItem } from '../types';

interface Props {
  achievement: AchievementItem | null;
}

export const AchievementToast: React.FC<Props> = ({ achievement }) => {
  if (!achievement) return null;

  return (
    <div className="achievement-toast animate-fade-slide-up fixed right-5 bottom-16 z-50 max-w-xs pointer-events-none" role="status">
      <div className="achievement-card flex items-center gap-3 rounded-xl border border-[var(--accent)]/40 bg-[var(--bg-surface)] px-4 py-3 shadow-[var(--shadow-lg)]">
        <div className="achievement-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
          <Trophy className="h-5 w-5" />
        </div>
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
            成就已解锁
          </div>
          <div className="text-sm font-bold text-[var(--fg-primary)]">{achievement.title}</div>
          <div className="text-xs text-[var(--fg-secondary)]">{achievement.description}</div>
        </div>
      </div>
    </div>
  );
};
