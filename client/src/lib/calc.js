// เครื่องคิดเลข: the arithmetic and the key handling, plain JS so tests can import it.
// The expression is kept as typed: digits, '.', the operators + − × ÷ and a trailing %.

export const OPS = ['+', '−', '×', '÷'];
const isOp = (c) => OPS.includes(c);
const round = (v) => Number(v.toPrecision(15)) + 0; // 0.1 + 0.2 shows 0.3; "+ 0" turns -0 into 0

/** Splits "1,500×-3+10%" into [{n:1500}, '×', {n:-3}, '+', {n:10, pct:true}]. */
function tokens(expr) {
  const out = [];
  const re = /(\d*\.?\d+|\d+\.)(%?)|([+−×÷])/g;
  const src = String(expr).replace(/,/g, '');
  let m;
  let at = 0;
  while ((m = re.exec(src))) {
    if (m.index !== at) return null;
    at = re.lastIndex;
    if (m[3]) out.push(m[3]);
    else out.push({ n: Number(m[1]), pct: m[2] === '%' });
  }
  return at === src.length ? out : null;
}

/**
 * The value of an expression, × and ÷ before + and −, like a desk calculator:
 * "200+10%" is 220 (ten percent of what came before), "50×10%" is 5.
 * Returns { value } or { error }; a trailing operator is ignored so a running total can show.
 */
export function evaluate(expr) {
  let t = tokens(expr);
  if (!t) return { error: 'พิมพ์ไม่ถูกรูปแบบ' };
  while (t.length && typeof t[t.length - 1] === 'string') t = t.slice(0, -1);
  if (!t.length) return { value: 0 };

  // a − at the start or right after another operator makes the next number negative
  const items = [];
  for (let i = 0; i < t.length; i++) {
    const x = t[i];
    if (x === '−' && (i === 0 || typeof t[i - 1] === 'string') && typeof t[i + 1] === 'object') {
      items.push({ ...t[i + 1], n: -t[i + 1].n });
      i++;
    } else if (typeof x === 'string' && (i === 0 || typeof t[i - 1] === 'string')) {
      return { error: 'พิมพ์ไม่ถูกรูปแบบ' };
    } else items.push(x);
  }

  let sum = 0;
  let sign = 1;
  for (let i = 0; i < items.length; ) {
    const first = items[i];
    let term;
    const alone = items[i + 1] !== '×' && items[i + 1] !== '÷';
    if (first.pct && alone && i > 0) term = (sum * first.n) / 100; // 200 + 10%
    else {
      term = first.pct ? first.n / 100 : first.n;
      while (items[i + 1] === '×' || items[i + 1] === '÷') {
        const op = items[i + 1];
        const b = items[i + 2];
        const v = b.pct ? b.n / 100 : b.n;
        if (op === '÷' && v === 0) return { error: 'หารด้วยศูนย์ไม่ได้' };
        term = op === '×' ? term * v : term / v;
        i += 2;
      }
    }
    sum += sign * term;
    const op = items[i + 1];
    sign = op === '−' ? -1 : 1;
    i += 2;
  }
  return Number.isFinite(sum) ? { value: round(sum) } : { error: 'ตัวเลขใหญ่เกินไป' };
}

/** 1234567.5 -> "1,234,567.5" (keeps up to 10 decimals). */
export const formatNumber = (v) => v.toLocaleString('en-US', { maximumFractionDigits: 10 });

/** The expression with thousands separators, the decimals left as typed ("1500.50" -> "1,500.50"). */
export const prettyExpr = (expr) =>
  String(expr).replace(/\d+(\.\d*)?/g, (m) => {
    const [i, d] = m.split('.');
    return Number(i).toLocaleString('en-US') + (d !== undefined ? `.${d}` : '');
  });

const lastNumber = (expr) => /(\d*\.?\d*)%?$/.exec(expr)[0];

/**
 * One key press. `s` is { expr, fresh } (fresh: the expression is a result just shown by =,
 * so a digit starts over and an operator carries on from it). Returns the new state, plus
 * `done: { expr, value }` when = finished a calculation.
 */
export function press(s, key) {
  const { expr } = s;
  const last = expr.slice(-1);
  if (key === 'C') return { expr: '', fresh: false };
  if (key === '⌫') return { expr: s.fresh ? '' : expr.slice(0, -1), fresh: false };

  if (/^\d+$/.test(key) || key === '.') {
    const base = s.fresh || last === '%' ? '' : expr;
    const num = lastNumber(base);
    if (key === '.') {
      if (num.includes('.')) return s;
      return { expr: base + (num ? '.' : '0.'), fresh: false };
    }
    if (num === '0') return { expr: base.slice(0, -1) + key.replace(/^0+(?=\d)/, '') , fresh: false };
    if (!num && key === '00') return { expr: `${base}0`, fresh: false };
    return { expr: base + key, fresh: false };
  }

  if (isOp(key)) {
    if (!expr) return key === '−' ? { expr: '−', fresh: false } : s;
    if (isOp(last)) {
      // × − makes a negative number; any other pair: the new operator replaces the old
      if (key === '−' && (last === '×' || last === '÷')) return { expr: expr + key, fresh: false };
      const trimmed = expr.replace(/[+−×÷]+$/, '');
      return trimmed ? { expr: trimmed + key, fresh: false } : s;
    }
    if (last === '.') return { expr: expr.slice(0, -1) + key, fresh: false };
    return { expr: expr + key, fresh: false };
  }

  if (key === '%') {
    if (/\d$/.test(expr)) return { expr: `${expr}%`, fresh: false };
    return s;
  }

  if (key === '=') {
    if (!expr || s.fresh) return s;
    const r = evaluate(expr);
    if ('error' in r) return { ...s, error: r.error };
    const shown = String(r.value).includes('e') ? r.value.toFixed(10) : String(r.value);
    return { expr: shown.replace('-', '−'), fresh: true, done: { expr, value: r.value } };
  }
  return s;
}
