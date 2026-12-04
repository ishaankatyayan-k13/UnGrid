# Excel formula reference

Examples are taken from the delivered workbook. Table references expand as source rows are added. The product and calendar summary grids are sized for the supplied catalog and twelve-month period.

## How to read the formulas

| Pattern | What it does in this model |
|---|---|
| Table[Column] and [@[Column]] | Select the whole expanding column or the current table row. A colon between two fields includes all intervening fields. |
| IF, OR | Route rows to Clean, Duplicate, Watch or other outcomes. IF also removes cancelled and held orders from financial totals. |
| COUNT, COUNTIF, COUNTIFS | Count numeric cost entries, duplicate IDs, or records meeting several tests. Customer acquisition requires both month and channel. |
| ROWS | Count source records or locate the last row of a summary. |
| SUM, SUMIF, SUMIFS | Add a range, add one matching group or add a group matching several criteria. Payouts use a start-inclusive and next-month-exclusive window. |
| VLOOKUP with FALSE | Join an exact SKU or customer key to its source table. The pivot category helper uses IFERROR(VLOOKUP([@SKU],ProductsT,3,FALSE),"Unmatched"). |
| INDEX with MATCH | Return a name at the position of the best or worst value. For acquisition, the inner INDEX combines customer ID, date and eligible status into a multiple-criterion match. |
| MIN, MAX, MINIFS | Check a zero cost, find an extreme, or find the first eligible order date for a customer. |
| DATE, YEAR, MONTH, EDATE | Construct a first-of-month date, then move forward by whole months for reporting and cohorts. |
| TEXT | Display the lowest-cash month as a readable month and year. |
| RANK plus a running COUNTIF | Rank contribution and break ties consistently in source order. |
| IFERROR | Provide a defined zero or blank on lookup failure or division by zero. A zero-spend return multiple has no economic interpretation. |
| Addition, subtraction, multiplication, division | Build the revenue-to-profit bridge, annualize observed LTV, calculate cover and roll cash balances forward. |
| Relative, absolute and mixed references | B2 advances on copy, $B$2 fixes a control, and N$2:N2 grows from a fixed first row to the current row. |

Examples below show the individual financial formulas. A leading _xlfn. is Excel's stored compatibility prefix for a function such as MINIFS.

## Orders

- **Quality** uses `=IF(COUNTIF(OrdersT[Order_ID],[@[Order_ID]])>1,"Duplicate",IF(COUNTIF(ProductsT[SKU],[@[SKU]])<>1,"Unknown SKU",IF(OR([@[Selling_Price]]<=0,[@[Quantity]]<=0,COUNT([@[Shipping_Cost]:[Packaging_Cost]])<3,MIN([@[Shipping_Cost]:[Packaging_Cost]])<=0,IFERROR(VLOOKUP([@[SKU]],ProductsT,4,FALSE),0)<=0),"Check cost / price","Clean")))`.

- **Month** uses `=DATE(YEAR([@[Order_Date]]),MONTH([@[Order_Date]]),1)`.

- **Shipped** uses `=IF(OR([@[Quality]]<>"Clean",[@[Order_Status]]="Cancelled"),0,[@[Quantity]])`.

- **Kept** uses `=IF(OR([@[Quality]]<>"Clean",[@[Order_Status]]="Cancelled"),0,IF([@[Order_Status]]="Returned",0,[@[Quantity]]))`.

- **Returned** uses `=[@[Shipped]]-[@[Kept]]`.

- **Billed** uses `=IF(OR([@[Quality]]<>"Clean",[@[Order_Status]]="Cancelled"),0,[@[Quantity]]*[@[Selling_Price]]-[@[Discount]])`.

- **Refund** uses `=IF(OR([@[Quality]]<>"Clean",[@[Order_Status]]="Cancelled"),0,[@[Refund_Amount]])`.

- **Net** uses `=[@[Billed]]-[@[Refund]]`.

- **COGS** uses `=IFERROR([@[Kept]]*VLOOKUP([@[SKU]],ProductsT,4,FALSE),0)`.

- **Fulfil** uses `=IF(OR([@[Quality]]<>"Clean",[@[Order_Status]]="Cancelled"),0,SUM([@[Shipping_Cost]:[Packaging_Cost]])+[@[Commission]]+[@[Tax_Expense]])`.

- **Contribution** uses `=[@[Net]]-[@[COGS]]-[@[Fulfil]]`.

- **Cohort** uses `=IFERROR(VLOOKUP([@[Customer_ID]],CustomersT,6,FALSE),0)`.

## Products

## Customers

- **Orders** uses `=COUNTIFS(OrdersT[Customer_ID],[@[Customer_ID]],OrdersT[Shipped],">0")`.

- **Cohort** uses `=IF([@[Orders]]=0,0,DATE(YEAR([@[First eligible order]]),MONTH([@[First eligible order]]),1))`.

- **First eligible order** uses `=IF([@[Orders]]=0,0,_xlfn.MINIFS(OrdersT[Order_Date],OrdersT[Customer_ID],[@[Customer_ID]],OrdersT[Shipped],">0"))`.

- **Acquisition channel** uses `=IF([@[Orders]]=0,"",IFERROR(INDEX(OrdersT[Channel],MATCH(1,INDEX((OrdersT[Customer_ID]=[@[Customer_ID]])*(OrdersT[Order_Date]=[@[First eligible order]])*(OrdersT[Shipped]>0),0),0)),""))`.

- **Buyer GP** uses `=SUMIFS(OrdersT[Net],OrdersT[Customer_ID],[@[Customer_ID]])-SUMIFS(OrdersT[COGS],OrdersT[Customer_ID],[@[Customer_ID]])`.

## Ad_Spend

## Assumptions

- **Reporting date** uses `=MAX(OrdersT[Order_Date])`.

## Data_Cleaning_Checks

- **Raw rows** uses `=ROWS(OrdersT[Order_ID])`.

- **Clean rows** uses `=COUNTIF(OrdersT[Quality],"Clean")`.

- **Duplicate rows** uses `=COUNTIF(OrdersT[Quality],"Duplicate")`.

- **Unmatched SKU** uses `=COUNTIF(OrdersT[Quality],"Unknown SKU")`.

- **Cost or price** uses `=COUNTIF(OrdersT[Quality],"Check cost / price")`.

- **Data quality score** uses `=IFERROR(B3/B2,0)`.

## Profit_by_SKU

- **SKU** uses `=Products!A2`.

- **Product** uses `=Products!B2`.

- **Shipped units** uses `=SUMIFS(OrdersT[Shipped],OrdersT[SKU],[@[SKU]])`.

- **Kept units** uses `=SUMIFS(OrdersT[Kept],OrdersT[SKU],[@[SKU]])`.

- **Billed sales** uses `=SUMIFS(OrdersT[Billed],OrdersT[SKU],[@[SKU]])`.

- **Returns units** uses `=SUMIFS(OrdersT[Returned],OrdersT[SKU],[@[SKU]])`.

- **Returns value** uses `=SUMIFS(OrdersT[Refund],OrdersT[SKU],[@[SKU]])`.

- **Net revenue** uses `=SUMIFS(OrdersT[Net],OrdersT[SKU],[@[SKU]])`.

- **COGS** uses `=SUMIFS(OrdersT[COGS],OrdersT[SKU],[@[SKU]])`.

- **Gross profit** uses `=H2-I2`.

- **Gross margin** uses `=IFERROR(J2/H2,0)`.

- **Return rate** uses `=IFERROR(F2/C2,0)`.

- **Fulfilment fees** uses `=SUMIFS(OrdersT[Fulfil],OrdersT[SKU],[@[SKU]])`.

- **Contribution** uses `=J2-M2`.

- **Status** uses `=IF(N2<0,"Losing Money",IF(L2>Assumptions!$B$2,"Watch",IF(K2>=Assumptions!$B$5,"Star","Core")))`.

- **Rank** uses `=RANK(N2,SkuT[Contribution])+COUNTIF(N$2:N2,N2)-1`.

## Profit_by_Channel

- **Month** uses `=Ad_Spend!A2`.

- **Channel** uses `=Ad_Spend!B2`.

- **Billed sales** uses `=SUMIFS(OrdersT[Billed],OrdersT[Month],[@[Month]],OrdersT[Channel],[@[Channel]])`.

- **Net revenue** uses `=SUMIFS(OrdersT[Net],OrdersT[Month],[@[Month]],OrdersT[Channel],[@[Channel]])`.

- **Contribution** uses `=SUMIFS(OrdersT[Contribution],OrdersT[Month],[@[Month]],OrdersT[Channel],[@[Channel]])`.

- **Ad spend** uses `=SUMIFS(AdsT[Spend],AdsT[Month],[@[Month]],AdsT[Channel],[@[Channel]])`.

- **New customers** uses `=COUNTIFS(CustomersT[Cohort],[@[Month]],CustomersT[Acquisition channel],[@[Channel]])`.

- **CAC** uses `=IFERROR(F2/G2,0)`.

- **ROAS proxy** uses `=IFERROR(D2/F2,0)`.

- **Profit after ads** uses `=E2-F2`.

## Customer_Metrics

- **AOV** uses `=IFERROR(SUM(OrdersT[Net])/COUNTIF(OrdersT[Shipped],">0"),0)`.

- **Purchase frequency** uses `=IFERROR(COUNTIF(OrdersT[Shipped],">0")/COUNTIF(CustomersT[Orders],">0"),0)`.

- **Repeat rate** uses `=IFERROR(COUNTIF(CustomersT[Orders],">=2")/COUNTIF(CustomersT[Orders],">0"),0)`.

- **Observed LTV** uses `=B2*B3*Dashboard!B3`.

- **12-month gross profit LTV** uses `=IFERROR(B5*365/(MAX(OrdersT[Order_Date])-MIN(OrdersT[Order_Date])+1),0)`.

- **Acquired buyers** uses `=COUNTIF(CustomersT[Acquisition channel],A10)`.

- **Cohort gross profit** uses `=SUMIF(CustomersT[Acquisition channel],A10,CustomersT[Buyer GP])`.

- **CAC** uses `=IFERROR(SUMIF(AdsT[Channel],A10,AdsT[Spend])/B10,0)`.

- **LTV** uses `=IFERROR(C10/B10,0)`.

- **LTV to CAC** uses `=IFERROR(E10/D10,0)`.

- **Health** uses `=IF(D10=0,"N/A",IF(F10>=Assumptions!$B$3,"Healthy","Unhealthy"))`.

- **First month** uses `=Ad_Spend!A2`.

- **M+1** uses `=IF(EDATE([@[First month]],1)>MAX(OrdersT[Month]),"",COUNTIFS(OrdersT[Cohort],[@[First month]],OrdersT[Month],EDATE([@[First month]],1),OrdersT[Shipped],">0"))`.

- **M+2** uses `=IF(EDATE([@[First month]],2)>MAX(OrdersT[Month]),"",COUNTIFS(OrdersT[Cohort],[@[First month]],OrdersT[Month],EDATE([@[First month]],2),OrdersT[Shipped],">0"))`.

- **M+3** uses `=IF(EDATE([@[First month]],3)>MAX(OrdersT[Month]),"",COUNTIFS(OrdersT[Cohort],[@[First month]],OrdersT[Month],EDATE([@[First month]],3),OrdersT[Shipped],">0"))`.

- **M+4** uses `=IF(EDATE([@[First month]],4)>MAX(OrdersT[Month]),"",COUNTIFS(OrdersT[Cohort],[@[First month]],OrdersT[Month],EDATE([@[First month]],4),OrdersT[Shipped],">0"))`.

- **M+5** uses `=IF(EDATE([@[First month]],5)>MAX(OrdersT[Month]),"",COUNTIFS(OrdersT[Cohort],[@[First month]],OrdersT[Month],EDATE([@[First month]],5),OrdersT[Shipped],">0"))`.

- **M+6** uses `=IF(EDATE([@[First month]],6)>MAX(OrdersT[Month]),"",COUNTIFS(OrdersT[Cohort],[@[First month]],OrdersT[Month],EDATE([@[First month]],6),OrdersT[Shipped],">0"))`.

- **M+7** uses `=IF(EDATE([@[First month]],7)>MAX(OrdersT[Month]),"",COUNTIFS(OrdersT[Cohort],[@[First month]],OrdersT[Month],EDATE([@[First month]],7),OrdersT[Shipped],">0"))`.

- **M+8** uses `=IF(EDATE([@[First month]],8)>MAX(OrdersT[Month]),"",COUNTIFS(OrdersT[Cohort],[@[First month]],OrdersT[Month],EDATE([@[First month]],8),OrdersT[Shipped],">0"))`.

- **M+9** uses `=IF(EDATE([@[First month]],9)>MAX(OrdersT[Month]),"",COUNTIFS(OrdersT[Cohort],[@[First month]],OrdersT[Month],EDATE([@[First month]],9),OrdersT[Shipped],">0"))`.

- **M+10** uses `=IF(EDATE([@[First month]],10)>MAX(OrdersT[Month]),"",COUNTIFS(OrdersT[Cohort],[@[First month]],OrdersT[Month],EDATE([@[First month]],10),OrdersT[Shipped],">0"))`.

- **M+11** uses `=IF(EDATE([@[First month]],11)>MAX(OrdersT[Month]),"",COUNTIFS(OrdersT[Cohort],[@[First month]],OrdersT[Month],EDATE([@[First month]],11),OrdersT[Shipped],">0"))`.

- **M+12** uses `=IF(EDATE([@[First month]],12)>MAX(OrdersT[Month]),"",COUNTIFS(OrdersT[Cohort],[@[First month]],OrdersT[Month],EDATE([@[First month]],12),OrdersT[Shipped],">0"))`.

## Inventory_Health

- **SKU** uses `=Products!A2`.

- **Stock** uses `=VLOOKUP([@[SKU]],ProductsT,5,FALSE)`.

- **Unit cost** uses `=VLOOKUP([@[SKU]],ProductsT,4,FALSE)`.

- **Lead days** uses `=VLOOKUP([@[SKU]],ProductsT,7,FALSE)`.

- **Reorder level** uses `=VLOOKUP([@[SKU]],ProductsT,6,FALSE)`.

- **Daily 30** uses `=IFERROR(SUMIFS(OrdersT[Kept],OrdersT[SKU],[@[SKU]],OrdersT[Order_Date],">"&Assumptions!$B$7-Assumptions!$B$8)/Assumptions!$B$8,0)`.

- **Daily 60** uses `=IFERROR(SUMIFS(OrdersT[Kept],OrdersT[SKU],[@[SKU]],OrdersT[Order_Date],">"&Assumptions!$B$7-Assumptions!$B$9)/Assumptions!$B$9,0)`.

- **Cover days** uses `=IFERROR(B2/F2,"")`.

- **Reorder alert** uses `=IF(B2<=E2,"REORDER NOW","OK")`.

- **Stockout risk** uses `=IF(F2=0,"No demand",IF(H2<D2,"Will stock out before restock","OK"))`.

- **Dead stock** uses `=IF(SUMIFS(OrdersT[Kept],OrdersT[SKU],[@[SKU]],OrdersT[Order_Date],">"&Assumptions!$B$7-Assumptions!$B$4)=0,"Dead","Active")`.

- **Locked cash** uses `=IF(K2="Dead",B2*C2,0)`.

## Cash_Flow

- **Month** uses `=Ad_Spend!A2`.

- **Payout receipts** uses `=SUMIFS(OrdersT[Net],OrdersT[Payout_Date],">="&[@[Month]],OrdersT[Payout_Date],"<"&EDATE([@[Month]],1))`.

- **Purchases proxy** uses `=SUMIFS(OrdersT[COGS],OrdersT[Month],[@[Month]])`.

- **Fulfilment** uses `=SUMIFS(OrdersT[Fulfil],OrdersT[Month],[@[Month]])`.

- **Ads** uses `=SUMIF(AdsT[Month],[@[Month]],AdsT[Spend])`.

- **Overhead** uses `=SUMIFS(ExpenseT[Amount],ExpenseT[Date],">="&[@[Month]],ExpenseT[Date],"<"&EDATE([@[Month]],1))`.

- **Net flow** uses `=B2-SUM(C2:F2)`.

- **Running cash** uses `=Assumptions!$B$6+G2`.

- **Paper profit** uses `=L2-SUM(C2:F2)`.

- **Profit less flow** uses `=I2-G2`.

- **Cash alert** uses `=IF(H2<0,"Negative","OK")`.

- **Net revenue** uses `=SUMIFS(OrdersT[Net],OrdersT[Month],[@[Month]])`.

## Dashboard

- **Total net revenue** uses `=SUM(SkuT[Net revenue])`.

- **Gross margin** uses `=IFERROR(SUM(SkuT[Gross profit])/B2,0)`.

- **Contribution margin** uses `=SUM(SkuT[Contribution])`.

- **Net profit · recorded costs** uses `=SUM(CashT[Paper profit])`.

- **Order return rate** uses `=IFERROR(COUNTIF(OrdersT[Returned],">0")/COUNTIF(OrdersT[Shipped],">0"),0)`.

- **Blended CAC** uses `=IFERROR(SUM(AdsT[Spend])/COUNTIF(CustomersT[Orders],">0"),0)`.

- **LTV:CAC** uses `=IFERROR(Customer_Metrics!B5/B7,0)`.

- **Repeat rate** uses `=Customer_Metrics!B4`.

- **Estimated cash balance** uses `=INDEX(CashT[Running cash],ROWS(CashT[Month]))`.

- **Dead stock value** uses `=SUM(StockT[Locked cash])`.

- **Profit after ads** uses `=SUMIF(ChannelT[Channel],[@[Channel]],ChannelT[Profit after ads])`.

- **Best product** uses `=INDEX(SkuT[Product],MATCH(MAX(SkuT[Contribution]),SkuT[Contribution],0))`.

- **Worst product** uses `=INDEX(SkuT[Product],MATCH(MIN(SkuT[Contribution]),SkuT[Contribution],0))`.

- **Best channel** uses `=INDEX(ChannelSummary[Channel],MATCH(MAX(ChannelSummary[Profit after ads]),ChannelSummary[Profit after ads],0))`.

- **Worst channel** uses `=INDEX(ChannelSummary[Channel],MATCH(MIN(ChannelSummary[Profit after ads]),ChannelSummary[Profit after ads],0))`.

- **Lowest cash month** uses `=TEXT(INDEX(CashT[Month],MATCH(MIN(CashT[Running cash]),CashT[Running cash],0)),"mmm yyyy")`.

- **Top five** uses `=INDEX(SkuT[Product],MATCH(1,SkuT[Rank],0))`.

- **Contribution** uses `=INDEX(SkuT[Contribution],MATCH(1,SkuT[Rank],0))`.

- **Bottom five** uses `=INDEX(SkuT[Product],MATCH(20,SkuT[Rank],0))`.

- **Loss / gain** uses `=INDEX(SkuT[Contribution],MATCH(20,SkuT[Rank],0))`.

## Security_Checklist
