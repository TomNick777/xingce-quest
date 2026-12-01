import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  BookOpenCheck,
  Brain,
  Calculator,
  Clock,
  Compass,
  FileSpreadsheet,
  Flame,
  Gamepad2,
  Home,
  Keyboard,
  Landmark,
  Layers,
  Lock,
  LogOut,
  Mountain,
  Play,
  Shield,
  Shuffle,
  Sliders,
  Sparkles,
  Swords,
  Target,
  Trash2,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  ArenaConfig,
  BigPictureTab,
  DailyProgress,
  GamepadPageActions,
  InputDevice,
  MockExamRecord,
  PaperMeta,
  QuestionItem,
  ResolvedControllerBrand,
  SavedArenaSession,
  SubTypeMeta,
  UserProfile,
} from '../types';
import { apiGet } from '../lib/api';
import { sound } from '../lib/sound';
import { sanitizeHtml } from '../lib/sanitize';
import { RumbleType } from '../hooks/useGamepad';
import { ACTIVE_SESSION_KEY } from '../pages/ArenaPage';
import { ActionHint, ActionHintBar, ControllerGlyph } from './ControllerGlyph';

interface HomeStats {
  profile: UserProfile;
  dailyProgress: DailyProgress;
  dueCount: number;
  library: { totalQuestions: number; totalPapers: number };
  heatmap: { day: string; count: number }[];
  moduleStats: {
    module: string;
    total_attempts: number;
    correct_attempts: number;
    avg_seconds: number;
  }[];
  weakSubTypes?: { module: string; sub_type: string; accuracy: number; total_attempts: number }[];
  mockHistory: MockExamRecord[];
}

interface Props {
  activeTab: BigPictureTab;
  onChangeTab: (tab: BigPictureTab) => void;
  onStartArena: (cfg: ArenaConfig, session?: SavedArenaSession | null) => void;
  onExitBigPicture: () => void;
  onOpenQuickAccess: () => void;
  connectedGamepad: string | null;
  resolvedBrand: ResolvedControllerBrand;
  activeDevice: InputDevice;
  onTriggerRumble: (type: RumbleType) => void;
  registerActions: (actions: GamepadPageActions | null) => void;
  quickAccessOpen: boolean;
}

const TABS: { id: BigPictureTab; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: 'home', label: '主页', icon: Home },
  { id: 'library', label: '题库练习', icon: Swords },
  { id: 'mock', label: '历年模考', icon: FileSpreadsheet },
  { id: 'wrongbook', label: '错题复习', icon: BookOpenCheck },
  { id: 'stats', label: '战绩成就', icon: Trophy },
];

const MODULES_META: {
  name: string;
  short: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  gradient: string;
  glow: string;
  tagline: string;
}[] = [
  {
    name: '言语理解与表达',
    short: '言语理解',
    icon: BookOpen,
    gradient: 'linear-gradient(145deg, #164e63 0%, #0f172a 100%)',
    glow: 'radial-gradient(circle at 30% 20%, rgba(34, 211, 238, 0.25), transparent 60%)',
    tagline: '选词填空 · 片段阅读 · 语句表达',
  },
  {
    name: '判断推理',
    short: '判断推理',
    icon: Brain,
    gradient: 'linear-gradient(145deg, #4c1d95 0%, #0f172a 100%)',
    glow: 'radial-gradient(circle at 30% 20%, rgba(167, 139, 250, 0.26), transparent 60%)',
    tagline: '图形推理 · 定义判断 · 类比 · 逻辑',
  },
  {
    name: '资料分析',
    short: '资料分析',
    icon: BarChart3,
    gradient: 'linear-gradient(145deg, #065f46 0%, #0f172a 100%)',
    glow: 'radial-gradient(circle at 30% 20%, rgba(52, 211, 153, 0.26), transparent 60%)',
    tagline: '增长率 · 比重 · 倍数 · 综合材料',
  },
  {
    name: '数量关系',
    short: '数量关系',
    icon: Calculator,
    gradient: 'linear-gradient(145deg, #9a3412 0%, #0f172a 100%)',
    glow: 'radial-gradient(circle at 30% 20%, rgba(251, 146, 60, 0.26), transparent 60%)',
    tagline: '工程 · 行程 · 排列组合 · 概率极值',
  },
  {
    name: '常识判断',
    short: '常识判断',
    icon: Compass,
    gradient: 'linear-gradient(145deg, #1e40af 0%, #0f172a 100%)',
    glow: 'radial-gradient(circle at 30% 20%, rgba(96, 165, 250, 0.26), transparent 60%)',
    tagline: '法律 · 科技 · 历史人文 · 地理国情',
  },
  {
    name: '政治理论',
    short: '政治理论',
    icon: Landmark,
    gradient: 'linear-gradient(145deg, #9f1239 0%, #0f172a 100%)',
    glow: 'radial-gradient(circle at 30% 20%, rgba(251, 113, 133, 0.26), transparent 60%)',
    tagline: '时政要闻 · 马克思主义 · 新思想',
  },
];

const COUNTS = [10, 20, 30, 50];
const MODULE_FILTERS = ['全部', ...MODULES_META.map((m) => m.name)];
const WRONGBOOK_TABS: ('due' | 'wrong' | 'bookmarked')[] = ['due', 'wrong', 'bookmarked'];
const WRONGBOOK_LABELS: Record<'due' | 'wrong' | 'bookmarked', string> = {
  due: '今日到期',
  wrong: '全部错题',
  bookmarked: '我的收藏',
};

function stripHtml(html: string): string {
  const clean = sanitizeHtml(html || '');
  if (typeof document === 'undefined') return clean.replace(/<[^>]+>/g, ' ').trim();
  const div = document.createElement('div');
  div.innerHTML = clean;
  return (div.textContent || div.innerText || '').replace(/\s+/g, ' ').trim();
}

function renderAchievementIcon(iconName?: string) {
  switch ((iconName || '').toLowerCase()) {
    case 'zap':
      return <Zap size={20} />;
    case 'shield':
      return <Shield size={20} />;
    case 'gamepad':
      return <Gamepad2 size={20} />;
    case 'flame':
      return <Flame size={20} />;
    case 'target':
      return <Target size={20} />;
    case 'sparkles':
      return <Sparkles size={20} />;
    case 'award':
      return <Award size={20} />;
    default:
      return <Trophy size={20} />;
  }
}

export const BigPictureShell: React.FC<Props> = ({
  activeTab,
  onChangeTab,
  onStartArena,
  onExitBigPicture,
  onOpenQuickAccess,
  connectedGamepad,
  resolvedBrand,
  activeDevice,
  onTriggerRumble,
  registerActions,
  quickAccessOpen,
}) => {
  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  );
  const [stats, setStats] = useState<HomeStats | null>(null);
  const [papers, setPapers] = useState<PaperMeta[]>([]);
  const [moduleCounts, setModuleCounts] = useState<Record<string, number>>({});
  const [subTypes, setSubTypes] = useState<SubTypeMeta[]>([]);
  const [regions, setRegions] = useState<string[]>([]);
  const [years, setYears] = useState<number[]>([]);
  const [loadingLaunch, setLoadingLaunch] = useState(false);

  const [savedSession, setSavedSession] = useState<SavedArenaSession | null>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(ACTIVE_SESSION_KEY) || 'null') as SavedArenaSession | null;
      return saved?.config?.questions?.length ? saved : null;
    } catch {
      return null;
    }
  });

  // Home state
  const [homeRow, setHomeRow] = useState<0 | 1>(0);
  const [carouselIdx, setCarouselIdx] = useState(0);
  const [overviewIdx, setOverviewIdx] = useState(0);
  const carouselRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const overviewRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Quick Practice Modal state (from clicking a module card on Home)
  const [practiceModalMod, setPracticeModalMod] = useState<string | null>(null);
  const [modalFocusRow, setModalFocusRow] = useState(0);
  const [modalLimit, setModalLimit] = useState(20);
  const [modalShuffle, setModalShuffle] = useState(false);
  const [modalUnanswered, setModalUnanswered] = useState(false);

  // Library state
  const [libModule, setLibModule] = useState('全部');
  const [libLimit, setLibLimit] = useState(20);
  const [libShuffle, setLibShuffle] = useState(false);
  const [libUnanswered, setLibUnanswered] = useState(false);
  const [libFocusIdx, setLibFocusIdx] = useState(0);
  const libCardRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Mock state
  const [mockRegion, setMockRegion] = useState('全部');
  const [mockYear, setMockYear] = useState('全部');
  const [mockFocusIdx, setMockFocusIdx] = useState(0);
  const mockRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Wrongbook state
  const [wbFilter, setWbFilter] = useState<'due' | 'wrong' | 'bookmarked'>('due');
  const [wbQuestions, setWbQuestions] = useState<QuestionItem[]>([]);
  const [wbCounts, setWbCounts] = useState({ due: 0, wrong: 0, bookmarked: 0 });
  const [wbFocusIdx, setWbFocusIdx] = useState(0);
  const wbRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Stats state
  const [statsFocusIdx, setStatsFocusIdx] = useState(0);
  const statsRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const id = setInterval(() => {
      setClock(new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }));
    }, 15000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    apiGet<HomeStats>('/api/stats').then(setStats).catch(() => {});
    apiGet<{
      papers: PaperMeta[];
      modules: { module: string; count: number }[];
      subTypes: SubTypeMeta[];
      regions: string[];
      years: number[];
    }>('/api/questions/meta')
      .then((d) => {
        setPapers(d.papers || []);
        const map: Record<string, number> = {};
        for (const m of d.modules || []) map[m.module] = m.count;
        setModuleCounts(map);
        setSubTypes(d.subTypes || []);
        setRegions(d.regions || []);
        setYears(d.years || []);
      })
      .catch(() => {});
  }, []);

  const loadWrongbook = useCallback(() => {
    const qs = new URLSearchParams({ filter: wbFilter, module: '全部', keyword: '' });
    apiGet<{
      questions: QuestionItem[];
      counts: { due: number; wrong: number; bookmarked: number };
    }>(`/api/wrongbook?${qs.toString()}`)
      .then((d) => {
        setWbQuestions(d.questions || []);
        setWbCounts(d.counts || { due: 0, wrong: 0, bookmarked: 0 });
        setWbFocusIdx(0);
      })
      .catch(() => {});
  }, [wbFilter]);

  useEffect(() => {
    if (activeTab === 'wrongbook') {
      loadWrongbook();
    }
  }, [activeTab, loadWrongbook]);

  // Build Home Carousel Cards
  const homeCards = useMemo(() => {
    const cards: {
      id: string;
      kind: 'resume' | 'due' | 'weak' | 'module';
      title: string;
      subtitle: string;
      badge: string;
      meta: string;
      gradient: string;
      glow: string;
      icon: React.ComponentType<{ size?: number; className?: string }>;
      moduleName?: string;
      subType?: string;
      progressPct?: number;
    }[] = [];

    if (savedSession) {
      const done = Object.keys(savedSession.answers).length;
      const total = savedSession.config.questions.length;
      const pct = Math.round((done / Math.max(1, total)) * 100);
      cards.push({
        id: 'resume',
        kind: 'resume',
        title: '继续上次练习',
        subtitle: savedSession.config.title,
        badge: `${pct}% 已完成`,
        meta: `${done} / ${total} 题 · 按 A 继续 · X 丢弃`,
        gradient: 'linear-gradient(145deg, #065f46 0%, #0f172a 100%)',
        glow: 'radial-gradient(circle at 28% 20%, rgba(16, 185, 129, 0.32), transparent 62%)',
        icon: Play,
        progressPct: pct,
      });
    }

    const dueCount = stats?.dueCount ?? 0;
    cards.push({
      id: 'due',
      kind: 'due',
      title: 'SM-2 智能复习',
      subtitle: dueCount > 0 ? `今日待复习 ${dueCount} 道错题` : '今日复习已清空，可查看全部错题',
      badge: dueCount > 0 ? `${dueCount} 题到期` : '已清空',
      meta: '艾宾浩斯遗忘曲线调度',
      gradient: 'linear-gradient(145deg, #7c2d12 0%, #0f172a 100%)',
      glow: 'radial-gradient(circle at 28% 20%, rgba(245, 158, 11, 0.28), transparent 62%)',
      icon: BookOpenCheck,
    });

    const weak = stats?.weakSubTypes?.[0];
    if (weak) {
      cards.push({
        id: 'weak',
        kind: 'weak',
        title: `攻克：${weak.sub_type}`,
        subtitle: `${weak.module} · 当前正确率 ${weak.accuracy}%`,
        badge: '薄弱推荐',
        meta: `已练 ${weak.total_attempts} 题 · 一键专项突破`,
        gradient: 'linear-gradient(145deg, #831843 0%, #0f172a 100%)',
        glow: 'radial-gradient(circle at 28% 20%, rgba(244, 63, 94, 0.28), transparent 62%)',
        icon: Target,
        moduleName: weak.module,
        subType: weak.sub_type,
      });
    }

    for (const m of MODULES_META) {
      const qCount = moduleCounts[m.name] ?? 0;
      const ms = stats?.moduleStats?.find((s) => s.module === m.name);
      const acc =
        ms && ms.total_attempts > 0 ? Math.round((ms.correct_attempts / ms.total_attempts) * 100) : null;
      cards.push({
        id: `mod-${m.name}`,
        kind: 'module',
        title: m.short,
        subtitle: m.tagline,
        badge: `${qCount} 题`,
        meta: acc !== null ? `正确率 ${acc}% · 已练 ${ms!.total_attempts} 题` : '尚未开始练习',
        gradient: m.gradient,
        glow: m.glow,
        icon: m.icon,
        moduleName: m.name,
      });
    }

    return cards;
  }, [savedSession, stats, moduleCounts]);

  useEffect(() => {
    if (carouselIdx >= homeCards.length) setCarouselIdx(0);
  }, [homeCards.length, carouselIdx]);

  // Library filtered subTypes
  const libraryItems = useMemo(() => {
    const filtered =
      libModule === '全部' ? subTypes : subTypes.filter((s) => s.module === libModule);
    const totalInMod =
      libModule === '全部'
        ? Object.values(moduleCounts).reduce((a, b) => a + b, 0)
        : moduleCounts[libModule] || 0;
    return [
      { module: libModule, sub_type: '全部子题型（综合）', count: totalInMod, isAll: true },
      ...filtered.map((s) => ({ ...s, isAll: false })),
    ];
  }, [subTypes, libModule, moduleCounts]);

  useEffect(() => {
    setLibFocusIdx(0);
  }, [libModule]);

  // Filtered mock papers
  const filteredPapers = useMemo(() => {
    return papers.filter((p) => {
      if (mockRegion !== '全部' && p.region !== mockRegion) return false;
      if (mockYear !== '全部' && String(p.year) !== mockYear) return false;
      return true;
    });
  }, [papers, mockRegion, mockYear]);

  useEffect(() => {
    setMockFocusIdx(0);
  }, [mockRegion, mockYear]);

  // Scroll focused items into view smoothly
  useEffect(() => {
    if (activeTab === 'home') {
      if (homeRow === 0) {
        carouselRefs.current[carouselIdx]?.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
          inline: 'center',
        });
      } else {
        overviewRefs.current[overviewIdx]?.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
          inline: 'center',
        });
      }
    }
  }, [activeTab, homeRow, carouselIdx, overviewIdx]);

  useEffect(() => {
    if (activeTab === 'library') {
      libCardRefs.current[libFocusIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeTab, libFocusIdx]);

  useEffect(() => {
    if (activeTab === 'mock') {
      mockRefs.current[mockFocusIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeTab, mockFocusIdx]);

  useEffect(() => {
    if (activeTab === 'wrongbook') {
      wbRefs.current[wbFocusIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeTab, wbFocusIdx]);

  useEffect(() => {
    if (activeTab === 'stats') {
      statsRefs.current[statsFocusIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeTab, statsFocusIdx]);

  // Launch helpers
  const launchPractice = async (opts: {
    module: string;
    subType?: string;
    limit: number;
    shuffle: boolean;
    unansweredOnly: boolean;
  }) => {
    if (loadingLaunch) return;
    setLoadingLaunch(true);
    try {
      const qs = new URLSearchParams({
        module: opts.module,
        subType: opts.subType && !opts.subType.startsWith('全部子题型') ? opts.subType : '全部',
        region: '全部',
        year: '全部',
        limit: String(opts.limit),
        shuffle: String(opts.shuffle),
        unansweredOnly: String(opts.unansweredOnly),
        keyword: '',
      });
      const res = await apiGet<{ questions: QuestionItem[] }>(`/api/questions?${qs.toString()}`);
      if (!res.questions.length) {
        alert('当前筛选条件下没有题目，请调整条件。');
        return;
      }
      sound.select();
      const subLabel =
        opts.subType && !opts.subType.startsWith('全部子题型') ? ` · ${opts.subType}` : '';
      onStartArena({
        mode: 'practice',
        title: `${opts.module}${subLabel} · 专项刷题`,
        questions: res.questions,
      });
    } catch (err: any) {
      alert(err?.message || '加载题目失败');
    } finally {
      setLoadingLaunch(false);
    }
  };

  const launchDueReview = async () => {
    if (loadingLaunch) return;
    setLoadingLaunch(true);
    try {
      const res = await apiGet<{ questions: QuestionItem[] }>('/api/wrongbook?filter=due');
      if (res.questions.length > 0) {
        sound.select();
        onStartArena({
          mode: 'review',
          title: 'SM-2 今日智能复习',
          questions: res.questions,
        });
      } else {
        sound.tab();
        onChangeTab('wrongbook');
      }
    } catch {
      onChangeTab('wrongbook');
    } finally {
      setLoadingLaunch(false);
    }
  };

  const launchMockPaper = async (paper: PaperMeta) => {
    if (loadingLaunch) return;
    setLoadingLaunch(true);
    try {
      const res = await apiGet<{ questions: QuestionItem[] }>(`/api/questions?paperId=${paper.id}&limit=200`);
      if (!res.questions.length) return;
      sound.select();
      const seconds = Math.max(600, Math.round((res.questions.length / 130) * 7200));
      onStartArena({
        mode: 'mock',
        title: paper.title,
        paperId: paper.id,
        questions: res.questions,
        timeLimitSeconds: seconds,
      });
    } catch (err: any) {
      alert(err?.message || '加载模考试卷失败');
    } finally {
      setLoadingLaunch(false);
    }
  };

  const launchMockReview = async (examId: number) => {
    if (loadingLaunch) return;
    setLoadingLaunch(true);
    try {
      const res = await apiGet<{
        exam: MockExamRecord & { answers: Record<string, { selected: string; isCorrect: boolean }> };
        questions: QuestionItem[];
      }>(`/api/questions/mock-history/${examId}`);
      if (!res.questions.length) return;
      const reviewAnswers: Record<number, { selected: string; isCorrect: boolean }> = {};
      for (const [k, v] of Object.entries(res.exam.answers || {})) {
        reviewAnswers[Number(k)] = v;
      }
      sound.select();
      onStartArena({
        mode: 'mock',
        title: `模考复盘 · ${res.exam.paper_title}`,
        paperId: res.exam.paper_id,
        questions: res.questions,
        reviewAnswers,
        reviewFinished: true,
      });
    } finally {
      setLoadingLaunch(false);
    }
  };

  const triggerHomeCard = (cardIdx: number) => {
    const card = homeCards[cardIdx];
    if (!card) return;
    if (card.kind === 'resume' && savedSession) {
      sound.select();
      onStartArena(savedSession.config, savedSession);
    } else if (card.kind === 'due') {
      launchDueReview();
    } else if (card.kind === 'weak' && card.moduleName) {
      launchPractice({
        module: card.moduleName,
        subType: card.subType,
        limit: 20,
        shuffle: true,
        unansweredOnly: false,
      });
    } else if (card.kind === 'module' && card.moduleName) {
      sound.select();
      setPracticeModalMod(card.moduleName);
      setModalFocusRow(3); // Focus "开始刷题" directly for 1-tap play, or ↑↓ to tweak
    }
  };

  const triggerOverviewCard = (idx: number) => {
    sound.tab();
    if (idx === 0 || idx === 1 || idx === 3) onChangeTab('stats');
    else if (idx === 2) onChangeTab('mock');
  };

  const moveFocus = (fn: () => void) => {
    sound.move();
    onTriggerRumble('tick');
    fn();
  };

  const switchTabBy = (delta: 1 | -1) => {
    const idx = TABS.findIndex((t) => t.id === activeTab);
    const next = TABS[(idx + delta + TABS.length) % TABS.length];
    sound.tab();
    onChangeTab(next.id);
  };

  const statsFocusTotal = useMemo(() => {
    const achCount = stats?.profile?.achievements?.length || 0;
    const histCount = stats?.mockHistory?.length || 0;
    return achCount + histCount;
  }, [stats]);

  // Register Gamepad actions for BigPictureShell
  useEffect(() => {
    if (quickAccessOpen) {
      registerActions(null);
      return;
    }

    const actions: GamepadPageActions = {
      onLB: () => {
        if (practiceModalMod) return;
        switchTabBy(-1);
      },
      onRB: () => {
        if (practiceModalMod) return;
        switchTabBy(1);
      },
      onStart: () => {
        sound.drawerOpen();
        onOpenQuickAccess();
      },
      onLeft: () => {
        if (practiceModalMod) {
          if (modalFocusRow === 0) {
            sound.move();
            const ci = COUNTS.indexOf(modalLimit);
            setModalLimit(COUNTS[(ci - 1 + COUNTS.length) % COUNTS.length]);
          } else if (modalFocusRow === 1) {
            sound.select();
            setModalShuffle((s) => !s);
          } else if (modalFocusRow === 2) {
            sound.select();
            setModalUnanswered((u) => !u);
          }
          return;
        }
        if (activeTab === 'home') {
          moveFocus(() => {
            if (homeRow === 0) setCarouselIdx((i) => (i - 1 + homeCards.length) % homeCards.length);
            else setOverviewIdx((i) => (i + 3) % 4);
          });
        } else if (activeTab === 'library') {
          if (libraryItems.length) {
            moveFocus(() => setLibFocusIdx((i) => (i - 1 + libraryItems.length) % libraryItems.length));
          }
        } else if (activeTab === 'stats' && statsFocusTotal > 0) {
          moveFocus(() => setStatsFocusIdx((i) => (i - 1 + statsFocusTotal) % statsFocusTotal));
        }
      },
      onRight: () => {
        if (practiceModalMod) {
          if (modalFocusRow === 0) {
            sound.move();
            const ci = COUNTS.indexOf(modalLimit);
            setModalLimit(COUNTS[(ci + 1) % COUNTS.length]);
          } else if (modalFocusRow === 1) {
            sound.select();
            setModalShuffle((s) => !s);
          } else if (modalFocusRow === 2) {
            sound.select();
            setModalUnanswered((u) => !u);
          }
          return;
        }
        if (activeTab === 'home') {
          moveFocus(() => {
            if (homeRow === 0) setCarouselIdx((i) => (i + 1) % homeCards.length);
            else setOverviewIdx((i) => (i + 1) % 4);
          });
        } else if (activeTab === 'library') {
          if (libraryItems.length) {
            moveFocus(() => setLibFocusIdx((i) => (i + 1) % libraryItems.length));
          }
        } else if (activeTab === 'stats' && statsFocusTotal > 0) {
          moveFocus(() => setStatsFocusIdx((i) => (i + 1) % statsFocusTotal));
        }
      },
      onUp: () => {
        if (practiceModalMod) {
          sound.move();
          setModalFocusRow((r) => (r + 3) % 4);
          return;
        }
        if (activeTab === 'home') {
          moveFocus(() => setHomeRow((r) => (r === 0 ? 1 : 0)));
        } else if (activeTab === 'library' && libraryItems.length) {
          moveFocus(() =>
            setLibFocusIdx((i) => (i - 4 >= 0 ? i - 4 : Math.max(0, libraryItems.length - 1)))
          );
        } else if (activeTab === 'mock' && filteredPapers.length) {
          moveFocus(() => setMockFocusIdx((i) => (i - 1 + filteredPapers.length) % filteredPapers.length));
        } else if (activeTab === 'wrongbook' && wbQuestions.length) {
          moveFocus(() => setWbFocusIdx((i) => (i - 1 + wbQuestions.length) % wbQuestions.length));
        } else if (activeTab === 'stats' && statsFocusTotal > 0) {
          moveFocus(() => setStatsFocusIdx((i) => (i - 3 + statsFocusTotal) % statsFocusTotal));
        }
      },
      onDown: () => {
        if (practiceModalMod) {
          sound.move();
          setModalFocusRow((r) => (r + 1) % 4);
          return;
        }
        if (activeTab === 'home') {
          moveFocus(() => setHomeRow((r) => (r === 0 ? 1 : 0)));
        } else if (activeTab === 'library' && libraryItems.length) {
          moveFocus(() =>
            setLibFocusIdx((i) => (i + 4 < libraryItems.length ? i + 4 : 0))
          );
        } else if (activeTab === 'mock' && filteredPapers.length) {
          moveFocus(() => setMockFocusIdx((i) => (i + 1) % filteredPapers.length));
        } else if (activeTab === 'wrongbook' && wbQuestions.length) {
          moveFocus(() => setWbFocusIdx((i) => (i + 1) % wbQuestions.length));
        } else if (activeTab === 'stats' && statsFocusTotal > 0) {
          moveFocus(() => setStatsFocusIdx((i) => (i + 3) % statsFocusTotal));
        }
      },
      onA: () => {
        if (practiceModalMod) {
          if (modalFocusRow === 0) {
            const ci = COUNTS.indexOf(modalLimit);
            setModalLimit(COUNTS[(ci + 1) % COUNTS.length]);
            sound.select();
          } else if (modalFocusRow === 1) {
            setModalShuffle((s) => !s);
            sound.select();
          } else if (modalFocusRow === 2) {
            setModalUnanswered((u) => !u);
            sound.select();
          } else {
            const mod = practiceModalMod;
            setPracticeModalMod(null);
            launchPractice({
              module: mod,
              limit: modalLimit,
              shuffle: modalShuffle,
              unansweredOnly: modalUnanswered,
            });
          }
          return;
        }
        if (activeTab === 'home') {
          if (homeRow === 0) triggerHomeCard(carouselIdx);
          else triggerOverviewCard(overviewIdx);
        } else if (activeTab === 'library') {
          const item = libraryItems[libFocusIdx];
          if (item) {
            launchPractice({
              module: item.module,
              subType: item.isAll ? undefined : item.sub_type,
              limit: libLimit,
              shuffle: libShuffle,
              unansweredOnly: libUnanswered,
            });
          }
        } else if (activeTab === 'mock') {
          const p = filteredPapers[mockFocusIdx];
          if (p) launchMockPaper(p);
        } else if (activeTab === 'wrongbook') {
          const q = wbQuestions[wbFocusIdx];
          if (q) {
            sound.select();
            onStartArena({
              mode: 'review',
              title: `单题重练 · ${q.module}`,
              questions: [q],
            });
          }
        } else if (activeTab === 'stats') {
          const achLen = stats?.profile?.achievements?.length || 0;
          if (statsFocusIdx >= achLen) {
            const exam = stats?.mockHistory?.[statsFocusIdx - achLen];
            if (exam) launchMockReview(exam.id);
          }
        }
      },
      onB: () => {
        if (practiceModalMod) {
          sound.back();
          setPracticeModalMod(null);
          return;
        }
        if (activeTab !== 'home') {
          sound.back();
          onChangeTab('home');
        }
      },
      onX: () => {
        if (practiceModalMod) return;
        if (activeTab === 'home' && homeRow === 0 && homeCards[carouselIdx]?.kind === 'resume') {
          localStorage.removeItem(ACTIVE_SESSION_KEY);
          setSavedSession(null);
          sound.back();
        } else if (activeTab === 'library') {
          sound.select();
          setLibShuffle((s) => !s);
        } else if (activeTab === 'wrongbook' && wbQuestions.length > 0) {
          sound.select();
          onStartArena({
            mode: 'review',
            title:
              wbFilter === 'due'
                ? 'SM-2 今日智能复习'
                : wbFilter === 'wrong'
                ? '全部错题重练'
                : '收藏题目复习',
            questions: wbQuestions,
          });
        }
      },
      onY: () => {
        if (practiceModalMod) return;
        if (activeTab === 'library') {
          sound.select();
          setLibUnanswered((u) => !u);
        }
      },
      onLT: () => {
        if (practiceModalMod) return;
        if (activeTab === 'library') {
          const i = MODULE_FILTERS.indexOf(libModule);
          setLibModule(MODULE_FILTERS[(i - 1 + MODULE_FILTERS.length) % MODULE_FILTERS.length]);
          sound.tab();
        } else if (activeTab === 'mock') {
          const allRegions = ['全部', ...regions];
          const i = allRegions.indexOf(mockRegion);
          setMockRegion(allRegions[(i - 1 + allRegions.length) % allRegions.length]);
          sound.tab();
        } else if (activeTab === 'wrongbook') {
          const i = WRONGBOOK_TABS.indexOf(wbFilter);
          setWbFilter(WRONGBOOK_TABS[(i - 1 + WRONGBOOK_TABS.length) % WRONGBOOK_TABS.length]);
          sound.tab();
        }
      },
      onRT: () => {
        if (practiceModalMod) return;
        if (activeTab === 'library') {
          const i = MODULE_FILTERS.indexOf(libModule);
          setLibModule(MODULE_FILTERS[(i + 1) % MODULE_FILTERS.length]);
          sound.tab();
        } else if (activeTab === 'mock') {
          const allYears = ['全部', ...years.map(String)];
          const i = allYears.indexOf(mockYear);
          setMockYear(allYears[(i + 1) % allYears.length]);
          sound.tab();
        } else if (activeTab === 'wrongbook') {
          const i = WRONGBOOK_TABS.indexOf(wbFilter);
          setWbFilter(WRONGBOOK_TABS[(i + 1) % WRONGBOOK_TABS.length]);
          sound.tab();
        }
      },
      onScroll: (dy) => window.scrollBy(0, dy),
    };

    registerActions(actions);
    return () => registerActions(null);
  }, [
    quickAccessOpen,
    activeTab,
    homeRow,
    carouselIdx,
    overviewIdx,
    homeCards,
    practiceModalMod,
    modalFocusRow,
    modalLimit,
    modalShuffle,
    modalUnanswered,
    libModule,
    libLimit,
    libShuffle,
    libUnanswered,
    libFocusIdx,
    libraryItems,
    mockRegion,
    mockYear,
    mockFocusIdx,
    filteredPapers,
    regions,
    years,
    wbFilter,
    wbQuestions,
    wbFocusIdx,
    statsFocusIdx,
    statsFocusTotal,
    stats,
    savedSession,
  ]);

  const activeCard = homeCards[carouselIdx] || homeCards[0];
  const ambientBackground =
    activeTab === 'home' && activeCard
      ? activeCard.glow
      : 'radial-gradient(circle at 50% 10%, rgba(26, 159, 255, 0.16), transparent 60%)';

  const bottomHints: ActionHint[] = useMemo(() => {
    if (practiceModalMod) {
      return [
        { button: 'DPAD_UD', keyboard: '↑ / ↓', label: '选择设置' },
        { button: 'DPAD_LR', keyboard: '← / →', label: '调整参数' },
        { button: 'A', keyboard: 'Enter', label: '确认 / 开练' },
        { button: 'B', keyboard: 'Esc', label: '取消' },
      ];
    }
    if (activeTab === 'home') {
      const list: ActionHint[] = [
        { button: 'DPAD', keyboard: 'WASD / 方向键', label: '移动焦点' },
        { button: 'A', keyboard: 'Enter', label: '进入 / 开始' },
      ];
      if (homeRow === 0 && activeCard?.kind === 'resume') {
        list.push({ button: 'X', keyboard: 'X', label: '丢弃存档' });
      }
      list.push({ button: 'LB', keyboard: 'Q / E', label: '切换频道' });
      list.push({ button: 'START', keyboard: 'Shift+Tab', label: '快捷菜单' });
      return list;
    }
    if (activeTab === 'library') {
      return [
        { button: 'DPAD', keyboard: '方向键', label: '网格导航' },
        { button: 'A', keyboard: 'Enter', label: '立即开练' },
        { button: 'LT', keyboard: 'Z / C', label: '切换模块' },
        { button: 'X', keyboard: 'X', label: '乱序开关' },
        { button: 'Y', keyboard: 'Y', label: '仅未做' },
        { button: 'B', keyboard: 'Esc', label: '回主页' },
      ];
    }
    if (activeTab === 'mock') {
      return [
        { button: 'DPAD_UD', keyboard: '↑ / ↓', label: '选择试卷' },
        { button: 'A', keyboard: 'Enter', label: '开始模考' },
        { button: 'LT', keyboard: 'Z', label: '筛地区' },
        { button: 'RT', keyboard: 'C', label: '筛年份' },
        { button: 'B', keyboard: 'Esc', label: '回主页' },
      ];
    }
    if (activeTab === 'wrongbook') {
      return [
        { button: 'LT', keyboard: 'Z / C', label: '切换队列' },
        { button: 'DPAD_UD', keyboard: '↑ / ↓', label: '浏览错题' },
        { button: 'A', keyboard: 'Enter', label: '单题重练' },
        { button: 'X', keyboard: 'X', label: '刷全队列' },
        { button: 'B', keyboard: 'Esc', label: '回主页' },
      ];
    }
    return [
      { button: 'DPAD', keyboard: '方向键', label: '浏览徽章/模考' },
      { button: 'A', keyboard: 'Enter', label: '复盘模考' },
      { button: 'LB', keyboard: 'Q / E', label: '切换频道' },
      { button: 'B', keyboard: 'Esc', label: '回主页' },
    ];
  }, [activeTab, practiceModalMod, homeRow, activeCard]);

  const rank = stats?.profile?.rank;
  const daily = stats?.dailyProgress;
  const overallAcc =
    stats?.profile && stats.profile.total_answered > 0
      ? Math.round((stats.profile.total_correct / stats.profile.total_answered) * 100)
      : 0;

  return (
    <div className="bp-shell">
      <div className="bp-ambient-glow" style={{ background: ambientBackground }} />

      {/* Top Steam Deck Bar */}
      <header className="bp-topbar">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-6 py-3">
          <div className="flex items-center gap-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/20 text-sky-400 ring-1 ring-sky-400/30">
                <Mountain size={19} />
              </span>
              <div className="leading-tight">
                <div className="text-sm font-extrabold tracking-tight text-white">行测 Quest</div>
                <div className="text-[10px] font-semibold tracking-widest text-sky-400 uppercase">
                  Big Picture
                </div>
              </div>
            </div>

            <nav className="flex items-center gap-1.5" aria-label="大屏幕主频道">
              <ControllerGlyph button="LB" brand={resolvedBrand} size="sm" />
              <div className="flex items-center gap-1 rounded-xl bg-white/[0.04] p-1">
                {TABS.map((t) => {
                  const Icon = t.icon;
                  const active = activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        sound.tab();
                        onChangeTab(t.id);
                      }}
                      className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                        active
                          ? 'bg-sky-500 text-slate-950 shadow-md'
                          : 'text-slate-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <Icon size={14} />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>
              <ControllerGlyph button="RB" brand={resolvedBrand} size="sm" />
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            {rank && (
              <div className="hidden items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-3 py-1 text-xs font-semibold text-slate-200 md:flex">
                <Trophy size={13} className="text-amber-400" />
                <span className="text-sky-300">Lv.{rank.level}</span>
                <span>{rank.title}</span>
              </div>
            )}

            <div className="flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-3 py-1 text-xs font-semibold">
              {connectedGamepad ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  <Gamepad2 size={14} className="text-emerald-400" />
                  <span className="hidden sm:inline text-emerald-300 uppercase">{resolvedBrand}</span>
                </>
              ) : (
                <>
                  <Keyboard size={14} className="text-sky-400" />
                  <span className="hidden sm:inline text-slate-300">键盘模式</span>
                </>
              )}
            </div>

            <span className="hidden items-center gap-1 font-mono text-xs font-semibold text-slate-300 lg:inline-flex">
              <Clock size={13} className="text-slate-400" />
              {clock}
            </span>

            <button
              type="button"
              onClick={() => {
                sound.drawerOpen();
                onOpenQuickAccess();
              }}
              className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.07] px-3 py-1.5 text-xs font-bold text-slate-100 transition hover:bg-white/15"
              title="打开快捷菜单 (Start / Shift+Tab)"
            >
              <Sliders size={14} />
              <span className="hidden sm:inline">快捷菜单</span>
            </button>

            <button
              type="button"
              onClick={onExitBigPicture}
              className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-bold text-slate-300 transition hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200"
              title="退出大屏幕模式"
            >
              <LogOut size={14} />
              <span className="hidden sm:inline">退出大屏</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 mx-auto w-full max-w-[1440px] flex-1 px-6 py-6">
        {activeTab === 'home' && (
          <div className="space-y-6">
            {/* Dynamic Hero Banner */}
            {activeCard && (
              <section
                className="relative overflow-hidden rounded-2xl border border-white/12 p-7 shadow-2xl transition-all duration-300"
                style={{ background: activeCard.gradient }}
              >
                <div
                  className="pointer-events-none absolute inset-0 opacity-75"
                  style={{ background: activeCard.glow }}
                />
                <div className="relative z-10 flex flex-col justify-between gap-6 md:flex-row md:items-end">
                  <div className="max-w-2xl space-y-2.5">
                    <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/25 px-3 py-1 text-xs font-bold text-sky-300">
                      <Sparkles size={13} />
                      <span>{activeCard.badge}</span>
                    </div>
                    <h1 className="text-3xl font-black tracking-tight text-white sm:text-4xl">
                      {activeCard.title}
                    </h1>
                    <p className="text-base text-slate-200/90">{activeCard.subtitle}</p>
                    <p className="text-xs font-medium text-slate-300/80">{activeCard.meta}</p>
                    {activeCard.progressPct !== undefined && (
                      <div className="mt-2 h-2 w-72 overflow-hidden rounded-full bg-black/40">
                        <div
                          className="h-full rounded-full bg-emerald-400 transition-all"
                          style={{ width: `${activeCard.progressPct}%` }}
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => triggerHomeCard(carouselIdx)}
                      className="inline-flex items-center gap-2.5 rounded-xl bg-white px-6 py-3 text-sm font-black text-slate-950 shadow-lg transition hover:bg-sky-100"
                    >
                      <ControllerGlyph button="A" brand={resolvedBrand} size="sm" />
                      <span>{activeCard.kind === 'module' ? '配置并开练' : '立即开始'}</span>
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Row 0: Horizontal Steam Cover Carousel */}
            <section>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-bold tracking-wide text-slate-300 uppercase">
                  近期训练与六大模块
                </h2>
                <span className="text-xs text-slate-400">左右摇杆 / 方向键浏览 · ↑↓ 切换行</span>
              </div>
              <div className="bp-carousel">
                {homeCards.map((card, idx) => {
                  const Icon = card.icon;
                  const focused = homeRow === 0 && carouselIdx === idx;
                  return (
                    <button
                      key={card.id}
                      ref={(el) => {
                        carouselRefs.current[idx] = el;
                      }}
                      type="button"
                      data-focused={focused}
                      onMouseEnter={() => {
                        setHomeRow(0);
                        setCarouselIdx(idx);
                      }}
                      onClick={() => triggerHomeCard(idx)}
                      className="bp-focusable bp-card-cover"
                      style={{ background: card.gradient }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/20 bg-black/25 text-white">
                          <Icon size={24} />
                        </span>
                        <span className="rounded-full border border-white/20 bg-black/35 px-2.5 py-0.5 text-[11px] font-bold text-slate-100">
                          {card.badge}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="text-xl font-black tracking-tight text-white">
                          {card.title}
                        </div>
                        <div className="line-clamp-2 text-xs text-slate-200/85">{card.subtitle}</div>
                        <div className="pt-1 text-[11px] font-semibold text-sky-300/90">
                          {card.meta}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Row 1: Quick Overview Strip */}
            <section>
              <h2 className="mb-3 text-sm font-bold tracking-wide text-slate-300 uppercase">
                今日状态与快捷入口
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    title: '今日训练目标',
                    value: daily ? `${daily.todayAnswered} / ${daily.dailyGoal} 题` : '加载中...',
                    sub: daily?.streakDays ? `已连续坚持 ${daily.streakDays} 天` : '保持每日手感',
                    icon: Flame,
                    color: 'text-amber-400',
                  },
                  {
                    title: '考生段位',
                    value: rank ? `Lv.${rank.level} · ${rank.title}` : '加载中...',
                    sub: stats ? `${stats.profile.xp} XP · 最高连击 ×${stats.profile.max_combo}` : '',
                    icon: Trophy,
                    color: 'text-sky-400',
                  },
                  {
                    title: '历年套卷模考',
                    value: `${stats?.library.totalPapers ?? papers.length} 套真题卷`,
                    sub: '全真考场计时 · 分模块诊断',
                    icon: FileSpreadsheet,
                    color: 'text-emerald-400',
                  },
                  {
                    title: '战绩与成就墙',
                    value: `总正确率 ${overallAcc}%`,
                    sub: `累计作答 ${stats?.profile.total_answered ?? 0} 题`,
                    icon: Award,
                    color: 'text-violet-400',
                  },
                ].map((ov, idx) => {
                  const Icon = ov.icon;
                  const focused = homeRow === 1 && overviewIdx === idx;
                  return (
                    <button
                      key={ov.title}
                      ref={(el) => {
                        overviewRefs.current[idx] = el;
                      }}
                      type="button"
                      data-focused={focused}
                      onMouseEnter={() => {
                        setHomeRow(1);
                        setOverviewIdx(idx);
                      }}
                      onClick={() => triggerOverviewCard(idx)}
                      className="bp-focusable flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.05] p-4 text-left hover:bg-white/[0.08]"
                    >
                      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] ${ov.color}`}>
                        <Icon size={22} />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-400">{ov.title}</div>
                        <div className="truncate text-lg font-extrabold text-white">{ov.value}</div>
                        <div className="truncate text-[11px] text-slate-400">{ov.sub}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {activeTab === 'library' && (
          <div className="space-y-5">
            {/* Gamepad-friendly Filter Header */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="flex flex-wrap items-center gap-2">
                <ControllerGlyph button="LT" brand={resolvedBrand} size="sm" />
                {MODULE_FILTERS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      sound.tab();
                      setLibModule(m);
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      libModule === m
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-white/[0.06] text-slate-300 hover:bg-white/12'
                    }`}
                  >
                    {m}
                  </button>
                ))}
                <ControllerGlyph button="RT" brand={resolvedBrand} size="sm" />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-black/30 p-1">
                  {COUNTS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        sound.select();
                        setLibLimit(c);
                      }}
                      className={`rounded-md px-2.5 py-1 text-xs font-bold transition ${
                        libLimit === c ? 'bg-white text-slate-950' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {c}题
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    sound.select();
                    setLibShuffle((s) => !s);
                  }}
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                    libShuffle
                      ? 'border-amber-400/50 bg-amber-500/20 text-amber-300'
                      : 'border-white/12 bg-white/[0.05] text-slate-300'
                  }`}
                >
                  <Shuffle size={13} /> {libShuffle ? '随机乱序' : '真题顺序'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    sound.select();
                    setLibUnanswered((u) => !u);
                  }}
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                    libUnanswered
                      ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                      : 'border-white/12 bg-white/[0.05] text-slate-300'
                  }`}
                >
                  <Sparkles size={13} /> {libUnanswered ? '仅未做新题' : '包含已做'}
                </button>
              </div>
            </div>

            {/* 4-column Sub-type Grid */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {libraryItems.map((item, idx) => {
                const focused = libFocusIdx === idx;
                return (
                  <button
                    key={`${item.module}-${item.sub_type}`}
                    ref={(el) => {
                      libCardRefs.current[idx] = el;
                    }}
                    type="button"
                    data-focused={focused}
                    onMouseEnter={() => setLibFocusIdx(idx)}
                    onClick={() =>
                      launchPractice({
                        module: item.module,
                        subType: item.isAll ? undefined : item.sub_type,
                        limit: libLimit,
                        shuffle: libShuffle,
                        unansweredOnly: libUnanswered,
                      })
                    }
                    className="bp-focusable flex flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.05] p-5 text-left hover:bg-white/[0.09]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-md bg-sky-500/20 px-2 py-0.5 text-[11px] font-bold text-sky-300">
                        {item.module}
                      </span>
                      <span className="font-mono text-xs font-bold text-slate-400">
                        {item.count} 题
                      </span>
                    </div>
                    <div>
                      <div className="text-base font-extrabold text-white">{item.sub_type}</div>
                      <div className="mt-1 text-xs text-slate-400">
                        本次 {libLimit} 题 · {libShuffle ? '乱序' : '顺序'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'mock' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="flex flex-wrap items-center gap-2">
                <ControllerGlyph button="LT" brand={resolvedBrand} size="sm" />
                <span className="text-xs font-bold text-slate-400">地区：</span>
                {['全部', ...regions].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      sound.tab();
                      setMockRegion(r);
                    }}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                      mockRegion === r
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-white/[0.06] text-slate-300 hover:bg-white/12'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <ControllerGlyph button="RT" brand={resolvedBrand} size="sm" />
                <span className="text-xs font-bold text-slate-400">年份：</span>
                {['全部', ...years.map(String)].map((y) => (
                  <button
                    key={y}
                    type="button"
                    onClick={() => {
                      sound.tab();
                      setMockYear(y);
                    }}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                      mockYear === y
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-white/[0.06] text-slate-300 hover:bg-white/12'
                    }`}
                  >
                    {y === '全部' ? '全部' : `${y}年`}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              {filteredPapers.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-12 text-center text-sm text-slate-400">
                  当前筛选条件下暂无试卷
                </div>
              ) : (
                filteredPapers.map((p, idx) => {
                  const focused = mockFocusIdx === idx;
                  return (
                    <button
                      key={p.id}
                      ref={(el) => {
                        mockRefs.current[idx] = el;
                      }}
                      type="button"
                      data-focused={focused}
                      onMouseEnter={() => setMockFocusIdx(idx)}
                      onClick={() => launchMockPaper(p)}
                      className="bp-focusable flex w-full items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.05] px-6 py-4 text-left hover:bg-white/[0.09]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="rounded-md bg-sky-500/20 px-2 py-0.5 text-xs font-bold text-sky-300">
                            {p.region}
                          </span>
                          <span className="rounded-md bg-white/10 px-2 py-0.5 text-xs font-semibold text-slate-200">
                            {p.year} 年
                          </span>
                          <span className="text-xs text-slate-400">{p.question_count} 题</span>
                        </div>
                        <div className="mt-1.5 truncate text-lg font-extrabold text-white">
                          {p.title}
                        </div>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-emerald-400 px-4 py-2 text-xs font-black text-slate-950">
                        <Play size={14} className="fill-current" /> 开始模考
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {activeTab === 'wrongbook' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="flex items-center gap-2">
                <ControllerGlyph button="LT" brand={resolvedBrand} size="sm" />
                {WRONGBOOK_TABS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      sound.tab();
                      setWbFilter(t);
                    }}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                      wbFilter === t
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-white/[0.06] text-slate-300 hover:bg-white/12'
                    }`}
                  >
                    {WRONGBOOK_LABELS[t]} ({wbCounts[t]})
                  </button>
                ))}
                <ControllerGlyph button="RT" brand={resolvedBrand} size="sm" />
              </div>

              {wbQuestions.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    sound.select();
                    onStartArena({
                      mode: 'review',
                      title: `${WRONGBOOK_LABELS[wbFilter]}复习`,
                      questions: wbQuestions,
                    });
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 transition hover:bg-amber-300"
                >
                  <ControllerGlyph button="X" brand={resolvedBrand} size="sm" />
                  <span>刷全队列 ({wbQuestions.length} 题)</span>
                </button>
              )}
            </div>

            <div className="space-y-3">
              {wbQuestions.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-12 text-center text-sm text-slate-400">
                  当前队列暂无题目，继续保持！
                </div>
              ) : (
                wbQuestions.map((q, idx) => {
                  const focused = wbFocusIdx === idx;
                  return (
                    <button
                      key={q.id}
                      ref={(el) => {
                        wbRefs.current[idx] = el;
                      }}
                      type="button"
                      data-focused={focused}
                      onMouseEnter={() => setWbFocusIdx(idx)}
                      onClick={() => {
                        sound.select();
                        onStartArena({
                          mode: 'review',
                          title: `单题重练 · ${q.module}`,
                          questions: [q],
                        });
                      }}
                      className="bp-focusable flex w-full items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.05] px-5 py-4 text-left hover:bg-white/[0.09]"
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="rounded-md bg-sky-500/20 px-2 py-0.5 font-bold text-sky-300">
                            {q.module}
                          </span>
                          {q.sub_type && (
                            <span className="rounded-md bg-white/10 px-2 py-0.5 text-slate-300">
                              {q.sub_type}
                            </span>
                          )}
                          {(q.wrong_count ?? 0) > 0 && (
                            <span className="rounded-md bg-rose-500/20 px-2 py-0.5 font-bold text-rose-300">
                              错 {q.wrong_count} 次
                            </span>
                          )}
                        </div>
                        <p className="line-clamp-2 text-sm font-medium text-slate-100">
                          {stripHtml(q.stem_html)}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-bold text-white">
                        重练
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {activeTab === 'stats' && (
          <div className="space-y-6">
            {/* Top Summary Strip */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
              {[
                { label: '当前段位', val: rank ? `Lv.${rank.level} ${rank.title}` : '-' },
                { label: '累计 XP', val: String(stats?.profile.xp ?? 0) },
                { label: '累计刷题', val: `${stats?.profile.total_answered ?? 0} 题` },
                { label: '总正确率', val: `${overallAcc}%` },
                { label: '最高连击', val: `× ${stats?.profile.max_combo ?? 0}` },
              ].map((s) => (
                <div
                  key={s.label}
                  className="rounded-2xl border border-white/10 bg-white/[0.05] p-4"
                >
                  <div className="text-xs font-semibold text-slate-400">{s.label}</div>
                  <div className="mt-1 text-xl font-black text-white">{s.val}</div>
                </div>
              ))}
            </div>

            {/* Module Accuracy Bars */}
            <section className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
              <h2 className="mb-4 text-sm font-bold text-slate-200 uppercase">六大模块正确率</h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {MODULES_META.map((m) => {
                  const ms = stats?.moduleStats?.find((s) => s.module === m.name);
                  const total = ms?.total_attempts ?? 0;
                  const acc = total > 0 ? Math.round((ms!.correct_attempts / total) * 100) : 0;
                  return (
                    <div key={m.name} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-200">{m.name}</span>
                        <span className="font-mono text-slate-400">
                          {total > 0 ? `${acc}% (${ms!.correct_attempts}/${total})` : '暂无记录'}
                        </span>
                      </div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all"
                          style={{ width: `${acc}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Steam Achievement Wall */}
            <section className="space-y-3">
              <h2 className="text-sm font-bold text-slate-200 uppercase">
                成就徽章墙 ({stats?.profile.achievements.filter((a) => a.unlocked_at).length ?? 0} /{' '}
                {stats?.profile.achievements.length ?? 0})
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {(stats?.profile.achievements || []).map((ach, idx) => {
                  const unlocked = Boolean(ach.unlocked_at);
                  const focused = statsFocusIdx === idx;
                  return (
                    <button
                      key={ach.code}
                      ref={(el) => {
                        statsRefs.current[idx] = el;
                      }}
                      type="button"
                      data-focused={focused}
                      onMouseEnter={() => setStatsFocusIdx(idx)}
                      className={`bp-focusable flex items-center gap-3.5 rounded-2xl border p-4 text-left ${
                        unlocked
                          ? 'border-amber-400/35 bg-amber-500/10'
                          : 'border-white/10 bg-white/[0.03] opacity-70'
                      }`}
                    >
                      <span
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                          unlocked ? 'bg-amber-400/20 text-amber-300' : 'bg-white/10 text-slate-500'
                        }`}
                      >
                        {unlocked ? renderAchievementIcon(ach.icon) : <Lock size={18} />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-extrabold text-white">
                            {ach.title}
                          </span>
                          {unlocked && (
                            <span className="shrink-0 rounded bg-emerald-400/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                              已解锁
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-xs text-slate-400">
                          {ach.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Recent Mock History */}
            {(stats?.mockHistory?.length ?? 0) > 0 && (
              <section className="space-y-3">
                <h2 className="text-sm font-bold text-slate-200 uppercase">最近模考记录 (按 A 复盘)</h2>
                <div className="space-y-2.5">
                  {stats!.mockHistory.map((exam, i) => {
                    const idx = (stats?.profile.achievements.length || 0) + i;
                    const focused = statsFocusIdx === idx;
                    return (
                      <button
                        key={exam.id}
                        ref={(el) => {
                          statsRefs.current[idx] = el;
                        }}
                        type="button"
                        data-focused={focused}
                        onMouseEnter={() => setStatsFocusIdx(idx)}
                        onClick={() => launchMockReview(exam.id)}
                        className="bp-focusable flex w-full items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.05] px-5 py-3.5 text-left hover:bg-white/[0.09]"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-bold text-white">
                            {exam.paper_title}
                          </div>
                          <div className="text-xs text-slate-400">
                            正确 {exam.correct_count}/{exam.total_questions} · 得分 {exam.score} 分 ·{' '}
                            {exam.created_at}
                          </div>
                        </div>
                        <span className="shrink-0 rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-bold text-sky-300">
                          进入复盘
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      {/* Quick Practice Config Modal (from Home module cover) */}
      {practiceModalMod && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              sound.back();
              setPracticeModalMod(null);
            }
          }}
        >
          <div className="bp-modal-pop w-full max-w-lg rounded-2xl border border-white/15 bg-[#121c29] p-6 text-slate-100 shadow-2xl">
            <div className="mb-5 flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/20 text-sky-400">
                <Layers size={20} />
              </span>
              <div>
                <h2 className="text-lg font-black text-white">{practiceModalMod}</h2>
                <p className="text-xs text-slate-400">手柄快速配置并开练</p>
              </div>
            </div>

            <div className="space-y-3">
              <div
                data-focused={modalFocusRow === 0}
                onMouseEnter={() => setModalFocusRow(0)}
                onClick={() => {
                  const ci = COUNTS.indexOf(modalLimit);
                  setModalLimit(COUNTS[(ci + 1) % COUNTS.length]);
                  sound.select();
                }}
                className="bp-focusable flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-white/[0.05] px-4 py-3"
              >
                <span className="text-sm font-bold">本次题量</span>
                <div className="flex items-center gap-1.5">
                  {COUNTS.map((c) => (
                    <span
                      key={c}
                      className={`rounded-md px-2.5 py-1 text-xs font-bold ${
                        modalLimit === c ? 'bg-sky-500 text-slate-950' : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      {c}
                    </span>
                  ))}
                </div>
              </div>

              <button
                type="button"
                data-focused={modalFocusRow === 1}
                onMouseEnter={() => setModalFocusRow(1)}
                onClick={() => {
                  setModalShuffle((s) => !s);
                  sound.select();
                }}
                className="bp-focusable flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.05] px-4 py-3 text-left"
              >
                <span className="text-sm font-bold">出题顺序</span>
                <span className="rounded-lg bg-white/10 px-3 py-1 text-xs font-bold text-amber-300">
                  {modalShuffle ? '随机乱序' : '按真题顺序'}
                </span>
              </button>

              <button
                type="button"
                data-focused={modalFocusRow === 2}
                onMouseEnter={() => setModalFocusRow(2)}
                onClick={() => {
                  setModalUnanswered((u) => !u);
                  sound.select();
                }}
                className="bp-focusable flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.05] px-4 py-3 text-left"
              >
                <span className="text-sm font-bold">题目范围</span>
                <span className="rounded-lg bg-white/10 px-3 py-1 text-xs font-bold text-emerald-300">
                  {modalUnanswered ? '仅刷未做新题' : '包含已做题目'}
                </span>
              </button>

              <button
                type="button"
                data-focused={modalFocusRow === 3}
                onMouseEnter={() => setModalFocusRow(3)}
                onClick={() => {
                  const mod = practiceModalMod;
                  setPracticeModalMod(null);
                  launchPractice({
                    module: mod,
                    limit: modalLimit,
                    shuffle: modalShuffle,
                    unansweredOnly: modalUnanswered,
                  });
                }}
                className="bp-focusable mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 py-3.5 text-sm font-black text-slate-950 shadow-lg hover:bg-sky-400"
              >
                <Play size={16} className="fill-current" />
                <span>{loadingLaunch ? '正在加载题目...' : '立即开始刷题'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Steam Action Bar */}
      <footer className="bp-bottombar">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-6 py-2.5">
          <ActionHintBar hints={bottomHints} brand={resolvedBrand} activeDevice={activeDevice} />
          <div className="hidden items-center gap-2 text-[11px] text-slate-400 sm:flex">
            {homeRow === 0 && activeTab === 'home' && activeCard?.kind === 'resume' && (
              <span className="inline-flex items-center gap-1 text-rose-300">
                <Trash2 size={12} /> X 丢弃存档
              </span>
            )}
            <span>Steam 大屏幕模式</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
