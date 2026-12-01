import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Database,
  Download,
  FileUp,
  Gamepad2,
  Moon,
  Palette,
  RefreshCw,
  Shield,
  Sparkles,
  Sun,
  Upload,
  Volume2,
} from 'lucide-react';
import { AchievementItem, AppSettings, GamepadPageActions, ThemeMode } from '../types';
import { apiGet, apiPost } from '../lib/api';

interface Props {
  settings: AppSettings;
  theme: ThemeMode;
  onToggleTheme: () => void;
  connectedGamepad: string | null;
  pressedButtons: number[];
  onSaveSettings: (partial: Partial<AppSettings> & { clear_api_key?: boolean }) => Promise<void>;
  onUnlockAchievements?: (items: AchievementItem[]) => void;
  onBack: () => void;
  registerPageActions?: (actions: GamepadPageActions | null) => void;
}

const AI_PRESETS = [
  { name: 'DeepSeek 官方', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { name: '本地 Ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b' },
];

const BUTTON_NAMES: Record<number, string> = {
  0: 'A',
  1: 'B',
  2: 'X',
  3: 'Y',
  4: 'LB',
  5: 'RB',
  6: 'LT',
  7: 'RT',
  8: 'View',
  9: 'Menu',
  12: 'D-Up',
  13: 'D-Down',
  14: 'D-Left',
  15: 'D-Right',
};

export const SettingsPage: React.FC<Props> = ({
  settings,
  theme,
  onToggleTheme,
  connectedGamepad,
  pressedButtons,
  onSaveSettings,
  onUnlockAchievements,
  onBack,
  registerPageActions,
}) => {
  const [form, setForm] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedTip, setSavedTip] = useState(false);
  const [testResult, setTestResult] = useState<string>('');
  const [testing, setTesting] = useState(false);

  const [libStats, setLibStats] = useState({ totalQuestions: 0, totalPapers: 0 });
  const [importState, setImportState] = useState<any>(null);

  const [customFormat, setCustomFormat] = useState<'markdown' | 'json'>('markdown');
  const [customTitle, setCustomTitle] = useState('');
  const [customModule, setCustomModule] = useState('常识判断');
  const [customContent, setCustomContent] = useState('');
  const [customTip, setCustomTip] = useState('');
  const [backupTip, setBackupTip] = useState('');

  const initializedRef = useRef(false);

  useEffect(() => {
    if (!initializedRef.current) {
      setForm(settings);
      initializedRef.current = true;
    } else {
      setForm((prev) => ({
        ...prev,
        ai_api_key_masked: settings.ai_api_key_masked,
        has_api_key: settings.has_api_key,
      }));
    }
  }, [settings]);

  const refreshImportStatus = () => {
    apiGet('/api/settings/import/status')
      .then((d) => {
        setImportState(d.importState);
        setLibStats(d.library);
      })
      .catch(() => {});
  };

  useEffect(() => {
    refreshImportStatus();
    const timer = setInterval(refreshImportStatus, 2500);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!registerPageActions) return;
    registerPageActions({
      onB: onBack,
      onScroll: (dy) => window.scrollBy(0, dy),
    });
    return () => registerPageActions(null);
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveSettings(form);
      setForm((f) => ({ ...f, ai_api_key: '' }));
      setSavedTip(true);
      setTimeout(() => setSavedTip(false), 1800);
    } catch (err: any) {
      alert(err?.message || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const clearStoredApiKey = async () => {
    await onSaveSettings({ clear_api_key: true, ai_api_key: '' });
    setForm((f) => ({ ...f, ai_api_key: '' }));
  };

  const testAi = async () => {
    setTesting(true);
    setTestResult('');
    try {
      const res = await apiPost<{ ok: boolean; reply: string }>('/api/ai/test', {
        baseUrl: form.ai_base_url,
        apiKey: form.ai_api_key,
        model: form.ai_model,
        useStoredKey: !form.ai_api_key && Boolean(settings.has_api_key),
      });
      setTestResult(`连接成功！模型回复：${res.reply}`);
    } catch (err: any) {
      setTestResult(`连接失败：${err.message}`);
    } finally {
      setTesting(false);
    }
  };

  const triggerFullImport = async () => {
    try {
      await apiPost('/api/settings/import/full');
      refreshImportStatus();
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleCustomImport = async () => {
    setCustomTip('');
    try {
      const res = await apiPost<{ importedCount: number; paperTitle: string; newlyUnlocked: AchievementItem[] }>(
        '/api/settings/import/custom',
        {
          format: customFormat,
          content: customContent,
          paperTitle: customTitle,
          module: customModule,
        }
      );
      setCustomTip(`导入成功！已入库「${res.paperTitle}」共 ${res.importedCount} 题。`);
      setCustomContent('');
      refreshImportStatus();
      if (res.newlyUnlocked?.length && onUnlockAchievements) {
        onUnlockAchievements(res.newlyUnlocked);
      }
    } catch (err: any) {
      setCustomTip(`导入失败：${err.message}`);
    }
  };

  const handleBackupFileRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupTip('');
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await apiPost<{ restored: { attempts: number; wrongBook: number; mockExams: number } }>(
        '/api/backup/import-json',
        json
      );
      setBackupTip(
        `恢复成功！已合并 ${res.restored.attempts} 条做题记录、${res.restored.wrongBook} 条错题本、${res.restored.mockExams} 次模考。`
      );
    } catch (err: any) {
      setBackupTip(`恢复失败：${err.message}`);
    } finally {
      e.target.value = '';
    }
  };

  return (
    <main className="trail-frame trail-main space-y-5">
      <div className="trail-heading" style={{ marginBottom: 0 }}>
        <div>
          <h1>系统设置</h1>
          <p>管理外观主题、手柄映射、大模型 API、本地题库与数据备份</p>
        </div>

        <button onClick={handleSave} disabled={saving} className="ui-btn ui-btn-primary px-5 py-2.5 text-sm">
          <Check className="h-4 w-4" />
          {savedTip ? '已保存！' : '保存设置'}
        </button>
      </div>

      {/* Theme Appearance */}
      <section className="ui-panel space-y-3 p-6">
        <div className="flex items-center gap-2 text-base font-bold text-[var(--fg-primary)]">
          <Palette className="h-5 w-5 text-[var(--accent)]" /> 外观主题
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => theme !== 'light' && onToggleTheme()}
            className={`flex items-center gap-3 rounded-xl border p-4 text-left transition ${
              theme === 'light'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] hover:border-[var(--border-strong)]'
            }`}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#fcfcf8] text-[#22604d] border border-[#dde3d7]">
              <Sun className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-[var(--fg-primary)]">浅色护眼（纸感森林）</div>
              <div className="text-xs text-[var(--fg-secondary)]">温润米白底色 + 森林绿强调，适合白天长时间刷题</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => theme !== 'dark' && onToggleTheme()}
            className={`flex items-center gap-3 rounded-xl border p-4 text-left transition ${
              theme === 'dark'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] hover:border-[var(--border-strong)]'
            }`}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#181b21] text-[#3ecf8e] border border-[#272c36]">
              <Moon className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-[var(--fg-primary)]">深色专注（石墨终端）</div>
              <div className="text-xs text-[var(--fg-secondary)]">低饱和石墨灰 + 柔和翡翠绿，适合夜间沉浸练习</div>
            </div>
          </button>
        </div>
      </section>

      {/* Gamepad & Console Experience */}
      <section className="ui-panel space-y-4 p-6">
        <div className="flex items-center gap-2 text-base font-bold text-[var(--fg-primary)]">
          <Gamepad2 className="h-5 w-5 text-[var(--accent)]" /> Xbox 手柄与刷题节奏设置
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--fg-secondary)]">作答按键模式</label>
            <select
              value={form.gamepad_mode}
              onChange={(e) => setForm({ ...form, gamepad_mode: e.target.value as any })}
              className="ui-input w-full px-3 py-2 text-sm"
            >
              <option value="focus">方向键 / 左摇杆移动焦点 + A 确认（防误触）</option>
              <option value="direct">四键直选（X=A, Y=B, A=C, B=D 极速刷题）</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--fg-secondary)]">字号视图（适合离屏躺刷）</label>
            <select
              value={form.font_scale}
              onChange={(e) => setForm({ ...form, font_scale: e.target.value as any })}
              className="ui-input w-full px-3 py-2 text-sm"
            >
              <option value="normal">标准桌面字号</option>
              <option value="couch">大屏躺刷字号（沙发/手柄推荐）</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--fg-secondary)]">每日刷题目标（题）</label>
            <input
              type="number"
              min={5}
              max={300}
              value={form.daily_goal || '30'}
              onChange={(e) => setForm({ ...form, daily_goal: e.target.value })}
              className="ui-input w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--fg-secondary)]">单题超时提醒阈值（秒）</label>
            <input
              type="number"
              min={10}
              max={300}
              value={form.question_time_warn_sec || '50'}
              onChange={(e) => setForm({ ...form, question_time_warn_sec: e.target.value })}
              className="ui-input w-full px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-1">
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-4 py-2.5 text-sm text-[var(--fg-primary)]">
            <input
              type="checkbox"
              checked={form.gamepad_rumble === 'true'}
              onChange={(e) => setForm({ ...form, gamepad_rumble: e.target.checked ? 'true' : 'false' })}
              className="accent-[var(--accent)]"
            />
            Xbox 双马达震动反馈（答对轻震 / 连击增强 / 答错双震）
          </label>

          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-4 py-2.5 text-sm text-[var(--fg-primary)]">
            <input
              type="checkbox"
              checked={form.sound_enabled === 'true'}
              onChange={(e) => setForm({ ...form, sound_enabled: e.target.checked ? 'true' : 'false' })}
              className="accent-[var(--accent)]"
            />
            <Volume2 className="h-4 w-4 text-[var(--accent-blue)]" /> 主机合成音效
          </label>
        </div>

        {/* Live Gamepad Tester */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-bold text-[var(--fg-primary)]">手柄实时按键测试仪</span>
            <span className={connectedGamepad ? 'font-semibold text-[var(--accent)]' : 'text-[var(--fg-muted)]'}>
              {connectedGamepad || '未检测到手柄（插上或蓝牙配对后按任意键激活）'}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {Object.entries(BUTTON_NAMES).map(([idx, name]) => {
              const active = pressedButtons.includes(Number(idx));
              return (
                <span
                  key={idx}
                  className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-bold transition ${
                    active
                      ? 'scale-105 border-[var(--accent)] bg-[var(--accent)] text-[var(--fg-on-accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-muted)]'
                  }`}
                >
                  {name}
                </span>
              );
            })}
          </div>
        </div>
      </section>

      {/* AI Configuration */}
      <section className="ui-panel space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-base font-bold text-[var(--fg-primary)]">
            <Sparkles className="h-5 w-5 text-[var(--accent-violet)]" /> AI 大模型配置（OpenAI 兼容协议）
          </div>
          <div className="flex gap-2">
            {AI_PRESETS.map((p) => (
              <button
                key={p.name}
                onClick={() => setForm({ ...form, ai_base_url: p.baseUrl, ai_model: p.model })}
                className="ui-btn ui-btn-secondary px-2.5 py-1 text-xs"
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--fg-secondary)]">API Base URL</label>
            <input
              type="text"
              value={form.ai_base_url}
              onChange={(e) => setForm({ ...form, ai_base_url: e.target.value })}
              className="ui-input w-full px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--fg-secondary)]">模型名称 (Model)</label>
            <input
              type="text"
              value={form.ai_model}
              onChange={(e) => setForm({ ...form, ai_model: e.target.value })}
              className="ui-input w-full px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-xs font-semibold text-[var(--fg-secondary)]">
              API Key（本地 Ollama 可留空 · 已脱敏保护）
            </label>
            {settings.has_api_key && (
              <button onClick={clearStoredApiKey} className="text-xs text-[var(--danger)] hover:underline">
                清除已保存的 Key
              </button>
            )}
          </div>
          <input
            type="password"
            value={form.ai_api_key}
            onChange={(e) => setForm({ ...form, ai_api_key: e.target.value })}
            placeholder={
              settings.has_api_key
                ? `已配置 ${settings.ai_api_key_masked}（留空保持不变，输入新 Key 可覆盖）`
                : 'sk-...'
            }
            className="ui-input w-full px-3 py-2 text-sm"
          />
        </div>

        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-4 py-2.5 text-sm text-[var(--fg-primary)]">
          <input
            type="checkbox"
            checked={form.ai_vision_enabled === 'true'}
            onChange={(e) => setForm({ ...form, ai_vision_enabled: e.target.checked ? 'true' : 'false' })}
            className="accent-[var(--accent-violet)]"
          />
          启用多模态识图解析（将图形推理/资料分析图表一并发送给支持视觉的模型，如 GPT-4o / Gemini / Qwen-VL）
        </label>

        <div className="flex items-center gap-3">
          <button
            onClick={testAi}
            disabled={testing}
            className="rounded-lg border px-4 py-2 text-xs font-bold transition"
            style={{
              borderColor: 'color-mix(in srgb, var(--accent-violet) 40%, transparent)',
              background: 'var(--accent-violet-soft)',
              color: 'var(--accent-violet)',
            }}
          >
            {testing ? '测试中...' : '测试模型连通性'}
          </button>
          {testResult && <span className="text-xs text-[var(--fg-secondary)]">{testResult}</span>}
        </div>
      </section>

      {/* Question Bank Sync */}
      <section className="ui-panel space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-base font-bold text-[var(--fg-primary)]">
              <Database className="h-5 w-5 text-[var(--accent-blue)]" /> 本地真题库管理
            </div>
            <p className="mt-1 text-xs text-[var(--fg-secondary)]">
              当前已内置 <span className="font-bold text-[var(--fg-primary)]">{libStats.totalPapers}</span> 套试卷，共{' '}
              <span className="font-bold text-[var(--accent)]">{libStats.totalQuestions}</span> 道真题（来源：GitHub ERRRC/xingcezhenti）
            </p>
          </div>
          <button
            onClick={triggerFullImport}
            disabled={importState?.running}
            className="ui-btn ui-btn-primary px-4 py-2 text-xs"
          >
            <RefreshCw className={`h-4 w-4 ${importState?.running ? 'animate-spin' : ''}`} />
            {importState?.running ? '同步中...' : '一键同步 GitHub 全量题库'}
          </button>
        </div>

        {importState && importState.message && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-4 py-3 text-xs text-[var(--fg-secondary)]">
            状态：{importState.message}
            {importState.running && importState.total > 0 && (
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-muted)]">
                <div
                  className="h-full bg-[var(--accent)] transition-all"
                  style={{ width: `${Math.min(100, Math.round((importState.progress / importState.total) * 100))}%` }}
                />
              </div>
            )}
          </div>
        )}
      </section>

      {/* Custom Question Import */}
      <section className="ui-panel space-y-4 p-6">
        <div className="flex items-center gap-2 text-base font-bold text-[var(--fg-primary)]">
          <FileUp className="h-5 w-5 text-[var(--accent-amber)]" /> 自定义试卷 / 题目导入
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            type="text"
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder="试卷名称（如：2026 省考模考自建卷）"
            className="ui-input px-3 py-2 text-xs"
          />
          <select
            value={customModule}
            onChange={(e) => setCustomModule(e.target.value)}
            className="ui-input px-3 py-2 text-xs"
          >
            {['政治理论', '常识判断', '言语理解与表达', '数量关系', '判断推理', '资料分析'].map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
          <select
            value={customFormat}
            onChange={(e) => setCustomFormat(e.target.value as any)}
            className="ui-input px-3 py-2 text-xs"
          >
            <option value="markdown">文本 / Markdown 格式</option>
            <option value="json">JSON 数组格式</option>
          </select>
        </div>
        <textarea
          rows={5}
          value={customContent}
          onChange={(e) => setCustomContent(e.target.value)}
          placeholder={
            customFormat === 'markdown'
              ? '示例：\n1. 下列关于中国式现代化的表述，正确的是：\nA. 选项一\nB. 选项二\nC. 选项三\nD. 选项四\n答案：A\n解析：这里写解析...'
              : '示例：[{"stem":"题干内容","optionA":"A选项","optionB":"B选项","optionC":"C选项","optionD":"D选项","answer":"A","explanation":"解析"}]'
          }
          className="ui-input w-full p-3 font-mono text-xs"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-[var(--fg-secondary)]">{customTip}</span>
          <button
            onClick={handleCustomImport}
            disabled={!customContent.trim()}
            className="ui-btn ui-btn-primary px-4 py-2 text-xs"
          >
            <Upload className="h-3.5 w-3.5" /> 立即导入题库
          </button>
        </div>
      </section>

      {/* Data Backup & Restore */}
      <section className="ui-panel space-y-4 p-6">
        <div className="flex items-center gap-2 text-base font-bold text-[var(--fg-primary)]">
          <Shield className="h-5 w-5 text-[var(--accent)]" /> 学习数据备份与恢复
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <a href="/api/backup/db" download className="ui-btn ui-btn-secondary px-4 py-2 text-xs">
            <Download className="h-3.5 w-3.5" /> 备份完整 SQLite 数据库 (.db)
          </a>
          <a href="/api/backup/export-json" download className="ui-btn ui-btn-secondary px-4 py-2 text-xs">
            <Download className="h-3.5 w-3.5" /> 导出学习记录 (.json)
          </a>
          <label className="ui-btn cursor-pointer border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-4 py-2 text-xs font-bold text-[var(--accent)] hover:opacity-85">
            <Upload className="h-3.5 w-3.5" /> 从 JSON 恢复学习记录
            <input type="file" accept=".json,application/json" onChange={handleBackupFileRestore} className="hidden" />
          </label>
        </div>
        {backupTip && (
          <div className={`text-xs ${backupTip.startsWith('恢复失败') ? 'text-[var(--danger)]' : 'text-[var(--accent)]'}`}>
            {backupTip}
          </div>
        )}
      </section>
    </main>
  );
};
