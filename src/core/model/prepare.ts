import { Dataset } from '../../types';
import { profileEntireDataset } from '../profiler/profilePipeline';
import { compileFormula, FormulaColumn } from './formula';
import { numericValue } from '../metrics/metricEngine';

import { DateOrder, isMissing } from './normalize';
import { validate, Review } from './validation';

export type Row = Dataset['data'][number];
export interface CleaningPlan {
  trim: boolean;
  duplicates: boolean;
  empty: boolean;
  missing: 'remove' | 'keep' | 'fill';
  normalize?: boolean;
  hold?: boolean;
  reconcile?: boolean;
  markers?: boolean;
  dateOrder?: DateOrder;
}
export const defaults: CleaningPlan = { trim:true, duplicates:true, empty:true, missing:'remove', normalize:true, markers:true, hold:true, dateOrder:'auto' };
export const original: CleaningPlan = { trim:false, duplicates:false, empty:false, missing:'keep', normalize:false, markers:false, hold:false };
export const missing = isMissing;

export function clean(dataset: Dataset, plan: CleaningPlan) {
  const raw = dataset.rawRows ?? dataset.data;
  const fields = dataset.sourceColumns ?? dataset.columns;
  const seen = new Set<string>();
  const counts = { trimmed:0, duplicates:0, empty:0, incomplete:0, missing:0, placeholders:0, held:0 };
  const data: Row[] = [];
  const indexes:number[]=[];
  const incomplete=new Set<number>();
  const standardize=plan.normalize ?? true;
  for (let index=0;index<raw.length;index++) {
    const row = { ...raw[index] };
    let blanks = 0, markers=0;
    for (const key of fields) {
      const value = row[key];
      if (typeof value === 'string' && value.trim() !== value) {
        counts.trimmed++;
        if (plan.trim) row[key] = value.trim();
      }
      if (isMissing(value,plan.markers??true)) {
        blanks++;
        if (value!=null && String(value).trim()) markers++;
      }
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
      counts.placeholders += markers;
      incomplete.add(index);
      if (standardize || plan.missing==='fill') {
        for (const key of fields) if (isMissing(row[key],plan.markers??true)) row[key]=null;
      }
    }
    data.push(row);
    indexes.push(index);
  }
  seen.clear();
  // Check identity before incomplete records are discarded. Otherwise a missing
  // field in one version would implicitly select the other version as correct.
  const review:Review = standardize || plan.hold
    ? validate(dataset,fields,data,indexes,plan.dateOrder??'auto',standardize,plan.missing==='fill')
    : {findings:[],conflicts:0,normalized:0,retail:false};
  const held=new Set<number>();
  for (const finding of review.findings) {
    finding.included=!(plan.missing==='remove' && incomplete.has(finding.index)) &&
      (!plan.hold || !!(plan.reconcile && finding.eligible));
    if (!finding.included) held.add(finding.index);
  }
  let kept=0;
  for (let i=0;i<data.length;i++) {
    if (incomplete.has(indexes[i]) && plan.missing==='remove') continue;
    if (plan.hold && held.has(indexes[i])) { counts.held++; continue; }
    data[kept++]=data[i];
  }
  data.length=kept;
  if (plan.missing === 'fill' && counts.missing) {
    for (const key of fields) {
      if (!data.some(r => r[key]==null)) continue;
      const valid = data.map(r => r[key]).filter(v => v!=null);
      const profile = dataset.profiles[key];
      let replacement: string | number = 'Unknown';
      if (profile?.semanticRole !== 'entity_id' && valid.length && valid.every(v => Number.isFinite(numericValue(v)))) {
        const sorted = valid.map(numericValue).sort((a,b) => a-b);
        replacement = (sorted[Math.floor((sorted.length-1)/2)] + sorted[Math.floor(sorted.length/2)]) / 2;
      }
      for (const row of data) if (row[key]==null) row[key] = replacement;
    }
  }
  return { data, fields, counts, review };
}

export function prepare(dataset: Dataset, plan: CleaningPlan, formulas: FormulaColumn[] = dataset.formulas ?? []): Dataset {
  return applyPrepared(dataset, plan, clean(dataset,plan), formulas);
}

export function applyPrepared(dataset:Dataset, plan:CleaningPlan, preview:ReturnType<typeof clean>, formulas:FormulaColumn[]=dataset.formulas??[]) {
  const { fields, counts, review }=preview;
  const data=formulas.length ? preview.data.map(row=>({...row})) : preview.data;
  if (!data.length) throw Error('No rows would remain. Review your cleanup settings.');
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
    cleaningPlan: plan, reviewSummary:{held:counts.held,flagged:review.findings.length,conflicts:review.conflicts}, formulas, data, columns, columnCount: columns.length, rowCount: data.length,
    ...profileEntireDataset(data, columns, dataset.detectedDomain.domain),
  };
}
