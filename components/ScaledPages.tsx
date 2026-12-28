import React, { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { getPageGeometry, Orientation } from '../lib/print/geometry';

const PX_PER_MM = 96 / 25.4;
/** The space beside the pages, which the frame's own styles add on both sides. */
const SIDES_PX = 32;
// Kept from the start: Paged.js switches ResizeObserver off while it lays out pages.
const SizeObserver = typeof ResizeObserver === 'undefined' ? undefined : ResizeObserver;

interface ScaledPagesProps {
  /** The finished pages as an HTML page. */
  html: string;
  orientation: Orientation;
  dimmed: boolean;
}

/**
 * Shows finished pages at their real size, scaled down to fit the window. Scaling after the
 * pages are made keeps the page breaks, and resizing the window does not make them again.
 */
export const ScaledPages: React.FC<ScaledPagesProps> = ({ html, orientation, dimmed }) => {
  const box = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(0);
  const [height, setHeight] = useState(0);
  const width = Math.ceil(getPageGeometry(orientation, false).pageWidthMm * PX_PER_MM) + SIDES_PX;
  const scale = available ? Math.min(1, available / width) : 1;

  useEffect(() => {
    const element = box.current!;
    const measure = () => setAvailable(element.clientWidth);
    measure();
    const observer = SizeObserver && new SizeObserver(measure);
    observer?.observe(element);
    return () => observer?.disconnect();
  }, []);

  return (
    // The pages are scrolled here and not in the frame, so that the keyboard stays in the window.
    <div ref={box} tabIndex={0} role="group" aria-label="Pages" className="h-full overflow-y-auto overflow-x-hidden overscroll-contain bg-[#e9eaee]">
      <div className="relative mx-auto overflow-hidden" style={{ width: width * scale, height: height * scale }}>
        <iframe
          title="Print preview pages"
          // No scripts: the frame only shows the pages.
          sandbox="allow-same-origin"
          srcDoc={html}
          tabIndex={-1}
          onLoad={(e) => setHeight((e.currentTarget.contentDocument?.querySelector('.print-root') as HTMLElement | null)?.offsetHeight ?? 0)}
          className={clsx('pointer-events-none absolute left-0 top-0 origin-top-left border-0 transition-opacity', dimmed && 'opacity-40')}
          style={{ width, height, transform: `scale(${scale})` }}
        />
      </div>
    </div>
  );
};
