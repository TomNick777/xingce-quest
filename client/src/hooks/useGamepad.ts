import { useEffect, useRef, useState, useCallback } from 'react';
import { ResolvedControllerBrand } from '../types';

export type RumbleType = 'tick' | 'correct' | 'wrong' | 'combo' | 'achievement' | 'click';

export interface GamepadCallbacks {
  onA?: () => void;
  onB?: () => void;
  onX?: () => void;
  onY?: () => void;
  onLB?: () => void;
  onRB?: () => void;
  onLT?: () => void;
  onRT?: () => void;
  onStart?: () => void;
  onBack?: () => void;
  onGuide?: () => void;
  onUp?: () => void;
  onDown?: () => void;
  onLeft?: () => void;
  onRight?: () => void;
  onRightStickScroll?: (dy: number) => void;
  onAnyGamepadInput?: () => void;
}

export function detectControllerBrand(id: string | null): ResolvedControllerBrand {
  if (!id) return 'xbox';
  const lower = id.toLowerCase();
  if (/dualsense|dualshock|054c|playstation|ps4|ps5|sony/.test(lower)) {
    return 'playstation';
  }
  if (/nintendo|pro controller|joy-con|057e|switch/.test(lower)) {
    return 'switch';
  }
  return 'xbox';
}

export function isTypingInInput(): boolean {
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (el as HTMLElement).isContentEditable;
}

type DirKey = 'up' | 'down' | 'left' | 'right';

export function useGamepad(
  callbacks: GamepadCallbacks,
  options: { rumbleEnabled?: boolean; trackLiveButtons?: boolean } = {}
) {
  const { rumbleEnabled = true, trackLiveButtons = false } = options;
  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;

  const [connectedName, setConnectedName] = useState<string | null>(null);
  const [pressedButtons, setPressedButtons] = useState<number[]>([]);
  const prevButtonsRef = useRef<boolean[]>([]);
  const dirRepeatRef = useRef<Record<DirKey, { held: boolean; nextAt: number }>>({
    up: { held: false, nextAt: 0 },
    down: { held: false, nextAt: 0 },
    left: { held: false, nextAt: 0 },
    right: { held: false, nextAt: 0 },
  });

  const triggerRumble = useCallback(
    (type: RumbleType) => {
      if (!rumbleEnabled) return;
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = pads.find((p) => p && p.connected);
      if (!pad || !pad.vibrationActuator) return;

      const presets: Record<RumbleType, { duration: number; strongMagnitude: number; weakMagnitude: number }> = {
        tick: { duration: 18, strongMagnitude: 0.04, weakMagnitude: 0.12 },
        click: { duration: 40, strongMagnitude: 0.1, weakMagnitude: 0.2 },
        correct: { duration: 110, strongMagnitude: 0.25, weakMagnitude: 0.55 },
        combo: { duration: 180, strongMagnitude: 0.5, weakMagnitude: 0.85 },
        wrong: { duration: 260, strongMagnitude: 0.8, weakMagnitude: 0.35 },
        achievement: { duration: 350, strongMagnitude: 0.65, weakMagnitude: 0.9 },
      };

      try {
        pad.vibrationActuator.playEffect('dual-rumble', {
          startDelay: 0,
          ...presets[type],
        });
      } catch {
        // Ignore browsers/controllers that don't support dual-rumble
      }
    },
    [rumbleEnabled]
  );

  useEffect(() => {
    const onConnect = (e: GamepadEvent) => setConnectedName(e.gamepad.id);
    const onDisconnect = () => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const active = pads.find((p) => p && p.connected);
      setConnectedName(active ? active.id : null);
    };

    window.addEventListener('gamepadconnected', onConnect);
    window.addEventListener('gamepaddisconnected', onDisconnect);

    let rafId = 0;

    const loop = () => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = pads.find((p) => p && p.connected);

      if (pad) {
        setConnectedName((prev) => (prev === pad.id ? prev : pad.id));
        const now = performance.now();
        const prevBtns = prevButtonsRef.current;
        const currPressed: number[] = [];

        const typing = isTypingInInput();

        const isBtnDown = (idx: number) =>
          Boolean(
            pad.buttons[idx]?.pressed ||
              (idx === 6 && (pad.buttons[6]?.value ?? 0) > 0.5) ||
              (idx === 7 && (pad.buttons[7]?.value ?? 0) > 0.5)
          );

        const fireOnce = (idx: number, fn?: () => void) => {
          const isDown = isBtnDown(idx);
          if (isDown) currPressed.push(idx);
          if (isDown && !prevBtns[idx]) {
            cbRef.current.onAnyGamepadInput?.();
            if (!typing) fn?.();
          }
          prevBtns[idx] = isDown;
        };

        fireOnce(0, cbRef.current.onA);
        fireOnce(1, cbRef.current.onB);
        fireOnce(2, cbRef.current.onX);
        fireOnce(3, cbRef.current.onY);
        fireOnce(4, cbRef.current.onLB);
        fireOnce(5, cbRef.current.onRB);
        fireOnce(6, cbRef.current.onLT);
        fireOnce(7, cbRef.current.onRT);
        fireOnce(8, cbRef.current.onBack);
        fireOnce(9, cbRef.current.onStart);
        fireOnce(16, cbRef.current.onGuide);

        // Track D-Pad live state for test panel
        for (const dIdx of [12, 13, 14, 15]) {
          if (isBtnDown(dIdx)) currPressed.push(dIdx);
        }

        // Unified D-Pad + Left Stick directional navigation with repeat acceleration
        const lx = pad.axes[0] ?? 0;
        const ly = pad.axes[1] ?? 0;
        const stickMag = Math.hypot(lx, ly);
        const stickHorizontal = stickMag > 0.45 && Math.abs(lx) >= Math.abs(ly);
        const stickVertical = stickMag > 0.45 && Math.abs(ly) > Math.abs(lx);

        const activeDirs: Record<DirKey, boolean> = {
          up: isBtnDown(12) || (stickVertical && ly < 0),
          down: isBtnDown(13) || (stickVertical && ly > 0),
          left: isBtnDown(14) || (stickHorizontal && lx < 0),
          right: isBtnDown(15) || (stickHorizontal && lx > 0),
        };

        const dirCallbacks: Record<DirKey, (() => void) | undefined> = {
          up: cbRef.current.onUp,
          down: cbRef.current.onDown,
          left: cbRef.current.onLeft,
          right: cbRef.current.onRight,
        };

        (['up', 'down', 'left', 'right'] as DirKey[]).forEach((dir) => {
          const state = dirRepeatRef.current[dir];
          if (activeDirs[dir]) {
            if (!state.held) {
              state.held = true;
              state.nextAt = now + 340;
              cbRef.current.onAnyGamepadInput?.();
              if (!typing) dirCallbacks[dir]?.();
            } else if (now >= state.nextAt) {
              state.nextAt = now + 115;
              cbRef.current.onAnyGamepadInput?.();
              if (!typing) dirCallbacks[dir]?.();
            }
          } else {
            state.held = false;
            state.nextAt = 0;
          }
        });

        // Right stick vertical scroll
        const ry = pad.axes[3] ?? 0;
        if (Math.abs(ry) > 0.2 && !typing) {
          cbRef.current.onAnyGamepadInput?.();
          cbRef.current.onRightStickScroll?.(ry * 18);
        }

        if (trackLiveButtons) {
          setPressedButtons((prev) =>
            prev.length === currPressed.length && prev.every((v, i) => v === currPressed[i])
              ? prev
              : currPressed
          );
        }
      } else {
        setConnectedName((prev) => (prev ? null : prev));
        (['up', 'down', 'left', 'right'] as DirKey[]).forEach((dir) => {
          dirRepeatRef.current[dir].held = false;
          dirRepeatRef.current[dir].nextAt = 0;
        });
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('gamepadconnected', onConnect);
      window.removeEventListener('gamepaddisconnected', onDisconnect);
    };
  }, [trackLiveButtons]);

  const detectedBrand = detectControllerBrand(connectedName);

  return { connectedName, detectedBrand, pressedButtons, triggerRumble };
}
