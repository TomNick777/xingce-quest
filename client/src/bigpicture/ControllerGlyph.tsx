import React from 'react';
import { InputDevice, ResolvedControllerBrand } from '../types';

export type GlyphButton =
  | 'A'
  | 'B'
  | 'X'
  | 'Y'
  | 'LB'
  | 'RB'
  | 'LT'
  | 'RT'
  | 'DPAD'
  | 'DPAD_LR'
  | 'DPAD_UD'
  | 'START'
  | 'VIEW'
  | 'GUIDE'
  | 'RS';

interface GlyphProps {
  button: GlyphButton;
  brand?: ResolvedControllerBrand;
  size?: 'sm' | 'md';
}

const FACE_MAP: Record<
  ResolvedControllerBrand,
  Record<'A' | 'B' | 'X' | 'Y', { label: string; bg: string; fg: string; border: string }>
> = {
  xbox: {
    A: { label: 'A', bg: '#22c55e', fg: '#052e16', border: '#4ade80' },
    B: { label: 'B', bg: '#ef4444', fg: '#ffffff', border: '#f87171' },
    X: { label: 'X', bg: '#3b82f6', fg: '#ffffff', border: '#60a5fa' },
    Y: { label: 'Y', bg: '#eab308', fg: '#422006', border: '#facc15' },
  },
  playstation: {
    A: { label: '✕', bg: '#2563eb', fg: '#ffffff', border: '#60a5fa' },
    B: { label: '○', bg: '#dc2626', fg: '#ffffff', border: '#f87171' },
    X: { label: '□', bg: '#db2777', fg: '#ffffff', border: '#f472b6' },
    Y: { label: '△', bg: '#16a34a', fg: '#ffffff', border: '#4ade80' },
  },
  switch: {
    A: { label: 'B', bg: '#334155', fg: '#f8fafc', border: '#64748b' },
    B: { label: 'A', bg: '#dc2626', fg: '#ffffff', border: '#f87171' },
    X: { label: 'Y', bg: '#334155', fg: '#f8fafc', border: '#64748b' },
    Y: { label: 'X', bg: '#334155', fg: '#f8fafc', border: '#64748b' },
  },
};

const SHOULDER_MAP: Record<ResolvedControllerBrand, Record<'LB' | 'RB' | 'LT' | 'RT', string>> = {
  xbox: { LB: 'LB', RB: 'RB', LT: 'LT', RT: 'RT' },
  playstation: { LB: 'L1', RB: 'R1', LT: 'L2', RT: 'R2' },
  switch: { LB: 'L', RB: 'R', LT: 'ZL', RT: 'ZR' },
};

const SYSTEM_LABELS: Record<'DPAD' | 'DPAD_LR' | 'DPAD_UD' | 'START' | 'VIEW' | 'GUIDE' | 'RS', string> = {
  DPAD: '✚',
  DPAD_LR: '◀ ▶',
  DPAD_UD: '▲ ▼',
  START: '≡',
  VIEW: '⧉',
  GUIDE: 'STEAM',
  RS: 'RS',
};

export const ControllerGlyph: React.FC<GlyphProps> = ({ button, brand = 'xbox', size = 'md' }) => {
  const isSm = size === 'sm';

  if (button === 'A' || button === 'B' || button === 'X' || button === 'Y') {
    const spec = FACE_MAP[brand][button];
    return (
      <span
        className={`inline-flex items-center justify-center rounded-full font-black leading-none shadow-sm select-none ${
          isSm ? 'h-5 w-5 text-[10px]' : 'h-6 w-6 text-xs'
        }`}
        style={{
          backgroundColor: spec.bg,
          color: spec.fg,
          border: `1.5px solid ${spec.border}`,
        }}
        aria-hidden
      >
        {spec.label}
      </span>
    );
  }

  if (button === 'LB' || button === 'RB' || button === 'LT' || button === 'RT') {
    const text = SHOULDER_MAP[brand][button];
    const isTrigger = button === 'LT' || button === 'RT';
    return (
      <span
        className={`inline-flex items-center justify-center border border-white/25 bg-white/12 font-mono font-bold tracking-tight text-slate-100 select-none ${
          isTrigger ? 'rounded-md' : 'rounded-full'
        } ${isSm ? 'h-5 px-1.5 text-[10px]' : 'h-6 px-2 text-[11px]'}`}
        aria-hidden
      >
        {text}
      </span>
    );
  }

  const text = SYSTEM_LABELS[button];
  return (
    <span
      className={`inline-flex items-center justify-center rounded-md border border-white/20 bg-white/10 font-mono font-bold text-slate-200 select-none ${
        isSm ? 'h-5 px-1.5 text-[10px]' : 'h-6 px-2 text-[11px]'
      }`}
      aria-hidden
    >
      {text}
    </span>
  );
};

export interface ActionHint {
  button: GlyphButton;
  keyboard?: string;
  label: string;
}

interface ActionHintBarProps {
  hints: ActionHint[];
  brand: ResolvedControllerBrand;
  activeDevice: InputDevice;
  className?: string;
}

export const ActionHintBar: React.FC<ActionHintBarProps> = ({
  hints,
  brand,
  activeDevice,
  className = '',
}) => {
  return (
    <div className={`flex flex-wrap items-center gap-x-5 gap-y-2 ${className}`}>
      {hints.map((h, idx) => (
        <div key={`${h.button}-${idx}`} className="inline-flex items-center gap-2 text-xs text-slate-300">
          {activeDevice === 'keyboard' && h.keyboard ? (
            <kbd className="inline-flex h-6 items-center justify-center rounded-md border border-white/20 bg-white/10 px-2 font-mono text-[11px] font-semibold text-slate-100">
              {h.keyboard}
            </kbd>
          ) : (
            <ControllerGlyph button={h.button} brand={brand} />
          )}
          <span className="font-medium text-slate-200">{h.label}</span>
        </div>
      ))}
    </div>
  );
};
