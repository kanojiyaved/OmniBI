import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import * as XLSX from 'xlsx';
import App from '../App';
import { DataImportPage } from '../pages/DataImportPage';
import { OverviewPage } from '../pages/OverviewPage';
import { createDataset, createSampleDataset } from '../core/parser/createDataset';
import { parseUploadedFile } from '../core/parser/universalParser';
import { buildDynamicKPIRegistry } from '../core/metrics/kpiRegistry';
import { computeMoMGrowth } from '../core/metrics/metricEngine';
import { processChartData } from '../core/charts/chartDataProcessor';
import { recommendChartsForDataset } from '../core/charts/chartRecommender';
import { useAppStore } from '../store/useAppStore';
import { SAMPLE_DATASETS } from '../data/sampleDatasets';

const csv = `Order ID,Order Date,Revenue,Profit,Region,Status
A,2026-01-04,100,10,North,Open
B,2025-12-20,200,30,South,Closed
A,2026-01-01,200,20,North,Open
C,2025-10-02,700,60,South,Closed`;
const file = () => new File([csv], 'orders.csv', { type: 'text/csv' });
const state = useAppStore.getState;

beforeEach(() => useAppStore.setState(useAppStore.getInitialState(), true));

describe('Recovered import and analytics workflow', () => {
  it('opens a fully profiled dashboard from the upload dialog', async () => {
    render(<App />);
    fireEvent.click(screen.getByText('Import data'));
    fireEvent.click(screen.getByText('Try a sample dataset'));
    fireEvent.click(await screen.findByText(SAMPLE_DATASETS[0].name));
    fireEvent.click(screen.getByText('Create dashboard'));
    expect(await screen.findByText('KPI details')).toBeInTheDocument();
    const dataset = state().datasets[0];
    expect(dataset.quality.overallScore).toBe(88);
    expect(dataset.semanticMappings.TotalSales.role).toBe('primary_metric');
    expect(dataset.understandingReport).toBeDefined();
    const metrics = Object.fromEntries(state().kpis.map(k => [k.id, k.value]));
    expect(metrics).toMatchObject({
      sales_orders: 20, sales_revenue: 18046.51, sales_profit: 4473.1,
      sales_profit_margin: 24.79, sales_aov: 902.33,
    });
    expect(state().charts.length).toBeGreaterThan(4);
    expect(state().charts.some(c => c.xAxisColumn === 'Region')).toBe(true);
    expect(state().charts.some(c => c.xAxisColumn === 'OrderID')).toBe(false);
  });

  it('previews a CSV, imports every row and opens the filtered registry', async () => {
    render(<App />);
    fireEvent.click(screen.getByText('Import data'));
    const modal = await screen.findByRole('dialog');
    fireEvent.change(modal.querySelector('input[type=file]')!, { target: { files: [file()] } });
    fireEvent.click(await screen.findByText('Create dashboard'));
    expect(state().datasets[0].rowCount).toBe(4);
    fireEvent.click(screen.getByText('Filters'));
    const filters = within(screen.getByRole('dialog'));
    fireEvent.change(filters.getByLabelText('Column'), {target:{value:'Region'}});
    fireEvent.click(filters.getByLabelText('North'));
    fireEvent.click(filters.getByText('Apply filters'));
    expect(state().getFilteredData()).toHaveLength(2);
    fireEvent.click(screen.getByText('KPI details'));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText('Distinct [Order ID]')).toBeInTheDocument();
    expect(dialog.getByText('1')).toBeInTheDocument();
    expect(state().kpis.find(k=>k.id==='sales_orders')?.aggregation).toBe('unique_count');
  });

  it('imports the chosen worksheet and preserves Excel month boundaries', async () => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['Cover']]), 'Cover');
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
      ['Order ID', 'Order Date', 'Revenue', 'Region'],
      ['A', new Date(2026, 0, 1), 100, 'North'],
      ['B', new Date(2026, 1, 1), 250, null],
    ]), 'Sales');
    const excel = new File([XLSX.write(workbook, { type: 'array', bookType: 'xlsx' })], 'orders.xlsx');
    const onDatasetLoaded = vi.fn();
    const { container } = render(<DataImportPage onDatasetLoaded={onDatasetLoaded} />);
    fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [excel] } });
    fireEvent.change(await screen.findByRole('combobox'), { target: { value: 'Sales' } });
    fireEvent.click(screen.getByText('Import selected sheets'));
    await screen.findByText('Imported 1 dataset(s).');
    expect(onDatasetLoaded).toHaveBeenCalledOnce();
    const dataset = state().datasets[0];
    expect(dataset.activeSheet).toBe('Sales');
    expect(dataset.data[0]['Order Date']).toBe('2026-01-01');
    expect(dataset.quality.missingCellsCount).toBe(1);
    expect(dataset.semanticMappings.Revenue.role).toBe('primary_metric');
    render(<App/>);
    fireEvent.click(screen.getByText('Import data'));
    const modal = within(screen.getByRole('dialog'));
    fireEvent.change(document.querySelector('dialog input[type=file]')!, {target:{files:[excel]}});
    fireEvent.change(await modal.findByLabelText('Worksheet'), {target:{value:'Sales'}});
    fireEvent.click(await modal.findByText('Create dashboard'));
    await waitFor(()=>expect(state().datasets.at(-1)?.rowCount).toBe(1));
    expect(state().datasets.at(-1)?.rawRows).toHaveLength(2);
  });

  it('counts orders once, groups calendar months and honors filters in chat', async () => {
    const dataset = createDataset(await parseUploadedFile(file()));
    state().addDataset(dataset);
    const metrics = Object.fromEntries(buildDynamicKPIRegistry(dataset).metrics.map(m => [m.metricId, m.calculatedValue]));
    expect(metrics).toMatchObject({ sales_orders: 3, sales_aov: 400, sales_revenue_growth: 50 });
    const status = state().charts.find(c => c.xAxisColumn === 'Status')!;
    expect(processChartData(dataset.data, status).chartData).toContainEqual({ Status: 'Open', count: 2 });
    state().setCategoricalFilter('Region', ['North']);
    await state().executeAiQuery('What is my total revenue?');
    expect(state().chatMessages.at(-1)?.content).toContain('300');
    await state().executeAiQuery('How many orders?');
    expect(state().chatMessages.at(-1)?.insights?.metricsHighlighted?.[0].value).toBe('1');
    state().setCategoricalFilter('Region', ['Nowhere']);
    await state().executeAiQuery('What is my total revenue?');
    expect(state().chatMessages.at(-1)?.content).toContain('No rows match');
    render(<OverviewPage />);
    expect(screen.getByText(/No rows match the current filters/)).toBeInTheDocument();
    expect(dataset.rowCount).toBe(4);
  });

  it('does not invent growth when the prior month is missing or zero', () => {
    const current = { date: '2026-03-01', amount: 200 };
    for (const date of ['bad', '2026-01-01', '2026-03-02', '2026-02-30']) {
      expect(computeMoMGrowth([current, { date, amount: 100 }], 'amount', 'date').growthPct).toBeNull();
    }
    expect(computeMoMGrowth([current, { date: '2026-02-01', amount: 0 }], 'amount', 'date').growthPct).toBeNull();
  });

  it('refreshes chart and KPI state when replacing or deleting datasets', async () => {
    const sales = createDataset(await parseUploadedFile(file()));
    const other = createSampleDataset(SAMPLE_DATASETS[1]);
    state().addDataset(sales);
    state().replaceDataset(sales.id, { ...other, id: sales.id });
    expect(state().charts).toEqual(recommendChartsForDataset(other));
    state().deleteDataset(sales.id);
    expect(state().charts).toEqual([]);
    expect(state().kpis).toEqual([]);
  });

  it.each(SAMPLE_DATASETS)('renders the $domain benchmark with its own profiles', sample => {
    const dataset = createSampleDataset(sample);
    state().addDataset(dataset);
    expect(Object.keys(dataset.semanticMappings)).toEqual(dataset.columns);
    expect(state().kpis.length).toBeGreaterThan(0);
    expect(state().charts.length).toBeGreaterThan(0);
    render(<App />);
    expect(screen.getByText('KPI details')).toBeInTheDocument();
  });
});
