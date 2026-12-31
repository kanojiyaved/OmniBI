import { createSampleDataset } from '../core/parser/createDataset';

// Deterministic example transactions. All visuals aggregate the rows shown in the explorer.
export function retailDemo() {
  const products = [
    ['Electronics', 'Wireless headphones', 'Smart speaker', 'USB-C hub'],
    ['Furniture', 'Ergonomic chair', 'Standing desk', 'Oak bookshelf'],
    ['Clothing', 'Linen shirt', 'Canvas jacket', 'Running shoes'],
    ['Home & living', 'Ceramic vase', 'Table lamp', 'Cotton throw'],
    ['Accessories', 'Leather wallet', 'Travel backpack', 'Canvas tote'],
  ];
  const regions = ['North America', 'Europe', 'Asia Pacific', 'South America', 'Middle East'];
  const rows = ['Order ID,Order Date,Product,Category,Region,Channel,Revenue,Cost,Profit'];
  const volume = [128,168,135,191,171,211,184,228,199,241,220,257];
  const prices = [431,480,451,497,445,551,492,582,521,569,538,589];
  const margins = [.21,.26,.245,.23,.28,.25,.29,.25,.26,.305,.29,.27];
  let seed = 71;
  const next = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let m = 0; m < 12; m++) {
    for (let i = 0; i < volume[m]; i++) {
      const p = next(), r = next();
      const product = products[p < .36 ? 0 : p < .61 ? 1 : p < .79 ? 2 : p < .92 ? 3 : 4];
      const region = regions[r < .34 ? 0 : r < .61 ? 1 : r < .80 ? 2 : r < .92 ? 3 : 4];
      const date = `2025-${String(m + 1).padStart(2,'0')}-${String(1 + Math.floor(i * 28 / volume[m])).padStart(2,'0')}`;
      const sales = Math.round(prices[m] * (.4 + next() * 1.2));
      const profit = Math.round(sales * (margins[m] + next() * .12 - .06));
      rows.push([`ORD-${10000 + rows.length}`, date, product[1 + Math.floor(next() * 3)], product[0], region,
        next() > .4 ? 'Online' : 'In-store', sales, sales - profit, profit].join(','));
    }
  }
  const sample = createSampleDataset({
    name: 'Retail sales', id: 'retail', domain: 'sales', description: 'Example retail orders', csvContent: rows.join('\n'),
  });
  return { ...sample, id: 'retail-example', sample: true };
}
