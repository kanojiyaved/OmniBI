import { Dataset } from '../../types';
import { profileEntireDataset } from '../profiler/profilePipeline';
import { compileFormula, FormulaColumn } from './formula';
import { numericValue } from '../metrics/metricEngine';

export type Row = Dataset['data'][number];
export interface CleaningPlan {
  trim: boolean;
  duplicates: boolean;
  empty: boolean;
  missing: 'remove' | 'keep' | 'fill';
}
export const defaults: CleaningPlan = { trim: true, duplicates: true, empty: true, missing: 'remove' };
export const original: CleaningPlan = { trim: false, duplicates: false, empty: false, missing: 'keep' };
export const missing = (v: unknown) => v == null || (typeof v === 'string' && /^(?:null|undefined|n\/a|#n\/a|nan)?$/i.test(v.trim()));

export function clean(dataset: Dataset, plan: CleaningPlan) {
  const raw = dataset.rawRows ?? dataset.data;
  const fields = dataset.sourceColumns ?? dataset.columns;
  const seen = new Set<string>();
  const counts = { trimmed: 0, duplicates: 0, empty: 0, incomplete: 0, missing: 0 };
  const data: Row[] = [];
  for (const source of raw) {
    const row = { ...source };
    let blanks = 0;
    for (const key of fields) {
      const value = row[key];
      if (typeof value === 'string' && value.trim() !== value) {
        counts.trimmed++;
        if (plan.trim) row[key] = value.trim();
      }
      if (missing(value)) blanks++;
    }
    if (blanks === fields.length) {
      counts.empty++;
      if (plan.empty) continue;
    }
    const signature = JSON.stringify(fields.map(k => row[k]));
    if (seen.has(signature)) {
      counts.duplicates++;
      if (plan.duplicates) continue;
    }
    seen.add(signature);
    if (blanks) {
      counts.incomplete++;
      counts.missing += blanks;
      if (plan.missing === 'remove') continue;
    }
    data.push(row);
  }
  if (plan.missing === 'fill' && counts.missing) {
    for (const key of fields) {
      if (!data.some(r => missing(r[key]))) continue;
      const valid = data.map(r => r[key]).filter(v => !missing(v));
      const profile = dataset.profiles[key];
      let replacement: string | number = 'Unknown';
      if (profile?.semanticRole !== 'entity_id' && valid.length && valid.every(v => Number.isFinite(numericValue(v)))) {
        const sorted = valid.map(numericValue).sort((a,b) => a-b);
        replacement = (sorted[Math.floor((sorted.length-1)/2)] + sorted[Math.floor(sorted.length/2)]) / 2;
      }
      for (const row of data) if (missing(row[key])) row[key] = replacement;
    }
  }
  return { data, fields, counts };
}

export function prepare(dataset: Dataset, plan: CleaningPlan, formulas: FormulaColumn[] = dataset.formulas ?? []): Dataset {
  const { data, fields } = clean(dataset, plan);
  if (!data.length) throw Error('No rows would remain. Keep or fill the missing values instead.');
  const columns = [...fields];
  for (const { name, expression } of formulas) {
    if (!name.trim() || /[\[\]\r\n]/.test(name) || name in Object.prototype || columns.some(c => c.toLowerCase() === name.trim().toLowerCase())) {
      throw Error('Choose a unique column name without brackets.');
    }
    const evaluate = compileFormula(expression, columns);
    for (const row of data) row[name] = evaluate(row);
    columns.push(name);
  }
  return {
    ...dataset, rawRows: dataset.rawRows ?? dataset.data, sourceColumns: fields,
    cleaningPlan: plan, formulas, data, columns, columnCount: columns.length, rowCount: data.length,
    ...profileEntireDataset(data, columns, dataset.detectedDomain.domain),
  };
}
