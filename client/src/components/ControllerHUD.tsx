import React, { useState } from 'react';
import { Gamepad2, HelpCircle, Keyboard, X } from 'lucide-react';
import { GamepadMode, InputDevice } from '../types';

export interface HudHint {
  gamepad: string;
  keyboard: string;
  label: string;
  accent?: 'green' | 'blue' | 'amber' | 'red' | 'default';
}

interface Props {
  connectedGamepad: string | null;
  activeDevice: InputDevice;
  gamepadMode: GamepadMode;
  hints: HudHint[];
  onToggleMode?: () => void;
}

const badgeStyles: Record<string, string> = {
  green: 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]/30',
  blue: 'bg-[var(--accent-blue-soft)] text-[var(--accent-blue)] border-[var(--accent-blue)]/30',
  amber: 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)] border-[var(--accent-amber)]/30',
  red: 'bg-[var(--danger-soft)] text-[var(--danger)] border-[var(--danger)]/30',
  default: 'bg-[var(--bg-surface-subtle)] text-[var(--fg-secondary)] border-[var(--border-subtle)]',
};

export const ControllerHUD: React.FC<Props> = ({
  connectedGamepad,
  activeDevice,
  gamepadMode,
  hints,
  onToggleMode,
}) => {
  const [popoverOpen, setPopoverOpen] = useState(false);

  // When no gamepad is connected, collapse into a discreet bottom-right "?" shortcut pill
  if (!connectedGamepad) {
    return (
      <div className="fixed right-4 bottom-4 z-30 flex flex-col items-end gap-2">
        {popoverOpen && (
          <div
            role="dialog"
            aria-label="快捷键参考"
            className="animate-fade-slide-up w-72 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 shadow-[var(--shadow-lg)]"
          >
            <div className="mb-2.5 flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--fg-primary)]">
                <Keyboard size={14} className="text-[var(--accent)]" /> 当前页面快捷键
              </span>
              <button
                type="button"
                onClick={() => setPopoverOpen(false)}
                className="rounded-md p-1 text-[var(--fg-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--fg-primary)]"
                aria-label="关闭快捷键提示"
              >
                <X size={14} />
              </button>
            </div>
            <div className="space-y-1.5">
              {hints.map((h, i) => (
                <div key={i} className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--fg-secondary)]">{h.label}</span>
                  <kbd
                    className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                      badgeStyles[h.accent || 'default']
                    }`}
                  >
                    {h.keyboard}
                  </kbd>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-[var(--border-subtle)] pt-2 text-[11px] text-[var(--fg-muted)]">
              <span className="flex items-center gap-1.5">
                <Gamepad2 size={13} /> 手柄未连接
              </span>
              <span>接入 Xbox 手柄自动展开</span>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setPopoverOpen((v) => !v)}
          aria-expanded={popoverOpen}
          title="查看键盘快捷键"
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-3 py-1.5 text-xs font-semibold text-[var(--fg-secondary)] shadow-[var(--shadow-md)] backdrop-blur-md transition hover:border-[var(--accent)] hover:text-[var(--fg-primary)]"
        >
          <HelpCircle size={14} className="text-[var(--accent)]" />
          <span>快捷键</span>
        </button>
      </div>
    );
  }

  return (
    <footer className="controller-hud sticky bottom-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-4 py-2 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div
            className="flex items-center gap-2 rounded-full border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent)]"
            title={connectedGamepad}
          >
            <span className="h-2 w-2 rounded-full bg-[var(--accent)] animate-pulse" />
            <Gamepad2 className="h-3.5 w-3.5" />
            <span>Xbox 手柄已连接</span>
          </div>

          <div className="hidden items-center gap-1.5 text-xs text-[var(--fg-muted)] sm:flex">
            {activeDevice === 'gamepad' ? (
              <Gamepad2 className="h-3.5 w-3.5 text-[var(--accent)]" />
            ) : (
              <Keyboard className="h-3.5 w-3.5 text-[var(--accent-blue)]" />
            )}
            <span>{activeDevice === 'gamepad' ? '手柄输入' : '键盘输入'}</span>
          </div>

          {onToggleMode && (
            <button
              onClick={onToggleMode}
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--fg-secondary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              作答：{gamepadMode === 'focus' ? '焦点+A确认' : 'X/Y/A/B 直选'}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {hints.map((h, i) => (
            <div key={i} className="flex items-center gap-1.5 text-xs">
              <kbd
                className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                  badgeStyles[h.accent || 'default']
                }`}
              >
                {activeDevice === 'gamepad' ? h.gamepad : h.keyboard}
              </kbd>
              <span className="text-[var(--fg-secondary)]">{h.label}</span>
            </div>
          ))}
        </div>
      </div>
    </footer>
  );
};
