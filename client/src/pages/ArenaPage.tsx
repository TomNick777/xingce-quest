import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Bookmark,
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  LayoutGrid,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  PenTool,
  Sun,
  Timer,
  Type,
  XCircle,
} from 'lucide-react';
import {
  AchievementItem,
  ArenaAnswer,
  ArenaConfig,
  FontScale,
  GamepadMode,
  GamepadPageActions,
  InputDevice,
  MockModuleBreakdown,
  RankInfo,
  SavedArenaSession,
  ThemeMode,
} from '../types';
import { RichContent } from '../components/RichContent';
import { QuestionSheetModal } from '../components/QuestionSheetModal';
import { ScratchpadModal } from '../components/ScratchpadModal';
import { apiGet, apiPost } from '../lib/api';
import { sound } from '../lib/sound';
import { RumbleType } from '../hooks/useGamepad';

export const ACTIVE_SESSION_KEY = 'xingce_active_session';
const SPLIT_RATIO_KEY = 'xingce_split_ratio';

interface Props {
  config: ArenaConfig;
  initialSession?: SavedArenaSession | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  gamepadMode: GamepadMode;
  fontScale: FontScale;
  onToggleFontScale: () => void;
  questionTimeWarnSec: number;
  activeDevice: InputDevice;
  focusedOption: number;
  onFocusOption: (idx: number) => void;
  onExit: () => void;
  exitLabel?: string;
  onOpenAI: (questionId: number, selectedOption?: string) => void;
  onTriggerRumble: (type: RumbleType) => void;
  onUnlockAchievements: (items: AchievementItem[]) => void;
  sheetOpen: boolean;
  onSetSheetOpen: (v: boolean) => void;
  scratchpadOpen: boolean;
  onSetScratchpadOpen: (v: boolean) => void;
  materialScrollRef: React.RefObject<HTMLDivElement | null>;
  questionScrollRef: React.RefObject<HTMLDivElement | null>;
  registerSheetActions: (actions: GamepadPageActions | null) => void;
  registerArenaActions: (actions: {
    selectOption: (idx: number) => void;
    eliminateOption: (idx: number) => void;
    prevQuestion: () => void;
    nextQuestion: () => void;
    toggleBookmark: () => void;
    openCurrentAI: () => void;
    rateSm2: (quality: number, label: string) => void;
    isReviewExplanationVisible: () => boolean;
  } | null) => void;
}

const LETTERS = ['A', 'B', 'C', 'D'] as const;
const DIRECT_BADGES = ['X', 'Y', 'A', 'B'] as const;

const SM2_OPTIONS = [
  { q: 1, keyHint: 'X/1', label: '重来 (1天)' },
  { q: 3, keyHint: 'Y/2', label: '困难' },
  { q: 4, keyHint: 'A/3', label: '良好' },
  { q: 5, keyHint: 'B/4', label: '已掌握 (14天+)' },
];

export const ArenaPage: React.FC<Props> = ({
  config,
  initialSession,
  theme,
  onToggleTheme,
  gamepadMode,
  fontScale,
  onToggleFontScale,
  questionTimeWarnSec,
  activeDevice,
  focusedOption,
  onFocusOption,
  onExit,
  exitLabel = '返回首页',
  onOpenAI,
  onTriggerRumble,
  onUnlockAchievements,
  sheetOpen,
  onSetSheetOpen,
  scratchpadOpen,
  onSetScratchpadOpen,
  materialScrollRef,
  questionScrollRef,
  registerSheetActions,
  registerArenaActions,
}) => {
  const [idx, setIdx] = useState(initialSession?.idx || 0);
  const [answers, setAnswers] = useState<Record<number, ArenaAnswer>>(
    config.reviewAnswers || initialSession?.answers || {}
  );
  const [durations, setDurations] = useState<Record<number, number>>(initialSession?.durations || {});
  const [eliminated, setEliminated] = useState<Record<number, Record<string, boolean>>>({});
  const [rank, setRank] = useState<RankInfo | null>(null);
  const [submitErrors, setSubmitErrors] = useState<Record<number, string>>({});
  const [bookmarks, setBookmarks] = useState<Record<number, boolean>>({});
  const [mockFinished, setMockFinished] = useState(Boolean(config.reviewFinished));
  const [mockSummary, setMockSummary] = useState<{
    score: number;
    correctCount: number;
    answeredCount: number;
    totalQuestions: number;
    moduleBreakdown: MockModuleBreakdown[];
    xpGain: number;
    promotion?: RankInfo;
  } | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(
    initialSession?.secondsLeft ?? config.timeLimitSeconds ?? 0
  );
  const [questionElapsedSec, setQuestionElapsedSec] = useState(0);
  const [sm2Done, setSm2Done] = useState<Record<number, string>>({});
  const [submittingMock, setSubmittingMock] = useState(false);

  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
  );
  const [splitRatio, setSplitRatio] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(SPLIT_RATIO_KEY));
      return saved >= 30 && saved <= 65 ? saved : 46;
    } catch {
      return 46;
    }
  });
  const [draggingSplit, setDraggingSplit] = useState(false);

  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const questionStartRef = useRef<number>(Date.now());
  const sessionCheckedRef = useRef<boolean>(false);
  const pendingAnswers = useRef(new Set<number>());
  const pendingMock = useRef(false);
  const autoAdvanceTimerRef = useRef<number | null>(null);

  const q = config.questions[idx];
  const isMock = config.mode === 'mock';
  const isReview = config.mode === 'review';
  const currentAnswer = q ? answers[q.id] : undefined;
  const showExplanation = isMock ? mockFinished : Boolean(currentAnswer);
  const mockTimedOut = Boolean(config.timeLimitSeconds) && secondsLeft === 0;

  useEffect(() => {
    let active = true;
    apiGet<{ profile: { rank: RankInfo } }>('/api/stats')
      .then(({ profile }) => { if (active) setRank((current) => current ?? profile.rank); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  // Initialize bookmarks from question metadata
  useEffect(() => {
    const init: Record<number, boolean> = {};
    for (const item of config.questions) {
      if (item.is_bookmarked) init[item.id] = true;
    }
    setBookmarks(init);
  }, [config]);

  // Reset per-question timer on question change
  useEffect(() => {
    if (autoAdvanceTimerRef.current !== null) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    questionStartRef.current = Date.now();
    setQuestionElapsedSec(0);
    onFocusOption(0);
    const panel = questionScrollRef.current;
    if (panel) {
      panel.scrollTop = 0;
    }
  }, [idx]);

  useEffect(() => {
    return () => {
      if (autoAdvanceTimerRef.current !== null) {
        clearTimeout(autoAdvanceTimerRef.current);
      }
    };
  }, []);

  // Per-question elapsed stopwatch
  useEffect(() => {
    if (showExplanation || mockFinished) return;
    const timer = setInterval(() => {
      setQuestionElapsedSec(Math.floor((Date.now() - questionStartRef.current) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [idx, showExplanation, mockFinished]);

  // Countdown timer for mock exam
  useEffect(() => {
    if (!isMock || mockFinished || !config.timeLimitSeconds || mockTimedOut) return;
    const timer = setInterval(() => setSecondsLeft((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearInterval(timer);
  }, [isMock, mockFinished, config.timeLimitSeconds, mockTimedOut]);

  useEffect(() => {
    if (isMock && !mockFinished && mockTimedOut) void finishMock();
  }, [isMock, mockFinished, mockTimedOut]);

  // Persist active session for resume capability
  useEffect(() => {
    if (config.reviewFinished || mockFinished) {
      localStorage.removeItem(ACTIVE_SESSION_KEY);
      return;
    }
    if ((config.mode === 'practice' || config.mode === 'review') && Object.keys(answers).length >= config.questions.length) {
      localStorage.removeItem(ACTIVE_SESSION_KEY);
      return;
    }
    try {
      const payload: SavedArenaSession = { config, idx, answers, durations, secondsLeft, savedAt: new Date().toISOString() };
      localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(payload));
    } catch {
      // A full storage quota must not interrupt practice.
    }
  }, [config, idx, answers, durations, secondsLeft, mockFinished]);

  // Check practice session completion (e.g. 10+ all correct)
  useEffect(() => {
    if (config.mode !== 'practice' || sessionCheckedRef.current) return;
    const answeredList = Object.values(answers);
    if (config.questions.length >= 10 && answeredList.length === config.questions.length) {
      sessionCheckedRef.current = true;
      const correct = answeredList.filter((a) => a.isCorrect).length;
      apiPost<{ newlyUnlocked: AchievementItem[] }>('/api/questions/session-complete', {
        total: config.questions.length,
        correct,
        mode: 'practice',
      })
        .then((res) => {
          if (res.newlyUnlocked?.length) onUnlockAchievements(res.newlyUnlocked);
        })
        .catch(() => {});
    }
  }, [answers, config]);

  // Draggable split pane handlers
  const startSplitDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDraggingSplit(true);
    const container = splitContainerRef.current;
    if (!container) return;

    const onMove = (ev: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      const clamped = Math.min(65, Math.max(30, Math.round(pct * 10) / 10));
      setSplitRatio(clamped);
    };

    const onUp = () => {
      setDraggingSplit(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setSplitRatio((latest) => {
        try {
          localStorage.setItem(SPLIT_RATIO_KEY, String(latest));
        } catch {
          // ignore
        }
        return latest;
      });
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const finishMock = async () => {
    if (pendingMock.current || mockFinished) return;
    pendingMock.current = true;
    setSubmittingMock(true);
    onSetSheetOpen(false);
    localStorage.removeItem(ACTIVE_SESSION_KEY);

    const items = Object.entries(answers).map(([qidStr, ans]) => ({
      questionId: Number(qidStr),
      selectedOption: ans.selected,
      durationMs: durations[Number(qidStr)] || 0,
    }));

    const totalSec = (config.timeLimitSeconds || 0) > 0 ? Math.max(0, (config.timeLimitSeconds || 0) - secondsLeft) : 0;

    try {
      const res = await apiPost<{
        score: number;
        totalQuestions: number;
        answeredCount: number;
        correctCount: number;
        moduleBreakdown: MockModuleBreakdown[];
        resultsMap: Record<number, { selected: string; isCorrect: boolean }>;
        xpGain: number;
        rank: RankInfo;
        newlyUnlocked: AchievementItem[];
      }>('/api/questions/mock-submit', {
        paperId: config.paperId ?? config.questions[0]?.paper_id ?? null,
        paperTitle: config.title,
        durationSeconds: totalSec,
        inputSource: activeDevice,
        totalQuestions: config.questions.length,
        items,
      });

      setAnswers((prev) => {
        const next = { ...prev };
        for (const [qidStr, r] of Object.entries(res.resultsMap || {})) {
          next[Number(qidStr)] = { selected: r.selected, isCorrect: r.isCorrect };
        }
        return next;
      });
      setMockSummary({
        score: res.score,
        correctCount: res.correctCount,
        answeredCount: res.answeredCount,
        totalQuestions: res.totalQuestions,
        moduleBreakdown: res.moduleBreakdown || [],
        xpGain: res.xpGain,
        promotion: res.rank.minXp > res.rank.xp - res.xpGain ? res.rank : undefined,
      });
      setMockFinished(true);
      setRank(res.rank);
      if (res.newlyUnlocked?.length) onUnlockAchievements(res.newlyUnlocked);
    } catch {
      setAnswers((prev) => {
        const next = { ...prev };
        for (const item of config.questions) {
          if (next[item.id]) {
            next[item.id] = {
              selected: next[item.id].selected,
              isCorrect: next[item.id].selected === item.answer,
            };
          }
        }
        return next;
      });
      setMockFinished(true);
    } finally {
      pendingMock.current = false;
      setSubmittingMock(false);
    }
  };

  const selectOption = async (optIdx: number) => {
    if (!q || optIdx < 0 || optIdx > 3) return;
    if (currentAnswer && !isMock) return;
    if (mockFinished || pendingMock.current) return;

    const letter = LETTERS[optIdx];
    const durationMs = Date.now() - questionStartRef.current;

    if (isMock) {
      setAnswers((prev) => ({ ...prev, [q.id]: { selected: letter } }));
      setDurations((prev) => ({ ...prev, [q.id]: (prev[q.id] || 0) + durationMs }));
      sound.select();
      onTriggerRumble('click');
      if (idx < config.questions.length - 1) {
        if (autoAdvanceTimerRef.current !== null) clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = window.setTimeout(() => {
          autoAdvanceTimerRef.current = null;
          setIdx((i) => Math.min(config.questions.length - 1, i + 1));
        }, 200);
      }
      return;
    }

    if (pendingAnswers.current.has(q.id)) return;
    pendingAnswers.current.add(q.id);
    setSubmitErrors((prev) => ({ ...prev, [q.id]: '' }));
    try {
      const res = await apiPost<{
        isCorrect: boolean;
        correctAnswer: string;
        gamification: { xpGain: number; combo: number; rank: RankInfo; newlyUnlocked: AchievementItem[] };
      }>('/api/questions/submit', {
        questionId: q.id,
        selectedOption: letter,
        mode: config.mode,
        durationMs,
        inputSource: activeDevice,
      });

      const { xpGain, rank: newRank, combo, newlyUnlocked } = res.gamification;
      const promotion = newRank.minXp > newRank.xp - xpGain ? newRank : undefined;
      setAnswers((prev) => ({
        ...prev,
        [q.id]: { selected: letter, isCorrect: res.isCorrect, xpGain, promotion },
      }));
      setRank((current) => (!current || newRank.xp >= current.xp ? newRank : current));

      if (res.isCorrect) {
        sound.correct(combo);
        onTriggerRumble(combo >= 3 ? 'combo' : 'correct');
      } else {
        sound.wrong();
        onTriggerRumble('wrong');
      }

      if (newlyUnlocked?.length) onUnlockAchievements(newlyUnlocked);
    } catch {
      setSubmitErrors((prev) => ({ ...prev, [q.id]: '提交失败，请再试一次。' }));
    } finally {
      pendingAnswers.current.delete(q.id);
    }
  };

  const eliminateOption = (optIdx: number) => {
    if (!q || optIdx < 0 || optIdx > 3 || showExplanation) return;
    const letter = LETTERS[optIdx];
    setEliminated((prev) => ({
      ...prev,
      [q.id]: {
        ...(prev[q.id] || {}),
        [letter]: !prev[q.id]?.[letter],
      },
    }));
  };

  const toggleBookmark = async () => {
    if (!q) return;
    const prevVal = Boolean(bookmarks[q.id]);
    const nextVal = !prevVal;
    setBookmarks((prev) => ({ ...prev, [q.id]: nextVal }));
    sound.select();
    try {
      await apiPost('/api/wrongbook/bookmark', { questionId: q.id, bookmarked: nextVal });
    } catch {
      setBookmarks((prev) => ({ ...prev, [q.id]: prevVal }));
    }
  };

  const handleSm2Rate = async (quality: number, label: string) => {
    if (!q) return;
    try {
      const res = await apiPost('/api/wrongbook/review', { questionId: q.id, quality });
      setSm2Done((prev) => ({ ...prev, [q.id]: `${label} · ${res.intervalDays}天后复习` }));
      if (res.newlyUnlocked?.length) onUnlockAchievements(res.newlyUnlocked);
      sound.correct(1);
      if (idx < config.questions.length - 1) {
        if (autoAdvanceTimerRef.current !== null) clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = window.setTimeout(() => {
          autoAdvanceTimerRef.current = null;
          setIdx((i) => Math.min(config.questions.length - 1, i + 1));
        }, 350);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    registerArenaActions({
      selectOption,
      eliminateOption,
      prevQuestion: () => setIdx((i) => Math.max(0, i - 1)),
      nextQuestion: () => setIdx((i) => Math.min(config.questions.length - 1, i + 1)),
      toggleBookmark,
      openCurrentAI: () => {
        if (q) onOpenAI(q.id, currentAnswer?.selected);
      },
      rateSm2: handleSm2Rate,
      isReviewExplanationVisible: () => isReview && showExplanation,
    });
    return () => registerArenaActions(null);
  });

  if (!q) {
    return (
      <main className="trail-frame trail-main">
        <p className="mb-3 text-sm text-[var(--fg-secondary)]">没有可展示的题目。</p>
        <button className="trail-button" onClick={onExit}>{exitLabel}</button>
      </main>
    );
  }

  const formatTime = (sec: number) => [Math.floor(sec / 60), sec % 60].map((n) => String(n).padStart(2, '0')).join(':');
  const answeredCount = Object.keys(answers).length;
  const correctCount = Object.values(answers).filter((a) => a.isCorrect).length;
  const total = config.questions.length;
  const practiceComplete = !isMock && !isReview && answeredCount === total;
  const rewards = Object.values(answers).map((a) => a.xpGain);
  const totalXp = rewards.every((xp) => xp !== undefined) ? rewards.reduce((sum, xp) => sum + xp, 0) : null;
  const showTimer = !showExplanation && !mockFinished;
  const isTimeWarn = questionTimeWarnSec > 0 && questionElapsedSec >= questionTimeWarnSec;

  const handleManualFinishMock = () => {
    if (submittingMock || mockFinished) return;
    if (answeredCount < total) {
      const unanswered = total - answeredCount;
      if (!window.confirm(`还有 ${unanswered} 道题未作答，确定现在交卷吗？`)) return;
    }
    void finishMock();
  };

  return (
    <div className="arena-shell">
      {/* Compact 52px Sticky Workbench Toolbar */}
      <header className="arena-toolbar">
        <div className="arena-toolbar-left">
          <button className="arena-tool-btn" onClick={onExit} title={exitLabel}>
            <ArrowLeft size={15} />
            <span className="arena-hide-xs">{exitLabel}</span>
          </button>
          <h1 className="arena-title" title={config.title}>{config.title}</h1>
          <span className="arena-module-pill arena-hide-xs">
            {q.module}{q.sub_type ? ` · ${q.sub_type}` : ''}
          </span>
        </div>

        <div className="arena-toolbar-right">
          {showTimer && (
            <span
              className={`arena-hide-xs inline-flex items-center gap-1 px-2 text-xs font-semibold ${
                isTimeWarn ? 'text-[var(--danger)]' : 'text-[var(--fg-muted)]'
              }`}
              title={`单题用时（超过 ${questionTimeWarnSec} 秒提醒）`}
            >
              <Timer size={14} /> {formatTime(questionElapsedSec)}
            </span>
          )}

          <button
            type="button"
            className="arena-tool-btn"
            onClick={() => onSetScratchpadOpen(true)}
            title="演草板 (P)"
          >
            <PenTool size={14} />
            <span className="arena-hide-xs">草稿</span>
          </button>

          <button
            type="button"
            className="arena-tool-btn"
            onClick={() => onOpenAI(q.id, currentAnswer?.selected)}
            title="AI 深度解析 (RT / I)"
          >
            <Bot size={15} />
            <span className="arena-hide-xs">AI 解析</span>
          </button>

          <button
            type="button"
            className="arena-tool-btn arena-hide-xs"
            aria-pressed={fontScale === 'couch'}
            onClick={onToggleFontScale}
            title="切换字号（标准 / 沙发大字）"
          >
            <Type size={14} />
            <span>{fontScale === 'couch' ? '大字' : '标准'}</span>
          </button>

          <button
            type="button"
            className="arena-tool-btn"
            onClick={onToggleTheme}
            title={theme === 'light' ? '切换到深色专注模式' : '切换到浅色护眼模式'}
            aria-label="切换主题"
          >
            {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
          </button>

          <button
            type="button"
            className="arena-tool-btn"
            aria-pressed={sidebarOpen}
            onClick={() => setSidebarOpen((v) => !v)}
            title="展开/收起答题卡侧栏"
          >
            {sidebarOpen ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
            <span>{answeredCount}/{total}</span>
          </button>

          {isMock && !mockFinished && (
            <>
              <span className={secondsLeft < 300 ? 'trail-countdown trail-error' : 'trail-countdown'}>
                <Clock size={14} /> {formatTime(secondsLeft)}
              </span>
              <button
                className="trail-button"
                style={{ minHeight: 32, paddingBlock: 4, paddingInline: 12 }}
                onClick={handleManualFinishMock}
                disabled={submittingMock}
              >
                <Flag size={14} /> {submittingMock ? '结算中…' : '交卷'}
              </button>
            </>
          )}
        </div>
      </header>

      <main className="arena-workspace">
        {practiceComplete && (
          <section className="trail-panel trail-feedback trail-mock-summary animate-fade-slide-up">
            <div className="trail-feedback-heading">
              <h2>本轮练习完成</h2>
              <button className="trail-button" onClick={onExit}>完成并返回</button>
            </div>
            <p>
              答对 {correctCount} / {total} 题 · 正确率 {Math.round((correctCount / total) * 100)}%
              {totalXp !== null && <> · 获得 <strong className="trail-reward animate-combo">+{totalXp} XP</strong></>}
            </p>
          </section>
        )}

        {isMock && mockFinished && (
          <section className="trail-panel trail-feedback trail-mock-summary animate-fade-slide-up">
            <h2>模考已交卷</h2>
            <p>
              已作答 {mockSummary?.answeredCount ?? answeredCount} / {total} 题 · 答对 {mockSummary?.correctCount ?? correctCount} 题 · 正确率 {mockSummary?.score ?? Math.round((correctCount / total) * 100)}%
            </p>
            {mockSummary && <p className="trail-reward animate-combo">本卷 +{mockSummary.xpGain} XP</p>}
            {mockSummary?.promotion && (
              <p className="trail-reward">升至 Lv. {mockSummary.promotion.level} · {mockSummary.promotion.title}</p>
            )}
            {!!mockSummary?.moduleBreakdown.length && (
              <ul className="trail-mock-modules">
                {mockSummary.moduleBreakdown.map((module) => (
                  <li key={module.module}>
                    <strong>{module.module}</strong>
                    <span>{module.correct} / {module.total} · 均时 {module.avgSeconds}s</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <div className="arena-split-root">
          <div className="arena-reading-pane">
            {q.material_html ? (
              <div ref={splitContainerRef} className="arena-split-columns">
                <section
                  ref={materialScrollRef}
                  style={{ width: `${splitRatio}%` }}
                  className={`arena-scroll-card trail-material shrink-0 ${fontScale === 'couch' ? 'trail-couch' : ''}`}
                >
                  <h2>给定材料</h2>
                  <RichContent html={q.material_html} />
                </section>

                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="调整材料与题干宽度"
                  data-dragging={draggingSplit}
                  onPointerDown={startSplitDrag}
                  className="arena-resizer"
                  title="左右拖拽调整分栏比例"
                >
                  <span className="arena-resizer-bar" />
                </div>

                <section
                  ref={questionScrollRef}
                  className={`arena-scroll-card trail-question flex-1 ${fontScale === 'couch' ? 'trail-couch' : ''}`}
                >
                  {renderQuestionBody()}
                </section>
              </div>
            ) : (
              <div className="arena-split-single">
                <section
                  ref={questionScrollRef}
                  className={`arena-scroll-card trail-question ${fontScale === 'couch' ? 'trail-couch' : ''}`}
                >
                  {renderQuestionBody()}
                </section>
              </div>
            )}
          </div>

          {sidebarOpen && (
            <aside className="arena-sheet-aside" aria-label="答题卡侧栏">
              <div className="trail-panel-heading">
                <h2>答题卡</h2>
                <span>{answeredCount} / {total}</span>
              </div>

              <div className="trail-question-numbers">
                {config.questions.map((item, number) => {
                  const answer = answers[item.id];
                  const status = !answer
                    ? undefined
                    : answer.isCorrect === true
                    ? 'correct'
                    : answer.isCorrect === false
                    ? 'wrong'
                    : 'selected';
                  return (
                    <button
                      key={item.id}
                      data-status={status}
                      aria-current={number === idx ? 'step' : undefined}
                      aria-label={'第 ' + (number + 1) + ' 题'}
                      onClick={() => setIdx(number)}
                    >
                      {number + 1}
                    </button>
                  );
                })}
              </div>

              <button
                className="trail-icon-button trail-open-sheet"
                onClick={() => onSetSheetOpen(true)}
                title="弹窗答题卡 (Start / Tab)"
              >
                <LayoutGrid size={15} /> 全屏答题卡
              </button>

              {showTimer && (
                <div className="trail-sheet-row" title={`超过 ${questionTimeWarnSec} 秒提醒`}>
                  <span><Timer size={14} /> 单题用时</span>
                  <strong className={isTimeWarn ? 'trail-error' : undefined}>{formatTime(questionElapsedSec)}</strong>
                </div>
              )}

              <div className="trail-sheet-row">
                <span>考生段位</span>
                <strong>{rank ? `Lv. ${rank.level} ${rank.title}` : '—'}</strong>
              </div>
              <p className="trail-sheet-source">{q.paper_title}</p>
            </aside>
          )}
        </div>
      </main>

      <QuestionSheetModal
        open={sheetOpen}
        questions={config.questions}
        currentIndex={idx}
        answers={answers}
        onJump={setIdx}
        onClose={() => onSetSheetOpen(false)}
        onFinishMock={handleManualFinishMock}
        isMock={isMock && !mockFinished}
        registerSheetActions={registerSheetActions}
      />
      <ScratchpadModal open={scratchpadOpen} theme={theme} onClose={() => onSetScratchpadOpen(false)} />
    </div>
  );

  function renderQuestionBody() {
    return (
      <>
        <div className="trail-question-meta">
          <strong>第 {idx + 1} / {total} 题 · 单项选择</strong>
          <div className="flex items-center gap-3">
            {!showExplanation && <span className="text-[11px] opacity-80">右键选项可排除</span>}
            <span>{q.paper_year} {q.paper_region}</span>
          </div>
        </div>

        <RichContent html={q.stem_html} className="trail-stem" />

        <div className="trail-options" role="group" aria-label="答案选项">
          {([q.option_a, q.option_b, q.option_c, q.option_d] as const).map((optHtml, optIdx) => {
            const letter = LETTERS[optIdx];
            const selected = currentAnswer?.selected === letter;
            const correct = showExplanation && q.answer === letter;
            const wrong = showExplanation && selected && !correct;
            const crossedOut = Boolean(eliminated[q.id]?.[letter]) && !showExplanation;
            return (
              <button
                key={letter}
                className="trail-option"
                data-focused={focusedOption === optIdx && !showExplanation}
                data-status={correct ? 'correct' : wrong ? 'wrong' : selected ? 'selected' : crossedOut ? 'eliminated' : undefined}
                aria-pressed={selected}
                aria-disabled={showExplanation || mockFinished}
                onMouseEnter={() => onFocusOption(optIdx)}
                onClick={() => selectOption(optIdx)}
                onContextMenu={(event) => {
                  event.preventDefault();
                  eliminateOption(optIdx);
                }}
              >
                <span className="trail-option-label">{letter}</span>
                {gamepadMode === 'direct' && <kbd>{DIRECT_BADGES[optIdx]}</kbd>}
                <RichContent html={optHtml} className="trail-option-content" />
                {crossedOut && <Ban size={16} aria-label="已排除" />}
                {correct && <CheckCircle2 size={18} className="text-[var(--accent)]" aria-label="正确答案" />}
                {wrong && <XCircle size={18} className="text-[var(--danger)]" aria-label="答错" />}
              </button>
            );
          })}
        </div>

        {submitErrors[q.id] && <p className="trail-error" role="alert">{submitErrors[q.id]}</p>}

        {isReview && showExplanation && (
          <section className="trail-feedback trail-review-rating animate-fade-slide-up">
            <div className="trail-panel-heading">
              <h2>SM-2 复习评分</h2>
              {sm2Done[q.id] && <span>{sm2Done[q.id]}</span>}
            </div>
            <div className="trail-rating-buttons">
              {SM2_OPTIONS.map((btn) => (
                <button key={btn.q} className="trail-icon-button" onClick={() => handleSm2Rate(btn.q, btn.label)}>
                  <kbd>{btn.keyHint}</kbd>{btn.label}
                </button>
              ))}
            </div>
          </section>
        )}

        {showExplanation && (
          <section className="trail-feedback animate-fade-slide-up" aria-label="作答反馈">
            <div className="trail-feedback-heading" role="status">
              <strong>
                {!currentAnswer
                  ? '未作答，正确答案是 ' + q.answer
                  : currentAnswer.isCorrect
                  ? '回答正确'
                  : '回答错误，正确答案是 ' + q.answer}
              </strong>
              {currentAnswer?.xpGain !== undefined && (
                <strong className="trail-reward animate-combo">+{currentAnswer.xpGain} XP</strong>
              )}
              {currentAnswer?.promotion && (
                <p className="trail-promotion">升至 Lv. {currentAnswer.promotion.level} · {currentAnswer.promotion.title}</p>
              )}
            </div>
            <RichContent html={q.official_explanation_html || '<p>暂无官方文字解析，可点击右上角 AI 解析。</p>'} />
          </section>
        )}

        <div className="trail-question-actions">
          <button
            className="trail-icon-button trail-bookmark"
            aria-pressed={Boolean(bookmarks[q.id])}
            onClick={toggleBookmark}
            title="收藏题目 (LT / F)"
          >
            <Bookmark size={15} fill={bookmarks[q.id] ? 'currentColor' : 'none'} />
            {bookmarks[q.id] ? '已收藏' : '收藏'}
          </button>
          <div>
            <button
              className="trail-icon-button"
              onClick={() => setIdx((i) => Math.max(0, i - 1))}
              disabled={idx === 0}
            >
              <ChevronLeft size={16} /> 上一题
            </button>
            <button
              className="trail-button"
              onClick={() => setIdx((i) => Math.min(total - 1, i + 1))}
              disabled={idx === total - 1}
            >
              下一题 <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </>
    );
  }
};
