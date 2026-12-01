import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpenCheck,
  CalendarDays,
  ChevronRight,
  FileSpreadsheet,
  Flame,
  Mountain,
  Play,
  Route,
  Settings,
  Sparkles,
  Swords,
  Trash2,
} from 'lucide-react';
import landscape from '../assets/trail-map.svg';
import { apiGet } from '../lib/api';
import { DailyProgress, SavedArenaSession, UserProfile } from '../types';
import { ACTIVE_SESSION_KEY } from './ArenaPage';

interface HomeStats {
  profile: UserProfile;
  dailyProgress: DailyProgress;
  dueCount: number;
  library: { totalQuestions: number; totalPapers: number };
  heatmap: { day: string; count: number }[];
  weakSubTypes?: { module: string; sub_type: string; accuracy: number; total_attempts: number }[];
}

interface Props {
  focusedTile: number;
  onTileHover: (idx: number) => void;
  onSelectTile: (idx: number) => void;
  onStartDueReview: () => void;
  onStartWeak: (module: string, subType: string) => void;
  onStartFeatured: () => void;
  onResumeSession: (session: SavedArenaSession) => void;
}

const tiles = [
  { title: '模块专项', icon: Swords, detail: '按题型、地区与年份练习' },
  { title: '历年套卷模考', icon: FileSpreadsheet, detail: '选卷并计时作答' },
  { title: '智能错题复习', icon: BookOpenCheck, detail: '按 SM-2 记忆计划复习' },
  { title: '战绩与 AI 诊断', icon: BarChart3, detail: '查看练习趋势和薄弱点' },
  { title: '错题与收藏', icon: BookOpenCheck, detail: '查看错因、笔记与收藏题目' },
  { title: '系统设置', icon: Settings, detail: '主题、手柄、AI 与题库备份' },
];

const numberFormat = new Intl.NumberFormat('zh-CN');
const dayFormat = new Intl.DateTimeFormat('zh-CN', { weekday: 'short' });
const dayKeyFormat = new Intl.DateTimeFormat('sv-SE');
const dateFormat = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' });

function RankCard({ profile }: { profile: UserProfile }) {
  const { rank, xp, current_combo, max_combo } = profile;
  const next = rank.nextRank;
  const gained = xp - rank.minXp;
  const span = next ? next.minXp - rank.minXp : 1;
  return (
    <section className="trail-panel trail-rank" aria-labelledby="trail-rank-title">
      <div className="trail-panel-heading">
        <h2 id="trail-rank-title">考生段位</h2>
        <span>{numberFormat.format(xp)} XP</span>
      </div>
      <div className="trail-rank-identity">
        <span className="trail-emblem"><Mountain size={32} strokeWidth={1.5} aria-hidden /></span>
        <div>
          <span>Lv. {rank.level}</span>
          <strong>{rank.title}</strong>
        </div>
      </div>
      <div className="trail-progress-label">
        <span>本段进度</span>
        <strong>{next ? [gained, span].map((n) => numberFormat.format(n)).join(' / ') + ' XP' : '已满'}</strong>
      </div>
      <progress className="trail-progress" aria-label="升段进度" value={next ? gained : 1} max={span} />
      <p className="trail-rank-next">
        {next ? <>距 <strong>{next.title}</strong> 还差 <strong>{numberFormat.format(next.minXp - xp)} XP</strong></> : '已达最高段位'}
      </p>
      <dl className="trail-combos">
        <div><dt>当前连击</dt><dd>× {current_combo}</dd></div>
        <div><dt>最高连击</dt><dd>× {max_combo}</dd></div>
      </dl>
    </section>
  );
}

function WeekCard({ stats, today }: { stats: HomeStats; today: Date }) {
  const { heatmap, dailyProgress } = stats;
  const { todayAnswered, dailyGoal, streakDays } = dailyProgress;
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today);
    date.setDate(date.getDate() - 6 + i);
    const key = dayKeyFormat.format(date);
    return { key, label: i === 6 ? '今天' : dayFormat.format(date), count: heatmap.find((day) => day.day === key)?.count ?? 0 };
  });
  const max = Math.max(1, ...week.map((day) => day.count));
  return (
    <section className="trail-panel trail-week">
      <div className="trail-panel-heading">
        <h2>练习节奏</h2>
        <div className="trail-week-header-right">
          {streakDays > 0 && (
            <span className="trail-streak-badge">
              <Flame size={12} /> 连续 {streakDays} 天
            </span>
          )}
          <span>近 7 天</span>
        </div>
      </div>
      <p className="trail-week-count"><strong>{numberFormat.format(week.reduce((sum, day) => sum + day.count, 0))}</strong> 题</p>
      <div className="trail-chart">
        {week.map(({ key, label, count }, i) => (
          <div key={key} className={i === 6 ? 'trail-chart-today' : undefined}>
            <div className="trail-bar-track" aria-label={label + ' ' + count + ' 题'}>
              <span className="trail-bar-fill" style={{ height: Math.max(4, (count / max) * 78) + '%' }}>
                {count > 0 && <small>{count}</small>}
              </span>
            </div>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <div className="trail-goal">
        <span>今日目标</span>
        <progress className="trail-progress" aria-label="今日目标" value={Math.min(todayAnswered, dailyGoal)} max={dailyGoal} />
        <span>{todayAnswered} / {dailyGoal} 题</span>
      </div>
    </section>
  );
}

export function HomePage({
  focusedTile,
  onTileHover,
  onSelectTile,
  onStartDueReview,
  onStartWeak,
  onStartFeatured,
  onResumeSession,
}: Props) {
  const [stats, setStats] = useState<HomeStats | null>(null);
  const [statsError, setStatsError] = useState(false);
  const [savedSession, setSavedSession] = useState<SavedArenaSession | null>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(ACTIVE_SESSION_KEY) || 'null') as SavedArenaSession | null;
      return saved?.config?.questions?.length ? saved : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    let active = true;
    apiGet<HomeStats>('/api/stats')
      .then((data) => { if (active) setStats(data); })
      .catch(() => { if (active) setStatsError(true); });
    return () => { active = false; };
  }, []);

  const today = new Date();
  const daily = stats?.dailyProgress;
  const status = statsError ? '暂时无法加载练习数据' : '正在加载练习数据…';
  const remaining = daily ? Math.max(0, daily.dailyGoal - daily.todayAnswered) : 0;

  const renderTile = (idx: number) => {
    const { title, detail, icon: Icon } = tiles[idx];
    const caption = idx === 1 && stats
      ? `${numberFormat.format(stats.library.totalPapers)} 套真题卷 · ${numberFormat.format(stats.library.totalQuestions)} 题`
      : detail;
    return (
      <button
        key={title}
        type="button"
        className="trail-tile"
        data-current={focusedTile === idx}
        onMouseEnter={() => onTileHover(idx)}
        onFocus={() => onTileHover(idx)}
        onClick={() => onSelectTile(idx)}
      >
        <Icon size={18} aria-hidden />
        <span>
          <strong>{title}</strong>
          <small>{caption}</small>
        </span>
        {idx === 2 && stats && stats.dueCount > 0 && (
          <small className="trail-due">{stats.dueCount} 题到期</small>
        )}
        <ChevronRight size={16} aria-hidden />
      </button>
    );
  };

  // Dynamic Hero Priority:
  // 1. Saved incomplete session
  // 2. SM-2 due review
  // 3. Weakest subtype
  // 4. Fallback library start
  const weak = stats?.weakSubTypes?.[0];
  const renderHero = () => {
    if (savedSession) {
      const done = Object.keys(savedSession.answers).length;
      const total = savedSession.config.questions.length;
      const pct = Math.round((done / Math.max(1, total)) * 100);
      return (
        <div className="trail-feature-content">
          <span className="trail-feature-tag"><Play size={13} aria-hidden /> 未完成的练习</span>
          <h2>{savedSession.config.title}</h2>
          <p>已完成 {done} / {total} 题（{pct}%），随时继续上次进度。</p>
          <div className="trail-hero-progress" aria-hidden>
            <div className="trail-hero-progress-bar"><span style={{ width: `${pct}%` }} /></div>
          </div>
          <div className="trail-feature-actions">
            <button className="trail-button trail-feature-button" onClick={() => onResumeSession(savedSession)}>
              继续作答 <ArrowRight size={16} />
            </button>
            <button
              className="trail-feature-ghost"
              onClick={() => {
                localStorage.removeItem(ACTIVE_SESSION_KEY);
                setSavedSession(null);
              }}
            >
              <Trash2 size={14} /> 丢弃进度
            </button>
          </div>
        </div>
      );
    }

    if (stats && stats.dueCount > 0) {
      return (
        <div className="trail-feature-content">
          <span className="trail-feature-tag"><BookOpenCheck size={13} aria-hidden /> SM-2 记忆曲线</span>
          <h2>今日待复习 {stats.dueCount} 题</h2>
          <p>根据遗忘曲线安排的错题巩固队列已就绪，趁热打铁效果最佳。</p>
          <div className="trail-feature-actions">
            <button className="trail-button trail-feature-button" onClick={onStartDueReview}>
              立即复习 {stats.dueCount} 题 <ArrowRight size={16} />
            </button>
            <button className="trail-feature-ghost" onClick={onStartFeatured}>
              或开启专项练习
            </button>
          </div>
        </div>
      );
    }

    if (weak) {
      return (
        <div className="trail-feature-content">
          <span className="trail-feature-tag"><Sparkles size={13} aria-hidden /> 薄弱点推荐</span>
          <h2>{weak.sub_type}</h2>
          <p>{weak.module} · 当前正确率 {weak.accuracy}%（已练 {weak.total_attempts} 题），建议集中突破。</p>
          <div className="trail-feature-actions">
            <button
              className="trail-button trail-feature-button"
              onClick={() => onStartWeak(weak.module, weak.sub_type)}
            >
              一键攻克薄弱项 <ArrowRight size={16} />
            </button>
            <button className="trail-feature-ghost" onClick={onStartFeatured}>
              自选模块
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="trail-feature-content">
        <span className="trail-feature-tag"><Route size={13} aria-hidden /> 今日训练路线</span>
        <h2>开启行测真题训练</h2>
        <p>
          {stats
            ? `本地已就绪 ${numberFormat.format(stats.library.totalPapers)} 套真题卷、共 ${numberFormat.format(stats.library.totalQuestions)} 道真题`
            : '正在读取本地题库概况…'}
        </p>
        <div className="trail-feature-actions">
          <button className="trail-button trail-feature-button" onClick={onStartFeatured}>
            进入专项练习 <ArrowRight size={16} />
          </button>
        </div>
      </div>
    );
  };

  return (
    <main className="trail-frame trail-main">
      <div className="trail-heading">
        <div>
          <h1>今日训练</h1>
          <p>
            {daily
              ? `今日已练 ${daily.todayAnswered} 题，${remaining ? `距离目标还差 ${remaining} 题。` : '已完成今日目标！'}`
              : status}
          </p>
        </div>
        <span className="trail-date"><CalendarDays size={15} aria-hidden />{dateFormat.format(today)}</span>
      </div>

      <div className="trail-home-grid">
        <section className="trail-feature">
          <img src={landscape} alt="" className="trail-landscape" />
          {renderHero()}
        </section>

        {stats ? (
          <RankCard profile={stats.profile} />
        ) : (
          <section className="trail-panel trail-rank">
            <div className="trail-panel-heading"><h2>考生段位</h2></div>
            <p className="mt-3 text-sm text-[var(--fg-muted)]">{status}</p>
          </section>
        )}

        <section className="trail-panel trail-practice">
          <div className="trail-panel-heading"><h2>练习入口</h2><span>刷题与模考</span></div>
          <div className="trail-tiles">{[0, 1, 2].map(renderTile)}</div>
        </section>

        {stats ? (
          <WeekCard stats={stats} today={today} />
        ) : (
          <section className="trail-panel trail-week">
            <div className="trail-panel-heading"><h2>练习节奏</h2></div>
            <p className="mt-3 text-sm text-[var(--fg-muted)]">{status}</p>
          </section>
        )}

        <section className="trail-panel trail-tools">
          <div className="trail-panel-heading"><h2>复盘与管理</h2><span>诊断与设置</span></div>
          <div className="trail-tiles">{[3, 4, 5].map(renderTile)}</div>
        </section>
      </div>
    </main>
  );
}
