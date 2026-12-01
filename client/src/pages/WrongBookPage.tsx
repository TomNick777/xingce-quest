import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpenCheck,
  Check,
  Download,
  Edit3,
  Play,
  Search,
  Trash2,
} from 'lucide-react';
import { ArenaConfig, GamepadPageActions, QuestionItem } from '../types';
import { apiDelete, apiGet, apiPost } from '../lib/api';
import { sanitizeHtml } from '../lib/sanitize';

interface Props {
  onBack: () => void;
  onStartArena: (config: ArenaConfig) => void;
  registerPageActions?: (actions: GamepadPageActions | null) => void;
}

const PRESET_TAGS = ['审题失误', '概念混淆', '计算粗心', '时间不够', '逻辑陷阱', '记忆模糊'];

export const WrongBookPage: React.FC<Props> = ({ onBack, onStartArena, registerPageActions }) => {
  const [filter, setFilter] = useState<'due' | 'wrong' | 'bookmarked'>('due');
  const [moduleFilter, setModuleFilter] = useState('全部');
  const [keyword, setKeyword] = useState('');
  const [availableModules, setAvailableModules] = useState<string[]>([]);
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [counts, setCounts] = useState({ due: 0, wrong: 0, bookmarked: 0 });
  const [focusedIdx, setFocusedIdx] = useState(0);

  // Note & Tag editor state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [tagsDraft, setTagsDraft] = useState<string[]>([]);

  const loadReqIdRef = useRef(0);

  const load = () => {
    const reqId = ++loadReqIdRef.current;
    const qs = new URLSearchParams({
      filter,
      module: moduleFilter,
      keyword: keyword.trim(),
    });
    apiGet<{
      questions: QuestionItem[];
      counts: { due: number; wrong: number; bookmarked: number };
      modules: string[];
    }>(`/api/wrongbook?${qs.toString()}`)
      .then((d) => {
        if (reqId !== loadReqIdRef.current) return;
        setQuestions(d.questions);
        setCounts(d.counts);
        setAvailableModules(d.modules || []);
        setFocusedIdx(0);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, [filter, moduleFilter]);

  const removeWrong = async (id: number) => {
    await apiDelete(`/api/wrongbook/${id}`);
    load();
  };

  const unbookmark = async (id: number) => {
    await apiPost('/api/wrongbook/bookmark', { questionId: id, bookmarked: false });
    load();
  };

  const startQueue = () => {
    if (!questions.length) return;
    onStartArena({
      mode: 'review',
      title: filter === 'due' ? 'SM-2 今日智能复习' : filter === 'wrong' ? '全部错题重练' : '收藏题目复习',
      questions,
    });
  };

  const startSingle = (q: QuestionItem) => {
    onStartArena({
      mode: 'review',
      title: `单题重练 · ${q.module}`,
      questions: [q],
    });
  };

  const openNoteEditor = (q: QuestionItem) => {
    if (editingId === q.id) {
      setEditingId(null);
      return;
    }
    let parsedTags: string[] = [];
    try {
      parsedTags = JSON.parse(q.error_tags || '[]');
    } catch {
      parsedTags = [];
    }
    setEditingId(q.id);
    setNoteDraft(q.note || '');
    setTagsDraft(Array.isArray(parsedTags) ? parsedTags : []);
  };

  const saveNote = async (qid: number) => {
    await apiPost('/api/wrongbook/note', { questionId: qid, note: noteDraft, errorTags: tagsDraft });
    setEditingId(null);
    load();
  };

  const toggleTag = (tag: string) => {
    setTagsDraft((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  const tabs: ('due' | 'wrong' | 'bookmarked')[] = ['due', 'wrong', 'bookmarked'];

  useEffect(() => {
    if (!registerPageActions) return;
    registerPageActions({
      onLB: () => setFilter((f) => tabs[(tabs.indexOf(f) - 1 + tabs.length) % tabs.length]),
      onRB: () => setFilter((f) => tabs[(tabs.indexOf(f) + 1) % tabs.length]),
      onUp: () => {
        if (questions.length) setFocusedIdx((i) => (i - 1 + questions.length) % questions.length);
      },
      onDown: () => {
        if (questions.length) setFocusedIdx((i) => (i + 1) % questions.length);
      },
      onA: () => {
        if (questions[focusedIdx]) startSingle(questions[focusedIdx]);
      },
      onX: startQueue,
      onB: onBack,
    });
    return () => registerPageActions(null);
  }, [filter, questions, focusedIdx]);

  return (
    <main className="trail-frame trail-main space-y-5">
      <div className="trail-heading" style={{ marginBottom: 0 }}>
        <div>
          <h1>错题与收藏</h1>
          <p>按 SM-2 记忆曲线安排复习，支持错因标签、笔记与导出</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/wrongbook/export?format=md&filter=${filter}`}
            download
            className="ui-btn ui-btn-secondary px-3 py-2 text-xs"
          >
            <Download size={14} /> 导出 Markdown
          </a>
          <a
            href={`/api/wrongbook/export?format=json&filter=${filter}`}
            download
            className="ui-btn ui-btn-secondary px-3 py-2 text-xs"
          >
            <Download size={14} /> 导出 JSON
          </a>
          {questions.length > 0 && (
            <button onClick={startQueue} className="ui-btn ui-btn-primary px-4 py-2">
              <Play size={15} className="fill-current" /> 刷当前队列 ({questions.length} 题 · X)
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="ui-tab-bar w-full">
        {[
          { key: 'due', label: `今日待复习 (${counts.due})` },
          { key: 'wrong', label: `全部错题 (${counts.wrong})` },
          { key: 'bookmarked', label: `我的收藏 (${counts.bookmarked})` },
        ].map((t) => (
          <button
            key={t.key}
            data-active={filter === t.key}
            onClick={() => setFilter(t.key as any)}
            className="ui-tab flex-1"
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Module & Keyword Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value)}
          className="ui-input px-3 py-2 text-xs font-semibold"
        >
          <option value="全部">全部模块</option>
          {availableModules.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            load();
          }}
          className="flex flex-1 items-center gap-2"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[var(--fg-muted)]" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索错题题干或个人笔记..."
              className="ui-input w-full py-2 pr-3 pl-8 text-xs"
            />
          </div>
          <button type="submit" className="ui-btn ui-btn-secondary px-3.5 py-2 text-xs">
            筛选
          </button>
        </form>
      </div>

      {questions.length === 0 ? (
        <div className="ui-panel py-16 text-center">
          <BookOpenCheck className="mx-auto h-11 w-11 text-[var(--fg-muted)]" />
          <p className="mt-3 text-sm text-[var(--fg-secondary)]">当前队列为空，去刷题模块挑战真题吧！</p>
        </div>
      ) : (
        <div className="space-y-3">
          {questions.map((q, idx) => {
            let tags: string[] = [];
            try {
              tags = JSON.parse(q.error_tags || '[]');
            } catch {
              tags = [];
            }
            const isFocus = idx === focusedIdx;
            const isEditing = editingId === q.id;

            return (
              <div
                key={q.id}
                onMouseEnter={() => setFocusedIdx(idx)}
                className={`ui-panel p-4 transition ${
                  isFocus ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]/35' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 font-bold text-[var(--accent)]">
                        {q.module}
                      </span>
                      {q.sub_type && (
                        <span className="rounded bg-[var(--bg-surface-subtle)] px-2 py-0.5 text-[var(--fg-secondary)]">
                          {q.sub_type}
                        </span>
                      )}
                      {q.wrong_count ? (
                        <span className="font-medium text-[var(--danger)]">
                          错 {q.wrong_count} 次 · 间隔 {q.interval_days || 0} 天
                        </span>
                      ) : null}
                      {q.is_bookmarked ? (
                        <Bookmark className="h-3.5 w-3.5 fill-[var(--accent-amber)] text-[var(--accent-amber)]" />
                      ) : null}
                      {tags.map((t) => (
                        <span
                          key={t}
                          className="rounded bg-[var(--danger-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--danger)]"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>

                    <div
                      onClick={() => startSingle(q)}
                      className="line-clamp-2 cursor-pointer text-sm text-[var(--fg-primary)] transition hover:text-[var(--accent)]"
                      dangerouslySetInnerHTML={{ __html: sanitizeHtml(q.stem_html.replace(/<img[^>]*>/g, '[图片]')) }}
                    />

                    {q.note && (
                      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--accent-amber-soft)] px-3 py-1.5 text-xs text-[var(--fg-primary)]">
                        笔记：{q.note}
                      </div>
                    )}
                    <div className="text-xs text-[var(--fg-muted)]">{q.paper_title}</div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      onClick={() => startSingle(q)}
                      className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs font-bold text-[var(--accent)] transition hover:opacity-85"
                      title="单题重练 (A)"
                    >
                      重练
                    </button>
                    <button
                      onClick={() => openNoteEditor(q)}
                      className={`rounded-lg p-2 transition ${
                        isEditing
                          ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                          : 'text-[var(--fg-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--accent-amber)]'
                      }`}
                      title="编辑笔记与错因标签"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    {filter === 'bookmarked' ? (
                      <button
                        onClick={() => unbookmark(q.id)}
                        className="rounded-lg p-2 text-[var(--accent-amber)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--danger)]"
                        title="取消收藏"
                      >
                        <Bookmark className="h-4 w-4 fill-current" />
                      </button>
                    ) : (
                      <button
                        onClick={() => removeWrong(q.id)}
                        className="rounded-lg p-2 text-[var(--fg-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--danger)]"
                        title="移出错题本"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                {isEditing && (
                  <div className="mt-3 space-y-3 border-t border-[var(--border-subtle)] pt-3">
                    <div className="flex flex-wrap gap-1.5">
                      {PRESET_TAGS.map((tag) => {
                        const active = tagsDraft.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => toggleTag(tag)}
                            className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                              active
                                ? 'border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
                            }`}
                          >
                            {tag}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        placeholder="写下复盘心得、易错陷阱或速解口诀..."
                        className="ui-input flex-1 px-3 py-2 text-xs"
                      />
                      <button onClick={() => saveNote(q.id)} className="ui-btn ui-btn-primary px-3.5 py-2 text-xs">
                        <Check className="h-3.5 w-3.5" /> 保存
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
};
