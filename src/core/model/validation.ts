import type { Dataset } from '../../types';
import type { Row } from './prepare';
import { asFlag, asNumber, calendarDay, DateOrder, fieldKey, isMissing } from './normalize';

export type Finding = { index:number; reasons:string[]; eligible?:boolean; included?:boolean };
export type Review = { findings:Finding[]; conflicts:number; normalized:number; transaction?:string; retail:boolean };

const labels=/^(?:city|state|region|country|saleschannel|channel|productcategory|category|paymentmethod|orderstatus|currency|productname)$/;
const numbers=/^(?:quantity|qty|units|unitssold|discountpct|discountpercent|discountpercentage|deliverydays|customerrating|(?:unitprice|unitcost|netsales|grossprofit|revenue|sales|profit)(?:inr|usd|eur|gbp)?)$/;
const returnField=/^(?:returned|isreturned|returnflag)$/;
const invalidLabel=/^(?:invalid|unmapped|other[_ ]value|\?+)$/i;

function modes(counts:Map<string,Map<string,number>>, threshold:number, minimum:number) {
  const result=new Map<string,string>();
  for (const [key,variants] of counts) {
    let total=0, best=0, winner='';
    for (const [name,n] of variants) {
      total+=n;
      if (n>best) { best=n; winner=name; }
    }
    if (best>=minimum && best>=threshold*total) result.set(key,winner);
  }
  return result;
}

function tally(counts:Map<string,Map<string,number>>,key:string,value:string) {
  const variants=counts.get(key) ?? new Map<string,number>();
  variants.set(value,(variants.get(value)??0)+1);
  counts.set(key,variants);
}

// Only flag rare, one-character variants of overwhelmingly common labels.
// The reviewer retains the original spelling. Never merge arbitrary product IDs.
function suspectLabels(freq:Map<string,number>) {
  const result=new Set<string>();
  if (freq.size>300) return result;
  for (const [word,n] of freq) {
    if (word.length<3 || word.length>80) continue;
    for (const [other,count] of freq) {
      if (word.length!==other.length || count<100 || count<50*n) continue;
      let distance=0;
      for (let i=0; i<word.length && distance<2; i++) if (word[i]!==other[i]) distance++;
      if (distance===1) { result.add(word); break; }
    }
  }
  return result;
}

function extremeLimit(rows:Row[],col:string) {
  const values:number[]=[];
  for (const row of rows) {
    const n=asNumber(row[col]);
    if (Number.isFinite(n)) values.push(Math.abs(n));
  }
  if (values.length<100) return Infinity;
  values.sort((a,b)=>a-b);
  const upper=values[Math.floor(values.length*.75)];
  const range=upper-values[Math.floor(values.length*.25)];
  return upper+30*Math.max(range,upper*.1,1);
}

export function validate(ds:Dataset, fields:string[], rows:Row[], indexes:number[], order:DateOrder, normalize:boolean, filling=false):Review {
  const keys=fields.map(fieldKey);
  const find=(pattern:RegExp)=>fields[keys.findIndex(k=>pattern.test(k))];
  const transaction=find(/^(transaction|txn)id$/);
  const quantity=find(/^(quantity|qty|units|unitssold)$/);
  const price=find(/^unitprice(inr|usd|eur|gbp)?$/);
  const cost=find(/^unitcost(inr|usd|eur|gbp)?$/);
  const discount=find(/^discount(pct|percent|percentage)$/);
  const sales=find(/^netsales(inr|usd|eur|gbp)?$/);
  const profit=find(/^grossprofit(inr|usd|eur|gbp)?$/);
  const currency=find(/^currency$/);
  const expectedCurrency=sales && fieldKey(sales).match(/(inr|usd|eur|gbp)$/)?.[1];
  const rating=find(/^customerrating$/), delivery=find(/^deliverydays$/);
  const email=find(/^email(address)?$/);
  const city=find(/^city$/), state=find(/^state$/), region=find(/^region$/);
  // Restrict pricing assumptions to an explicit transactional sales schema.
  const retail=!!(transaction && quantity && price && sales);
  const reasons=new Map<number,Set<string>>();
  let normalized=0;
  function flag(i:number,reason:string) {
    const list=reasons.get(i) ?? new Set<string>();
    list.add(reason);
    reasons.set(i,list);
  }
  function assign(row:Row,col:string,value:unknown) {
    if (normalize && value!==row[col]) { row[col]=value; normalized++; }
  }

  const conflicts=new Set<string>();
  if (transaction) {
    const first=new Map<string,number>();
    rows.forEach((row,i)=>{
      const id=String(row[transaction]??'').trim();
      if (!id) { flag(i,'Missing transaction ID'); return; }
      const prior=first.get(id);
      if (prior===undefined) first.set(id,i);
      else if (fields.some(c=>row[c]!==rows[prior][c])) conflicts.add(id);
    });
    rows.forEach((row,i)=>{
      if (conflicts.has(String(row[transaction]??'').trim())) flag(i,'Conflicting transaction ID');
    });
  }

  fields.forEach((col,j)=>{
    const key=keys[j], profile=ds.profiles[col];
    if (labels.test(key)) {
      const variants=new Map<string,Map<string,number>>();
      const freq=new Map<string,number>();
      for (const row of rows) {
        const value=row[col];
        if (typeof value!=='string') continue;
        const lower=value.toLowerCase();
        tally(variants,lower,value);
        freq.set(lower,(freq.get(lower)??0)+1);
      }
      const canonical=modes(variants,0,1);
      const suspect=retail && key!=='productname' ? suspectLabels(freq) : new Set<string>();
      rows.forEach((row,i)=>{
        const value=row[col];
        if (typeof value!=='string') return;
        const lower=value.toLowerCase();
        assign(row,col,canonical.get(lower)??value);
        if (invalidLabel.test(value)) flag(i,'Unmapped label');
        if (suspect.has(lower)) flag(i,'Possible misspelling');
      });
      return;
    }
    const isDate=profile?.inferredType==='date' || /^(?:order|transaction|sale|sales|purchase|invoice|ship|delivery)?date$/.test(key);
    const isNumber=numbers.test(key);
    const isFlag=returnField.test(key) || (profile?.inferredType==='boolean' && /^(is|has|flag)/.test(key));
    if (!isDate && !isNumber && !isFlag) return;
    rows.forEach((row,i)=>{
      const value=row[col];
      if (value==null || value==='') return;
      if (isDate) {
        const day=calendarDay(value,order);
        if (!day) flag(i,'Invalid date');
        else if (!/^\d{4}-\d{2}-\d{2}[T ]/.test(String(value))) assign(row,col,day);
      } else if (isFlag) {
        const flagValue=asFlag(value);
        if (flagValue===undefined) flag(i,'Invalid boolean');
        else assign(row,col,flagValue);
      } else {
        const n=asNumber(value);
        if (!Number.isFinite(n)) flag(i,'Invalid number');
        else if (retail || /\s+units?$/i.test(String(value))) assign(row,col,n);
      }
    });
  });

  if (retail) {
    const operands=[quantity,price,cost,discount,sales,profit].filter(Boolean);
    const limits=[quantity,price,cost,sales,profit,delivery].filter(Boolean).map(col=>({col,limit:extremeLimit(rows,col)}));
    const relationships=[ [city,state], [state,region] ].filter(([from,to])=>from && to);
    for (const [from,to] of relationships) {
      const counts=new Map<string,Map<string,number>>();
      for (const row of rows) if (row[from] && row[to]) tally(counts,row[from],row[to]);
      const expected=modes(counts,.95,20);
      rows.forEach((row,i)=>{
        if (row[to] && expected.has(row[from]) && expected.get(row[from])!==row[to]) flag(i,'Geography mismatch');
      });
    }
    rows.forEach((row,i)=>{
      const q=asNumber(row[quantity]), p=asNumber(row[price]), amount=asNumber(row[sales]);
      const d=discount?asNumber(row[discount]):NaN;
      const unitCost=cost?asNumber(row[cost]):NaN;
      // A median cannot establish a transaction's actual sales or profit.
      if (filling && operands.some(c=>row[c]==null)) flag(i,'Missing financial input');
      if (q<=0) flag(i,'Nonpositive quantity');
      if (p<0 || unitCost<0 || amount<0 || (delivery && asNumber(row[delivery])<0)) flag(i,'Negative price, cost, sales or days');
      if (d<0 || d>100) flag(i,'Discount outside 0–100%');
      if (rating && (asNumber(row[rating])<1 || asNumber(row[rating])>5)) flag(i,'Rating outside 1–5');
      if (email && row[email] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(row[email]).replace(/^'@/,'@'))) flag(i,'Invalid email');
      if (currency && expectedCurrency && row[currency] && String(row[currency]).toLowerCase()!==expectedCurrency) flag(i,'Currency mismatch');
      if (limits.some(({col,limit})=>Math.abs(asNumber(row[col]))>limit)) flag(i,'Extreme value');
      // A missing operand yields NaN and cannot establish a mismatch.
      if (Math.abs(amount-q*p*(1-d/100))>.0100001) flag(i,'Net sales mismatch');
      if (profit && Math.abs(asNumber(row[profit])-(amount-q*unitCost))>.0100001) flag(i,'Gross profit mismatch');
    });
  }
  // A candidate is proposed only when exactly one complete version passes
  // every other check. Applying the proposal is an explicit user choice.
  const candidates=new Map<string,number|null>();
  if (retail && discount && profit && cost && conflicts.size) {
    for (const [i,issues] of reasons) {
      if (issues.size!==1 || !issues.has('Conflicting transaction ID')) continue;
      if (fields.some(c=>isMissing(rows[i][c]))) continue;
      const id=String(rows[i][transaction]).trim();
      candidates.set(id,candidates.has(id)?null:i);
    }
  }
  const findings:Finding[]=[];
  rows.forEach((_,i)=>{
    const issues=reasons.get(i);
    if (issues) findings.push({index:indexes[i],reasons:[...issues],eligible:!!transaction && candidates.get(String(rows[i][transaction]).trim())===i});
  });
  return { findings, conflicts:conflicts.size, normalized, transaction, retail };
}
