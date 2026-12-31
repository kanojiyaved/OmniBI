<h1 align="center">
  <img src="public/omni.svg" width="36" height="36" alt="" align="absmiddle">
  OmniBI
</h1>

<p align="center">
  <strong>Turn Excel and CSV files into interactive dashboards in your browser.</strong><br>
  Clean your data, explore trends, and trace every KPI back to the rows behind it.
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#try-the-demo">Try the demo</a> ·
  <a href="#import-your-data">Import your data</a> ·
  <a href="#calculated-columns">Calculated columns</a> ·
  <a href="#development">Development</a>
</p>

![OmniBI retail dashboard showing revenue, profit, orders, monthly trends, category shares and top products](docs/images/retail-dashboard.png)

## Quick start

Install [Node.js](https://nodejs.org/) with npm and [Git](https://git-scm.com/). The dashboard runs locally without a Python service, account, or API key.

```sh
git clone https://github.com/kanojiyaved/OmniBI.git
cd OmniBI
npm ci
npm run dev
```

Open the address printed by Vite, usually [http://localhost:5173](http://localhost:5173). The **Retail sales** sample opens automatically.

> **Windows tip** — If PowerShell blocks `npm.ps1`, use `npm.cmd ci` and `npm.cmd run dev`.

## Try the demo

**Which electronics product earned the most revenue?** Use the built-in sample to answer this without uploading a file.

1. Select **Electronics** in the **Revenue by Category** chart. The dashboard narrows to 847 of 2,333 orders.
2. Check **Top performers**. The **USB-C hub** leads with **$149,767** in revenue across 294 orders.
3. Open **Data explorer** to inspect the matching orders. Select a column heading to sort, or search across all columns.
4. Return to **Dashboard** and select **Clear all** to restore the full view.

| What you want to see | Where to look |
| --- | --- |
| How a KPI was calculated | Select a KPI card to see its source fields and calculation. |
| How a metric changes over time | Choose a metric in the chart legend and switch between daily, monthly, and quarterly views. |
| How categories compare | Use the chart icons to switch between a donut, treemap, bars, or dots when the data supports them. |
| How individual values are distributed | Choose the histogram for a numeric field. Each column counts rows in a range. |

## Dashboard themes

OmniBI uses the original column names, dataset name, and detected business domain to choose a theme. Select the theme name above the dashboard title to pick a different look, return to **Automatic**, or use **Classic light**. The browser remembers the selection for that dataset.

For example, account balances and debits suggest **Finance**. Bedrooms and square footage suggest **Housing**. Unrecognized tables fall back to **Universal**. Changing the theme preserves the active filters, chart choices, and KPI calculations.

## Import your data

Select **Import data** and drop in an Excel (`.xlsx`, `.xls`), CSV, or TSV file up to **50 MB**. Use the first row for column names. For Excel, choose one worksheet per import.

1. **Review the preview.** Compare source and prepared row counts. By default, OmniBI trims extra spaces and removes empty rows, duplicate rows, and rows with missing values.
2. **Choose how to handle gaps.** Keep missing values, remove incomplete rows, or fill gaps with the median for eligible numeric columns and `Unknown` for other fields.
3. Select **Create dashboard**. Open **Data prep** to review column types, missing cells, and potential outliers. You can change the cleanup settings or select **Restore source rows**.

### Check the numbers before sharing

- Turn off the extra missing-value markers if `NA`, `None`, `Unknown` or `-` are meaningful labels. For ambiguous dates, **Auto** reads `03/04/2024` as 3 April and `03-04-2024` as March 4. Choose **Day first** or **Month first** to override it.
- Different records sharing a `transaction_id` or `txn_id` are held for review by default. Repeated order IDs can represent separate line items. Open **Data prep** to inspect the source values and export flagged rows with their reasons.
- Tables with a transaction ID, quantity, unit price, and net sales get extra checks for extreme values and inconsistent amounts. With enough cost and discount fields, you can opt in to accepting the only complete version of a transaction that passes the other checks. Unresolved conflicts stay on hold.
- Review business assumptions such as discounts in percentage points and ratings on a 1–5 scale. A flag is a prompt to check the source. You can change the rules or restore the source rows at any time.

For a previously saved dataset, select **Data prep → Use recommended settings → Apply changes** to run the current checks.

### Save and share

- **Reopen a dataset.** Select the dataset name below the page title. OmniBI saves imports in browser storage when available. Keep the original file because clearing site data can remove saved datasets.
- **Export a selection.** Use **Filters**, then **Export** to download the matching rows as CSV or an Excel workbook with a KPI summary. The search box in **Data explorer** only narrows the table on screen.
- **Present a report.** Select the expand icon beside **Export** and press <kbd>Esc</kbd> to exit. To create a PDF, choose **Export → Print or save page as PDF**.

## Calculated columns

In **Retail sales**, select **New column**, enter `Calculate profit margin`, and choose **Generate**. OmniBI proposes a column named **Profit margin %** and shows the expression for review.

```dax
ROUND(DIVIDE([Profit], [Revenue]) * 100, 2)
```

The first order should show a **21.85%** margin (111 ÷ 508 × 100). Check the preview, then select **Create column**. The calculation runs on every prepared row, including rows hidden by filters.

<details>
<summary>See the formula editor and five-row preview</summary>

<p align="center">
  <img src="docs/images/calculated-column.png" width="580" alt="Profit margin formula with a preview of revenue, profit and margin for five sample orders">
</p>

</details>

The local prompt interpreter recognizes common calculation patterns. You can also enter a formula directly. The editor supports a subset of row-level DAX, including arithmetic, `IF`, `DIVIDE`, `ROUND`, and date and text functions. Cross-table relationships and filter-context measures are outside its scope.

Use **Undo column** in **Data explorer** to remove the latest calculation.

## Development

The dashboard uses **React**, **TypeScript**, **Vite**, and **Recharts**. Start with [the workspace](src/workspace/) for the interface, [the parsers](src/core/parser/) for file imports, and [the data model](src/core/model/) for cleanup and calculated columns.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the local dashboard with live updates. |
| `npm run lint` | Check TypeScript types. |
| `npm test` | Run the frontend tests with Vitest. |
| `npm run build` | Create a production build in `dist/`. |
| `npm run preview` | Preview the production build locally. |

<details>
<summary><strong>Optional Python API and backend tests</strong></summary>

The [FastAPI service](backend/main.py) provides separate analytics endpoints. To work on it, use Python 3.11 and run these commands from the repository root in a second terminal.

```sh
python -m venv .venv
```

Activate the environment with `.\.venv\Scripts\Activate.ps1` in Windows PowerShell or `source .venv/bin/activate` on macOS and Linux. Then run the following commands.

```sh
python -m pip install -r backend/requirements.txt
npm run server
```

Open the [interactive API documentation](http://127.0.0.1:8000/docs). Stop the server with <kbd>Ctrl</kbd> + <kbd>C</kbd>, then run `npm run test:backend` for the Python tests or `npm run test:all` for both suites.

</details>
