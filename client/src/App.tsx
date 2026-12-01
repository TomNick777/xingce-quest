import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpenCheck,
  FileSpreadsheet,
  Home,
  Moon,
  Mountain,
  Settings,
  Sun,
  Swords,
  Trophy,
  Tv,
} from 'lucide-react';
import {
  AchievementItem,
  AppSettings,
  ArenaConfig,
  BigPictureTab,
  ControllerBrand,
  GamepadPageActions,
  InputDevice,
  PageRoute,
  QuestionItem,
  RankInfo,
  SavedArenaSession,
  ThemeMode,
} from './types';
import { apiGet, apiPost } from './lib/api';
import { sound } from './lib/sound';
import { isTypingInInput, useGamepad } from './hooks/useGamepad';
import { ControllerHUD, HudHint } from './components/ControllerHUD';
import { AchievementToast } from './components/AchievementToast';
import { AIDrawer } from './components/AIDrawer';
import { QuickAccessDrawer } from './bigpicture/QuickAccessDrawer';
import { BigPictureShell } from './bigpicture/BigPictureShell';
import { HomePage } from './pages/HomePage';
import { PracticeSetupPage } from './pages/PracticeSetupPage';
import { ArenaPage } from './pages/ArenaPage';
import { WrongBookPage } from './pages/WrongBookPage';
import { StatsPage } from './pages/StatsPage';
import { SettingsPage } from './pages/SettingsPage';

const THEME_KEY = 'xingce_theme';
const BIG_PICTURE_KEY = 'xingce_big_picture';
const GLYPH_BRAND_KEY = 'xingce_glyph_brand';

const DEFAULT_SETTINGS: AppSettings = {
  ai_base_url: 'https://api.deepseek.com/v1',
  ai_api_key: '',
  ai_model: 'deepseek-chat',
  ai_vision_enabled: 'false',
  gamepad_mode: 'focus',
  gamepad_rumble: 'true',
  sound_enabled: 'true',
  font_scale: 'normal',
  daily_goal: '30',
  question_time_warn_sec: '50',
};

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [page, setPage] = useState<PageRoute>('home');
  const [setupTab, setSetupTab] = useState<'module' | 'mock'>('module');
  const [setupModule, setSetupModule] = useState('全部');
  const [setupSubType, setSetupSubType] = useState('全部');
  const [arenaConfig, setArenaConfig] = useState<ArenaConfig | null>(null);
  const [resumeSession, setResumeSession] = useState<SavedArenaSession | null>(null);
  const [arenaReturnPage, setArenaReturnPage] = useState<'home' | 'wrongbook'>('home');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [activeDevice, setActiveDevice] = useState<InputDevice>('keyboard');
  const [topRank, setTopRank] = useState<RankInfo | null>(null);

  const [homeTile, setHomeTile] = useState(0);
  const [focusedOption, setFocusedOption] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [scratchpadOpen, setScratchpadOpen] = useState(false);

  const [bigPicture, setBigPicture] = useState<boolean>(() => {
    try {
      return localStorage.getItem(BIG_PICTURE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [bpTab, setBpTab] = useState<BigPictureTab>('home');
  const [glyphBrand, setGlyphBrand] = useState<ControllerBrand>(() => {
    try {
      const saved = localStorage.getItem(GLYPH_BRAND_KEY) as ControllerBrand | null;
      return saved === 'xbox' || saved === 'playstation' || saved === 'switch' ? saved : 'auto';
    } catch {
      return 'auto';
    }
  });
  const [quickAccessOpen, setQuickAccessOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => { window.scrollTo(0, 0); }, [page]);

  // AI Drawer state
  const [aiDrawer, setAiDrawer] = useState<{ open: boolean; q: QuestionItem | null; selected?: string }>({
    open: false,
    q: null,
  });

  // Achievement Toast queue
  const [toastAchievement, setToastAchievement] = useState<AchievementItem | null>(null);
  const toastQueueRef = useRef<AchievementItem[]>([]);
  const toastTimerRef = useRef<number | null>(null);

  const materialScrollRef = useRef<HTMLDivElement | null>(null);
  const questionScrollRef = useRef<HTMLDivElement | null>(null);
  const aiScrollRef = useRef<HTMLDivElement | null>(null);

  const pageGamepadRef = useRef<GamepadPageActions | null>(null);
  const sheetGamepadRef = useRef<GamepadPageActions | null>(null);
  const bpActionsRef = useRef<GamepadPageActions | null>(null);
  const quickAccessRef = useRef<GamepadPageActions | null>(null);

  const arenaActionsRef = useRef<{
    selectOption: (idx: number) => void;
    eliminateOption: (idx: number) => void;
    prevQuestion: () => void;
    nextQuestion: () => void;
    toggleBookmark: () => void;
    openCurrentAI: () => void;
    rateSm2: (quality: number, label: string) => void;
    isReviewExplanationVisible: () => boolean;
  } | null>(null);

  useEffect(() => {
    apiGet<{ settings: AppSettings }>('/api/settings')
      .then((d) => {
        if (d.settings) {
          setSettings(d.settings);
          sound.enabled = d.settings.sound_enabled !== 'false';
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (page === 'home' || page === 'stats') {
      apiGet<{ profile: { rank: RankInfo } }>('/api/stats')
        .then((d) => {
          if (d.profile?.rank) setTopRank(d.profile.rank);
        })
        .catch(() => {});
    }
  }, [page]);

  const saveSettings = async (partial: Partial<AppSettings> & { clear_api_key?: boolean }) => {
    const res = await apiPost<{ settings: AppSettings }>('/api/settings', partial);
    setSettings(res.settings);
    sound.enabled = res.settings.sound_enabled !== 'false';
  };

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
    sound.select();
  };

  const toggleFontScale = () => {
    const next = settings.font_scale === 'couch' ? 'normal' : 'couch';
    saveSettings({ font_scale: next });
    sound.select();
  };

  const toggleGamepadMode = () => {
    const next = settings.gamepad_mode === 'focus' ? 'direct' : 'focus';
    saveSettings({ gamepad_mode: next });
    sound.select();
  };

  const toggleFullscreen = () => {
    try {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    } catch {
      // Ignore fullscreen restrictions
    }
  };

  const enterBigPicture = () => {
    setBigPicture(true);
    try {
      localStorage.setItem(BIG_PICTURE_KEY, 'true');
    } catch {
      // ignore
    }
    sound.bigPictureEnter();
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  };

  const exitBigPicture = () => {
    setBigPicture(false);
    setQuickAccessOpen(false);
    try {
      localStorage.setItem(BIG_PICTURE_KEY, 'false');
    } catch {
      // ignore
    }
    sound.bigPictureExit();
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const changeGlyphBrand = (brand: ControllerBrand) => {
    setGlyphBrand(brand);
    try {
      localStorage.setItem(GLYPH_BRAND_KEY, brand);
    } catch {
      // ignore
    }
  };

  const closeOverlays = useCallback(() => {
    setAiDrawer((p) => (p.open ? { ...p, open: false } : p));
    setSheetOpen(false);
    setScratchpadOpen(false);
  }, []);

  const navigate = (
    target: PageRoute,
    opts?: { setupTab?: 'module' | 'mock'; module?: string; subType?: string }
  ) => {
    closeOverlays();
    if (target === 'setup') {
      setSetupTab(opts?.setupTab ?? 'module');
      setSetupModule(opts?.module ?? '全部');
      setSetupSubType(opts?.subType ?? '全部');
    }
    setPage(target);
    sound.select();
  };

  const startArenaWithConfig = (
    cfg: ArenaConfig,
    session?: SavedArenaSession | null,
    returnTo: 'home' | 'wrongbook' = 'home'
  ) => {
    closeOverlays();
    setArenaReturnPage(returnTo);
    setResumeSession(session || null);
    setArenaConfig(cfg);
    setPage('arena');
  };

  const startDueReview = async () => {
    try {
      const res = await apiGet<{ questions: QuestionItem[] }>('/api/wrongbook?filter=due');
      if (res.questions.length > 0) {
        startArenaWithConfig({
          mode: 'review',
          title: 'SM-2 今日智能复习',
          questions: res.questions,
        });
      } else {
        setPage('wrongbook');
      }
    } catch {
      setPage('wrongbook');
    }
  };

  const showNextToast = useCallback(() => {
    const next = toastQueueRef.current.shift() || null;
    setToastAchievement(next);
    if (next) {
      sound.achievement();
      toastTimerRef.current = window.setTimeout(() => {
        showNextToast();
      }, 4000);
    } else {
      toastTimerRef.current = null;
    }
  }, []);

  const unlockAchievements = useCallback((items: AchievementItem[]) => {
    if (!items.length) return;
    toastQueueRef.current.push(...items);
    if (toastTimerRef.current === null) {
      showNextToast();
    }
  }, [showNextToast]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const openAIForId = (questionId: number, selected?: string) => {
    const q = arenaConfig?.questions.find((item) => item.id === questionId) || null;
    setAiDrawer({ open: true, q, selected });
  };

  // Home tile triggers
  const triggerHomeTile = (idx: number) => {
    if (idx === 0) navigate('setup', { setupTab: 'module' });
    else if (idx === 1) navigate('setup', { setupTab: 'mock' });
    else if (idx === 2) startDueReview();
    else if (idx === 3) navigate('stats');
    else if (idx === 4) navigate('wrongbook');
    else if (idx === 5) navigate('settings');
  };

  // Helper to route SM-2 review rating when review explanation is visible
  const trySm2GamepadAction = (key: 'X' | 'Y' | 'A' | 'B') => {
    if (page !== 'arena' || !arenaActionsRef.current?.isReviewExplanationVisible()) return false;
    const map = {
      X: { q: 1, label: '重来 (1天)' },
      Y: { q: 3, label: '困难' },
      A: { q: 4, label: '良好' },
      B: { q: 5, label: '已掌握 (14天+)' },
    };
    const item = map[key];
    arenaActionsRef.current.rateSm2(item.q, item.label);
    return true;
  };

  // Gamepad hook
  const { connectedName, detectedBrand, pressedButtons, triggerRumble } = useGamepad(
    {
      onAnyGamepadInput: () => setActiveDevice('gamepad'),
      onGuide: () => {
        setQuickAccessOpen((prev) => {
          const next = !prev;
          next ? sound.drawerOpen() : sound.drawerClose();
          return next;
        });
      },
      onUp: () => {
        if (quickAccessOpen) {
          quickAccessRef.current?.onUp?.();
          return;
        }
        if (bigPicture && page !== 'arena') {
          bpActionsRef.current?.onUp?.();
          return;
        }
        if (aiDrawer.open || scratchpadOpen) return;
        sound.move();
        if (sheetOpen) {
          sheetGamepadRef.current?.onUp?.();
          return;
        }
        if (page === 'home') setHomeTile((t) => (t - 1 + 6) % 6);
        else if (page === 'arena' && settings.gamepad_mode === 'focus') setFocusedOption((o) => (o + 3) % 4);
        else pageGamepadRef.current?.onUp?.();
      },
      onDown: () => {
        if (quickAccessOpen) {
          quickAccessRef.current?.onDown?.();
          return;
        }
        if (bigPicture && page !== 'arena') {
          bpActionsRef.current?.onDown?.();
          return;
        }
        if (aiDrawer.open || scratchpadOpen) return;
        sound.move();
        if (sheetOpen) {
          sheetGamepadRef.current?.onDown?.();
          return;
        }
        if (page === 'home') setHomeTile((t) => (t + 1) % 6);
        else if (page === 'arena' && settings.gamepad_mode === 'focus') setFocusedOption((o) => (o + 1) % 4);
        else pageGamepadRef.current?.onDown?.();
      },
      onLeft: () => {
        if (quickAccessOpen) {
          quickAccessRef.current?.onLeft?.();
          return;
        }
        if (bigPicture && page !== 'arena') {
          bpActionsRef.current?.onLeft?.();
          return;
        }
        if (aiDrawer.open || scratchpadOpen) return;
        sound.move();
        if (sheetOpen) {
          sheetGamepadRef.current?.onLeft?.();
          return;
        }
        if (page === 'home') setHomeTile((t) => (t + 3) % 6);
        else if (page === 'arena') arenaActionsRef.current?.prevQuestion();
        else pageGamepadRef.current?.onLeft?.();
      },
      onRight: () => {
        if (quickAccessOpen) {
          quickAccessRef.current?.onRight?.();
          return;
        }
        if (bigPicture && page !== 'arena') {
          bpActionsRef.current?.onRight?.();
          return;
        }
        if (aiDrawer.open || scratchpadOpen) return;
        sound.move();
        if (sheetOpen) {
          sheetGamepadRef.current?.onRight?.();
          return;
        }
        if (page === 'home') setHomeTile((t) => (t + 3) % 6);
        else if (page === 'arena') arenaActionsRef.current?.nextQuestion();
        else pageGamepadRef.current?.onRight?.();
      },
      onA: () => {
        if (quickAccessOpen) {
          quickAccessRef.current?.onA?.();
          return;
        }
        if (bigPicture && page !== 'arena') {
          bpActionsRef.current?.onA?.();
          return;
        }
        if (aiDrawer.open || scratchpadOpen) return;
        if (sheetOpen) {
          sheetGamepadRef.current?.onA?.();
          return;
        }
        if (page === 'home') {
          triggerHomeTile(homeTile);
        } else if (page === 'arena') {
          if (trySm2GamepadAction('A')) return;
          if (settings.gamepad_mode === 'direct') {
            arenaActionsRef.current?.selectOption(2);
          } else {
            arenaActionsRef.current?.selectOption(focusedOption);
          }
        } else {
          pageGamepadRef.current?.onA?.();
        }
      },
      onB: () => {
        if (quickAccessOpen) {
          quickAccessRef.current?.onB?.();
          return;
        }
        if (bigPicture && page !== 'arena') {
          bpActionsRef.current?.onB?.();
          return;
        }
        if (scratchpadOpen) {
          setScratchpadOpen(false);
          return;
        }
        if (aiDrawer.open) {
          setAiDrawer((prev) => ({ ...prev, open: false }));
          return;
        }
        if (sheetOpen) {
          sheetGamepadRef.current?.onB?.();
          return;
        }
        if (page === 'arena') {
          if (trySm2GamepadAction('B')) return;
          if (settings.gamepad_mode === 'direct') {
            arenaActionsRef.current?.selectOption(3);
            return;
          }
          setPage('home');
          sound.select();
          return;
        }
        if (page !== 'home') {
          pageGamepadRef.current?.onB ? pageGamepadRef.current.onB() : setPage('home');
          sound.select();
        }
      },
      onX: () => {
        if (quickAccessOpen) return;
        if (bigPicture && page !== 'arena') {
          bpActionsRef.current?.onX?.();
          return;
        }
        if (aiDrawer.open || scratchpadOpen) return;
        if (sheetOpen) {
          sheetGamepadRef.current?.onX?.();
          return;
        }
        if (page === 'arena') {
          if (trySm2GamepadAction('X')) return;
          if (settings.gamepad_mode === 'direct') arenaActionsRef.current?.selectOption(0);
        } else {
          pageGamepadRef.current?.onX?.();
        }
      },
      onY: () => {
        if (quickAccessOpen) return;
        if (bigPicture && page !== 'arena') {
          bpActionsRef.current?.onY?.();
          return;
        }
        if (aiDrawer.open || scratchpadOpen || sheetOpen) return;
        if (page === 'arena') {
          if (trySm2GamepadAction('Y')) return;
          if (settings.gamepad_mode === 'direct') arenaActionsRef.current?.selectOption(1);
        } else {
          pageGamepadRef.current?.onY?.();
        }
      },
      onLB: () => {
        if (quickAccessOpen) return;
        if (bigPicture && page !== 'arena') {
          bpActionsRef.current?.onLB?.();
          return;
        }
        if (aiDrawer.open || scratchpadOpen || sheetOpen) return;
        if (page === 'arena') arenaActionsRef.current?.prevQuestion();
        else pageGamepadRef.current?.onLB?.();
      },
      onRB: () => {
        if (quickAccessOpen) return;
        if (bigPicture && page !== 'arena') {
          bpActionsRef.current?.onRB?.();
          return;
        }
        if (aiDrawer.open || scratchpadOpen || sheetOpen) return;
        if (page === 'arena') arenaActionsRef.current?.nextQuestion();
        else pageGamepadRef.current?.onRB?.();
      },
      onLT: () => {
        if (quickAccessOpen) return;
        if (bigPicture && page !== 'arena') {
          bpActionsRef.current?.onLT?.();
          return;
        }
        if (page === 'arena' && !aiDrawer.open && !scratchpadOpen) arenaActionsRef.current?.toggleBookmark();
      },
      onRT: () => {
        if (quickAccessOpen) return;
        if (bigPicture && page !== 'arena') {
          bpActionsRef.current?.onRT?.();
          return;
        }
        if (page === 'arena' && !scratchpadOpen) {
          if (aiDrawer.open) setAiDrawer((p) => ({ ...p, open: false }));
          else arenaActionsRef.current?.openCurrentAI();
        }
      },
      onStart: () => {
        if (quickAccessOpen) {
          quickAccessRef.current?.onStart?.();
          return;
        }
        if (bigPicture && page !== 'arena') {
          bpActionsRef.current?.onStart?.();
          return;
        }
        if (page === 'arena' && !scratchpadOpen) {
          if (bigPicture) {
            setQuickAccessOpen((prev) => {
              const next = !prev;
              next ? sound.drawerOpen() : sound.drawerClose();
              return next;
            });
          } else {
            setSheetOpen((s) => !s);
          }
        }
      },
      onBack: () => {
        if (quickAccessOpen) {
          sound.drawerClose();
          setQuickAccessOpen(false);
          return;
        }
        if (page === 'arena' && bigPicture && !scratchpadOpen) {
          setSheetOpen((s) => !s);
          return;
        }
        if (page !== 'home') {
          closeOverlays();
          setPage(page === 'arena' ? arenaReturnPage : 'home');
        }
      },
      onRightStickScroll: (dy) => {
        if (quickAccessOpen) return;
        if (bigPicture && page !== 'arena') {
          bpActionsRef.current?.onScroll?.(dy);
          return;
        }
        if (aiDrawer.open && aiScrollRef.current) {
          aiScrollRef.current.scrollTop += dy;
          return;
        }
        if (page === 'arena') {
          const target = materialScrollRef.current || questionScrollRef.current;
          if (target && target.scrollHeight > target.clientHeight) target.scrollTop += dy;
          else window.scrollBy(0, dy);
        } else {
          pageGamepadRef.current?.onScroll?.(dy);
        }
      },
    },
    {
      rumbleEnabled: settings.gamepad_rumble !== 'false',
      trackLiveButtons: page === 'settings' || quickAccessOpen,
    }
  );

  const resolvedBrand = glyphBrand === 'auto' ? detectedBrand : glyphBrand;

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      setActiveDevice('keyboard');
      if (isTypingInInput()) return;

      if (e.shiftKey && e.key === 'Tab') {
        e.preventDefault();
        setQuickAccessOpen((prev) => {
          const next = !prev;
          next ? sound.drawerOpen() : sound.drawerClose();
          return next;
        });
        return;
      }

      if (quickAccessOpen) {
        const k = e.key.toLowerCase();
        if (e.key === 'Escape') {
          e.preventDefault();
          quickAccessRef.current?.onB?.();
        } else if (e.key === 'ArrowUp' || k === 'w') {
          e.preventDefault();
          quickAccessRef.current?.onUp?.();
        } else if (e.key === 'ArrowDown' || k === 's') {
          e.preventDefault();
          quickAccessRef.current?.onDown?.();
        } else if (e.key === 'ArrowLeft' || k === 'a') {
          e.preventDefault();
          quickAccessRef.current?.onLeft?.();
        } else if (e.key === 'ArrowRight' || k === 'd') {
          e.preventDefault();
          quickAccessRef.current?.onRight?.();
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          quickAccessRef.current?.onA?.();
        }
        return;
      }

      if (bigPicture && page !== 'arena') {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const k = e.key.toLowerCase();
        if (e.key === 'ArrowUp' || k === 'w') {
          e.preventDefault();
          bpActionsRef.current?.onUp?.();
        } else if (e.key === 'ArrowDown' || k === 's') {
          e.preventDefault();
          bpActionsRef.current?.onDown?.();
        } else if (e.key === 'ArrowLeft' || k === 'a') {
          e.preventDefault();
          bpActionsRef.current?.onLeft?.();
        } else if (e.key === 'ArrowRight' || k === 'd') {
          e.preventDefault();
          bpActionsRef.current?.onRight?.();
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          bpActionsRef.current?.onA?.();
        } else if (e.key === 'Escape' || e.key === 'Backspace') {
          e.preventDefault();
          bpActionsRef.current?.onB?.();
        } else if (k === 'q') {
          e.preventDefault();
          bpActionsRef.current?.onLB?.();
        } else if (k === 'e') {
          e.preventDefault();
          bpActionsRef.current?.onRB?.();
        } else if (k === 'z') {
          e.preventDefault();
          bpActionsRef.current?.onLT?.();
        } else if (k === 'c') {
          e.preventDefault();
          bpActionsRef.current?.onRT?.();
        } else if (k === 'x') {
          e.preventDefault();
          bpActionsRef.current?.onX?.();
        } else if (k === 'y') {
          e.preventDefault();
          bpActionsRef.current?.onY?.();
        }
        return;
      }

      if (e.key === 'Escape') {
        if (scratchpadOpen) setScratchpadOpen(false);
        else if (aiDrawer.open) setAiDrawer((p) => ({ ...p, open: false }));
        else if (sheetOpen) setSheetOpen(false);
        else if (page !== 'home') {
          closeOverlays();
          setPage(page === 'arena' ? arenaReturnPage : 'home');
        }
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (page === 'home') {
        if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D' || e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
          setHomeTile((t) => (t + 3) % 6);
        } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
          setHomeTile((t) => {
            const col = Math.floor(t / 3);
            const row = ((t % 3) + 1) % 3;
            return col * 3 + row;
          });
        } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
          setHomeTile((t) => {
            const col = Math.floor(t / 3);
            const row = ((t % 3) + 2) % 3;
            return col * 3 + row;
          });
        } else if ((e.key === 'Enter' || e.key === ' ') && !(e.target instanceof HTMLButtonElement)) {
          e.preventDefault();
          triggerHomeTile(homeTile);
        }
        return;
      }

      if (page === 'arena' && !aiDrawer.open && !sheetOpen && !scratchpadOpen) {
        if ((e.key === 'Enter' || e.key === ' ') && e.target instanceof HTMLButtonElement) return;
        const k = e.key.toLowerCase();
        if (e.shiftKey && ['Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(e.code)) {
          e.preventDefault();
          arenaActionsRef.current?.eliminateOption(Number(e.code.slice(5)) - 1);
          return;
        }
        if (arenaActionsRef.current?.isReviewExplanationVisible()) {
          if (k === '1') { arenaActionsRef.current.rateSm2(1, '重来 (1天)'); return; }
          if (k === '2') { arenaActionsRef.current.rateSm2(3, '困难'); return; }
          if (k === '3') { arenaActionsRef.current.rateSm2(4, '良好'); return; }
          if (k === '4') { arenaActionsRef.current.rateSm2(5, '已掌握 (14天+)'); return; }
        }
        if (k === '1' || k === 'a') arenaActionsRef.current?.selectOption(0);
        else if (k === '2' || k === 'b') arenaActionsRef.current?.selectOption(1);
        else if (k === '3' || k === 'c') arenaActionsRef.current?.selectOption(2);
        else if (k === '4' || k === 'd') arenaActionsRef.current?.selectOption(3);
        else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setFocusedOption((o) => (o + 3) % 4);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          setFocusedOption((o) => (o + 1) % 4);
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          arenaActionsRef.current?.selectOption(focusedOption);
        } else if (e.key === 'ArrowLeft' || k === '[') {
          arenaActionsRef.current?.prevQuestion();
        } else if (e.key === 'ArrowRight' || k === ']') {
          arenaActionsRef.current?.nextQuestion();
        } else if (k === 'f') {
          arenaActionsRef.current?.toggleBookmark();
        } else if (k === 'i') {
          arenaActionsRef.current?.openCurrentAI();
        } else if (k === 'p') {
          setScratchpadOpen(true);
        } else if (e.key === 'Tab') {
          e.preventDefault();
          setSheetOpen(true);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [page, homeTile, focusedOption, aiDrawer.open, sheetOpen, scratchpadOpen, quickAccessOpen, bigPicture]);

  const hudHints: HudHint[] =
    page === 'home'
      ? [
          { gamepad: 'D-Pad / 摇杆', keyboard: 'WASD / 方向键', label: '切换入口', accent: 'blue' },
          { gamepad: 'A', keyboard: 'Enter', label: '进入', accent: 'green' },
        ]
      : page === 'arena'
      ? [
          {
            gamepad: settings.gamepad_mode === 'direct' ? 'X/Y/A/B' : '↑↓ + A',
            keyboard: '1-4 / A-D',
            label: '选择答案',
            accent: 'green',
          },
          { gamepad: 'LB / RB', keyboard: '← / →', label: '切题', accent: 'blue' },
          { gamepad: 'RT', keyboard: 'I', label: 'AI 解析', accent: 'amber' },
          { gamepad: 'LT', keyboard: 'F', label: '收藏', accent: 'default' },
          { gamepad: 'Start', keyboard: 'Tab', label: '答题卡', accent: 'default' },
        ]
      : page === 'setup'
      ? [
          { gamepad: 'LB / RB', keyboard: '点击标签', label: '专项/模考', accent: 'blue' },
          { gamepad: '↑↓←→', keyboard: '点选', label: '调参', accent: 'default' },
          { gamepad: 'A', keyboard: 'Enter', label: '开始', accent: 'green' },
          { gamepad: 'B', keyboard: 'Esc', label: '返回', accent: 'red' },
        ]
      : page === 'wrongbook'
      ? [
          { gamepad: 'LB / RB', keyboard: '顶部标签', label: '切换队列', accent: 'blue' },
          { gamepad: '↑↓ + A', keyboard: '点击题干', label: '单题重练', accent: 'green' },
          { gamepad: 'X', keyboard: '开始复习', label: '刷全队列', accent: 'amber' },
          { gamepad: 'B', keyboard: 'Esc', label: '返回', accent: 'red' },
        ]
      : [{ gamepad: 'B', keyboard: 'Esc', label: '返回首页', accent: 'red' }];

  const navItems: {
    id: string;
    label: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
    active: boolean;
    onClick: () => void;
  }[] = [
    { id: 'home', label: '今日', icon: Home, active: page === 'home', onClick: () => navigate('home') },
    {
      id: 'module',
      label: '专项练习',
      icon: Swords,
      active: page === 'setup' && setupTab === 'module',
      onClick: () => navigate('setup', { setupTab: 'module' }),
    },
    {
      id: 'mock',
      label: '套卷模考',
      icon: FileSpreadsheet,
      active: page === 'setup' && setupTab === 'mock',
      onClick: () => navigate('setup', { setupTab: 'mock' }),
    },
    { id: 'wrongbook', label: '错题本', icon: BookOpenCheck, active: page === 'wrongbook', onClick: () => navigate('wrongbook') },
    { id: 'stats', label: '战绩诊断', icon: BarChart3, active: page === 'stats', onClick: () => navigate('stats') },
    { id: 'settings', label: '设置', icon: Settings, active: page === 'settings', onClick: () => navigate('settings') },
  ];

  return (
    <div className={bigPicture ? (page === 'arena' ? 'trail-app bp-arena' : 'trail-app') : 'trail-app'}>
      <AchievementToast achievement={toastAchievement} />

      {bigPicture && page !== 'arena' ? (
        <BigPictureShell
          activeTab={bpTab}
          onChangeTab={setBpTab}
          onStartArena={(cfg, session) => startArenaWithConfig(cfg, session)}
          onExitBigPicture={exitBigPicture}
          onOpenQuickAccess={() => setQuickAccessOpen(true)}
          connectedGamepad={connectedName}
          resolvedBrand={resolvedBrand}
          activeDevice={activeDevice}
          onTriggerRumble={triggerRumble}
          registerActions={(actions) => {
            bpActionsRef.current = actions;
          }}
          quickAccessOpen={quickAccessOpen}
        />
      ) : (
        <>
          {page !== 'arena' && (
            <header className="trail-mast">
              <div className="trail-frame trail-mast-inner">
                <div className="trail-mast-left">
                  <button className="trail-brand" onClick={() => navigate('home')} aria-label="行测 Quest 首页">
                    <span><Mountain size={19} strokeWidth={1.9} aria-hidden /></span>
                    行测 Quest
                  </button>
                  <nav className="trail-nav" aria-label="主导航">
                    {navItems.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className="trail-nav-item"
                          aria-current={item.active ? 'page' : undefined}
                          onClick={item.onClick}
                        >
                          <Icon size={15} />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </nav>
                </div>

                <div className="trail-mast-right">
                  {topRank && (
                    <button
                      type="button"
                      className="trail-rank-pill"
                      onClick={() => navigate('stats')}
                      title="查看战绩与段位"
                    >
                      <Trophy size={13} />
                      <span>Lv.{topRank.level}</span>
                      {topRank.title}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={enterBigPicture}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-bold text-[var(--accent)] transition hover:bg-[var(--accent)] hover:text-[var(--fg-on-accent)]"
                    title="进入类似 Steam 的手柄大屏幕模式"
                  >
                    <Tv size={14} />
                    <span className="hidden sm:inline">大屏幕模式</span>
                  </button>
                  <button
                    type="button"
                    className="trail-theme-btn"
                    onClick={toggleTheme}
                    aria-label={theme === 'light' ? '切换到深色专注模式' : '切换到浅色护眼模式'}
                    title={theme === 'light' ? '切换到深色专注模式' : '切换到浅色护眼模式'}
                  >
                    {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
                  </button>
                </div>
              </div>
            </header>
          )}

          {page === 'home' && (
            <HomePage
              focusedTile={homeTile}
              onTileHover={setHomeTile}
              onSelectTile={triggerHomeTile}
              onStartDueReview={startDueReview}
              onStartWeak={(mod, sub) => navigate('setup', { setupTab: 'module', module: mod, subType: sub })}
              onStartFeatured={() => navigate('setup', { setupTab: 'module', module: '数量关系' })}
              onResumeSession={(session) => startArenaWithConfig(session.config, session)}
            />
          )}

          {page === 'setup' && (
            <PracticeSetupPage
              initialTab={setupTab}
              initialModule={setupModule}
              initialSubType={setupSubType}
              onBack={() => setPage('home')}
              onStartArena={(cfg) => startArenaWithConfig(cfg)}
              registerPageActions={(actions) => {
                pageGamepadRef.current = actions;
              }}
            />
          )}

          {page === 'arena' && arenaConfig && (
            <ArenaPage
              config={arenaConfig}
              initialSession={resumeSession}
              theme={theme}
              onToggleTheme={toggleTheme}
              gamepadMode={settings.gamepad_mode}
              fontScale={bigPicture ? 'couch' : settings.font_scale}
              onToggleFontScale={toggleFontScale}
              questionTimeWarnSec={Number(settings.question_time_warn_sec) || 50}
              activeDevice={activeDevice}
              focusedOption={focusedOption}
              onFocusOption={setFocusedOption}
              onExit={() => {
                closeOverlays();
                setPage(arenaReturnPage);
              }}
              exitLabel={bigPicture ? '返回大屏幕' : arenaReturnPage === 'wrongbook' ? '返回错题本' : '返回首页'}
              onOpenAI={openAIForId}
              onTriggerRumble={triggerRumble}
              onUnlockAchievements={unlockAchievements}
              sheetOpen={sheetOpen}
              onSetSheetOpen={setSheetOpen}
              scratchpadOpen={scratchpadOpen}
              onSetScratchpadOpen={setScratchpadOpen}
              materialScrollRef={materialScrollRef}
              questionScrollRef={questionScrollRef}
              registerSheetActions={(actions) => {
                sheetGamepadRef.current = actions;
              }}
              registerArenaActions={(actions) => {
                arenaActionsRef.current = actions;
              }}
            />
          )}

          {page === 'wrongbook' && (
            <WrongBookPage
              onBack={() => setPage('home')}
              onStartArena={(cfg) => startArenaWithConfig(cfg, null, 'wrongbook')}
              registerPageActions={(actions) => {
                pageGamepadRef.current = actions;
              }}
            />
          )}

          {page === 'stats' && (
            <StatsPage
              onBack={() => setPage('home')}
              onGoSettings={() => setPage('settings')}
              onStartArena={(cfg) => startArenaWithConfig(cfg)}
              registerPageActions={(actions) => {
                pageGamepadRef.current = actions;
              }}
            />
          )}

          {page === 'settings' && (
            <SettingsPage
              settings={settings}
              theme={theme}
              onToggleTheme={toggleTheme}
              connectedGamepad={connectedName}
              pressedButtons={pressedButtons}
              onSaveSettings={saveSettings}
              onUnlockAchievements={unlockAchievements}
              onBack={() => setPage('home')}
              registerPageActions={(actions) => {
                pageGamepadRef.current = actions;
              }}
            />
          )}

          <ControllerHUD
            connectedGamepad={connectedName}
            activeDevice={activeDevice}
            gamepadMode={settings.gamepad_mode}
            hints={hudHints}
            onToggleMode={page === 'arena' ? toggleGamepadMode : undefined}
          />
        </>
      )}

      <AIDrawer
        open={aiDrawer.open}
        question={aiDrawer.q}
        selectedOption={aiDrawer.selected}
        onClose={() => setAiDrawer((p) => ({ ...p, open: false }))}
        onGoSettings={() => {
          closeOverlays();
          setPage('settings');
        }}
        onUnlockAchievements={unlockAchievements}
        scrollContainerRef={aiScrollRef}
      />

      <QuickAccessDrawer
        open={quickAccessOpen}
        onClose={() => setQuickAccessOpen(false)}
        settings={settings}
        onUpdateSettings={saveSettings}
        theme={theme}
        onToggleTheme={toggleTheme}
        glyphBrand={glyphBrand}
        resolvedBrand={resolvedBrand}
        onChangeGlyphBrand={changeGlyphBrand}
        isFullscreen={isFullscreen}
        onToggleFullscreen={toggleFullscreen}
        bigPicture={bigPicture}
        onExitBigPicture={exitBigPicture}
        connectedGamepad={connectedName}
        pressedButtons={pressedButtons}
        activeDevice={activeDevice}
        onTestRumble={() => triggerRumble('combo')}
        registerActions={(actions) => {
          quickAccessRef.current = actions;
        }}
      />
    </div>
  );
}

export default App;
