import React, { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, Layers, Play, Search, Shuffle, Sparkles } from 'lucide-react';
import { ArenaConfig, GamepadPageActions, PaperMeta, QuestionItem, SubTypeMeta } from '../types';
import { apiGet } from '../lib/api';

interface Props {
  initialTab?: 'module' | 'mock';
  initialModule?: string;
  initialSubType?: string;
  onBack: () => void;
  onStartArena: (config: ArenaConfig) => void;
  registerPageActions?: (actions: GamepadPageActions | null) => void;
}

const MODULES = ['全部', '政治理论', '常识判断', '言语理解与表达', '数量关系', '判断推理', '资料分析'];
const COUNTS = [10, 20, 30, 50];

export const PracticeSetupPage: React.FC<Props> = ({
  initialTab = 'module',
  initialModule = '全部',
  initialSubType = '全部',
  onBack,
  onStartArena,
  registerPageActions,
}) => {
  const [tab, setTab] = useState<'module' | 'mock'>(initialTab);
  const [papers, setPapers] = useState<PaperMeta[]>([]);
  const [moduleCounts, setModuleCounts] = useState<Record<string, number>>({});
  const [subTypes, setSubTypes] = useState<SubTypeMeta[]>([]);
  const [regions, setRegions] = useState<string[]>([]);
  const [years, setYears] = useState<number[]>([]);

  const [selectedModule, setSelectedModule] = useState(initialModule);
  const [selectedSubType, setSelectedSubType] = useState(initialSubType);
  const [selectedRegion, setSelectedRegion] = useState('全部');
  const [selectedYear, setSelectedYear] = useState('全部');
  const [limit, setLimit] = useState(20);
  const [shuffle, setShuffle] = useState(false);
  const [unansweredOnly, setUnansweredOnly] = useState(false);
  const [keyword, setKeyword] = useState('');

  // Mock filter state
  const [mockRegion, setMockRegion] = useState('全部');
  const [mockYear, setMockYear] = useState('全部');
  const [mockSearch, setMockSearch] = useState('');
  const [focusedMockIdx, setFocusedMockIdx] = useState(0);

  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setSelectedModule(initialModule);
  }, [initialModule]);

  useEffect(() => {
    setSelectedSubType(initialSubType);
  }, [initialSubType]);

  useEffect(() => {
    apiGet<{
      papers: PaperMeta[];
      modules: { module: string; count: number }[];
      subTypes: SubTypeMeta[];
      regions: string[];
      years: number[];
    }>('/api/questions/meta')
      .then((d) => {
        setPapers(d.papers);
        const map: Record<string, number> = {};
        for (const m of d.modules) map[m.module] = m.count;
        setModuleCounts(map);
        setSubTypes(d.subTypes || []);
        setRegions(d.regions);
        setYears(d.years);
      })
      .catch(() => {});
  }, []);

  const availableSubTypes = useMemo(() => {
    if (selectedModule === '全部') return subTypes;
    return subTypes.filter((s) => s.module === selectedModule);
  }, [subTypes, selectedModule]);

  const filteredPapers = useMemo(() => {
    return papers.filter((p) => {
      if (mockRegion !== '全部' && p.region !== mockRegion) return false;
      if (mockYear !== '全部' && String(p.year) !== mockYear) return false;
      if (mockSearch.trim() && !p.title.toLowerCase().includes(mockSearch.trim().toLowerCase())) return false;
      return true;
    });
  }, [papers, mockRegion, mockYear, mockSearch]);

  const startPractice = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        module: selectedModule,
        subType: selectedSubType,
        region: selectedRegion,
        year: selectedYear,
        limit: String(limit),
        shuffle: String(shuffle),
        unansweredOnly: String(unansweredOnly),
        keyword: keyword.trim(),
      });
      const res = await apiGet<{ questions: QuestionItem[] }>(`/api/questions?${qs.toString()}`);
      if (!res.questions.length) {
        alert('当前筛选条件下没有题目，请调整条件或同步全量题库。');
        return;
      }
      const subLabel = selectedSubType !== '全部' ? ` · ${selectedSubType}` : '';
      onStartArena({
        mode: 'practice',
        title: `${selectedModule}${subLabel} · 专项刷题`,
        questions: res.questions,
      });
    } catch (err: any) {
      alert(err?.message || '加载题目失败');
    } finally {
      setLoading(false);
    }
  };

  const startMockPaper = async (paper: PaperMeta) => {
    setLoading(true);
    try {
      const res = await apiGet<{ questions: QuestionItem[] }>(`/api/questions?paperId=${paper.id}&limit=200`);
      if (!res.questions.length) return;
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
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!registerPageActions) return;
    registerPageActions({
      onLB: () => setTab('module'),
      onRB: () => setTab('mock'),
      onLeft: () => {
        if (tab === 'module') {
          const i = MODULES.indexOf(selectedModule);
          const nextMod = MODULES[(i - 1 + MODULES.length) % MODULES.length];
          setSelectedModule(nextMod);
          setSelectedSubType('全部');
        }
      },
      onRight: () => {
        if (tab === 'module') {
          const i = MODULES.indexOf(selectedModule);
          const nextMod = MODULES[(i + 1) % MODULES.length];
          setSelectedModule(nextMod);
          setSelectedSubType('全部');
        }
      },
      onUp: () => {
        if (tab === 'mock' && filteredPapers.length) {
          setFocusedMockIdx((i) => (i - 1 + filteredPapers.length) % filteredPapers.length);
        } else if (tab === 'module') {
          const ci = COUNTS.indexOf(limit);
          setLimit(COUNTS[(ci - 1 + COUNTS.length) % COUNTS.length]);
        }
      },
      onDown: () => {
        if (tab === 'mock' && filteredPapers.length) {
          setFocusedMockIdx((i) => (i + 1) % filteredPapers.length);
        } else if (tab === 'module') {
          const ci = COUNTS.indexOf(limit);
          setLimit(COUNTS[(ci + 1) % COUNTS.length]);
        }
      },
      onX: () => {
        if (tab === 'module') setShuffle((s) => !s);
      },
      onY: () => {
        if (tab === 'module') setUnansweredOnly((u) => !u);
      },
      onA: () => {
        if (tab === 'module') startPractice();
        else if (filteredPapers[focusedMockIdx]) startMockPaper(filteredPapers[focusedMockIdx]);
      },
      onB: onBack,
    });
    return () => registerPageActions(null);
  }, [tab, selectedModule, selectedSubType, selectedRegion, selectedYear, keyword, limit, shuffle, unansweredOnly, filteredPapers, focusedMockIdx]);

  return (
    <main className="trail-frame trail-main space-y-5">
      <div className="trail-heading" style={{ marginBottom: 0 }}>
        <div>
          <h1>{tab === 'module' ? '模块专项练习' : '历年套卷模考'}</h1>
          <p>{tab === 'module' ? '按六大模块、子题型、地区与年份精准组卷' : '全真考场计时，交卷后生成分模块诊断'}</p>
        </div>

        <div className="ui-tab-bar">
          <button
            type="button"
            data-active={tab === 'module'}
            onClick={() => setTab('module')}
            className="ui-tab"
          >
            <Layers size={15} /> 模块专项
          </button>
          <button
            type="button"
            data-active={tab === 'mock'}
            onClick={() => setTab('mock')}
            className="ui-tab"
          >
            <FileSpreadsheet size={15} /> 历年模考
          </button>
        </div>
      </div>

      {tab === 'module' ? (
        <section className="ui-panel space-y-6 p-6">
          <div>
            <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
              选择行测模块
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {MODULES.map((m) => {
                const active = selectedModule === m;
                const count = m === '全部' ? Object.values(moduleCounts).reduce((a, b) => a + b, 0) : moduleCounts[m] || 0;
                return (
                  <button
                    key={m}
                    onClick={() => {
                      setSelectedModule(m);
                      setSelectedSubType('全部');
                    }}
                    className={`rounded-xl border p-3.5 text-left transition ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--fg-primary)] ring-1 ring-[var(--accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--fg-primary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="text-sm font-bold">{m}</div>
                    <div className="mt-1 text-xs text-[var(--fg-muted)]">{count} 道真题</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--fg-secondary)]">子题型细分</label>
              <select
                value={selectedSubType}
                onChange={(e) => setSelectedSubType(e.target.value)}
                className="ui-input w-full px-3 py-2 text-sm"
              >
                <option value="全部">全部子题型</option>
                {availableSubTypes.map((st) => (
                  <option key={`${st.module}-${st.sub_type}`} value={st.sub_type}>
                    {st.sub_type} ({st.count})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--fg-secondary)]">地区筛选</label>
              <select
                value={selectedRegion}
                onChange={(e) => setSelectedRegion(e.target.value)}
                className="ui-input w-full px-3 py-2 text-sm"
              >
                <option value="全部">全部地区</option>
                {regions.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--fg-secondary)]">年份筛选</label>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="ui-input w-full px-3 py-2 text-sm"
              >
                <option value="全部">全部年份</option>
                {years.map((y) => (
                  <option key={y} value={String(y)}>{y} 年</option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--fg-secondary)]">本次题量</label>
              <div className="flex gap-2">
                {COUNTS.map((c) => (
                  <button
                    key={c}
                    onClick={() => setLimit(c)}
                    className={`flex-1 rounded-lg border py-2 text-sm font-bold transition ${
                      limit === c
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--fg-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-[var(--fg-muted)]" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="按题干或选项关键词检索（可选，如：经济增长、边际效应）..."
              className="ui-input w-full py-2 pr-4 pl-10 text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-5">
            <div className="flex flex-wrap gap-2.5">
              <button
                onClick={() => setShuffle(!shuffle)}
                className={`ui-btn px-3.5 py-2 border ${
                  shuffle
                    ? 'border-[var(--accent-amber)]/40 bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--fg-secondary)]'
                }`}
              >
                <Shuffle size={15} /> {shuffle ? '已开启随机乱序 (X)' : '按真题顺序 (X)'}
              </button>

              <button
                onClick={() => setUnansweredOnly(!unansweredOnly)}
                className={`ui-btn px-3.5 py-2 border ${
                  unansweredOnly
                    ? 'border-[var(--accent-blue)]/40 bg-[var(--accent-blue-soft)] text-[var(--accent-blue)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--fg-secondary)]'
                }`}
              >
                <Sparkles size={15} /> {unansweredOnly ? '仅刷未做新题 (Y)' : '包含已做题 (Y)'}
              </button>
            </div>

            <button
              onClick={startPractice}
              disabled={loading}
              className="ui-btn ui-btn-primary px-6 py-2.5 text-sm shadow-[var(--shadow-sm)]"
            >
              <Play size={16} className="fill-current" />
              {loading ? '正在出题...' : '立即开始刷题 (A)'}
            </button>
          </div>
        </section>
      ) : (
        <div className="space-y-4">
          <div className="ui-panel grid grid-cols-1 gap-3 p-4 sm:grid-cols-3">
            <input
              type="text"
              value={mockSearch}
              onChange={(e) => {
                setMockSearch(e.target.value);
                setFocusedMockIdx(0);
              }}
              placeholder="搜索试卷名称..."
              className="ui-input px-3 py-2 text-sm"
            />
            <select
              value={mockRegion}
              onChange={(e) => {
                setMockRegion(e.target.value);
                setFocusedMockIdx(0);
              }}
              className="ui-input px-3 py-2 text-sm"
            >
              <option value="全部">全部地区</option>
              {regions.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <select
              value={mockYear}
              onChange={(e) => {
                setMockYear(e.target.value);
                setFocusedMockIdx(0);
              }}
              className="ui-input px-3 py-2 text-sm"
            >
              <option value="全部">全部年份</option>
              {years.map((y) => (
                <option key={y} value={String(y)}>{y} 年</option>
              ))}
            </select>
          </div>

          <div className="space-y-2.5">
            {filteredPapers.map((p, idx) => (
              <div
                key={p.id}
                onMouseEnter={() => setFocusedMockIdx(idx)}
                className={`ui-panel flex flex-col justify-between gap-4 p-4 transition sm:flex-row sm:items-center ${
                  focusedMockIdx === idx ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]/40' : ''
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-[var(--accent-blue-soft)] px-2 py-0.5 text-xs font-bold text-[var(--accent-blue)]">
                      {p.region}
                    </span>
                    <span className="rounded-md bg-[var(--bg-surface-subtle)] px-2 py-0.5 text-xs font-semibold text-[var(--fg-secondary)]">
                      {p.year}年
                    </span>
                    <span className="text-xs text-[var(--fg-muted)]">{p.question_count} 题</span>
                  </div>
                  <h3 className="mt-1.5 text-base font-bold text-[var(--fg-primary)]">{p.title}</h3>
                </div>
                <button
                  onClick={() => startMockPaper(p)}
                  disabled={loading}
                  className="ui-btn ui-btn-primary shrink-0 px-4 py-2"
                >
                  <Play size={15} className="fill-current" /> 开始模考
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </main>
  );
};
