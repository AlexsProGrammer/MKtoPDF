import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { currentPage, fitScale, nextZoom, Zoom, ZOOM_STEPS } from '../lib/zoom';

const PX_PER_MM = 96 / 25.4;
/** The space beside and above the pages, which the frame's own styles add on both sides. */
const SIDES_PX = 32;
const THUMBNAIL_PX = 96;
/** Room for the thumbnails beside the pages. */
const WIDE = '(min-width: 1024px)';
// Kept from the start: Paged.js switches ResizeObserver off while it lays out pages.
const SizeObserver = typeof ResizeObserver === 'undefined' ? undefined : ResizeObserver;

interface ScaledPagesProps {
  /** The finished pages as an HTML page. */
  html: string;
  /** Size of one page, in mm. */
  paper: { width: number; height: number };
  dimmed: boolean;
}

/** Where the pages are inside the frame, at their real size. */
interface Layout {
  height: number;
  tops: number[];
}

const NO_LAYOUT: Layout = { height: 0, tops: [] };

function readLayout(frame: HTMLIFrameElement): Layout {
  const root = frame.contentDocument?.querySelector<HTMLElement>('.print-root');
  if (!root) return NO_LAYOUT;
  const top = root.getBoundingClientRect().top;
  return {
    height: root.offsetHeight,
    tops: Array.from(root.querySelectorAll('.pagedjs_page'), (page) => page.getBoundingClientRect().top - top),
  };
}

const PageFrame: React.FC<{
  html: string;
  title: string;
  width: number;
  layout: Layout;
  scale: number;
  className?: string;
  onLayout: (layout: Layout) => void;
}> = ({ html, title, width, layout, scale, className, onLayout }) => (
  <iframe
    title={title}
    // No scripts: the frame only shows the pages.
    sandbox="allow-same-origin"
    srcDoc={html}
    tabIndex={-1}
    onLoad={(e) => onLayout(readLayout(e.currentTarget))}
    className={clsx('pointer-events-none absolute left-0 top-0 origin-top-left border-0', className)}
    // Its own scheme, or the browser paints it white behind the pages in dark mode.
    style={{ width, height: layout.height, transform: `scale(${scale})`, colorScheme: 'light' }}
  />
);

const Thumbnails: React.FC<{
  html: string;
  width: number;
  pageHeight: number;
  current: number;
  onSelect: (index: number) => void;
}> = ({ html, width, pageHeight, current, onSelect }) => {
  const [layout, setLayout] = useState(NO_LAYOUT);
  const box = useRef<HTMLDivElement>(null);
  const scale = THUMBNAIL_PX / width;

  // The current page stays in view.
  useEffect(() => {
    box.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }, [current, layout]);

  // One stop for Tab; the arrows move on from there.
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    const next = current + step;
    if (!step || next < 0 || next >= layout.tops.length) return;
    e.preventDefault();
    onSelect(next);
    box.current?.querySelectorAll('button')[next]?.focus();
  };

  return (
    <div ref={box} role="group" aria-label="Page thumbnails" onKeyDown={onKeyDown} className="w-[7.5rem] flex-shrink-0 overflow-y-auto overflow-x-hidden overscroll-contain border-r border-line py-1">
      <div className="relative mx-auto overflow-hidden" style={{ width: THUMBNAIL_PX, height: layout.height * scale }}>
        <PageFrame html={html} title="Page thumbnails" width={width} layout={layout} scale={scale} onLayout={setLayout} />
        {layout.tops.map((top, i) => (
          <button
            key={i}
            type="button"
            onClick={() => onSelect(i)}
            aria-label={`Go to page ${i + 1}`}
            aria-current={i === current ? 'page' : undefined}
            tabIndex={i === current ? 0 : -1}
            className={clsx('absolute rounded-sm', i === current ? 'ring-2 ring-blue-600' : 'hover:ring-2 hover:ring-blue-300')}
            style={{ top: top * scale, height: pageHeight * scale, left: (SIDES_PX / 2) * scale, right: (SIDES_PX / 2) * scale }}
          />
        ))}
      </div>
    </div>
  );
};

const PageField: React.FC<{ page: number; count: number; onJump: (index: number) => void }> = ({ page, count, onJump }) => {
  const [text, setText] = useState(String(page));
  useEffect(() => setText(String(page)), [page]);
  const jump = () => {
    const n = Number.parseInt(text, 10);
    if (Number.isNaN(n)) return setText(String(page));
    const target = Math.min(count, Math.max(1, n));
    setText(String(target));
    onJump(target - 1);
  };
  return (
    <label className="flex items-center gap-1">
      Page
      <input
        type="text"
        inputMode="numeric"
        aria-label="Page number"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') jump(); }}
        onBlur={() => { if (text !== String(page)) jump(); }}
        className="w-12 rounded border border-line bg-surface px-1 py-1 text-center"
      />
      of {count}
    </label>
  );
};

const iconButton = 'flex items-center justify-center rounded p-1 hover:bg-sunken disabled:opacity-40';

/**
 * Shows finished pages, scaled to the window or to the chosen size. Scaling after the pages
 * are made keeps the page breaks, and zooming or resizing does not make them again.
 */
export const ScaledPages: React.FC<ScaledPagesProps> = ({ html, paper, dimmed }) => {
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState({ width: 0, height: 0 });
  const [layout, setLayout] = useState(NO_LAYOUT);
  const [zoom, setZoom] = useState<Zoom>('auto');
  const [current, setCurrent] = useState(0);
  const isWide = useMediaQuery(WIDE);

  const width = Math.ceil(paper.width * PX_PER_MM) + SIDES_PX;
  const pageHeight = paper.height * PX_PER_MM;
  const scale = fitScale(zoom, available, { width, height: Math.ceil(pageHeight) + SIDES_PX });
  const count = layout.tops.length;
  const page = Math.min(current, Math.max(0, count - 1));

  useEffect(() => {
    const element = box.current!;
    const measure = () => setAvailable({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = SizeObserver && new SizeObserver(measure);
    observer?.observe(element);
    return () => observer?.disconnect();
  }, []);

  // A jump names its page, which scrolling alone cannot for the pages at the end.
  const jumped = useRef<{ index: number; top: number } | null>(null);
  const jump = useCallback((index: number) => {
    const element = box.current!;
    const target = Math.max(0, Math.min(count - 1, index));
    element.scrollTop = Math.max(0, layout.tops[target] * scale - 8);
    jumped.current = { index: target, top: element.scrollTop };
    setCurrent(target);
  }, [count, layout, scale]);

  const onScroll = () => {
    const element = box.current!;
    if (jumped.current && Math.abs(element.scrollTop - jumped.current.top) < 2) return;
    jumped.current = null;
    setCurrent(currentPage(layout.tops.map((top) => top * scale), pageHeight * scale, element.scrollTop, element.clientHeight));
  };

  // Zooming keeps the same place in view.
  const previousScale = useRef(scale);
  useLayoutEffect(() => {
    const element = box.current!;
    const ratio = scale / previousScale.current;
    previousScale.current = scale;
    if (ratio === 1) return;
    jumped.current = null;
    element.scrollTop *= ratio;
    element.scrollLeft = (element.scrollLeft + element.clientWidth / 2) * ratio - element.clientWidth / 2;
  }, [scale]);

  // `Page Up` and `Page Down` work wherever the focus is in this window.
  const keys = useRef({ jump, page });
  keys.current = { jump, page };
  useEffect(() => {
    const dialog = root.current!.closest<HTMLElement>('[role="dialog"]');
    const onKeyDown = (e: KeyboardEvent) => {
      const step = e.key === 'PageDown' ? 1 : e.key === 'PageUp' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      keys.current.jump(keys.current.page + step);
    };
    dialog?.addEventListener('keydown', onKeyDown);
    return () => dialog?.removeEventListener('keydown', onKeyDown);
  }, []);

  // `Ctrl` with the wheel, which is also what a trackpad pinch sends, and two fingers on a screen.
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  useEffect(() => {
    const element = box.current!;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      // The browser would zoom the whole app.
      e.preventDefault();
      // A wheel step is much larger than a pinch step.
      const delta = Math.max(-25, Math.min(25, e.deltaY));
      setZoom(nextZoom(scaleRef.current, Math.exp(-delta / 100)));
    };
    let pinch: { distance: number; scale: number } | null = null;
    const distance = ({ touches: [a, b] }: TouchEvent) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) pinch = { distance: distance(e), scale: scaleRef.current };
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      setZoom(nextZoom(pinch.scale, distance(e) / pinch.distance));
    };
    const onTouchEnd = (e: TouchEvent) => { if (e.touches.length < 2) pinch = null; };
    element.addEventListener('wheel', onWheel, { passive: false });
    element.addEventListener('touchstart', onTouchStart);
    element.addEventListener('touchmove', onTouchMove, { passive: false });
    element.addEventListener('touchend', onTouchEnd);
    return () => {
      element.removeEventListener('wheel', onWheel);
      element.removeEventListener('touchstart', onTouchStart);
      element.removeEventListener('touchmove', onTouchMove);
      element.removeEventListener('touchend', onTouchEnd);
    };
  }, []);

  const step = (direction: 1 | -1) => {
    const next = direction > 0 ? ZOOM_STEPS.find((s) => s > scale * 100 + 0.5) : [...ZOOM_STEPS].reverse().find((s) => s < scale * 100 - 0.5);
    if (next) setZoom(next);
  };
  const percent = Math.round(scale * 100);

  return (
    <div ref={root} className="flex h-full flex-col">
      <div role="group" aria-label="View of the pages" className="flex flex-shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line bg-surface px-3 py-1 text-xs text-muted">
        <div className="flex items-center gap-1">
          <button type="button" className={iconButton} onClick={() => jump(page - 1)} disabled={page <= 0} aria-label="Previous page" title="Previous page (Page Up)"><ChevronLeft size={16} /></button>
          {count > 0 && <PageField page={page + 1} count={count} onJump={jump} />}
          <button type="button" className={iconButton} onClick={() => jump(page + 1)} disabled={page >= count - 1} aria-label="Next page" title="Next page (Page Down)"><ChevronRight size={16} /></button>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" className={iconButton} onClick={() => step(-1)} disabled={percent <= ZOOM_STEPS[0]} aria-label="Zoom out" title="Zoom out"><Minus size={16} /></button>
          <select
            aria-label="Zoom"
            value={String(zoom)}
            onChange={(e) => setZoom(Number(e.target.value) || (e.target.value as Zoom))}
            className="rounded border border-line bg-surface px-1"
          >
            <option value="auto">Automatic</option>
            <option value="width">Fit width</option>
            <option value="page">Fit page</option>
            {ZOOM_STEPS.map((value) => <option key={value} value={value}>{value} %</option>)}
            {typeof zoom === 'number' && !ZOOM_STEPS.includes(zoom) && <option value={zoom}>{zoom} %</option>}
          </select>
          <button type="button" className={iconButton} onClick={() => step(1)} disabled={percent >= ZOOM_STEPS[ZOOM_STEPS.length - 1]} aria-label="Zoom in" title="Zoom in"><Plus size={16} /></button>
          <span data-testid="zoom-level" className="w-10 text-right tabular-nums">{percent} %</span>
        </div>
      </div>
      <div className="flex min-h-0 flex-1">
        {isWide && count > 1 && <Thumbnails html={html} width={width} pageHeight={pageHeight} current={page} onSelect={jump} />}
        {/* The pages are scrolled here and not in the frame, so that the keyboard stays in the window. */}
        <div ref={box} onScroll={onScroll} tabIndex={0} role="group" aria-label="Pages" className="h-full min-w-0 flex-1 overflow-auto overscroll-contain bg-desk" style={{ touchAction: 'pan-x pan-y' }}>
          <div className="relative mx-auto overflow-hidden" style={{ width: width * scale, height: layout.height * scale }}>
            <PageFrame
              html={html}
              title="Print preview pages"
              width={width}
              layout={layout}
              scale={scale}
              onLayout={setLayout}
              className={clsx('transition-opacity', dimmed && 'opacity-40')}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
