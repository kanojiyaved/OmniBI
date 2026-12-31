import { describe, expect, it } from 'vitest';
import { createSampleDataset } from '../core/parser/createDataset';
import { applyGlobalFilters } from '../core/filters/filterEngine';
import { clean, defaults, original, prepare } from '../core/model/prepare';
import { asNumber, calendarDay } from '../core/model/normalize';
import { dashboardKPIs, inspect } from '../workspace/analytics';
import { detectTheme } from '../workspace/themes';

const csv = (csvContent:string) => createSampleDataset({
  id:'sample',name:'Sheet',domain:'general',description:'Test data',csvContent,
});
const sales = csv([
  'transaction_id,order_date,customer_id,region,quantity,unit_price_inr,discount_pct,unit_cost_inr,net_sales_inr,gross_profit_inr,returned',
  'T1,31/01/2024,C1,South,2 units,100,10,60,180,60,yes',
  'T2,02-29-2024,C1,south,1,30,0,40,30,-10,n',
  'T3,2024-01-23,C2,South,3,40,0,30,120,30,true',
].join('\n'));
const [a,b,c] = sales.data;
const raw = (...rows:typeof sales.data) => ({...sales,rawRows:rows});

describe('Cleaning and transaction review',()=>{
  it('retains losses and zero discounts, standardizes values, and preserves source rows',()=>{
    const ds=raw(a,b,c,c,{...a,transaction_id:'T4',region:'NA'});
    const copy=JSON.stringify(ds.rawRows);
    const preview=clean(ds,defaults);
    expect(preview.counts).toMatchObject({duplicates:1,incomplete:1,placeholders:1,held:0});
    expect(preview.data[0]).toMatchObject({quantity:2,returned:true,order_date:'2024-01-31'});
    expect(preview.data[1]).toMatchObject({discount_pct:0,gross_profit_inr:-10,region:'South',returned:false});
    expect(clean(ds,{...defaults,markers:false}).data).toHaveLength(4);
    expect(JSON.stringify(ds.rawRows)).toBe(copy);
    expect(prepare(prepare(ds,defaults),original).data).toEqual(ds.rawRows);
  });

  it('holds both versions by default and only resolves a single complete candidate on request',()=>{
    const ds=raw(a,{...a,net_sales_inr:30000},b,{...b,region:'West'},c);
    const preview=clean(ds,defaults);
    expect(preview.review.conflicts).toBe(2);
    expect(preview.counts.held).toBe(4);
    expect(preview.data.map(r=>r.transaction_id)).toEqual(['T3']);
    expect(clean(ds,{...defaults,reconcile:true}).data.map(r=>r.transaction_id)).toEqual(['T1','T3']);
    const incomplete=raw({...a,region:null},{...a,gross_profit_inr:90},b);
    expect(clean(incomplete,{...defaults,reconcile:true}).data).toHaveLength(1);
  });

  it('checks financial arithmetic and never fills a missing amount into a verified sale',()=>{
    const preview=clean(raw({...a,gross_profit_inr:61},{...b,quantity:-1},{...c,net_sales_inr:null}),{...defaults,missing:'fill'});
    expect(preview.data).toHaveLength(0);
    expect(preview.review.findings.flatMap(f=>f.reasons)).toEqual(expect.arrayContaining([
      'Gross profit mismatch','Nonpositive quantity','Missing financial input',
    ]));
  });

  it('keeps legitimate line items sharing an order ID and counts each order once',()=>{
    const ds=prepare(csv('order_id,customer_id,net_sales_inr,returned\nA,X,30,y\nA,X,20,true\nB,Y,50,no'),defaults);
    expect(ds.rowCount).toBe(3);
    const model=inspect(ds);
    expect(model.indicators.find(m=>m.name==='Return rate')?.calc(ds.data)).toBe(50);
    expect(model.indicators.find(m=>m.name==='Avg. order value')?.calc(ds.data)).toBe(50);
  });

  it('computes the eight dashboard and export measures from the same rows',()=>{
    const ds=prepare(sales,defaults);
    const summary=dashboardKPIs(inspect(ds),ds.data);
    expect(summary.filter(k=>k.aggregation==='ratio').map(k=>k.label)).toEqual(['Avg. order value','Gross margin','Return rate']);
    expect(summary.map(k=>k.value)).toEqual([330,80,3,110,24.24,6,2,66.67]);
  });

  it('parses amounts and unambiguous dates without accepting numeric fragments or rollover dates',()=>{
    expect(asNumber('₹1,25,000.25')).toBe(125000.25);
    expect(asNumber('4 units for 6')).toBeNaN();
    expect(calendarDay('2024-02-30')).toBe('');
    expect(calendarDay('03/04/2024')).toBe('2024-04-03');
    expect(calendarDay('03/04/2024','mdy')).toBe('2024-03-04');
    expect(calendarDay(45292)).toBe('2024-01-01');
  });

  it('keeps source calendar days consistent between filtering and grouping',()=>{
    const rows=[{date:'2024-01-01T00:15:00+05:30'},{date:'2023-12-31T23:00:00-05:00'}];
    expect(applyGlobalFilters(rows,{dateRange:{start:'2024-01-01',end:'2024-01-01'},categoricalFilters:{},
      activeCrossFilter:null,numericRanges:{},searchQuery:''})).toEqual([rows[0]]);
  });
});

describe('Automatic themes',()=>{
  it.each([
    ['housing',['bedrooms','bathrooms','listingPrice','Mortgage']],
    ['finance',['Account Balance','Credit','Debit']],
    ['finance',['Open','High','Low','Close','Volume']],
    ['retail',sales.columns],
    ['education',['Grade','Student ID','Score']],
    ['nature',['Rainfall','WindSpeed']],
    ['healthcare',['Patient ID','Diagnosis']],
    ['people',['Employee ID','Salary']],
    ['technology',['Uptime','CPU']],
    ['marketing',['Campaign','Clicks']],
    ['logistics',['Warehouse','Shipment ID']],
    ['general',['Color','Size']],
  ] as const)('recognizes %s from original headers without using calculated fields', (expected,fields)=>{
    expect(detectTheme({...sales,detectedDomain:{...sales.detectedDomain,domain:'general'},sourceColumns:[...fields],columns:['Assets','Debit','Credit']})).toBe(expected);
  });

  it('uses average listing price and size for property data without relying on the theme',()=>{
    const ds=csv('Bedrooms,Listing Price USD,Square Feet\n2,150000,950\n3,250000,1150\n4,320000,1250');
    const first=inspect(ds).cards[0];
    expect(first.name).toBe('Avg. Listing Price USD');
    expect(first.calc(ds.data)).toBe(240000);
  });
});
