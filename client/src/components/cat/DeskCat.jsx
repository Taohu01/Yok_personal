// A pixel cat that lives along the bottom of every page: walks, naps when you go idle, wakes when
// you come back, follows the pointer with its eyes, purrs when petted, hangs from the pointer when
// dragged, kneads along while you type, and gives stretch and Pomodoro reminders.
// Art from SondeR cat by Verisonder (Apache-2.0, see NOTICE-SondeR-cat.txt); behaviour is this app's own.
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { EYE_CELLS, GRID_H, GRID_W, HEAD_RECT, PALETTE_NAMES, PALETTES, frameCanvas } from './sprites.js';
import { setCat, useCat } from './settings.js';

const IDLE_TO_SLEEP = 90_000;
const TYPE_HOLD = 700;
const rnd = (a, b) => a + Math.random() * (b - a);
const pad = (n) => String(n).padStart(2, '0');
const mmss = (ms) => `${pad(Math.floor(ms / 60000))}:${pad(Math.floor((ms % 60000) / 1000))}`;
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const POMO_KEY = 'yok.cat.pomo';
const FLOOR = 6; // px between the cat's feet and the bottom of the window (.desk-cat bottom)

function scaleFor() {
  return window.innerWidth < 640 ? 2 : 3;
}
function bounds(w) {
  const left = window.innerWidth >= 1024 ? 248 + 12 : 8; // stay off the rail on desktop
  return [left, Math.max(left, window.innerWidth - w - 12)];
}

export default function DeskCat() {
  const cfg = useCat();
  if (!cfg.on) return null;
  return (
    <>
      <Cat cfg={cfg} main />
      {cfg.two && <Cat cfg={cfg} />}
    </>
  );
}

// The first cat (main) keeps the reminders and the Pomodoro; the second one only keeps you company.
function Cat({ cfg, main = false }) {
  const palKey = main ? 'palette' : 'palette2';
  const xKey = main ? 'yok.cat.x' : 'yok.cat.x2';
  const canvas = useRef(null);
  const box = useRef(null);
  const button = useRef(null);
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;
  const [bubble, setBubble] = useState(null); // { text, actions?, until }
  const [bits, setBits] = useState([]); // floating hearts and z's
  const [menu, setMenu] = useState(false);
  const [pomo, setPomo] = useState(() => {
    if (!main) return null;
    try {
      const p = JSON.parse(localStorage.getItem(POMO_KEY) || 'null');
      return p && p.endsAt > Date.now() - 60_000 ? p : null;
    } catch {
      return null;
    }
  });
  const [, tick] = useState(0);
  const sim = useRef(null);

  const say = (text, ms = 2200, actions) => setBubble({ text, actions, until: Date.now() + ms, id: Math.random() });
  const spawn = (kind, n = 1) =>
    setBits((b) => [...b.slice(-12), ...Array.from({ length: n }, (_, i) => ({ id: Math.random(), kind, dx: rnd(-14, 14), delay: i * 140 }))]);

  // purr: the recording from SondeR cat, loaded on first pet
  const audio = useRef(null);
  const purr = (ms = 2600) => {
    if (!cfgRef.current.sound) return;
    if (!audio.current) audio.current = new Audio('/cat/purr.wav');
    const a = audio.current;
    a.volume = 0.55;
    a.currentTime = 0;
    a.play().catch(() => {}); // blocked until the page has been clicked once; fine
    clearTimeout(a._stop);
    a._stop = setTimeout(() => a.pause(), ms);
  };

  // ---- the simulation: positions and poses live in a ref, drawn on a canvas every frame ----
  useEffect(() => {
    const S = scaleFor();
    const W = GRID_W * S;
    const H = GRID_H * S;
    const [lo, hi] = bounds(W);
    const s = {
      S, W, H,
      x: Math.min(hi, Math.max(lo, +(localStorage.getItem(xKey) || rnd(lo, hi)))),
      y: 0, // height above the floor (falling)
      vy: 0,
      mode: 'sit',
      until: performance.now() + rnd(3000, 7000),
      target: 0,
      facing: 1,
      blinkAt: performance.now() + rnd(2500, 5000),
      flickAt: performance.now() + rnd(4000, 8000),
      lastInput: Date.now(),
      typingUntil: 0,
      pointer: { x: window.innerWidth / 2, y: window.innerHeight / 2 },
      drag: null,
      pet: { sum: 0, since: 0, cool: 0 },
      stretchUntil: 0,
      zAt: 0,
    };
    sim.current = s;
    const cv = canvas.current;
    cv.width = W;
    cv.height = H;
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;

    const wake = () => {
      if (s.mode === 'sleep' || s.mode === 'yawn') {
        s.mode = 'sit';
        s.until = performance.now() + rnd(4000, 8000);
        say('มรื้ด?', 1600);
      }
    };
    const onInput = () => {
      s.lastInput = Date.now();
      wake();
    };
    const onMove = (e) => {
      s.pointer = { x: e.clientX, y: e.clientY };
      onInput();
    };
    const onKey = (e) => {
      if (e.key === 'Escape' || e.altKey || e.ctrlKey || e.metaKey) return onInput();
      s.typingUntil = performance.now() + TYPE_HOLD;
      onInput();
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('keydown', onKey);
    window.addEventListener('wheel', onInput, { passive: true });
    window.addEventListener('pointerdown', onInput, { passive: true });

    let raf;
    let last = performance.now();
    const loop = (t) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      const calm = reduced();
      const [minX, maxX] = bounds(W);
      let frame = 'sit_a';

      if (s.drag) {
        frame = 'dangle';
      } else if (s.y > 0 || s.vy !== 0) {
        // falling back to the floor after a drag
        s.vy += 2600 * dt;
        s.y -= s.vy * dt;
        if (s.y <= 0 || calm) {
          s.y = 0;
          s.vy = 0;
          s.mode = 'sit';
          s.until = t + rnd(3000, 6000);
        }
        frame = 'dangle';
      } else if (t < s.stretchUntil) {
        frame = 'stretch';
      } else if (t < s.typingUntil && s.mode !== 'sleep') {
        frame = Math.floor(t / 130) % 2 ? 'type_b' : 'type_a';
        if (s.mode === 'walk') s.mode = 'sit';
      } else {
        const idle = Date.now() - s.lastInput;
        if (idle > IDLE_TO_SLEEP && s.mode !== 'sleep' && s.mode !== 'yawn') {
          s.mode = 'yawn';
          s.until = t + 1400;
        }
        switch (s.mode) {
          case 'yawn':
            frame = 'yawn';
            if (t > s.until) s.mode = 'sleep';
            break;
          case 'sleep':
            frame = 'sleep';
            if (t > s.zAt && !calm) {
              s.zAt = t + 1400;
              spawn('z');
            }
            break;
          case 'walk': {
            const dir = Math.sign(s.target - s.x);
            s.facing = dir || s.facing;
            s.x += dir * 46 * dt;
            frame = Math.floor(t / 170) % 2 ? 'run_b' : 'run_a';
            if (Math.abs(s.target - s.x) < 2 || calm) {
              s.mode = 'sit';
              s.until = t + rnd(6000, 14000);
            }
            break;
          }
          case 'groom':
            frame = Math.floor(t / 320) % 2 ? 'groom_b' : 'groom_a';
            if (t > s.until) {
              s.mode = 'sit';
              s.until = t + rnd(5000, 10000);
            }
            break;
          default:
            frame = t < s.flickAt ? 'sit_a' : 'sit_b';
            if (t > s.flickAt + 450) s.flickAt = t + rnd(4000, 9000);
            if (t > s.until && !calm) {
              const r = Math.random();
              if (r < 0.6) {
                s.mode = 'walk';
                s.target = rnd(minX, maxX);
              } else if (r < 0.85) {
                s.mode = 'groom';
                s.until = t + rnd(2400, 3600);
              } else s.until = t + rnd(4000, 8000);
            }
        }
      }
      if (frame === 'sit_a' || frame === 'sit_b') {
        if (t > s.blinkAt) {
          frame = 'blink';
          if (t > s.blinkAt + 140) s.blinkAt = t + rnd(2500, 6000);
        }
      }
      s.x = Math.min(maxX, Math.max(minX, s.x));

      // draw
      const flip = s.facing > 0 && (frame === 'run_a' || frame === 'run_b');
      g.clearRect(0, 0, W, H);
      g.drawImage(frameCanvas(frame, cfgRef.current[palKey], flip), 0, 0, W, H);
      const eyes = EYE_CELLS[frame];
      if (eyes) {
        const r = cv.getBoundingClientRect();
        g.fillStyle = (PALETTES[cfgRef.current[palKey]] ||PALETTES['orange tabby']).P;
        for (const [ex0, ey] of eyes) {
          const ex = flip ? GRID_W - 3 - ex0 : ex0;
          const cx = r.left + (ex + 1.5) * S;
          const cy = r.top + (ey + 1.5) * S;
          const ox = Math.max(-1, Math.min(1, (s.pointer.x - cx) / 120));
          const oy = Math.max(-1, Math.min(1, (s.pointer.y - cy) / 120));
          g.fillRect(Math.round((ex + 0.5 + ox * 0.5) * S), Math.round((ey + 0.5 + oy * 0.5) * S + S / 3), 2 * S, 2 * S);
        }
      }
      const el = box.current;
      if (el) {
        el.style.transform = `translate3d(${Math.round(s.x)}px, ${Math.round(-s.y)}px, 0)`;
        cv.style.transform = s.drag ? `scaleY(${1 + Math.min(0.18, Math.abs(s.drag.vy) / 4000)})` : '';
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const onResize = () => {
      const [a, b] = bounds(W);
      s.x = Math.min(b, Math.max(a, s.x));
    };
    window.addEventListener('resize', onResize);
    const save = setInterval(() => localStorage.setItem(xKey, String(Math.round(s.x))), 15_000);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(save);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('wheel', onInput);
      window.removeEventListener('pointerdown', onInput);
      window.removeEventListener('resize', onResize);
      audio.current?.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- pointer on the cat: click = menu, drag = dangle, rubbing the head = purr ----
  const down = (e) => {
    const s = sim.current;
    s.press = { x: e.clientX, y: e.clientY, ox: e.clientX - s.x, moved: false };
  };
  const move = (e) => {
    const s = sim.current;
    if (s.press && !s.drag && Math.hypot(e.clientX - s.press.x, e.clientY - s.press.y) > 6) {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      s.drag = { vy: 0, lastY: e.clientY };
      s.press.moved = true;
      setMenu(false);
    }
    if (s.drag) {
      s.drag.vy = (e.clientY - s.drag.lastY) * 60;
      s.drag.lastY = e.clientY;
      // it hangs by its paws (top centre of the dangle pose) from the pointer
      s.x = e.clientX - s.W / 2;
      s.y = Math.max(0, window.innerHeight - FLOOR - s.H - e.clientY + s.S * 2);
      return;
    }
    // petting: moving over the head counts; a few rubs within 3 s
    const r = e.currentTarget.getBoundingClientRect();
    const cx = (e.clientX - r.left) / s.S;
    const cy = (e.clientY - r.top) / s.S;
    const [x0, y0, x1, y1] = HEAD_RECT;
    const now = performance.now();
    if (cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1 && now > s.pet.cool) {
      if (now - s.pet.since > 3000) {
        s.pet.since = now;
        s.pet.sum = 0;
      }
      s.pet.sum += Math.abs(e.movementX) + Math.abs(e.movementY);
      if (s.pet.sum > 420) {
        s.pet.cool = now + 4000;
        s.pet.sum = 0;
        s.mode = 'sit';
        s.until = now + 6000;
        spawn('heart', 3);
        say('ครืดดด…', 2400);
        purr();
      }
    }
  };
  const up = () => {
    const s = sim.current;
    const press = s.press;
    s.press = null;
    if (s.drag) {
      s.drag = null;
      s.vy = 0;
      if (s.y <= 0) {
        s.mode = 'sit';
        s.until = performance.now() + 4000;
      } else s.vy = 1; // start falling
      localStorage.setItem(xKey, String(Math.round(s.x)));
    } else if (press && !press.moved) setMenu((m) => !m);
  };

  // ---- reminders: stretch every N minutes, Pomodoro loop ----
  useEffect(() => {
    if (!main) return undefined;
    const id = setInterval(() => {
      const s = sim.current;
      if (!s) return;
      tick((n) => n + 1);
      const mins = cfgRef.current.stretch;
      if (mins > 0) {
        s.stretchNext ??= Date.now() + mins * 60_000;
        if (Date.now() > s.stretchNext) {
          s.stretchNext = Date.now() + mins * 60_000;
          if (Date.now() - s.lastInput < 5 * 60_000 && document.visibilityState === 'visible') {
            s.stretchUntil = performance.now() + 20_000;
            say(`นั่งมา ${mins} นาทีแล้ว ลุกยืดเส้นหน่อยนะ`, 20_000, [{ label: 'ยืดแล้ว', run: () => ((s.stretchUntil = 0), setBubble(null)) }]);
          }
        }
      } else s.stretchNext = undefined;
    }, 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!main) return undefined;
    if (!pomo) return localStorage.removeItem(POMO_KEY);
    localStorage.setItem(POMO_KEY, JSON.stringify(pomo));
    const left = pomo.endsAt - Date.now();
    const id = setTimeout(() => {
      const [f, r] = cfgRef.current.pomo.split('/').map(Number);
      if (pomo.phase === 'focus') {
        say(`ครบ ${f} นาทีแล้ว พักสายตา ${r} นาทีนะ`, 12_000);
        setPomo({ phase: 'rest', endsAt: Date.now() + r * 60_000 });
      } else {
        say(`กลับมาโฟกัสอีก ${f} นาที`, 8000);
        setPomo({ phase: 'focus', endsAt: Date.now() + f * 60_000 });
      }
      purr(1500);
    }, Math.max(0, left));
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pomo]);

  // bubbles and floating bits expire
  useEffect(() => {
    if (!bubble) return undefined;
    const id = setTimeout(() => setBubble((b) => (b && b.id === bubble.id ? null : b)), Math.max(0, bubble.until - Date.now()));
    return () => clearTimeout(id);
  }, [bubble]);
  useEffect(() => {
    if (!bits.length) return undefined;
    const id = setTimeout(() => setBits((b) => b.slice(1)), 1500);
    return () => clearTimeout(id);
  }, [bits]);

  const startPomo = () => {
    const [f] = cfg.pomo.split('/').map(Number);
    setPomo({ phase: 'focus', endsAt: Date.now() + f * 60_000 });
    say(`เริ่มโฟกัส ${f} นาที`, 2000);
    setMenu(false);
  };
  const sleepNow = () => {
    const s = sim.current;
    s.lastInput = Date.now() - IDLE_TO_SLEEP - 1;
    setMenu(false);
  };

  const S = sim.current?.S || scaleFor();
  // bubbles and the menu open toward the middle of the screen so they never run off an edge
  const side = (sim.current?.x ?? 0) > window.innerWidth / 2 ? 'is-right' : 'is-left';
  const pomoLeft = pomo ? Math.max(0, pomo.endsAt - Date.now()) : 0;

  return (
    <div ref={box} className={`desk-cat ${side}`} style={{ width: GRID_W * S, height: GRID_H * S }}>
      {pomo && (
        <button type="button" className="cat-timer" onClick={() => setMenu(true)} aria-label={`${pomo.phase === 'focus' ? 'โฟกัส' : 'พัก'} เหลือ ${mmss(pomoLeft)} เปิดเมนูแมว`}>
          {pomo.phase === 'focus' ? 'โฟกัส' : 'พัก'} <span className="num">{mmss(pomoLeft)}</span>
        </button>
      )}
      {bubble && (
        <div className="cat-bubble" role="status">
          <span>{bubble.text}</span>
          {bubble.actions?.map((a) => (
            <button key={a.label} type="button" className="cat-bubble-btn" onClick={a.run}>
              {a.label}
            </button>
          ))}
        </div>
      )}
      {bits.map((b) => (
        <span key={b.id} className={`cat-bit cat-bit-${b.kind}`} style={{ '--dx': `${b.dx}px`, animationDelay: `${b.delay}ms` }} aria-hidden="true">
          {b.kind === 'heart' ? '♥' : 'z'}
        </span>
      ))}
      <button
        ref={button}
        type="button"
        className="cat-body"
        aria-label="แมวบนจอ เปิดเมนูแมว"
        aria-haspopup="dialog"
        aria-expanded={menu}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setMenu((m) => !m);
          }
        }}
      >
        <canvas ref={canvas} style={{ width: GRID_W * S, height: GRID_H * S }} />
      </button>
      {menu && (
        <CatMenu
          cfg={cfg}
          main={main}
          palKey={palKey}
          pomo={pomo}
          onClose={() => {
            setMenu(false);
            button.current?.focus();
          }}
          onPomo={startPomo}
          onStopPomo={() => setPomo(null)}
          onSleep={sleepNow}
        />
      )}
    </div>
  );
}

function CatMenu({ cfg, main, palKey, pomo, onClose, onPomo, onStopPomo, onSleep }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.querySelector('button, select, input')?.focus();
    const key = (e) => e.key === 'Escape' && onClose();
    const out = (e) => !ref.current?.parentElement?.contains(e.target) && onClose();
    window.addEventListener('keydown', key);
    window.addEventListener('pointerdown', out);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('pointerdown', out);
    };
  }, [onClose]);
  return (
    <div ref={ref} role="dialog" aria-label="ตั้งค่าแมว" className="cat-menu leaf">
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="font-stamp text-[17px] font-bold text-cover-deep">{main ? 'แมวบนจอ' : 'แมวตัวที่สอง'}</p>
        <button type="button" className="btn btn-ghost min-h-8 px-1.5 py-1" onClick={onClose} aria-label="ปิดเมนูแมว">
          <X size={18} />
        </button>
      </div>

      <fieldset className="mb-3">
        <legend className="label">สีขน</legend>
        <div className="flex flex-wrap gap-1.5">
          {Object.keys(PALETTES).map((p) => (
            <button
              key={p}
              type="button"
              className="cat-swatch"
              style={{ '--fur': PALETTES[p].B, '--edge': PALETTES[p].K }}
              aria-pressed={cfg[palKey] === p}
              aria-label={PALETTE_NAMES[p]}
              title={PALETTE_NAMES[p]}
              onClick={() => setCat({ [palKey]: p })}
            />
          ))}
        </div>
      </fieldset>

      {main && (
        <label className="mb-3 flex items-center justify-between gap-3 text-[14px]">
          แมวตัวที่สอง
          <input type="checkbox" className="size-4 accent-[var(--color-cover)]" checked={cfg.two} onChange={(e) => setCat({ two: e.target.checked })} />
        </label>
      )}

      <label className="mb-3 flex items-center justify-between gap-3 text-[14px]">
        เสียงครางตอนลูบหัว
        <input type="checkbox" className="size-4 accent-[var(--color-cover)]" checked={cfg.sound} onChange={(e) => setCat({ sound: e.target.checked })} />
      </label>

      {main && (
        <>
      <label className="label" htmlFor="cat-stretch">
        เตือนยืดเส้น
      </label>
      <select id="cat-stretch" className="field mb-3 py-1.5" value={cfg.stretch} onChange={(e) => setCat({ stretch: +e.target.value })}>
        <option value={0}>ไม่เตือน</option>
        <option value={30}>ทุก 30 นาที</option>
        <option value={50}>ทุก 50 นาที</option>
        <option value={90}>ทุก 90 นาที</option>
      </select>

      <label className="label" htmlFor="cat-pomo">
        Pomodoro (โฟกัส/พัก นาที)
      </label>
      <div className="mb-3 flex gap-2">
        <select id="cat-pomo" className="field py-1.5" value={cfg.pomo} onChange={(e) => setCat({ pomo: e.target.value })} disabled={!!pomo}>
          <option value="25/5">25 / 5</option>
          <option value="50/10">50 / 10</option>
          <option value="15/3">15 / 3</option>
        </select>
        {pomo ? (
          <button type="button" className="btn btn-outline shrink-0" onClick={onStopPomo}>
            หยุด
          </button>
        ) : (
          <button type="button" className="btn btn-primary shrink-0" onClick={onPomo}>
            เริ่ม
          </button>
        )}
      </div>
        </>
      )}

      <div className="flex gap-2">
        <button type="button" className="btn btn-ghost flex-1" onClick={onSleep}>
          ให้นอน
        </button>
        <button type="button" className="btn btn-ghost flex-1" onClick={() => setCat(main ? { on: false } : { two: false })}>
          {main ? 'ซ่อนแมว' : 'เอาตัวนี้ออก'}
        </button>
      </div>

      <p className="mt-3 border-t border-seam-soft pt-2.5 text-[12px] leading-relaxed text-faint">
        ภาพแมวจาก{' '}
        <a className="underline" href="https://github.com/Verisonder/SondeR-Cat" target="_blank" rel="noopener noreferrer">
          SondeR cat
        </a>{' '}
        โดย Verisonder · Apache-2.0
      </p>
    </div>
  );
}
