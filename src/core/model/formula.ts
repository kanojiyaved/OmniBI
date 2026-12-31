import { calendarDay } from './normalize';
import { numericValue } from '../metrics/metricEngine';

type Row = Record<string, unknown>;
type Value = string | boolean | number | null;
type Expression = (row: Row) => Value;

const arity: Record<string, [number, number]> = {
  IF: [2,3], DIVIDE: [2,3], ROUND: [2,2], ABS: [1,1], COALESCE: [2,20],
  ISBLANK: [1,1], BLANK: [0,0], UPPER: [1,1], LOWER: [1,1], TRIM: [1,1],
  YEAR: [1,1], MONTH: [1,1], DAY: [1,1], CONCATENATE: [2,2], AND: [2,2], OR: [2,2],
};
export const functions = Object.keys(arity);
const precedence: Record<string, number> = {
  '||': 1, '&&': 2, '=': 3, '==': 3, '<>': 3, '<': 3, '>': 3, '<=': 3, '>=': 3,
  '&': 4, '+': 5, '-': 5, '*': 6, '/': 6, '^': 7,
};
const finite = (n: number) => Number.isFinite(n) ? n : null;
const blank = (v: Value) => v == null || v === '';

function binary(op: string, a: Value, b: Value): Value {
  if (op === '&') return String(a ?? '') + String(b ?? '');
  if (op === '&&') return Boolean(a && b);
  if (op === '||') return Boolean(a || b);
  const x = numericValue(a), y = numericValue(b);
  const numeric = Number.isFinite(x) && Number.isFinite(y);
  const l = numeric ? x : String(a ?? '').toLowerCase();
  const r = numeric ? y : String(b ?? '').toLowerCase();
  switch (op) {
    case '=': case '==': return l === r;
    case '<>': return l !== r;
    case '<': return l < r;
    case '>': return l > r;
    case '<=': return l <= r;
    case '>=': return l >= r;
  }
  if (!numeric) return null;
  switch (op) {
    case '+': return finite(x + y);
    case '-': return finite(x - y);
    case '*': return finite(x * y);
    case '/': return y ? finite(x / y) : null;
    default: return finite(x ** y);
  }
}

function call(name: string, args: Expression[]): Expression {
  const range = arity[name];
  if (!range) throw Error(`${name} is not supported in row formulas.`);
  if (args.length < range[0] || args.length > range[1]) {
    throw Error(`${name} takes ${range[0]}${range[1] !== range[0] ? ' to ' + range[1] : ''} arguments.`);
  }
  return row => {
    const a = args[0]?.(row) ?? null;
    if (name === 'IF') return a ? args[1](row) : args[2]?.(row) ?? null;
    if (name === 'COALESCE') {
      for (const fn of args) {
        const value = fn(row);
        if (!blank(value)) return value;
      }
      return null;
    }
    const b = args[1]?.(row) ?? null;
    switch (name) {
      case 'BLANK': return null;
      case 'ISBLANK': return blank(a);
      case 'AND': return Boolean(a && b);
      case 'OR': return Boolean(a || b);
      case 'CONCATENATE': return binary('&', a, b);
      case 'DIVIDE': return numericValue(b) ? binary('/', a, b) : args[2]?.(row) ?? null;
      case 'ABS': return finite(Math.abs(numericValue(a)));
      case 'ROUND': {
        const scale = 10 ** Math.trunc(numericValue(b)), n = numericValue(a);
        return finite(Math.sign(n) * Math.round(Math.abs(n) * scale) / scale);
      }
      case 'UPPER': return String(a ?? '').toUpperCase();
      case 'LOWER': return String(a ?? '').toLowerCase();
      case 'TRIM': return String(a ?? '').trim().replace(/\s+/g, ' ');
      default: {
        const date = new Date(calendarDay(a));
        return finite(name === 'YEAR' ? date.getUTCFullYear() : name === 'MONTH' ? date.getUTCMonth() + 1 : date.getUTCDate());
      }
    }
  };
}

// Parse only a bounded, row-level expression. No JavaScript or arbitrary function calls.
export function compileFormula(source: string, columns: string[]): Expression {
  const text = source.trim().replace(/^=\s*/, '');
  if (!text || text.length > 1000) throw Error('Enter a formula of up to 1,000 characters.');
  const tokens: string[] = [];
  const token = /\s+|\[[^\]]+\]|"(?:[^"]|"")*"|\d+(?:\.\d+)?|\.\d+|[a-zA-Z_]\w*|>=|<=|<>|==|&&|\|\||[()+\-*/^&=,<>]/gy;
  while (token.lastIndex < text.length) {
    const at = token.lastIndex;
    const match = token.exec(text);
    if (!match) throw Error(`Unexpected character at position ${at + 1}. Use [Column] references.`);
    if (match[0].trim()) tokens.push(match[0]);
    if (tokens.length > 180) throw Error('This formula is too complex. Split it into two columns.');
  }
  let i = 0;
  function close() {
    if (tokens[i++] !== ')') throw Error('Expected a closing parenthesis.');
  }
  function primary(): Expression {
    const t = tokens[i++];
    if (!t) throw Error('Expected a value or [Column].');
    if (t === '(') { const fn = parse(); close(); return fn; }
    if (t === '-' || t === '+') {
      const fn = primary();
      return row => binary('*', t === '-' ? -1 : 1, fn(row));
    }
    if (t.startsWith('[')) {
      const column = columns.find(c => c.toLowerCase() === t.slice(1,-1).toLowerCase());
      if (!column) throw Error(`Unknown column ${t}. Select a field below.`);
      return row => (row[column] ?? null) as Value;
    }
    if (t.startsWith('"')) return () => t.slice(1,-1).replace(/""/g, '"');
    if (/^[\d.]/.test(t)) return () => finite(Number(t));
    if (/^(true|false)$/i.test(t)) return () => /^true$/i.test(t);
    if (tokens[i++] !== '(') throw Error(`Check “${t}”. Put field names in square brackets.`);
    const args: Expression[] = [];
    if (tokens[i] !== ')') {
      args.push(parse());
      while (tokens[i] === ',') { i++; args.push(parse()); }
    }
    close();
    return call(t.toUpperCase(), args);
  }
  function parse(min = 1): Expression {
    let left = primary();
    while (precedence[tokens[i]] >= min) {
      const op = tokens[i++];
      const previous = left, right = parse(precedence[op] + 1);
      left = row => binary(op, previous(row), right(row));
    }
    return left;
  }
  const result = parse();
  if (i !== tokens.length) throw Error(`Unexpected “${tokens[i]}”. Check operators and parentheses.`);
  return result;
}

export interface FormulaColumn { name: string; expression: string }
const normal = (s: string) => s.toLowerCase().replace(/[\s_-]/g, '');
export function fromPrompt(prompt: string, columns: string[]): FormulaColumn {
  const text = prompt.trim().replace(/[.?!]$/, '').replace(/^(?:create|make|add)\s+(?:a\s+)?(?:new\s+)?column\s+(?:called\s+|named\s+)?/i, '');
  const lower = text.toLowerCase();
  const field = (...aliases: string[]) => aliases.map(a => columns.find(c => normal(c) === normal(a))).find(Boolean);
  const amountField=(...aliases:string[])=>field(...aliases) ?? columns.find(c=>aliases.some(a=>normal(c).replace(/(inr|usd|eur|gbp)$/,'')===normal(a)));
  const revenue = amountField('revenue','sales','total sales','net sales','amount','total revenue');
  const cost = field('cost','costs','expenses','total cost','cogs');
  const profit = amountField('profit','net profit','gross profit');
  const price = amountField('unit price','price','rate');
  const qty = field('quantity','qty','units','units sold');
  const ref = (c: string) => `[${c}]`;
  const result = (name: string, expression: string) => ({name, expression});
  const explicit = text.match(/^([^=<>\[\]]{1,60})\s*=\s*(.+)$/);
  if (explicit && !/^(if|divide|round)\s*\(/i.test(text)) return result(explicit[1].trim(), explicit[2]);
  const arithmetic = text.match(/^([a-zA-Z][\w ]*)\s*([+\-*/])\s*([a-zA-Z][\w ]*|\d+(?:\.\d+)?)$/);
  if (arithmetic) {
    const left = field(arithmetic[1]), right = field(arithmetic[3]);
    if (left && (right || Number.isFinite(Number(arithmetic[3])))) {
      return result('Calculated value', `${ref(left)} ${arithmetic[2]} ${right ? ref(right) : arithmetic[3]}`);
    }
  }
  const words = (s:string) => s.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const sentence = ' ' + words(text) + ' ';
  const mentions = columns.map(c => ({c, pos: sentence.indexOf(' ' + words(c) + ' '), length:words(c).length}))
    .filter(({pos,length}) => pos >= 0 && length>0).sort((a,b) => a.pos - b.pos || b.length - a.length);
  const [a,b] = mentions.filter(({pos},i) => !mentions.slice(0,i).some(m => m.pos + m.length > pos)).map(m => ref(m.c));
  if (/\b(margin|profit percentage)\b/i.test(text) && revenue && (profit || cost)) {
    return result('Profit margin %', `ROUND(DIVIDE(${profit ? ref(profit) : ref(revenue) + ' - ' + ref(cost!)}, ${ref(revenue)}) * 100, 2)`);
  }
  const percent = text.match(/(\d+(?:\.\d+)?)\s*%/);
  if (a && percent) {
    const rate = `${percent[1]} / 100`;
    if (/\b(increase|add|raise)\b/.test(lower)) return result('Increased value', `${a} * (1 + ${rate})`);
    if (/\b(decrease|subtract|reduce)\b/.test(lower)) return result('Reduced value', `${a} * (1 - ${rate})`);
    return result('Percentage', `${a} * ${rate}`);
  }
  if (/\bprofit\b/.test(lower) && revenue && cost && !/\b(if|above|below|greater|less|times|subtract|divide|multiply|plus|add)\b/.test(lower)) {
    return result('Profit', `${ref(revenue)} - ${ref(cost)}`);
  }
  const part = lower.match(/\b(year|month|day)\b/);
  if (part && a && !/\b(if|above|below)\b/.test(lower)) return result(part[1][0].toUpperCase() + part[1].slice(1), `${part[1].toUpperCase()}(${a})`);
  const condition = text.match(/(above|greater than|over|below|less than|under|>=|<=|>|<)\s*[$₹]?\s*([\d,.]+)/i);
  if (a && condition) {
    const labels = [...text.matchAll(/"([^"]+)"/g)].map(m => m[1]);
    const op = /^[<>]/.test(condition[1]) ? condition[1] : /below|less|under/i.test(condition[1]) ? '<' : '>';
    return result('Segment', `IF(${a} ${op} ${condition[2].replace(/,/g,'')}, "${labels[0] ?? 'Yes'}", "${labels[1] ?? 'No'}")`);
  }
  if (a && b) {
    if (/subtract|minus|difference/.test(lower)) return result('Difference', /\bfrom\b/.test(lower) ? `${b} - ${a}` : `${a} - ${b}`);
    if (/\b(divide|ratio|per|percentage)\b/.test(lower)) return result('Ratio', `DIVIDE(${a}, ${b})${lower.includes('percentage') ? ' * 100' : ''}`);
    if (/multiply|times|product of/.test(lower)) return result('Total', `${a} * ${b}`);
    if (/add|plus|sum of/.test(lower)) return result('Total', `${a} + ${b}`);
    if (/join|combine|concatenate/.test(lower)) return result('Combined', `${a} & " " & ${b}`);
  }
  const scalar = lower.match(/\b(times|multiplied by|divided by|plus|minus|by)\s+(\d+(?:\.\d+)?)\b/);
  if (a && scalar && !lower.includes('%')) {
    const op = /divide/.test(lower) ? '/' : scalar[1] === 'plus' ? '+' : scalar[1] === 'minus' ? '-' : '*';
    return result('Calculated value', `${a} ${op} ${scalar[2]}`);
  }
  if (price && qty && !revenue && /\b(sales|revenue|total price)\b/i.test(text)) return result('Revenue', `${ref(price)} * ${ref(qty)}`);
  if (a && /uppercase|lowercase|trim/.test(lower)) return result('Clean text', `${lower.includes('upper') ? 'UPPER' : lower.includes('lower') ? 'LOWER' : 'TRIM'}(${a})`);
  throw Error('Try an example with your exact field names or enter the formula directly.');
}
