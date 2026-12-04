# Sheetless Business Intelligence

## Run and open

Use Node.js 24 or newer. From the Sheetless directory run `npm ci` if dependencies are missing, then `npm start`. Open **Business intelligence** from the Sheetless workspace or visit `http://127.0.0.1:4180/business.html`. The original spreadsheet editor, project storage, meetings and Pip share the existing server. The BI workspace runs locally without an API key. No new npm dependencies are required.

Choose **Review fictional demo**, inspect the quality report, and approve the eligible records. Alternatively, select the Excel model or select several matching CSV files in one upload. Expand each sheet under **Review column mapping** to change its role and individual field mappings. Approve suggested corrections individually or leave the affected records on hold. Approval replaces the entire active batch. To retain existing tables when updating one file, import the full set again.

Data and actions stay in memory until **Save this workspace on device** is selected. That button saves the current snapshot and task notes to IndexedDB in the current browser profile. Use it again after changing notes. **Clear dataset** clears memory. **Delete saved copy** clears the saved snapshot. Use a private OS account for confidential files. Changing currency changes the display unit without converting records. Uploaded business data and analyst questions stay in the browser.

## Data contract

Dates accept ISO YYYY-MM-DD and Excel dates. Each order ID identifies one single-SKU order. An order with multiple lines sharing an ID needs a line-level accounting policy before upload. Monetary inputs use one currency per batch. Prices exclude pass-through GST. Values may use standard or Indian digit grouping. Blank amounts and malformed numbers trigger review.

| Table | Inputs and relationships |
|---|---|
| Orders | Order_ID, Order_Date, Customer_ID, SKU, Quantity, Selling_Price, Discount, Channel, Payment_Method, Shipping_Cost, Gateway_Fee, Packaging_Cost, Order_Status, Return_Reason, Payout_Date. Optional Refund_Amount, Commission, Tax_Expense, Shipping_Revenue and Currency. Discount is an order amount. A gross Line_Total may be divided by quantity only after explicit mapping confirmation. |
| Products | SKU, Product_Name, Category, Unit_COGS, Current_Stock, Reorder_Level, Supplier_Lead_Time_Days. Optional Average_Inventory_Units, Safety_Stock and Annual_Holding_Rate (decimal fraction). |
| Customers | Customer_ID, First_Order_Date, Channel_Acquired, City. Financial acquisition cohorts use the first eligible observed order. History before the upload can change this classification. |
| Ad_Spend | Month (first day of billing month), Channel, Spend. Include explicit zero-spend rows for organic channels when appropriate. |
| Expenses | Date, Category, Amount. Use incremental operating expenses. Obvious categories that overlap variable costs or advertising enter review. |
| Payments | Date, Direction (Opening, In or Out), Category, Amount. Provide one opening record and movements for one account or a reconciled combined ledger. Optional Payment_Status of Pending and Due_Date for commitments. |
| Campaigns | Month, Campaign, Channel, Spend, Clicks, Conversions and Attributed_Revenue. These give campaign efficiency. The separate Ad_Spend control total drives profit. |
| Returns | Return_ID, Order_ID, Refund_Amount, Return_Reason. Matched return records sum once. A conflicting nonzero order refund holds the order. A partial financial refund does not itself put goods back in stock. |
| Suppliers | Supplier, SKU and Supplier_Lead_Time_Days. A unique linked supplier can supply a missing lead time. |

The example CSVs include a fictional bank ledger and explicitly attributed campaign data. The Excel model contains the order, catalog, customer, advertising and operating-cost inputs. Its estimated cash schedule is independent of a bank ledger. The importer skips derived model sheets and reads the overhead schedule from Assumptions.

## Accounting definitions

- Gross sales equal quantity times selling price. Billed sales deduct the order discount and add separately declared shipping income. Net revenue deducts refunds once.
- Cancelled orders are excluded. Full returns recover all product COGS under the restock assumption. Transaction charges remain. A partial refund on delivered goods retains their product cost. Explicit nonrecoverable taxes and commissions count as expenses.
- Gross profit equals net revenue less cost of kept units. Contribution subtracts shipping, packaging, payment charges, commissions and nonrecoverable tax. Net profit then subtracts recorded ad spend and incremental overhead. Unrecorded salaries, tax, damaged returns and accruals can change the result.
- The app withholds unallocated business-wide profit for product, category, region or channel slices. Channel profit after ads remains available in Marketing. Advertising and overhead follow their recorded dates. Partial-month filters can therefore include an entire invoice or exclude it.
- Order return rate counts returned orders over eligible orders. The SKU workbook schedule uses returned units over shipped units. Gross-profit LTV equals observed gross profit per active buyer. Workbook 12-month LTV annualizes that observed rate. Repeat purchase rate counts buyers with two or more eligible purchases. Monthly retention counts prior-month buyers who returned.
- ROAS is attributed revenue over spend when explicit campaign data exists. Revenue by sales channel divided by ad spend is a separately labelled proxy. CAC divides channel spend by newly acquired observed buyers.
- Current stock is an uploaded snapshot. Daily demand uses kept units. Projected cover divides stock by average daily demand. Safety stock defaults to the reorder level. The workbook uses same-month cost of kept goods as its purchasing cash proxy. The app requires dated payment records for actual closing cash.
- Health components report actual, target, weight and a score capped between 0 and 100. The overall score is the weighted mean of available components. Score coverage appears next to the component table.
- Forecasts use a trailing seven-day mean for daily series or three monthly daily rates for expense and profit series. Rolling backtests report mean absolute error. Indicative ranges use historical absolute errors and the selected horizon. Missing trading dates are treated as zero within supported series. Scenarios keep original records intact and hold the inventory-recovery mix fixed.

## Workspace modules

Business Overview provides selectable KPI details, previous-period comparisons and linked charts. Sales supports five time grains and geographic, category and channel splits. Profitability includes an eight-input scenario model. Product Intelligence compares net revenue and contribution. Customer Intelligence provides RFM segments and retention. Inventory covers demand, reorder quantities, turnover and tied-up capital. Marketing separates campaign attribution from channel performance. Returns, Expenses and Cash Flow show their underlying financial records.

Forecasting supports five horizons subject to coverage. Business Insights shows evidence-based findings, threshold alerts and transaction outliers. The local analyst answers supported question types using the active filters and gives sources and dates. Action Centre retains decisions, priority and notes. Reports export the selected results to Excel, CSV or the browser print/PDF dialog. Data Management controls mapping, approval and local storage. Settings controls currency, thresholds and health weights.

## Source and verification

`src/bi/demo.mjs` owns schemas and reproducible fictional inputs. `import.mjs` parses and maps browser files. `corrections.mjs` proposes reversible changes. `engine.mjs` validates and consolidates financial records. `performance.mjs`, `intelligence.mjs` and `predictions.mjs` provide shared calculations, findings and baseline forecasts. `views.mjs` and `ui.js` render the workspace. `storage.mjs` handles optional local persistence. `build.mjs` packages the workspace and downloadable workbook into Sheetless.

Run `npm run build`, `npm test` and `npm run test:business-browser`. Browser tests use installed Google Chrome and a temporary loopback server. Supplementary Excel authoring scripts under `tools` rebuild the demo deliverable using the spreadsheet authoring runtime and desktop Excel. Running the app does not require those tools. See samples/Formula-reference.md for the workbook formulas.

## Scope and limitations

The model covers one catalog, one currency and one single-SKU order per order ID. Refunds in the model are recognized in the order period. A return receipt date, restocking fee, partial returned quantity, inventory purchase ledger or tax jurisdiction requires an explicit accounting extension. Repeat order cohorts and annualized LTV are descriptive. Campaign attribution and forecast ranges do not establish causation.

Browser import supports up to 20 files, 12 MB per file, 50,000 rows per sheet, 160 columns and three million cells per batch. Imports use cached spreadsheet values. Submitted formulas and macros are not executed. Data quality output displays the first 500 findings and retains counts for the full batch. Local browser storage is unencrypted. The existing preview binds to loopback. Multi-tenant hosting, independent access-control review, backup policy and deployment load testing are separate from this local delivery.

Workbook source tables support additional rows and calculated-column propagation. Summary grids are sized for the demo's 20 products and 12 months. Extend the applicable summary tables when adding catalog members or periods. The three Excel slicers filter the dashboard's product pivot. Refresh the pivot after editing source rows. Live formula KPI cards aggregate all eligible rows. Desktop Excel is the reference application for table formulas, protection and slicers.