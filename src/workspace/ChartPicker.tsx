import { ChartArea, ChartBar, ChartColumn, ChartLine, ChartScatter, Donut, LayoutPanelLeft } from 'lucide-react';

const icons = {
  Area: ChartArea, Line: ChartLine, Columns: ChartColumn,
  Histogram: () => <svg className="lucide" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M2 20V12H6V20ZM7 20V4H11V20ZM12 20V8H16V20ZM17 20V15H21V20Z"/>
  </svg>,
  Donut, Treemap: LayoutPanelLeft, Bars: ChartBar, Dots: ChartScatter,
};
export type Charts = {
  trend?: 'Area'|'Line'|'Columns'|'Histogram';
  distribution?: 'Donut'|'Treemap'|'Bars'|'Dots';
  ranking?: 'Bars'|'Dots';
};

export function ChartPicker<T extends keyof typeof icons>({title, value, options, onChange}: {
  title:string; value:T; options:readonly T[]; onChange:(value:T)=>void;
}) {
  if (options.length < 2) return null;
  return <div className="chart-picker" role="group" aria-label={title}>
    {options.map(name=>{
      const Icon:React.ElementType = icons[name];
      return <button key={name} aria-label={name} aria-pressed={name===value} data-tip={name}
        onClick={()=>onChange(name)}><Icon/></button>;
    })}
  </div>;
}
