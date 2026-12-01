import React, { useEffect, useMemo, useState } from 'react';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import { sanitizeHtml } from '../lib/sanitize';

interface Props {
  html: string;
  className?: string;
}

export const RichContent: React.FC<Props> = ({ html, className = '' }) => {
  const [zoomSrc, setZoomSrc] = useState<string | null>(null);
  const [scale, setScale] = useState(1);
  const safeHtml = useMemo(() => sanitizeHtml(html), [html]);

  useEffect(() => {
    if (!zoomSrc) return;
    setScale(1);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setZoomSrc(null);
      }
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [zoomSrc]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.tagName === 'IMG') {
      const img = target as HTMLImageElement;
      const isFormula =
        img.getAttribute('flag') === 'tex' ||
        img.src.includes('公式图') ||
        img.src.includes('%E5%85%AC%E5%BC%8F%E5%9B%BE');
      if (!isFormula) {
        setZoomSrc(img.src);
      }
    }
  };

  return (
    <>
      <div
        className={`rich-content ${className}`}
        onClick={handleClick}
        dangerouslySetInnerHTML={{ __html: safeHtml }}
      />
      {zoomSrc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-6 backdrop-blur-sm"
          onClick={() => setZoomSrc(null)}
        >
          <div className="absolute top-5 right-5 flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
            <button
              className="rounded-full bg-slate-800/90 p-2 text-slate-200 hover:bg-slate-700"
              onClick={() => setScale((s) => Math.max(0.6, Number((s - 0.25).toFixed(2))))}
              title="缩小"
            >
              <ZoomOut className="h-5 w-5" />
            </button>
            <button
              className="rounded-full bg-slate-800/90 p-2 text-slate-200 hover:bg-slate-700"
              onClick={() => setScale((s) => Math.min(2.5, Number((s + 0.25).toFixed(2))))}
              title="放大"
            >
              <ZoomIn className="h-5 w-5" />
            </button>
            <button
              className="rounded-full bg-slate-800/90 p-2 text-slate-200 hover:bg-slate-700"
              onClick={() => setZoomSrc(null)}
              title="关闭 (Esc)"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <img
            src={zoomSrc}
            alt="放大查看"
            onClick={(e) => e.stopPropagation()}
            style={{ transform: `scale(${scale})`, transition: 'transform 150ms ease' }}
            className="max-h-[85vh] max-w-[90vw] rounded-xl bg-white p-4 shadow-2xl"
          />
        </div>
      )}
    </>
  );
};
