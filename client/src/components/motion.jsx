// Small React bindings for the transitions.dev snippets in index.css.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const ms = (name, fallback) => {
  const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
  return Number.isFinite(v) ? v : fallback;
};

/** True one frame after mount: lets a `[data-open]` / `.is-open` transition run from its closed state. */
export function useOpened() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setOpen(true)));
    return () => cancelAnimationFrame(id);
  }, []);
  return open;
}

/**
 * Skeleton loader and reveal: shows `skeleton` (pulsing) until `ready`, then cross-fades and
 * cross-blurs to the content. The showing layer stays in flow, so any height works.
 */
export function Reveal({ ready, skeleton, children, label = 'กำลังโหลด' }) {
  const [phase, setPhase] = useState(ready ? 'done' : 'loading'); // loading -> revealing -> done
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    if (!ready || phase !== 'loading') return undefined;
    setPhase('revealing');
    return undefined;
  }, [ready, phase]);
  useEffect(() => {
    if (phase !== 'revealing') return undefined;
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setRevealed(true)));
    const t = setTimeout(() => setPhase('done'), ms('--reveal-dur', 400) + 40);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
    };
  }, [phase]);

  if (phase === 'done') return children;
  if (phase === 'loading') {
    return (
      <div className="t-skel" aria-busy="true" aria-label={label}>
        <div className="t-skel-skeleton t-skel-flow is-pulsing is-waiting" aria-hidden="true">
          {skeleton}
        </div>
      </div>
    );
  }
  return (
    <div className={['t-skel', revealed ? 'is-revealed' : ''].join(' ')}>
      <div className="t-skel-skeleton" aria-hidden="true">
        {skeleton}
      </div>
      <div className="t-skel-content t-skel-flow">{children}</div>
    </div>
  );
}

/** Number subtle change: changed digits cross-fade in place, rising or falling with the value. */
export function SubtleNumber({ value, className = '' }) {
  const str = String(value ?? '');
  const last = useRef(str);
  const [swap, setSwap] = useState(null); // { prev, next, dir, k }
  useLayoutEffect(() => {
    const prev = last.current;
    if (prev === str) return;
    last.current = str;
    const a = parseFloat(prev.replace(/[^\d.-]/g, ''));
    const b = parseFloat(str.replace(/[^\d.-]/g, ''));
    setSwap((s) => ({ prev, next: str, dir: Number.isFinite(a) && Number.isFinite(b) && b < a ? -1 : 1, k: (s?.k || 0) + 1 }));
  }, [str]);

  if (!swap || swap.next !== str) return <span className={className}>{str}</span>;
  const same = swap.prev.length === str.length;
  return (
    <span key={swap.k} className={['t-subtle-number is-animating', className].join(' ')} style={{ '--subtle-dir': swap.dir }}>
      {[...str].map((ch, i) =>
        same && swap.prev[i] === ch ? (
          ch
        ) : (
          <span key={i} className="t-subtle-slot">
            {same && (
              <span className="t-subtle-old" aria-hidden="true">
                {swap.prev[i]}
              </span>
            )}
            <span className="t-subtle-new">{ch}</span>
          </span>
        ),
      )}
    </span>
  );
}

/** A leaf-shaped placeholder: a heading bar and a few text bars. */
export function SkeletonLeaf({ rows = 4, className = '' }) {
  return (
    <div className={['leaf p-5', className].join(' ')}>
      <div className="skel-bar h-5 w-1/3" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skel-bar mt-4 h-4" style={{ width: `${92 - (i % 3) * 14}%` }} />
      ))}
    </div>
  );
}
