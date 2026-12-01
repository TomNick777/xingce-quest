import React, { useEffect, useRef, useState } from 'react';
import { Bot, RefreshCw, Send, Settings, Sparkles, Trash2, X } from 'lucide-react';
import { AchievementItem, QuestionItem } from '../types';
import { apiDelete, apiGet, streamSSE } from '../lib/api';
import { MarkdownView } from './MarkdownView';

interface ChatMsg {
  id?: number;
  role: 'user' | 'assistant';
  content: string;
}

interface Props {
  open: boolean;
  question: QuestionItem | null;
  selectedOption?: string;
  onClose: () => void;
  onGoSettings: () => void;
  onUnlockAchievements?: (items: AchievementItem[]) => void;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
}

const QUICK_CHIPS = [
  '为什么不选其他干扰项？',
  '这道题有没有 15 秒速解/秒杀技巧？',
  '帮我总结此类题型的通用陷阱',
  '请基于本题出一道同类变式练习题（附答案与简析）',
  '请提炼 1 句话考场秒杀口诀',
];

export const AIDrawer: React.FC<Props> = ({
  open,
  question,
  selectedOption,
  onClose,
  onGoSettings,
  onUnlockAchievements,
  scrollContainerRef,
}) => {
  const [analysisMd, setAnalysisMd] = useState('');
  const [chats, setChats] = useState<ChatMsg[]>([]);
  const [loadingAnalysis, setLoadingAnalysis] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const [error, setError] = useState('');
  const [input, setInput] = useState('');
  const localBodyRef = useRef<HTMLDivElement>(null);
  const bodyRef = scrollContainerRef || localBodyRef;
  const analyzeAbortRef = useRef<AbortController | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const activeQidRef = useRef<number | null>(null);

  useEffect(() => {
    analyzeAbortRef.current?.abort();
    chatAbortRef.current?.abort();
    setLoadingAnalysis(false);
    setLoadingChat(false);
    activeQidRef.current = question?.id ?? null;

    if (!open || !question) return;
    const qid = question.id;
    let cancelled = false;
    setError('');
    setAnalysisMd('');
    setChats([]);

    apiGet<{ cached: { analysis_md: string } | null; chats: ChatMsg[] }>(`/api/ai/question/${qid}`)
      .then((data) => {
        if (cancelled || activeQidRef.current !== qid) return;
        if (data.cached?.analysis_md) {
          setAnalysisMd(data.cached.analysis_md);
        } else {
          runAnalyze(false);
        }
        setChats(data.chats || []);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });

    return () => {
      cancelled = true;
      analyzeAbortRef.current?.abort();
      chatAbortRef.current?.abort();
    };
  }, [open, question?.id]);

  const runAnalyze = (force = false) => {
    if (!question) return;
    if (force && loadingAnalysis) return;
    analyzeAbortRef.current?.abort();
    const controller = new AbortController();
    analyzeAbortRef.current = controller;
    const qid = question.id;

    setLoadingAnalysis(true);
    setError('');
    if (force) setAnalysisMd('');

    let acc = '';
    streamSSE(
      '/api/ai/analyze',
      { questionId: qid, selectedOption: selectedOption || '', force },
      {
        signal: controller.signal,
        onCached: (data) => {
          if (activeQidRef.current !== qid) return;
          setAnalysisMd(data.analysisMd || '');
          setLoadingAnalysis(false);
          if (data.newlyUnlocked?.length) onUnlockAchievements?.(data.newlyUnlocked);
        },
        onDelta: (delta) => {
          if (activeQidRef.current !== qid) return;
          acc += delta;
          setAnalysisMd(acc);
        },
        onDone: (_fullText, payload) => {
          if (activeQidRef.current !== qid) return;
          setLoadingAnalysis(false);
          if (payload?.newlyUnlocked?.length) onUnlockAchievements?.(payload.newlyUnlocked);
        },
        onError: (err) => {
          if (activeQidRef.current !== qid) return;
          setError(err);
          setLoadingAnalysis(false);
        },
      }
    );
  };

  const sendChat = (text: string) => {
    const msg = text.trim();
    if (!msg || !question || loadingChat) return;
    chatAbortRef.current?.abort();
    const controller = new AbortController();
    chatAbortRef.current = controller;
    const qid = question.id;

    setInput('');
    setError('');
    setLoadingChat(true);

    setChats((prev) => [...prev, { role: 'user', content: msg }, { role: 'assistant', content: '' }]);
    let acc = '';

    streamSSE(
      '/api/ai/chat',
      { questionId: qid, message: msg },
      {
        signal: controller.signal,
        onDelta: (delta) => {
          if (activeQidRef.current !== qid) return;
          acc += delta;
          setChats((prev) => {
            const copy = [...prev];
            copy[copy.length - 1] = { role: 'assistant', content: acc };
            return copy;
          });
          if (bodyRef.current) {
            bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
          }
        },
        onDone: () => {
          if (activeQidRef.current !== qid) return;
          setLoadingChat(false);
        },
        onError: (err) => {
          if (activeQidRef.current !== qid) return;
          setError(err);
          setLoadingChat(false);
          setChats((prev) => {
            if (!prev.length) return prev;
            const last = prev[prev.length - 1];
            if (last.role === 'assistant' && !last.content) {
              return prev.slice(0, -1);
            }
            return prev;
          });
        },
      }
    );
  };

  const clearChats = async () => {
    if (!question) return;
    await apiDelete(`/api/ai/chat/${question.id}`);
    setChats([]);
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end backdrop-blur-xs"
      style={{ background: 'var(--bg-backdrop)' }}
      onClick={onClose}
    >
      <aside
        className="flex h-full w-full max-w-xl flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[var(--fg-primary)]">AI 名师深度解析</h3>
              <p className="text-xs text-[var(--fg-muted)]">支持公式排版、多模态识图、举一反三与多轮追问</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => runAnalyze(true)}
              disabled={loadingAnalysis}
              title="重新生成解析"
              className="rounded-lg p-2 text-[var(--fg-muted)] transition hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--accent)] disabled:opacity-40"
            >
              <RefreshCw className={`h-4 w-4 ${loadingAnalysis ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={onClose}
              aria-label="关闭 AI 解析"
              className="rounded-lg p-2 text-[var(--fg-muted)] transition hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--fg-primary)]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div ref={bodyRef} className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {error && (
            <div className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-4 text-sm text-[var(--danger)]">
              <p className="font-medium">{error}</p>
              {error.includes('API Key') && (
                <button
                  onClick={() => {
                    onClose();
                    onGoSettings();
                  }}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--danger)] border border-[var(--danger)]/30 hover:opacity-85"
                >
                  <Settings className="h-3.5 w-3.5" /> 前往设置页配置大模型
                </button>
              )}
            </div>
          )}

          {loadingAnalysis && !analysisMd && (
            <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 text-sm text-[var(--accent)]">
              <Sparkles className="h-4 w-4 animate-pulse" />
              <span>AI 名师正在拆解考点与排错逻辑...</span>
            </div>
          )}

          {analysisMd && (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
              <MarkdownView content={analysisMd} />
            </div>
          )}

          {/* Quick follow-up chips */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                快捷追问 / 举一反三
              </span>
              {chats.length > 0 && (
                <button
                  onClick={clearChats}
                  className="flex items-center gap-1 text-xs text-[var(--fg-muted)] hover:text-[var(--danger)]"
                >
                  <Trash2 className="h-3 w-3" /> 清空对话
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {QUICK_CHIPS.map((chip) => (
                <button
                  key={chip}
                  onClick={() => sendChat(chip)}
                  disabled={loadingChat}
                  className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-1.5 text-xs text-[var(--fg-secondary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>

          {/* Multi-turn chat history */}
          {chats.length > 0 && (
            <div className="space-y-3">
              {chats.map((c, idx) => (
                <div
                  key={idx}
                  className={`rounded-2xl p-3.5 text-sm ${
                    c.role === 'user'
                      ? 'ml-8 border border-[var(--accent-blue)]/30 bg-[var(--accent-blue-soft)] text-[var(--fg-primary)]'
                      : 'mr-4 border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--fg-primary)]'
                  }`}
                >
                  <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                    {c.role === 'user' ? '我的追问' : 'AI 名师'}
                  </div>
                  <MarkdownView content={c.content || '...'} />
                </div>
              ))}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendChat(input);
          }}
          className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4"
        >
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="针对这道题继续追问（如：为什么B项偷换概念了？）"
              className="ui-input flex-1 px-3.5 py-2.5 text-sm"
            />
            <button
              type="submit"
              disabled={loadingChat || !input.trim()}
              className="ui-btn ui-btn-primary h-10 w-10 shrink-0"
              aria-label="发送追问"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
};
