import { beforeEach, describe, it, expect } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import * as XLSX from 'xlsx';
import App from '../App';
import { clean, defaults, original, prepare } from '../core/model/prepare';
import { compileFormula, fromPrompt } from '../core/model/formula';
import { createSampleDataset } from '../core/parser/createDataset';
import { dashboardKPIs, inspect, ordered, change, histogram } from '../workspace/analytics';
import { exportToExcel } from '../core/export/exportEngine';
import { readFileAsArrayBuffer } from '../core/parser/universalParser';
import { useAppStore } from '../store/useAppStore';

const orders = () => createSampleDataset({
  name:'Orders', id:'test', domain:'sales', description:'',
  csvContent: `Order ID,Region,Sales,Cost,Order Date
A, North ,100,75,2026-02-10
A,North,100,75,2026-02-10
B,South,300,120,2026-03-02
C,East,NULL,65,2026-03-03`,
});
const store = useAppStore.getState;
beforeEach(()=>useAppStore.setState(useAppStore.getInitialState(),true));

describe('Preparation and data model',()=>{
  it('normalizes whitespace before deduplication and leaves source values intact',()=>{
    const ds = orders();
    const result = clean(ds,defaults);
    expect(result.counts).toMatchObject({trimmed:1,duplicates:1,incomplete:1,missing:1});
    expect(result.data).toHaveLength(2);
    expect(result.data[0].Region).toBe('North');
    expect(ds.data[0].Region).toBe(' North ');
    expect(prepare(prepare(ds,defaults),original).data).toEqual(ds.data);
  });
  it('fills missing measures with a median and prevents an empty dashboard',()=>{
    const ds = orders();
    expect(prepare(ds,{...defaults,missing:'fill'}).data[2].Sales).toBe(200);
    expect(()=>prepare({...ds,rawRows:[ds.data[3]]},defaults)).toThrow('No rows');
  });
  it('applies dependent formulas again when restoring source rows',()=>{
    const ds=orders();
    const result=prepare(ds,defaults,[
      fromPrompt('Calculate profit',ds.columns),
      fromPrompt('Calculate profit margin',[...ds.columns,'Profit']),
    ]);
    expect(result.data[0]['Profit margin %']).toBe(25);
    expect(result.data[1]['Profit margin %']).toBe(60);
    expect(result.profiles.Profit.sum).toBe(205);
    expect(result.rawRows![0]).not.toHaveProperty('Profit');
    const restored=prepare(result,original);
    expect(restored.data).toHaveLength(4);
    expect(restored.data[3]['Profit margin %']).toBeNull();
    expect(()=>prepare(ds,defaults,[{name:'region',expression:'1'}])).toThrow('unique');
  });
  it('generates the exported KPI sheet from the cards for the filtered rows',async()=>{
    const ds=prepare(orders(),defaults);
    const model=inspect(ds);
    expect(change(ordered(ds.data,model.date,'Monthly'),model.cards[0])).toBe(200);
    const rows=ds.data.slice(0,1);
    const kpis=dashboardKPIs(model,rows);
    const file=exportToExcel(rows,kpis,ds);
    const wb=XLSX.read(await readFileAsArrayBuffer(file));
    const summary:any[]=XLSX.utils.sheet_to_json(wb.Sheets['Executive KPIs']);
    expect(summary.map(r=>r['Calculated Value'])).toEqual([100,1,100,75]);
  });
});

describe('Local calculated columns',()=>{
  const row={'Order Date':'2026-02-01',Quantity:4,'Unit price':25,Sales:100,Cost:75,Customer:' India '};
  const fields=Object.keys(row);
  it.each([
    ['Multiply Quantity by Unit price',100],
    ['Subtract Cost from Sales',25],
    ['Year of Order Date',2026],
    ['If Sales is above 75, "Big" else "Small"','Big'],
    ['Calculate profit margin',25],
    ['10% of Sales',10],
    ['Increase Sales by 10%',110],
    ['Unit price * Quantity',100],
    ['Create a column called Value = [Quantity] * [Unit price]',100],
  ])('interprets %s',(prompt,expected)=>{
    const result = compileFormula(fromPrompt(String(prompt),fields).expression,fields)(row);
    if (typeof expected === 'number') expect(result).toBeCloseTo(expected);
    else expect(result).toBe(expected);
  });
  it('handles nested functions, operator precedence, names and blank denominators',()=>{
    const run=(text:string)=>compileFormula(text,fields)(row);
    expect(run('IF([sales] >= 100 && [Cost] < 80, UPPER(TRIM([Customer])) & "!", "")')).toBe('INDIA!');
    expect(run('2 + 3 * 5')).toBe(17);
    expect(run('DIVIDE([Sales], 0)')).toBeNull();
    expect(run('COALESCE(DIVIDE([Sales], 0), -1)')).toBe(-1);
    expect(run('DIVIDE([Sales], 0, 0)')).toBe(0);
    expect(run('ROUND(-2.5, 0)')).toBe(-3);
  });
  it.each(['[Unknown]','1 +','IF(1)','CALCULATE([Sales])','[Cost].toString()','[Cost] [Sales]'])('rejects invalid syntax %s',text=>{
    expect(()=>compileFormula(text,fields)).toThrow();
  });
  it('shows a calculated column first and undoes it in the explorer',()=>{
    store().addDataset(prepare(orders(),defaults));
    render(<App/>);
    fireEvent.click(screen.getByRole('button',{name:'New column'}));
    const dialog=within(screen.getByRole('dialog'));
    fireEvent.change(dialog.getByLabelText('Describe your calculation'),{target:{value:'Calculate profit'}});
    fireEvent.click(dialog.getByText('Generate'));
    expect(dialog.getByLabelText('DAX expression')).toHaveValue('[Sales] - [Cost]');
    fireEvent.click(dialog.getByText('Create column'));
    expect(store().datasets[0].columns.at(-1)).toBe('Profit');
    expect(screen.getAllByRole('columnheader')[1]).toHaveTextContent('Profit');
    fireEvent.click(screen.getByText('Undo column'));
    expect(store().datasets[0].columns).not.toContain('Profit');
  });
});


describe('Dashboard charts',()=>{
  it('bins signed values, empty ranges and the inclusive maximum exactly once',()=>{
    const rows=[-3,-3,-3,4,5,null,'', 'invalid'].map(Net=>({Net}));
    expect(histogram(rows,'Net')).toEqual([
      {low:-3, high:0, inclusive:false, value:3},
      {low:0, high:3, inclusive:false, value:0},
      {low:3, high:5, inclusive:true, value:2},
    ]);
    expect(histogram(rows,'Missing')).toEqual([]);
    const fractions = [0.1,0.2,0.3,0.4,0.5,0.7].map(Net=>({Net}));
    expect(histogram(fractions,'Net').map(b=>[b.low,b.value])).toEqual([[0.1,2],[0.3,2],[0.5,2]]);
    expect(histogram([{Net:1.25},{Net:'1.25'}],'Net')).toEqual([{low:1.25,high:1.25,inclusive:true,value:2}]);
  });
  it('uses the selected chart across tabs and cross-filters from a treemap tile',()=>{
    store().addDataset(prepare(orders(),defaults));
    render(<App/>);
    fireEvent.click(screen.getByRole('button',{name:'Histogram'}));
    expect(screen.getByText('Rows per range')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Treemap'}));
    fireEvent.click(screen.getByText('Data explorer'));
    fireEvent.click(screen.getByText('Dashboard'));
    expect(screen.getByRole('button',{name:'Histogram'})).toHaveAttribute('aria-pressed','true');
    fireEvent.click(screen.getByRole('button',{name:/South · 300 · 75.0%/}));
    expect(store().getFilteredData().map(r=>Number(r.Sales))).toEqual([300]);
    fireEvent.click(screen.getByText('Clear all'));
    expect(store().getFilteredData()).toHaveLength(2);
    fireEvent.change(screen.getByLabelText('Trend metric'),{target:{value:'Rows'}});
    expect(screen.queryByRole('button',{name:'Histogram'})).not.toBeInTheDocument();
  });
  it('uses signed bars for losses and avoids shares of averages',()=>{
    const ds=createSampleDataset({name:'Service', id:'signed', domain:'sales',description:'',
      csvContent:`Date,Team,Net,Temperature
2026-01-05,Lab,90,20
2026-02-06,Support,-15,0
2026-03-07,Lab,50,20`});
    store().addDataset(ds);
    const {container}=render(<App/>);
    expect(container.querySelector('.track .negative')).toBeInTheDocument();
    expect(screen.queryByRole('button',{name:'Donut'})).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Trend metric'),{target:{value:'Temperature'}});
    expect(screen.queryByRole('button',{name:'Donut'})).not.toBeInTheDocument();
  });
});
