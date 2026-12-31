export const fieldKey = (name:string) => name.toLowerCase().replace(/[^a-z0-9]/g,'');

export function isMissing(value:unknown, extended=true) {
  if (value == null) return true;
  if (typeof value !== 'string') return false;
  const text=value.trim();
  return /^(?:null|undefined|n\/a|#n\/a|nan)?$/i.test(text) ||
    (extended && /^(?:-|na|none|unknown)$/i.test(text));
}

export function asFlag(value:unknown): boolean | undefined {
  if (typeof value==='boolean') return value;
  const text=String(value).trim();
  if (/^(true|1|y|yes)$/i.test(text)) return true;
  if (/^(false|0|n|no)$/i.test(text)) return false;
}

// Require a complete number. A partial parse of "30 boxes at 4" would be misleading.
export function asNumber(value:unknown) {
  if (typeof value==='number') return value;
  const text=String(value).trim().replace(/\s+units?$/i,'').replace(/^[₹$€£¥]\s*|\s*[₹$€£¥%]$/g,'');
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+|\d{1,3}(?:,\d{2})*,\d{3}(?:\.\d+)?|\d{1,3}(?:,\d{3})+(?:\.\d+)?)(?:e[+-]?\d+)?$/i.test(text)) return NaN;
  return Number(text.replace(/,/g,''));
}

function day(year:number, month:number, date:number) {
  const d=new Date(Date.UTC(year,month-1,date));
  if (d.getUTCFullYear()!==year || d.getUTCMonth()!==month-1 || d.getUTCDate()!==date) return '';
  return d.toISOString().slice(0,10);
}

export type DateOrder = 'auto'|'dmy'|'mdy';

// Compare calendar dates without applying the browser's time zone. Reject
// rollovers such as February 30 rather than moving them into March.
export function calendarDay(value:unknown, order:DateOrder='auto'):string {
  if (value instanceof Date) return Number.isFinite(+value) ? value.toISOString().slice(0,10) : '';
  const s=String(value??'').trim();
  if (!s) return '';
  if (/^\d{5}(?:\.\d+)?$/.test(s)) {
    return new Date((Math.floor(+s)-25569)*86400000).toISOString().slice(0,10);
  }
  const iso=s.match(/^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?((?:[ T].+)?)$/);
  if (iso) {
    if (iso[4] && !Number.isFinite(Date.parse(s))) return '';
    return day(+iso[1],+iso[2],Number(iso[3]||1));
  }
  const local=s.match(/^(\d{1,2})([/-])(\d{1,2})\2(\d{4})$/);
  if (local) {
    const a=+local[1], b=+local[3];
    const dmy=order==='auto' ? a>12 || (b<=12 && local[2]==='/') : order==='dmy';
    return day(+local[4],dmy?b:a,dmy?a:b);
  }
  // Keep support for written month names without accepting bare numeric IDs.
  if (/[a-z]{3}/i.test(s) && /\d{4}/.test(s) && !s.includes(':')) {
    const d=new Date(s);
    if (Number.isFinite(+d)) return day(d.getFullYear(),d.getMonth()+1,d.getDate());
  }
  return '';
}
