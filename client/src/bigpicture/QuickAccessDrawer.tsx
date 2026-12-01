import React, { useEffect, useRef, useState } from 'react';
import {
  Gamepad2,
  LogOut,
  Maximize2,
  Minimize2,
  Moon,
  Sliders,
  Sun,
  Type,
  Vibrate,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AppSettings,
  ControllerBrand,
  GamepadPageActions,
  InputDevice,
  ResolvedControllerBrand,
  ThemeMode,
} from '../types';
import { sound } from '../lib/sound';
import { ActionHintBar } from './ControllerGlyph';

interface Props {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void> | void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  glyphBrand: ControllerBrand;
  resolvedBrand: ResolvedControllerBrand;
  onChangeGlyphBrand: (brand: ControllerBrand) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  bigPicture: boolean;
  onExitBigPicture: () => void;
  connectedGamepad: string | null;
  pressedButtons: number[];
  activeDevice: InputDevice;
  onTestRumble: () => void;
  registerActions: (actions: GamepadPageActions | null) => void;
}

const BRAND_ORDER: ControllerBrand[] = ['auto', 'xbox', 'playstation', 'switch'];
const BRAND_LABELS: Record<ControllerBrand, string> = {
  auto: '自动识别',
  xbox: 'Xbox',
  playstation: 'PlayStation',
  switch: 'Switch',
};

const TEST_BUTTONS: { idx: number; label: string }[] = [
  { idx: 0, label: 'A/✕' },
  { idx: 1, label: 'B/○' },
  { idx: 2, label: 'X/□' },
  { idx: 3, label: 'Y/△' },
  { idx: 4, label: 'LB' },
  { idx: 5, label: 'RB' },
  { idx: 6, label: 'LT' },
  { idx: 7, label: 'RT' },
  { idx: 8, label: 'View' },
  { idx: 9, label: 'Menu' },
  { idx: 12, label: '↑' },
  { idx: 13, label: '↓' },
  { idx: 14, label: '←' },
  { idx: 15, label: '→' },
];

export const QuickAccessDrawer: React.FC<Props> = ({
  open,
  onClose,
  settings,
  onUpdateSettings,
  theme,
  onToggleTheme,
  glyphBrand,
  resolvedBrand,
  onChangeGlyphBrand,
  isFullscreen,
  onToggleFullscreen,
  bigPicture,
  onExitBigPicture,
  connectedGamepad,
  pressedButtons,
  activeDevice,
  onTestRumble,
  registerActions,
}) => {
  const [focusIdx, setFocusIdx] = useState(0);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const itemCount = bigPicture ? 8 : 7;

  useEffect(() => {
    if (open) {
      setFocusIdx(0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    itemRefs.current[focusIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [focusIdx, open]);

  const cycleBrand = (dir: 1 | -1) => {
    const i = BRAND_ORDER.indexOf(glyphBrand);
    const next = BRAND_ORDER[(i + dir + BRAND_ORDER.length) % BRAND_ORDER.length];
    onChangeGlyphBrand(next);
    sound.select();
  };

  const triggerItem = (idx: number, dir: 1 | -1 = 1) => {
    if (idx === 0) {
      const next = settings.gamepad_mode === 'focus' ? 'direct' : 'focus';
      onUpdateSettings({ gamepad_mode: next });
      sound.select();
    } else if (idx === 1) {
      cycleBrand(dir);
    } else if (idx === 2) {
      const next = settings.sound_enabled === 'false' ? 'true' : 'false';
      onUpdateSettings({ sound_enabled: next });
      if (next === 'true') {
        sound.enabled = true;
        sound.select();
      }
    } else if (idx === 3) {
      const next = settings.gamepad_rumble === 'false' ? 'true' : 'false';
      onUpdateSettings({ gamepad_rumble: next });
      sound.select();
      if (next === 'true') onTestRumble();
    } else if (idx === 4) {
      const next = settings.font_scale === 'couch' ? 'normal' : 'couch';
      onUpdateSettings({ font_scale: next });
      sound.select();
    } else if (idx === 5) {
      onToggleTheme();
    } else if (idx === 6) {
      onToggleFullscreen();
      sound.select();
    } else if (idx === 7 && bigPicture) {
      onClose();
      onExitBigPicture();
    }
  };

  useEffect(() => {
    if (!open) {
      registerActions(null);
      return;
    }
    registerActions({
      onUp: () => {
        sound.move();
        setFocusIdx((i) => (i - 1 + itemCount) % itemCount);
      },
      onDown: () => {
        sound.move();
        setFocusIdx((i) => (i + 1) % itemCount);
      },
      onLeft: () => triggerItem(focusIdx, -1),
      onRight: () => triggerItem(focusIdx, 1),
      onA: () => triggerItem(focusIdx, 1),
      onB: () => {
        sound.drawerClose();
        onClose();
      },
      onStart: () => {
        sound.drawerClose();
        onClose();
      },
    });
    return () => registerActions(null);
  }, [open, focusIdx, itemCount, settings, theme, glyphBrand, isFullscreen, bigPicture]);

  if (!open) return null;

  const soundOn = settings.sound_enabled !== 'false';
  const rumbleOn = settings.gamepad_rumble !== 'false';

  const items = [
    {
      icon: Gamepad2,
      label: '作答模式',
      desc: '焦点移动后按 A，或四键直接作答',
      value: settings.gamepad_mode === 'focus' ? '焦点 + A 确认' : 'X/Y/A/B 直选',
      accent: 'text-sky-400',
    },
    {
      icon: Sliders,
      label: '手柄图标风格',
      desc: `当前识别：${resolvedBrand.toUpperCase()}`,
      value: BRAND_LABELS[glyphBrand],
      accent: 'text-emerald-400',
    },
    {
      icon: soundOn ? Volume2 : VolumeX,
      label: '界面音效',
      desc: '焦点移动、切页与答题反馈音',
      value: soundOn ? '已开启' : '已静音',
      accent: soundOn ? 'text-emerald-400' : 'text-slate-400',
    },
    {
      icon: Vibrate,
      label: '手柄震动反馈',
      desc: '答对、连击与错误时的脉冲震动',
      value: rumbleOn ? '已开启' : '已关闭',
      accent: rumbleOn ? 'text-amber-400' : 'text-slate-400',
    },
    {
      icon: Type,
      label: '大屏字号缩放',
      desc: '远距离观看建议开启「大屏特大」',
      value: settings.font_scale === 'couch' ? '大屏特大' : '标准字号',
      accent: 'text-violet-400',
    },
    {
      icon: theme === 'dark' ? Moon : Sun,
      label: '答题界面主题',
      desc: '切换答题区深色专注或浅色护眼',
      value: theme === 'dark' ? '深色专注' : '浅色护眼',
      accent: 'text-amber-300',
    },
    {
      icon: isFullscreen ? Minimize2 : Maximize2,
      label: '浏览器全屏',
      desc: '沉浸式大屏幕全屏体验',
      value: isFullscreen ? '退出全屏' : '进入全屏',
      accent: 'text-sky-400',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="快捷菜单"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          sound.drawerClose();
          onClose();
        }
      }}
    >
      <aside className="bp-drawer-slide flex h-full w-full max-w-[420px] flex-col border-l border-white/12 bg-[#111a26]/98 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/20 text-sky-400">
              <Sliders size={17} />
            </span>
            <div>
              <h2 className="text-base font-bold text-white">快捷菜单</h2>
              <p className="text-[11px] text-slate-400">Quick Access · 随时手柄直调</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              sound.drawerClose();
              onClose();
            }}
            className="rounded-lg p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"
            aria-label="关闭快捷菜单"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto px-5 py-4">
          {items.map((item, idx) => {
            const Icon = item.icon;
            const focused = focusIdx === idx;
            return (
              <button
                key={item.label}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                type="button"
                data-focused={focused}
                onMouseEnter={() => setFocusIdx(idx)}
                onClick={() => triggerItem(idx, 1)}
                className="bp-focusable flex w-full items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-left hover:bg-white/[0.08]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon size={18} className={`shrink-0 ${item.accent}`} />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white">{item.label}</div>
                    <div className="truncate text-[11px] text-slate-400">{item.desc}</div>
                  </div>
                </div>
                <span className="shrink-0 rounded-lg border border-white/15 bg-black/30 px-2.5 py-1 text-xs font-bold text-sky-300">
                  {item.value}
                </span>
              </button>
            );
          })}

          {bigPicture && (
            <button
              ref={(el) => {
                itemRefs.current[7] = el;
              }}
              type="button"
              data-focused={focusIdx === 7}
              onMouseEnter={() => setFocusIdx(7)}
              onClick={() => triggerItem(7, 1)}
              className="bp-focusable mt-3 flex w-full items-center justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-500/12 px-4 py-3.5 text-left hover:bg-rose-500/20"
            >
              <div className="flex items-center gap-3">
                <LogOut size={18} className="text-rose-400" />
                <div>
                  <div className="text-sm font-bold text-rose-200">退出大屏幕模式</div>
                  <div className="text-[11px] text-rose-300/75">返回标准桌面界面</div>
                </div>
              </div>
            </button>
          )}

          {/* Live Controller Test Panel */}
          <div className="mt-4 rounded-xl border border-white/10 bg-black/25 p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
                <Gamepad2 size={14} className="text-emerald-400" /> 实时手柄按键测试
              </span>
              <span className="text-[11px] text-slate-400">
                {connectedGamepad ? '已连接' : '未检测到手柄'}
              </span>
            </div>
            {connectedGamepad ? (
              <>
                <p className="mb-2.5 truncate text-[11px] text-slate-400" title={connectedGamepad}>
                  {connectedGamepad}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {TEST_BUTTONS.map((btn) => {
                    const active = pressedButtons.includes(btn.idx);
                    return (
                      <span
                        key={btn.idx}
                        className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold transition ${
                          active
                            ? 'border-emerald-400 bg-emerald-500 text-slate-950 shadow-sm'
                            : 'border-white/10 bg-white/5 text-slate-400'
                        }`}
                      >
                        {btn.label}
                      </span>
                    );
                  })}
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-400">
                插入手柄并按任意键即可激活；当前也可使用键盘方向键 / Enter / Esc 体验全部功能。
              </p>
            )}
          </div>
        </div>

        <div className="border-t border-white/10 bg-black/30 px-5 py-3">
          <ActionHintBar
            brand={resolvedBrand}
            activeDevice={activeDevice}
            hints={[
              { button: 'DPAD_UD', keyboard: '↑ / ↓', label: '选择' },
              { button: 'A', keyboard: 'Enter / ←→', label: '切换' },
              { button: 'B', keyboard: 'Esc', label: '关闭' },
            ]}
          />
        </div>
      </aside>
    </div>
  );
};
