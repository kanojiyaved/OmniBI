import type { Dataset } from '../../types';
import type { SampleDatasetEntry } from '../../data/sampleDatasets';
import { profileEntireDataset } from '../profiler/profilePipeline';
import { parseCSVContent } from './csvParser';
import type { UniversalParseOutput } from './universalParser';

export function createDataset(
  parsed: UniversalParseOutput,
  id = `ds-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
  sample?: SampleDatasetEntry
): Dataset {
  const { data, columns } = parsed.parseResult;
  if (!data.length || !columns.length) {
    throw new Error(`"${parsed.fileName}" contains no readable data rows in the selected sheet.`);
  }
  return {
    id,
    name: sample?.name ?? parsed.fileName.replace(/\.[^.]+$/, ''),
    fileName: parsed.fileName,
    fileSize: parsed.fileSize,
    fileFormat: parsed.fileFormat,
    uploadedAt: new Date().toISOString(),
    rowCount: data.length,
    columnCount: columns.length,
    columns,
    data,
    rawRows: [...data],
    cleaningHistory: [],
    availableSheets: parsed.sheetNames,
    activeSheet: parsed.activeSheet,
    processingStatus: 'ready',
    ...profileEntireDataset(data, columns, sample?.domain),
  };
}

export function createSampleDataset(sample: SampleDatasetEntry): Dataset {
  return createDataset({
    parseResult: parseCSVContent(sample.csvContent),
    fileName: `${sample.domain}-metrics.csv`,
    fileSize: new Blob([sample.csvContent]).size,
    fileFormat: 'csv',
    sheetNames: ['Sheet1'],
    activeSheet: 'Sheet1',
    isExcel: false,
  }, undefined, sample);
}
