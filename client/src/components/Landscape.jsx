// The home page's header art: pale sky, far ridges, a line of small pines, a lake and a meadow,
// with a stand of big pines on the right; the sky follows the hour (sun by day, a moon at night). Drawn for this app (no outside artwork); decorative only.

// a seeded sequence so the scattered pines and flowers are the same on every load
function rand(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function Pine({ x, base, h, light = '#557a43', dark = '#3f5d34', trunk = '#6f4724' }) {
  const tiers = [
    [0.18, 0.62, 0.31],
    [0.4, 0.83, 0.25],
    [0.62, 1, 0.18],
  ];
  return (
    <g>
      <rect x={x - h * 0.035} y={base - h * 0.22} width={h * 0.07} height={h * 0.22} fill={trunk} />
      {tiers.map(([b, t, w], i) => {
        const yb = base - h * b;
        const yt = base - h * t;
        const half = h * w;
        return (
          <g key={i}>
            <path d={`M${x - half} ${yb} L${x} ${yt} L${x + half} ${yb} Q${x} ${yb + h * 0.05} ${x - half} ${yb}Z`} fill={light} />
            <path d={`M${x} ${yt} L${x + half} ${yb} Q${x + half * 0.5} ${yb + h * 0.035} ${x} ${yb + h * 0.045}Z`} fill={dark} opacity="0.75" />
          </g>
        );
      })}
    </g>
  );
}

const r1 = rand(7);
const FAR_PINES = Array.from({ length: 34 }, (_, i) => ({ x: 560 + i * 19 + r1() * 10, h: 16 + r1() * 16 }));
const r2 = rand(11);
const FLOWERS = Array.from({ length: 46 }, () => ({ x: 20 + r2() * 1000, y: 214 + r2() * 24, r: 1.6 + r2() * 1.6, honey: r2() > 0.55 }));
const r4 = rand(13);
const STARS = Array.from({ length: 22 }, () => ({ x: 40 + r4() * 1120, y: 10 + r4() * 90, r: 0.8 + r4() * 1.1 }));
const r3 = rand(5);
const LEFT_PINES = Array.from({ length: 7 }, (_, i) => ({ x: 20 + i * 38 + r3() * 12, h: 40 + r3() * 26 }));

/** Sky for the hour: dawn 5-8, day 8-17, dusk 17-20, night otherwise. Kept light so the greeting reads. */
function skyFor(hour) {
  if (hour >= 5 && hour < 8) return { top: '#e6dccd', low: '#f6eedb', glow: '#ffeccc', sun: [300, 118] };
  if (hour >= 8 && hour < 17) return { top: '#dde8de', low: '#f4f0db', glow: '#fffaf0', sun: [930, 58] };
  if (hour >= 17 && hour < 20) return { top: '#e2d5c4', low: '#f3e5c9', glow: '#ffdca6', sun: [1000, 122] };
  return { top: '#c4cdd3', low: '#e9e6d6', glow: '#fdf8e8', night: true };
}

export default function Landscape({ hour = 12, className = '' }) {
  const sky = skyFor(hour);
  return (
    <svg className={className} viewBox="0 0 1200 260" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="ls-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={sky.top} />
          <stop offset="0.75" stopColor={sky.low} />
        </linearGradient>
        <radialGradient id="ls-sun" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor={sky.glow} stopOpacity="0.95" />
          <stop offset="1" stopColor={sky.glow} stopOpacity="0" />
        </radialGradient>
        <mask id="ls-crescent">
          <circle cx="930" cy="62" r="17" fill="#fff" />
          <circle cx="938" cy="56" r="15" fill="#000" />
        </mask>
        <linearGradient id="ls-lake" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#bcd3cc" />
          <stop offset="1" stopColor="#a5c2ba" />
        </linearGradient>
        <linearGradient id="ls-meadow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b4c58a" />
          <stop offset="1" stopColor="#c9d3a6" />
        </linearGradient>
        {/* the meadow melts into the page ground */}
        <linearGradient id="ls-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e6e8d4" stopOpacity="0" />
          <stop offset="1" stopColor="#e6e8d4" stopOpacity="1" />
        </linearGradient>
      </defs>

      <rect width="1200" height="260" fill="url(#ls-sky)" />
      {sky.night ? (
        <g>
          {STARS.map((st, i) => (
            <circle key={i} cx={st.x} cy={st.y} r={st.r} fill="#fffdf6" opacity="0.85" />
          ))}
          <circle cx="930" cy="62" r="60" fill="url(#ls-sun)" />
          <rect width="1200" height="140" fill="#fbf6e4" mask="url(#ls-crescent)" />
        </g>
      ) : (
        <circle cx={sky.sun[0]} cy={sky.sun[1]} r="120" fill="url(#ls-sun)" />
      )}

      <g className="ls-layer" style={{ '--i': 0 }}>
        <path d="M0 150 Q70 128 140 140 T290 122 T430 138 T560 118 T700 134 T840 112 T980 130 T1110 116 T1200 126 V260 H0Z" fill="#c8d5c4" />
      </g>
      <g className="ls-layer" style={{ '--i': 1 }}>
        <path d="M0 172 Q140 146 290 164 T590 158 T880 150 T1200 160 V260 H0Z" fill="#adc09a" />
        {FAR_PINES.map((p, i) => (
          <path key={i} d={`M${p.x - p.h * 0.32} 166 L${p.x} ${166 - p.h} L${p.x + p.h * 0.32} 166Z`} fill={i % 3 ? '#86a06c' : '#7a9561'} />
        ))}
      </g>
      <g className="ls-layer" style={{ '--i': 2 }}>
        <path d="M600 196 Q780 176 1200 180 V214 Q930 206 600 210Z" fill="url(#ls-lake)" />
        <path d="M700 192 h90 M840 188 h120 M1010 190 h70 M760 200 h60 M900 199 h110" stroke="#e6efe9" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
      </g>
      <g className="ls-layer" style={{ '--i': 3 }}>
        <path d="M0 204 Q260 182 560 198 T1200 206 V260 H0Z" fill="url(#ls-meadow)" />
        {LEFT_PINES.map((p, i) => (
          <Pine key={i} x={p.x} base={206} h={p.h} light="#6f8f56" dark="#557a43" />
        ))}
        {FLOWERS.map((f, i) => (
          <circle key={i} cx={f.x} cy={f.y} r={f.r} fill={f.honey ? '#e9b949' : '#fff7df'} />
        ))}
      </g>
      <g className="ls-layer" style={{ '--i': 4 }}>
        <Pine x={1010} base={236} h={150} />
        <Pine x={1072} base={244} h={196} light="#4c6f3d" dark="#36512c" />
        <Pine x={1140} base={238} h={168} />
        <Pine x={1192} base={248} h={210} light="#4c6f3d" dark="#36512c" />
        <Pine x={952} base={240} h={104} light="#5f8449" />
      </g>
      <rect y="214" width="1200" height="46" fill="url(#ls-fade)" />
    </svg>
  );
}
