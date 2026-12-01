import React, { useEffect, useRef, useState } from 'react';
import { Eraser, PenTool, RotateCcw, Trash2, X } from 'lucide-react';
import { ThemeMode } from '../types';

interface Props {
  open: boolean;
  theme: ThemeMode;
  onClose: () => void;
}

const LIGHT_COLORS = [
  { name: '墨黑', value: '#1c2d27' },
  { name: '森林绿', value: '#22604d' },
  { name: '海蓝', value: '#25638a' },
  { name: '朱红', value: '#a83c36' },
];

const DARK_COLORS = [
  { name: '白', value: '#eceff4' },
  { name: '翡翠绿', value: '#3ecf8e' },
  { name: '明黄', value: '#e6a84b' },
  { name: '珊瑚红', value: '#f06a6a' },
];

export const ScratchpadModal: React.FC<Props> = ({ open, theme, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const historyRef = useRef<ImageData[]>([]);
  const palette = theme === 'light' ? LIGHT_COLORS : DARK_COLORS;
  const canvasBg = theme === 'light' ? '#fcfcf8' : '#14171d';

  const [color, setColor] = useState(palette[0].value);
  const [lineWidth, setLineWidth] = useState(3);
  const [eraser, setEraser] = useState(false);

  useEffect(() => {
    setColor(palette[0].value);
  }, [theme]);

  useEffect(() => {
    if (!open) {
      drawingRef.current = false;
      historyRef.current = [];
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(600, Math.floor(rect.width));
    canvas.height = Math.max(360, Math.floor(rect.height));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = canvasBg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      historyRef.current = [ctx.getImageData(0, 0, canvas.width, canvas.height)];
    }
  }, [open, canvasBg]);

  if (!open) return null;

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pos = getPos(e);
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    ctx.strokeStyle = eraser ? canvasBg : color;
    ctx.lineWidth = eraser ? lineWidth * 5 : lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pos = getPos(e);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  };

  const onPointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      historyRef.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
      if (historyRef.current.length > 25) historyRef.current.shift();
    }
  };

  const undo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || historyRef.current.length <= 1) return;
    historyRef.current.pop();
    const prev = historyRef.current[historyRef.current.length - 1];
    if (prev) ctx.putImageData(prev, 0, 0);
  };

  const clear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.fillStyle = canvasBg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    historyRef.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
      style={{ background: 'var(--bg-backdrop)' }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="行测演草板"
        className="animate-fade-slide-up flex h-[80vh] w-full max-w-4xl flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-lg)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[var(--fg-primary)]">
            <PenTool className="h-4 w-4 text-[var(--accent)]" />
            行测演草板（数资计算 / 图形推演 · Esc/B 关闭）
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {palette.map((c) => (
              <button
                key={c.value}
                onClick={() => {
                  setEraser(false);
                  setColor(c.value);
                }}
                className={`h-6 w-6 rounded-full border-2 transition ${
                  !eraser && color === c.value ? 'scale-110 border-[var(--accent)]' : 'border-[var(--border-strong)]'
                }`}
                style={{ backgroundColor: c.value }}
                title={c.name}
              />
            ))}
            <select
              value={lineWidth}
              onChange={(e) => setLineWidth(Number(e.target.value))}
              className="ui-input px-2 py-1 text-xs"
            >
              <option value={2}>细</option>
              <option value={3}>中</option>
              <option value={6}>粗</option>
            </select>
            <button
              onClick={() => setEraser(!eraser)}
              className={`ui-btn border px-2.5 py-1 text-xs ${
                eraser
                  ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--fg-secondary)]'
              }`}
            >
              <Eraser className="h-3.5 w-3.5" /> 橡皮
            </button>
            <button onClick={undo} className="ui-btn ui-btn-secondary px-2.5 py-1 text-xs">
              <RotateCcw className="h-3.5 w-3.5" /> 撤销
            </button>
            <button
              onClick={clear}
              className="ui-btn ui-btn-secondary px-2.5 py-1 text-xs text-[var(--danger)]"
            >
              <Trash2 className="h-3.5 w-3.5" /> 清空
            </button>
            <button
              onClick={onClose}
              aria-label="关闭演草板"
              className="rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--fg-primary)]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        <canvas
          ref={canvasRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          style={{ backgroundColor: canvasBg }}
          className="min-h-0 flex-1 cursor-crosshair touch-none rounded-xl border border-[var(--border-subtle)]"
        />
      </div>
    </div>
  );
};
