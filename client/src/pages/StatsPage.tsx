import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Calendar,
  FileSpreadsheet,
  Lock,
  Settings,
  Sparkles,
  Swords,
  Trash2,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import {
  AIDiagnosisRecord,
  ArenaConfig,
  GamepadPageActions,
  MockExamRecord,
  QuestionItem,
  UserProfile,
} from '../types';
import { apiDelete, apiGet, streamSSE } from '../lib/api';
import { MarkdownView } from '../components/MarkdownView';

interface Props {
  onBack: () => void;
  onGoSettings: () => void;
  onStartArena: (config: ArenaConfig) => void;
  registerPageActions?: (actions: GamepadPageActions | null) => void;
}

export const StatsPage: React.FC<Props> = ({ onBack, onGoSettings, onStartArena, registerPageActions }) => {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [moduleStats, setModuleStats] = useState<any[]>([]);
  const [weakSubTypes, setWeakSubTypes] = useState<any[]>([]);
  const [heatmap, setHeatmap] = useState<{ day: string; count: number; correct: number }[]>([]);
  const [trend, setTrend] = useState<{ day: string; count: number; accuracy: number; avg_seconds: number }[]>([]);
  const [mockHistory, setMockHistory] = useState<MockExamRecord[]>([]);
  const [diagnoses, setDiagnoses] = useState<AIDiagnosisRecord[]>([]);
  const [activeDiagIdx, setActiveDiagIdx] = useState(0);

  const [reportMd, setReportMd] = useState('');
  const [loadingAi, setLoadingAi] = useState(false);
  const [aiError, setAiError] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const loadStats = (resetReport = false) => {
    apiGet('/api/stats').then((d) => {
      setProfile(d.profile);
      setModuleStats(d.moduleStats || []);
      setWeakSubTypes(d.weakSubTypes || []);
      setHeatmap(d.heatmap || []);
      setTrend(d.trend || []);
      setMockHistory(d.mockHistory || []);
      const list = d.diagnoses || [];
      setDiagnoses(list);
      if (resetReport) {
        setActiveDiagIdx(0);
        setReportMd(list.length ? list[0].report_md : '');
      } else if (list.length && !reportMd) {
        setReportMd(list[0].report_md);
      }
    }).catch(() => {});
  };

  useEffect(() => {
    loadStats();
  }, []);

  const generateDiagnosis = () => {
    if (loadingAi) return;
    setLoadingAi(true);
    setAiError('');
    setReportMd('');
    let acc = '';
    streamSSE(
      '/api/ai/diagnose',
      {},
      {
        onDelta: (d) => {
          acc += d;
          setReportMd(acc);
        },
        onDone: () => {
          setLoadingAi(false);
          setActiveDiagIdx(0);
          loadStats();
        },
        onError: (e) => {
          setAiError(e);
          setLoadingAi(false);
        },
      }
    );
  };

  const deleteDiagnosis = async (id: number) => {
    await apiDelete(`/api/ai/diagnoses/${id}`);
    loadStats(true);
  };

  const attackSubType = async (module: string, subType: string) => {
    const qs = new URLSearchParams({ module, subType, limit: '20', shuffle: 'true' });
    const res = await apiGet<{ questions: QuestionItem[] }>(`/api/questions?${qs.toString()}`);
    if (!res.questions.length) return;
    onStartArena({
      mode: 'practice',
      title: `专项攻克 · ${subType}`,
      questions: res.questions,
    });
  };

  const reviewMockExam = async (examId: number) => {
    const res = await apiGet<{
      exam: MockExamRecord & { answers: Record<string, { selected: string; isCorrect: boolean }> };
      questions: QuestionItem[];
    }>(`/api/questions/mock-history/${examId}`);
    if (!res.questions.length) {
      alert('该次模考对应的题目已被删除或不存在。');
      return;
    }
    const reviewAnswers: Record<number, { selected: string; isCorrect: boolean }> = {};
    for (const [k, v] of Object.entries(res.exam.answers || {})) {
      reviewAnswers[Number(k)] = v;
    }
    onStartArena({
      mode: 'mock',
      title: `模考复盘 · ${res.exam.paper_title}`,
      paperId: res.exam.paper_id,
      questions: res.questions,
      reviewAnswers,
      reviewFinished: true,
    });
  };

  const heatmapCells = useMemo(() => {
    const dayKeyFmt = new Intl.DateTimeFormat('sv-SE');
    const map = new Map(heatmap.map((h) => [h.day, h]));
    const cells: { day: string; count: number; correct: number }[] = [];
    const now = new Date();
    for (let i = 89; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const iso = dayKeyFmt.format(d);
      const hit = map.get(iso);
      cells.push({ day: iso, count: hit?.count || 0, correct: hit?.correct || 0 });
    }
    return cells;
  }, [heatmap]);

  useEffect(() => {
    if (!registerPageActions) return;
    registerPageActions({
      onB: onBack,
      onY: generateDiagnosis,
      onScroll: (dy) => {
        window.scrollBy(0, dy);
      },
    });
    return () => registerPageActions(null);
  }, [loadingAi]);

  return (
    <main ref={scrollRef} className="trail-frame trail-main space-y-5">
      <div className="trail-heading" style={{ marginBottom: 0 }}>
        <div>
          <h1>战绩与 AI 学情诊断</h1>
          <p>追踪 90 天刷题热力、正确率趋势、薄弱子题型与成就奖杯</p>
        </div>

        <button
          onClick={generateDiagnosis}
          disabled={loadingAi}
          className="ui-btn px-5 py-2.5 text-sm font-bold text-white shadow-[var(--shadow-sm)]"
          style={{ background: 'var(--accent-violet)' }}
        >
          <Sparkles className={`h-4 w-4 ${loadingAi ? 'animate-spin' : ''}`} />
          {loadingAi ? '正在生成学情报告...' : 'AI 一键学情诊断 (Y)'}
        </button>
      </div>

      {/* AI Diagnosis Report + History */}
      {(reportMd || aiError || diagnoses.length > 0) && (
        <section
          className="ui-panel p-6"
          style={{ borderColor: 'color-mix(in srgb, var(--accent-violet) 40%, var(--border-subtle))' }}
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--accent-violet)]">
              <Bot className="h-5 w-5" /> AI 教研规划师诊断报告
            </div>
            {diagnoses.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {diagnoses.slice(0, 5).map((d, idx) => (
                  <button
                    key={d.id}
                    onClick={() => {
                      setActiveDiagIdx(idx);
                      setReportMd(d.report_md);
                    }}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      activeDiagIdx === idx
                        ? 'bg-[var(--accent-violet)] text-white'
                        : 'bg-[var(--bg-surface-subtle)] text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
                    }`}
                  >
                    {d.created_at.slice(5, 16)}
                  </button>
                ))}
                {diagnoses[activeDiagIdx] && (
                  <button
                    onClick={() => deleteDiagnosis(diagnoses[activeDiagIdx].id)}
                    className="rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--danger)]"
                    title="删除此诊断记录"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
          {aiError ? (
            <div className="text-sm text-[var(--danger)]">
              {aiError}
              {aiError.includes('API Key') && (
                <button
                  onClick={onGoSettings}
                  className="ml-3 inline-flex items-center gap-1 rounded-lg bg-[var(--danger-soft)] px-2.5 py-1 text-xs font-bold text-[var(--danger)]"
                >
                  <Settings className="h-3.5 w-3.5" /> 去配置
                </button>
              )}
            </div>
          ) : (
            <MarkdownView content={reportMd} />
          )}
        </section>
      )}

      {/* 90-Day Heatmap + 14-Day Trend */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="ui-panel p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
              <Calendar className="h-4 w-4 text-[var(--accent)]" /> 近 90 天刷题热力图
            </h3>
            <span className="text-xs text-[var(--fg-muted)]">共 {heatmap.reduce((s, h) => s + h.count, 0)} 题</span>
          </div>
          <div className="grid grid-cols-15 gap-1.5">
            {heatmapCells.map((c) => {
              let bg = 'var(--heat-0)';
              if (c.count >= 40) bg = 'var(--heat-4)';
              else if (c.count >= 20) bg = 'var(--heat-3)';
              else if (c.count >= 5) bg = 'var(--heat-2)';
              else if (c.count > 0) bg = 'var(--heat-1)';
              return (
                <div
                  key={c.day}
                  title={`${c.day}: ${c.count} 题（对 ${c.correct} 题）`}
                  style={{ backgroundColor: bg }}
                  className="aspect-square rounded-[3px] transition-transform hover:scale-110"
                />
              );
            })}
          </div>
        </div>

        <div className="ui-panel p-5">
          <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
            <TrendingUp className="h-4 w-4 text-[var(--accent-blue)]" /> 近 14 天正确率与均时趋势
          </h3>
          {trend.length === 0 ? (
            <p className="text-sm text-[var(--fg-muted)]">近 14 天暂无做题记录。</p>
          ) : (
            <div className="space-y-2.5">
              {trend.slice(-7).map((t) => (
                <div key={t.day} className="flex items-center gap-3 text-xs">
                  <span className="w-14 shrink-0 font-mono text-[var(--fg-muted)]">{t.day.slice(5)}</span>
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-surface-muted)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent-blue)] transition-all"
                      style={{ width: `${t.accuracy}%` }}
                    />
                  </div>
                  <span className="w-28 shrink-0 text-right font-mono text-[var(--fg-secondary)]">
                    {t.accuracy}% · {t.count}题 · {t.avg_seconds}s
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Module Accuracy & Weak SubTypes */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="ui-panel p-5">
          <h3 className="mb-4 text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">六大模块正确率</h3>
          {moduleStats.length === 0 ? (
            <p className="text-sm text-[var(--fg-muted)]">暂无做题记录，快去刷几道题吧。</p>
          ) : (
            <div className="space-y-3.5">
              {moduleStats.map((m) => {
                const pct = m.total_attempts ? Math.round((m.correct_attempts / m.total_attempts) * 100) : 0;
                return (
                  <div key={m.module} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-bold text-[var(--fg-primary)]">{m.module}</span>
                      <span className="text-[var(--fg-secondary)]">
                        {m.correct_attempts}/{m.total_attempts} ({pct}%) · 均时 {m.avg_seconds}s
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-muted)]">
                      <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="ui-panel p-5">
          <h3 className="mb-4 text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
            薄弱子题型排行（一键攻克）
          </h3>
          {weakSubTypes.length === 0 ? (
            <p className="text-sm text-[var(--fg-muted)]">暂无子题型统计数据。</p>
          ) : (
            <div className="space-y-2">
              {weakSubTypes.map((w, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-[var(--fg-primary)]">{w.sub_type}</span>
                    <span className="ml-2 text-[var(--fg-muted)]">{w.module}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5">
                    <span className={`font-bold ${w.accuracy < 60 ? 'text-[var(--danger)]' : 'text-[var(--accent-amber)]'}`}>
                      {w.accuracy}% ({w.correct_attempts}/{w.total_attempts})
                    </span>
                    <button
                      onClick={() => attackSubType(w.module, w.sub_type)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent)] transition hover:opacity-85"
                    >
                      <Swords className="h-3 w-3" /> 去攻克
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Mock Exam History */}
      {mockHistory.length > 0 && (
        <section className="ui-panel p-5">
          <h3 className="mb-4 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
            <FileSpreadsheet className="h-4 w-4 text-[var(--accent-blue)]" /> 历史模考成绩单
          </h3>
          <div className="space-y-2.5">
            {mockHistory.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-4 py-3 text-xs"
              >
                <div>
                  <div className="font-bold text-[var(--fg-primary)]">{m.paper_title}</div>
                  <div className="mt-0.5 text-[var(--fg-secondary)]">
                    {m.created_at.slice(0, 16)} · 答对 {m.correct_count}/{m.total_questions} · 用时{' '}
                    {Math.round(m.duration_seconds / 60)} 分钟
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-base font-black text-[var(--accent-blue)]">{m.score} 分</span>
                  <button
                    onClick={() => reviewMockExam(m.id)}
                    className="rounded-lg bg-[var(--accent-blue-soft)] px-3 py-1.5 font-bold text-[var(--accent-blue)] transition hover:opacity-85"
                  >
                    复盘错题
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Achievement Wall */}
      <section className="ui-panel p-5">
        <h3 className="mb-4 text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
          成就奖杯墙{' '}
          {profile && (
            <span>
              · 已解锁 {profile.achievements.filter((a) => a.unlocked_at).length} / {profile.achievements.length}
            </span>
          )}
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {profile?.achievements.map((a) => {
            const unlocked = Boolean(a.unlocked_at);
            return (
              <div
                key={a.code}
                className={`flex items-center gap-3 rounded-xl border p-3.5 transition ${
                  unlocked
                    ? 'border-[var(--accent)]/35 bg-[var(--accent-soft)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] opacity-65'
                }`}
              >
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    unlocked
                      ? 'bg-[var(--accent)] text-[var(--fg-on-accent)]'
                      : 'bg-[var(--bg-surface-muted)] text-[var(--fg-muted)]'
                  }`}
                >
                  {unlocked ? <Trophy className="h-5 w-5" /> : <Lock className="h-4 w-4" />}
                </div>
                <div>
                  <div className="text-sm font-bold text-[var(--fg-primary)]">{a.title}</div>
                  <div className="text-xs text-[var(--fg-secondary)]">{a.description}</div>
                  {!unlocked && a.target && (
                    <div className="mt-1 text-xs text-[var(--fg-muted)]">
                      当前进度 {a.current} / {a.target}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
};
