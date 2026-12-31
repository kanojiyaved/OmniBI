import { asFlag, calendarDay, fieldKey } from '../core/model/normalize';
import type { Dataset, KPIDefinition } from '../types';
import type { Row } from '../core/model/prepare';
import { computeSum, computeUniqueCount, computeAverage, numericValue } from '../core/metrics/metricEngine';
import { findMatchingColumn } from '../core/metrics/kpiRegistry';

export const label = (name: string) => name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ');
export const count = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
export const compact = (n: number) => n.toLocaleString('en-US',{ notation:'compact', maximumFractionDigits:1 });
export const valueText = (value: unknown) => value == null || value === '' ? '—' : typeof value === 'number' ? count(value) : String(value);
export const monthLabel = (key: string, short = false) => new Date(key + '-01T00:00:00Z').toLocaleDateString('en-US', {month:'short', year: short ? undefined : 'numeric',timeZone:'UTC'});
export const dateKey = calendarDay;
export function group(rows: Row[], key: (row: Row) => string) {
  const buckets = new Map<string, Row[]>();
  for (const row of rows) {
    const k = key(row);
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k)!.push(row);
  }
  return [...buckets];
}
export interface Measure {
  name: string;
  column?: string;
  symbol: string;
  aggregation: KPIDefinition["aggregation"];
  percent?: boolean;
  calc: (rows: Row[]) => number;
  detail: string;
}
export function display(m: Measure, n: number, short = false) {
  if (!Number.isFinite(n)) return '—';
  const digits = n;
  return m.symbol + (short ? compact(digits) : count(digits)) + (m.percent ? '%' : '');
}
export function inspect(ds: Dataset) {
  const numbers = ds.columns.filter(c => {
    const p = ds.profiles[c];
    return p?.semanticRole !== 'entity_id' && p?.semanticRole !== 'timestamp' &&
      (['numeric','currency','percentage'].includes(p?.inferredType) ||
        (p?.inferredType === 'boolean' && p.sampleValues.every(v=>/^[01]$/.test(String(v)))));
  });
  const dates = ds.columns.filter(c => (ds.profiles[c]?.inferredType === 'date' || ds.profiles[c]?.semanticRole === 'timestamp') &&
    ds.data.some(row => dateKey(row[c])));
  const groups = ds.columns.filter(c => !numbers.includes(c) && !dates.includes(c) && ds.profiles[c]?.semanticRole !== 'entity_id');
  const order = findMatchingColumn(ds,'orders');
  const revenue = findMatchingColumn(ds,'revenue');
  const profit = findMatchingColumn(ds,'profit');
  // For listing tables, a sum of prices or bedroom counts describes no
  // individual home. Recognize this from the fields, never the visual theme.
  const propertySize=/^(?:bedrooms?|bathrooms?|sqft(?:living)?|squarefeet|livingarea|bhk)$/;
  const listingPrice=numbers.some(c=>propertySize.test(fieldKey(c))) ?
    numbers.find(c=>/^(?:(?:list|listing|asking|sale|house|home|property)?price|rent|homevalue)(?:usd|inr|gbp|eur)?$/.test(fieldKey(c))) : undefined;
  const arranged = [...new Set([revenue, profit, listingPrice, ...numbers].filter((c): c is string => !!c && numbers.includes(c)))];
  const measures: Measure[] = arranged.map(c => {
    const p = ds.profiles[c];
    const symbol = p.sampleValues.map(v => String(v).match(/[$€£¥₹]/)?.[0]).find(Boolean)
      ?? (/INR/i.test(c) ? '₹' : /EUR/i.test(c) ? '€' : /GBP/i.test(c) ? '£' : /USD/i.test(c) || (ds.sample && /revenue|sales|profit|cost|price|income|spend|salary|amount|expense/i.test(c)) ? '$' : '');
    const percent = /%|percentage|(?:^|_)pct$/i.test(c) || p.inferredType === 'percentage';
    const listingAverage = listingPrice && (c===listingPrice || propertySize.test(fieldKey(c)));
    const average = listingAverage || percent || /rate|rating|score|unit.?(price|cost)|delivery.?days|average|temperature/i.test(c);
    return { aggregation: average ? "avg" : "sum", name: (listingAverage ? 'Avg. ' : '') + label(c).replace(/ (inr|usd|gbp|eur)$/i,(_,currency:string)=>' '+currency.toUpperCase()).replace(/^./,s=>s.toUpperCase()), symbol: percent ? '' : symbol, percent, column:c,
      calc: (rows: Row[]) => average ? computeAverage(rows,c) : computeSum(rows,c),
      detail: `${average ? 'Average' : 'Sum'} of [${c}]` };
  });
  const records: Measure = { name:'Rows', aggregation:'count', symbol:'', calc: rows => rows.length, detail:'Count of visible records' };
  const orders: Measure = { name:'Orders', aggregation:'unique_count', column:order, symbol:'', calc: rows => computeUniqueCount(rows,order!), detail:`Distinct [${order}]` };
  const cards: Measure[] = [];
  const rev = measures.find(m => m.column === revenue);
  const gain = measures.find(m => m.column === profit);
  if (rev) cards.push(rev);
  if (gain) cards.push(gain);
  if (order) cards.push(orders);
  if (rev && order) {
    cards.push({ name:'Avg. order value', aggregation:'ratio', column:revenue, symbol:rev.symbol, detail:`Sum of [${revenue}] per distinct [${order}]`,
      calc: rows => {
        const valid = rows.filter(r => String(r[order] ?? '').trim());
        return rev.calc(valid) / orders.calc(valid);
      } });
  }
  if (rev && gain) cards.push({ name:'Profit margin', aggregation:'ratio', symbol:'', percent:true, detail:'Total profit ÷ total revenue × 100',
    calc: rows => { const sales=rev.calc(rows); return sales ? 100 * gain.calc(rows) / sales : NaN; } });
  for (const measure of measures) if (!cards.includes(measure)) cards.push(measure);
  cards.push(records);
  for (const c of groups) {
    if (cards.length >= 4) break;
    cards.push({ name:`Unique ${label(c)}`, aggregation:'unique_count', column:c, symbol:'', detail:`Distinct [${c}]`, calc: rows => computeUniqueCount(rows,c) });
  }
  measures.push(records);
  if (order) measures.push(orders);
  const primary=cards.slice(0,4);
  const additional:Measure[]=[];
  const customer=ds.columns.find(c=>/^(customer|client|buyer)id$/.test(fieldKey(c)));
  const units=measures.find(m=>m.column && /^(quantity|qty|units|unitssold)$/.test(fieldKey(m.column)));
  const returned=ds.columns.find(c=>/^(returned|isreturned|returnflag)$/.test(fieldKey(c)));
  if (order && rev) {
    const margin=cards.find(m=>m.name==='Profit margin' && !m.column);
    if (margin && profit && /gross/i.test(profit)) margin.name='Gross margin';
    if (margin && !primary.includes(margin) && (units || customer || returned)) additional.push(margin);
    if (units && !primary.includes(units)) additional.push(units);
    if (customer) additional.push({
      name:'Unique customers',symbol:'',column:customer,aggregation:'unique_count',
      detail:`Distinct [${customer}]`,calc:rows=>computeUniqueCount(rows,customer),
    });
    if (returned) additional.push({
      name:'Return rate',symbol:'',aggregation:'ratio',percent:true,
      detail:`Distinct returned [${order}] ÷ orders with a known [${returned}] flag × 100`,
      calc:rows=>{
        const known=new Set<string>(), yes=new Set<string>();
        for (const row of rows) {
          const id=String(row[order]??'').trim(), value=asFlag(row[returned]);
          if (!id || value===undefined) continue;
          known.add(id);
          if (value) yes.add(id);
        }
        return known.size ? 100*yes.size/known.size : NaN;
      },
    });
    for (const m of additional) if (!measures.includes(m) && !measures.some(v=>v.name===m.name)) measures.push(m);
  }
  const remaining = [...groups];
  function pick(pattern: RegExp, preferred?:RegExp) {
    const best=preferred ? remaining.findIndex(c=>preferred.test(c)) : -1;
    const index = best>=0 ? best : remaining.findIndex(c => pattern.test(c));
    return remaining.splice(Math.max(index,0),1)[0] ?? groups[0];
  }
  const date = dates[0];
  const days = date ? ds.data.map(r => dateKey(r[date])).filter(Boolean).sort() : [];
  return {
    numbers, groups, date, days, measures, cards:primary, additional, indicators:[...primary,...additional], gain,
    category: pick(/category|segment|department|channel|type/i,/category/i),
    region: pick(/region|country|city|market|territory/i,/region/i),
    product: pick(/product(?!.*category)|customer(?!.*segment)|item|name/i),
  };
}
export type Model = ReturnType<typeof inspect>;
export function dashboardKPIs(model: Model, rows: Row[]): KPIDefinition[] {
  return model.indicators.flatMap((m,i) => {
    const value = m.calc(rows);
    if (!Number.isFinite(value)) return [];
    return [{
      id: 'card-' + i, category:'Dashboard', label:m.name, format:m.percent?'percentage':m.symbol?'currency':'number',
      columnName:m.column, description:m.detail, formula:m.detail, aggregation:m.aggregation,
      isPositiveGood:true, trend:'neutral', value:Number(value.toFixed(2)),
    }];
  });
}

export function breakdown(rows: Row[], column: string, m: Measure) {
  if (!column) return [];
  return group(rows, r => String(r[column] ?? '')).map(([name, records]) => ({
    name, amount:m.calc(records), rows: records.length, records,
  })).filter(item => Number.isFinite(item.amount)).sort((a,b) => b.amount-a.amount);
}
export function ordered(rows: Row[], date: string, period: string) {
  if (!date) return [];
  return group(rows, r => {
    const key = dateKey(r[date]);
    if (!key) return '';
    if (period === 'Quarterly') return key.slice(0,4) + ' Q' + Math.ceil(+key.slice(5,7)/3);
    return key.slice(0, period === 'Monthly' ? 7 : 10);
  }).filter(([k]) => k).sort(([a],[b]) => a.localeCompare(b));
}
export function change(months: [string,Row[]][], metric: Measure) {
  if (months.length < 2) return null;
  const [before, latest] = months.slice(-2);
  const key = (s:string) => +s.slice(0,4)*12 + +s.slice(5,7);
  if (key(latest[0]) !== key(before[0])+1) return null;
  const prev = metric.calc(before[1]), current = metric.calc(latest[1]);
  if (!prev || !Number.isFinite(current) || !Number.isFinite(prev)) return null;
  return +((current-prev)/Math.abs(prev)*100).toFixed(1);
}

// Equal-width buckets. Keep empty intervals visible and include the maximum in the final bucket.
export function histogram(rows: Row[], column: string) {
  let min = Infinity, max = -Infinity, integers = true, n = 0;
  for (const row of rows) {
    const value = numericValue(row[column]);
    if (!Number.isFinite(value)) continue;
    min = Math.min(min, value);
    max = Math.max(max, value);
    integers &&= Number.isInteger(value);
    n++;
  }
  if (!n) return [];
  if (min === max) return [{low:min, high:max, value:n, inclusive:true}];
  const target = Math.min(12, Math.ceil(Math.sqrt(n)));
  const integerWidth = integers && Number.isSafeInteger(max-min) ? Math.ceil((max-min+1)/target) : 0;
  const edges = [min];
  for (let i=1; i<target; i++) {
    // Compare against the same decimal boundaries shown in the chart, including e.g. 0.3.
    const fraction = i/target;
    const edge = integerWidth ? min + i*integerWidth : Number((min*(1-fraction)+max*fraction).toPrecision(12));
    if (edge > edges[edges.length-1] && (edge < max || (integerWidth && edge === max))) edges.push(edge);
  }
  const bins = edges.map((low,i)=>({
    low, high:edges[i+1] ?? max, value:0, inclusive:i===edges.length-1,
  }));
  for (const row of rows) {
    const value = numericValue(row[column]);
    if (!Number.isFinite(value)) continue;
    let i=0;
    while (i+1 < bins.length && value >= bins[i].high) i++;
    bins[i].value++;
  }
  return bins;
}
