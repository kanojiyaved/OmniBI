import type { BusinessDomain, Dataset } from '../types';
import { Activity, Boxes, Building2, GraduationCap, Landmark, Layers, Megaphone, Monitor, Store, Trees, Users, Sun } from 'lucide-react';

// The visual identity is independent of the profiler's business rules. Never
// change metric selection or data preparation in response to a theme override.
export const themes = {
  finance: { name:'Finance', icon:Landmark, base:'#07162b', primary:'#73caff', secondary:'#f4c778', other:['#9e98ff','#57ddbc','#f289ac','#97acbf'] },
  housing: { name:'Housing', icon:Building2, base:'#241821', primary:'#ffbc86', secondary:'#89d6ce', other:['#c5a2ff','#f58a9f','#98bbff','#bcaca6'] },
  retail: { name:'Retail', icon:Store, base:'#081d22', primary:'#60e4c4', secondary:'#a99bff', other:['#ffb575','#72bcff','#ff8ba9','#a1b9c9'] },
  nature: { name:'Environment', icon:Trees, base:'#10251e', primary:'#b7e791', secondary:'#7ad6e5', other:['#efb970','#b49aea','#fc9098','#96acaf'] },
  healthcare: { name:'Healthcare', icon:Activity, base:'#082431', primary:'#75e6f1', secondary:'#a1dd91', other:['#f5ad81','#bc9afd','#ff8ba9','#93acc8'] },
  marketing: { name:'Marketing', icon:Megaphone, base:'#251432', primary:'#f49ad5', secondary:'#88dcef', other:['#ffca75','#ac98fb','#86e6b9','#aca4bc'] },
  people: { name:'People', icon:Users, base:'#281921', primary:'#ff9a93', secondary:'#b0a3ff', other:['#efce72','#78d9cb','#96bdff','#b6a7ba'] },
  logistics: { name:'Logistics', icon:Boxes, base:'#1c1e25', primary:'#ffca6c', secondary:'#81c9fa', other:['#d3a1fb','#82e4ad','#ef8d82','#98abb9'] },
  education: { name:'Education', icon:GraduationCap, base:'#181934', primary:'#b9acff', secondary:'#ffca81', other:['#75dba8','#85cafa','#ff98b5','#9da7c2'] },
  technology: { name:'Technology', icon:Monitor, base:'#0c1936', primary:'#92aaff', secondary:'#5ce5d1', other:['#ffcc85','#dd9fff','#ed91a0','#94b5c5'] },
  general: { name:'Universal', icon:Layers, base:'#101e2e', primary:'#96d7f5', secondary:'#bea2ff', other:['#fdb870','#71d7b9','#fc94a8','#98aabd'] },
  classic: { name:'Classic light', icon:Sun, base:'#f5f8f9', primary:'#039779', secondary:'#7461dd', other:['#ef9a32','#439fee','#e06e91','#8da0b3'] },
};
export type Theme = keyof typeof themes;
export type Preference = Theme | 'auto';
const domainThemes: Record<BusinessDomain,Theme> = {
  sales:'retail', ecommerce:'retail', finance:'finance', financial:'finance',
  hr:'people', customer_analytics:'people', marketing:'marketing', healthcare:'healthcare',
  inventory:'logistics', operations:'logistics', supply_chain:'logistics', saas:'technology', general:'general',
};

// Match complete words so that, for example, 'warehouse' is not 'house'.
// File names help with sparse tables, but distinctive columns take priority.
const signals: Partial<Record<Theme, RegExp>> = {
  housing:/\b(housing|real estate|realestate|house|houses|houseprice|saleprice|sqftliving|properties|property|apartments?|bhk|bedrooms?|bathrooms?|sq ?ft|square feet|living area|lot area|year built|listing price|zoning|rent|home value)\b/,
  finance:/\b(finance|financial|accounting|stock price|ticker|portfolio|dividends?|equity|ebitda|loans?|assets?|liabilities|balance|debit|credit|cash ?flow|banking|interest|expenses?|budget|ledger|investment|mortgage|fiscal|income)\b/,
  retail:/\b(orders?|sales|retail|ecommerce|products?|shopping|cart|checkout|discount|store)\b/,
  healthcare:/\b(healthcare|hospital|medical|patients?|diagnosis|treatment|physician|admission|dosage)\b/,
  nature:/\b(environment|weather|forest|forestry|trees?|rainfall|climate|humidity|precipitation|crops?|agriculture|soil|species|wind speed)\b/,
  marketing:/\b(marketing|campaigns?|impressions|clicks|ads?|ctr|roas|ad spend|cpc)\b/,
  education:/\b(education|students?|school|college|university|courses?|gpa|grades?|semester|exam|enrollment)\b/,
  logistics:/\b(logistics|inventory|warehouse|shipments?|supply chain|freight|carrier|fleet|reorder|tracking number)\b/,
  people:/\b(hr|employees?|headcount|attrition|salary|payroll|hire date|recruitment|personnel)\b/,
  technology:/\b(saas|software|subscriptions?|mrr|arr|latency|uptime|bandwidth|server|cpu|technology)\b/,
};
const words = (s:string) => s.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().replace(/[^a-z]+/g,' ').trim();
export function detectTheme(ds: Pick<Dataset,'columns'|'sourceColumns'|'name'|'detectedDomain'>): Theme {
  const fields = (ds.sourceColumns ?? ds.columns).map(words);
  const hint = words(ds.name);
  if (['open','high','low','close'].every(field=>fields.includes(field))) return 'finance';
  const fallback = domainThemes[ds.detectedDomain.domain] ?? 'general';
  let best:Theme = fallback, score = 0;
  for (const [key,signal] of Object.entries(signals)) {
    const matches = fields.filter(c=>signal.test(c)).length;
    const weight = matches*2 + Number(signal.test(hint)) + (key===fallback ? .5 : 0);
    if (weight>score) { score=weight; best=key as Theme; }
  }
  return best;
}

export function themeStyle(key:Theme) {
  const {base,primary,secondary,other} = themes[key];
  return {
    '--base':base, '--series1':primary, '--series2':secondary, '--series3':other[0],
    '--series4':other[1], '--series5':other[2], '--series6':other[3],
  } as React.CSSProperties;
}
