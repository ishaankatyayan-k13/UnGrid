import {demo,schemas,iso,day} from './demo.mjs';
import {prepare,analyze,group,totals,sum,ratio} from './engine.mjs';
import {details,defaults,projection,scenario,analyst} from './intelligence.mjs';
import {parseFiles,mapping,materialize} from './import.mjs';
import {performance as performanceData,settingsExtra,priorWindow} from './performance.mjs';
import {trendChart,overviewTrends,campaignTable,expenseTrends,retentionTable} from './views.mjs';
import {readSaved,saveLocal,deleteLocal} from './storage.mjs';
let saved=false;
import {predictMeasure} from './predictions.mjs';
import {proposals,applyCorrections} from './corrections.mjs';
let fixes=[],fixLog=[];
const pages=['Business Overview','Sales Analytics','Profitability','Product Intelligence','Customer Intelligence','Inventory Management','Marketing Analytics','Returns and Refunds','Expense Analysis','Cash Flow','Forecasting','Business Insights','AI Business Analyst','Action Centre','Reports','Data Management','Settings'];
const $=s=>document.querySelector(s),view=$('#view'),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let perf=null,comparison=null;let active=15,data=null,p=null,source='',files=[],pending=null,review=null,filters={},a,d,actions={},messages=[],settings={...defaults,...settingsExtra},period='Monthly',forecastField='net',priority='',report='Profitability report',pendingName='',storeKey='',notice='',taskSeq=0;
const blankScenario=()=>Object.fromEntries(['price','cost','ads','shipping','discount','returns','volume','overhead'].map(k=>[k,0]));let sims=blankScenario();
try{Object.assign(settings,JSON.parse(localStorage.getItem('bi-settings')||'{}'))}catch{}
const money=v=>v==null?'Unavailable':new Intl.NumberFormat('en-IN',{style:'currency',currency:settings.currency,maximumFractionDigits:0}).format(v);
const pct=v=>v==null?'—':(100*v).toFixed(1)+'%',dec=v=>v==null?'—':Number(v).toLocaleString('en-IN',{maximumFractionDigits:2});
const panel=(title,body)=>'<section class="panel"><h2>'+esc(title)+'</h2>'+body+'</section>';
const button=(id,label,primary=false)=>'<button id="'+id+'" class="'+(primary?'primary':'')+'">'+esc(label)+'</button>';
const opt=(vals,sel)=>vals.map(v=>'<option '+(v===sel?'selected':'')+'>'+esc(v)+'</option>').join('');
const select=(id,label,vals,value)=>'<label>'+esc(label)+'<select id="'+id+'">'+opt(vals,value)+'</select></label>';
const card=(label,value,def)=>'<div class="card"><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong><small>'+esc(def)+'</small></div>';
const cards=(...v)=>'<div class="cards">'+v.join('')+'</div>';
const empty=t=>'<div class="emptyState"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="10" y="12" width="44" height="40" rx="6"/><path d="M18 38l8-10 9 7 11-15"/><circle cx="46" cy="20" r="2.5" fill="currentColor"/></svg><strong>Nothing to show here yet</strong><p>'+esc(t)+'</p></div>';
const skeletonBlock=()=>'<div class="skeletonCard" aria-busy="true" aria-label="Loading data"><span class="skeleton" style="width:42%;height:20px"></span><span class="skeleton" style="width:88%;height:14px"></span><span class="skeleton" style="width:74%;height:14px"></span></div>';
const table=(titles,rows)=>'<div class="scroll"><table><thead><tr>'+titles.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const bars=(rows,format=money)=>{const max=Math.max(1,...rows.map(x=>Math.abs(x[1])));return '<div class="bars">'+rows.map(([label,v])=>'<div class="bar" title="'+esc(label+' · '+format(v))+'"><span>'+esc(label)+'</span><span><i class="'+(v<0?'loss':'')+'" style="width:'+Math.abs(v)/max*100+'%"></i></span><b>'+esc(format(v))+'</b></div>').join('')+'</div>'};
function navigate(i){active=i;notice='';if(innerWidth<850)document.body.classList.add('closed');render()}
document.querySelector('nav').innerHTML=pages.map((x,i)=>'<button data-page="'+i+'">'+x+'</button>').join('');
document.querySelector('nav').onclick=e=>{if(e.target.dataset.page!==undefined)navigate(+e.target.dataset.page)};
$('#menu').onclick=()=>document.body.classList.toggle('closed');if(innerWidth<850)document.body.classList.add('closed');
function rangeFilters(){
 const choices=(key,vals)=>'<label>'+esc(key)+'<select data-filter="'+key+'"><option value="">All</option>'+opt([...new Set(vals)].sort(),filters[key])+'</select></label>';
 return '<div class="filters">'+['start','end'].map(k=>'<label>'+k+'<input type="date" data-filter="'+k+'" value="'+esc(filters[k])+'"></label>').join('')+choices('channel',p.rows.map(x=>x.Channel))+choices('sku',p.Products.map(x=>x.SKU))+choices('category',p.Products.map(x=>x.Category))+choices('city',p.rows.map(x=>x.city))+button('clearFilters','Reset')+'</div>';
}
function dataPage(){
 let html=panel('Add business data','<p>Select workbooks or CSV files together. Processing takes place in this browser. Approving a batch replaces the current dataset.</p><p><button id="downloadModel" aria-label="Download Excel model"><span aria-hidden="true">&#8595;</span> <span data-label>Download Excel model</span></button></p><div class="row"><label>Business files<input id="upload" type="file" multiple accept=".xlsx,.xls,.csv"></label>'+button('demo','Review fictional demo')+(p?button('delete','Clear dataset')+button('saveLocal','Save this workspace on device'):'')+(saved?button('restore','Open saved workspace')+button('forget','Delete saved copy'):'')+'</div>');
 if(files.length)html+=panel('Review column mapping',files.map((t,i)=>'<details><summary>'+esc(t.source)+' · '+esc(t.kind)+' · '+t.grid.length+' rows</summary><div class="row">'+select('kind'+i,'Use as',['Skip',...Object.keys(schemas)],t.kind)+(t.kind==='Orders'?'<label><input type="checkbox" data-gross="'+i+'" '+(t.grossLineTotal?'checked':'')+'> Line_Total is gross merchandise value before discounts and refunds</label>':'')+'</div><div class="row">'+Object.entries(t.map).map(([field,idx])=>'<label>'+esc(field)+'<select data-mapping="'+i+'" data-field="'+field+'"><option value="-1">Unmapped</option>'+t.headers.map((h,j)=>'<option value="'+j+'" '+(j===idx?'selected':'')+'>'+esc(h)+'</option>').join('')+'</select></label>').join('')+'</div></details>').join('')+button('review','Validate mappings',true));
 if(review){fixes=proposals(pending);const bad=new Set(review.issues.filter(x=>x.sheet==='Orders').map(x=>x.row)).size;
 html+=panel('Data quality review',cards(card('Source orders',review.total,''),card('Rows held',bad,'All copies of a duplicate are held'),card('Eligible orders',review.rows.length,'Excludes cancelled and held rows'))+(review.issues.length?table(['Table','Source row','Finding'],review.issues.slice(0,500).map(x=>[x.source+' ? '+x.sheet,x.sourceRow,x.issue])):'<p>No validation issues detected.</p>')+'<p>Approval uses eligible records only. Correct held rows in the source and import again. Original files remain available to you.</p>'+button('approve','Approve dataset',true));if(fixes.length)html+=panel('Optional source corrections',fixes.map((x,i)=>'<label><span><input type="checkbox" data-fix="'+i+'"> '+esc(x.text)+'</span></label>').join('')+button('applyFix','Apply selected corrections and review again'));}
 return html;
}
function metrics(){
 const v=a.summary,prev=comparison?.summary,mon=perf.series;
 const previousAvailable=prev?.orders>0;
 const expenses=a.profit===null?null:v.net-a.profit,previousCosts=comparison?.profit==null?null:prev.net-comparison.profit;
 const items=[
 ['Net revenue',v.net,prev?.net,money,'Net sales after discounts and refunds','net'],
 ['Net profit ? recorded costs',a.profit,comparison?.profit,money,'Contribution less recorded ad spend and overhead','profit'],
 ['Gross margin',v.margin,prev?.margin,pct,'Gross profit divided by net revenue','margin'],
 ['Orders',v.orders,prev?.orders,dec,'Distinct eligible non-cancelled orders','orders'],
 ['Gross sales',v.gross,prev?.gross,money,'Units multiplied by selling price','gross'],
 ['Gross profit',v.gp,prev?.gp,money,'Net revenue less kept-unit product cost','gp'],
 ['Contribution',v.cm,prev?.cm,money,'Gross profit less recorded transaction costs','cm'],
 ['Net margin',a.profit===null?null:ratio(a.profit,v.net),comparison?.profit==null?null:ratio(comparison.profit,prev.net),pct,'Net profit divided by net revenue'],
 ['Expenses including COGS',expenses,previousCosts,money,'COGS, transaction costs, marketing and overhead','expense'],
 ['Order value',v.aov,prev?.aov,money,'Net revenue divided by eligible orders','aov'],
 ['Customers',v.customers,prev?.customers,dec,'Unique active buyers','customers'],
 ['Repeat rate',v.repeat,prev?.repeat,pct,'Buyers with two or more eligible orders divided by active buyers','repeat'],
 ['Returned orders',v.returnRate,prev?.returnRate,pct,'Returned orders divided by eligible orders','returnRate'],
 ['Inventory value',d.stock.length?sum(d.stock,x=>x.Current_Stock*x.Unit_COGS):null,null,money,'Current uploaded stock multiplied by unit cost'],
 ['Marketing spend',a.spend,comparison?.spend,money,'Recorded advertising billed within the selected period'],
 ['Blended CAC',a.cac,comparison?.cac,money,'Advertising spend divided by newly acquired buyers']
 ];
 const tile=([name,n,prior,fmt,explain,key])=>{
 const vals=mon.map(m=>m[key]).filter(Number.isFinite);let spark='';
 if(vals.length>1){const lo=Math.min(...vals),hi=Math.max(...vals);spark='<svg class="spark" viewBox="0 0 100 24" aria-hidden="true"><polyline fill="none" stroke="currentColor" stroke-width="2" points="'+vals.map((v,i)=>i*100/(vals.length-1)+','+(22-20*(v-lo)/(hi-lo||1))).join(' ')+'"/></svg>'}
 const change=previousAvailable&&prior!==null&&prior!==undefined&&n!==null?ratio(n-prior,Math.abs(prior)):null;
 return '<details class="card metric"><summary><small>'+esc(name)+'</small><strong>'+esc(fmt(n))+'</strong>'+spark+'</summary><p>'+esc(explain)+'</p><small>Previous '+esc(previousAvailable&&prior!=null?fmt(prior):'unavailable')+(change===null?'':' ? '+(change>=0?'? ':'? ')+pct(Math.abs(change)))+'</small></details>';
 };
 return '<div class="cards headline">'+items.slice(0,4).map(tile).join('')+'</div><details><summary>All operating metrics</summary><div class="cards more">'+items.slice(4).map(tile).join('')+'</div></details><small>'+v.orders+' eligible orders ? held rows and cancellations excluded ? reporting currency '+esc(settings.currency)+'</small>';
}
function groupSales(){
 const key=o=>{const dt=new Date(o.date);if(period==='Weekly'){dt.setUTCDate(dt.getUTCDate()-(dt.getUTCDay()+6)%7);return iso(dt)}if(period==='Quarterly')return o.date.slice(0,4)+' Q'+(Math.floor(dt.getUTCMonth()/3)+1);return o.date.slice(0,period==='Daily'?10:period==='Monthly'?7:4)};
 return [...group(a.rows,key)].sort(([x],[y])=>x.localeCompare(y)).map(([k,g])=>[k,totals(g)]);
}
function cashView(){
 if(Object.entries(filters).some(([k,v])=>v&&!['start','end'].includes(k)))return empty('Cash records have no product, region or channel allocation. Reset dimension filters to inspect the ledger.');
 const ledger=p.Payments.slice().sort((a,b)=>a.Date.localeCompare(b.Date)),opening=ledger.filter(x=>x.Direction==='Opening');
 const receipts=a.rows.filter(x=>x.payout),outstanding=a.rows.filter(x=>!x.payout||x.payout>(filters.end||d.end));
 let out=cards(card('Unsettled at period end',money(sum(outstanding,'net')),'Based on eligible orders and payout dates'),card('Opening records',opening.length,'One opening entry required for balance'));
 if(opening.length!==1)return out+empty('Actual balance unavailable. Import Payments with Date, Direction (Opening, In, Out), Category and Amount. Order-level payout schedule appears below.')+panel('Order settlement schedule',table(['Payout month','Scheduled proceeds'],[...group(receipts,x=>x.payout.slice(0,7))].sort().map(([m,g])=>[m,money(sum(g,'net'))])));
 let balance=opening[0].Amount;const upcoming=ledger.filter(x=>x.Payment_Status==='Pending');out+=panel('Upcoming cash commitments',table(['Due','Direction','Category','Amount'],upcoming.map(x=>[x.Due_Date||x.Date,x.Direction,x.Category,money(x.Amount)])));const movements=ledger.filter(x=>x.Payment_Status!=='Pending'&&x.Direction!=='Opening'&&x.Date>=opening[0].Date&&(!(filters.end||d.end)||x.Date<=(filters.end||d.end)));return out+panel('Cash ledger',table(['Month','Opening','In','Out','Closing'],[...group(movements,x=>x.Date.slice(0,7))].map(([m,g])=>{const op=balance,inc=sum(g.filter(x=>x.Direction==='In'),'Amount'),out=sum(g.filter(x=>x.Direction==='Out'),'Amount');balance+=inc-out;return [m,money(op),money(inc),money(out),money(balance)]}).filter(r=>!filters.start||r[0]>=filters.start.slice(0,7))));
}
function insightView(task=false){
 let arr=d.findings.map((x,i)=>({...x,i})).filter(x=>!task||!priority||x.priority===priority);
 return (task?select('priority','Priority',['','High','Medium'],priority):'')+(!arr.length?empty('No evidence-backed actions for this selection.'):arr.map(x=>{
 const st=actions[x.title]||{};return panel(x.title,'<strong>'+esc(x.evidence)+'</strong><p>'+esc(x.action)+'</p><p>Amount under review '+money(x.impact)+' · '+esc(x.priority)+' priority · '+esc(x.confidence)+' · Suggested by '+x.due+'</p>'+(task?'<div class="row">'+select('action'+x.i,'Status',['Open','Saved','Completed','Dismissed'],st.status||'Open')+'<label>Personal note<input id="note'+x.i+'" value="'+esc(st.note)+'"></label></div>':''))}).join(''));
}
function financePage(){
 const v=a.summary,sim=scenario(a,sims);
 return cards(card('Gross profit',money(v.gp),'After product costs'),card('Contribution',money(v.cm),'After fulfilment, fees and taxes on orders'),card('Profit after recorded costs',money(a.profit),'Requires spend and overhead inputs'))+panel('What-if scenario','<p>Percentage changes apply to this selection. Return and discount inputs are percentage-point changes. Returned inventory recovery is held at its baseline mix.</p><div class="row">'+Object.keys(sims).map(k=>'<label>'+k+' change<input data-sim="'+k+'" type="number" min="'+(['returns','discount'].includes(k)?0:-100)+'" max="500" value="'+sims[k]+'"></label>').join('')+'</div>'+table(['Metric','Recorded','Scenario'],[['Revenue',money(v.net),money(sim.net)],['Gross profit',money(v.gp),money(sim.gp)],['Contribution',money(v.cm),money(sim.cm)],['Net profit',money(a.profit),money(sim.profit)],['Gross margin',pct(v.margin),pct(sim.margin)],['Break-even revenue','—',money(sim.breakEven)]]));
}
function reportData(){
 const sourceInfo=[['Report',report],['Source',source],['Period',(d.start||'')+' to '+(d.end||'')],['Generated',iso(Date.now())],['Filters',JSON.stringify(filters)],['Approved corrections',fixLog.join(' | ')||'None'],['Basis','Eligible orders. Returns restocked. Profit covers recorded costs. Monetary figures in '+settings.currency+'.']];
 let body;
 if(/product/i.test(report))body=a.products.map(x=>[x.label,x.cm]);
 else if(/inventory/i.test(report))body=d.stock.map(x=>[x.Product_Name,x.Current_Stock*x.Unit_COGS]);
 else if(/customer/i.test(report))body=d.clients.map((x,i)=>['Buyer '+(i+1),x.value]);
 else if(/marketing/i.test(report))body=d.marketing.map(x=>[x.ch,x.profit]);
 else if(/recommend/i.test(report))body=d.findings.map(x=>[x.title,x.action]);
 else body=[['Net revenue',a.summary.net],['Gross profit',a.summary.gp],['Contribution',a.summary.cm],['Profit after recorded costs',a.profit??'Unavailable'],['Orders',a.summary.orders],...a.months.map(x=>[x.name+' net revenue',x.net])];
 return [...sourceInfo,...body];
}
function content(){
 if(active===15)return dataPage();
 if(active===16)return panel('Calculation controls','<p>Currency changes display units only. Confirm uploaded amounts already share one currency. Weights are relative and apply to the health score.</p><div class="row">'+select('currency','Currency',['INR','USD','EUR','GBP'],settings.currency)+Object.entries(settings).filter(([k])=>!['currency','horizon'].includes(k)).map(([k,v])=>'<label>'+esc(k)+'<input data-setting="'+k+'" type="number" min="1" max="'+(k==='deadDays'?730:99)+'" value="'+v+'"></label>').join('')+'</div>');
 if(!p)return empty('Review an upload or the fictional demo in Data Management to start.');
 const v=a.summary;
 switch(active){
 case 0:if(!a.rows.length)return empty('No fully costed eligible orders in this selection. Review the quality report or broaden the filters.')+(p.observed.length?panel('Reported sales amounts ? cost coverage unavailable',table(['Date','Source amount'],p.observed.filter(x=>(!filters.start||x.date>=filters.start)&&(!filters.end||x.date<=filters.end)&&(!filters.sku||x.sku===filters.sku)&&(!filters.channel||x.channel===filters.channel)&&!filters.city&&!filters.category).slice(0,500).map(x=>[x.date,money(x.value)]))):'');return metrics()+overviewTrends(a,perf,comparison,money,pct,table,panel,card,cards)+panel('Monthly net revenue',bars(a.months.map(x=>[x.name,x.net])))+'<div class="split">'+panel('Contribution by sales channel',bars(a.channels.map(x=>[x.name,x.cm])))+panel('Business health · '+(d.score===null?'Unavailable':Math.round(d.score)+'/100'),table(['Measure','Actual','Target','Score','Weight'],d.scores.map(x=>[x.name,dec(x.value),dec(x.target),x.score,x.weight]))+'<p>Weighted attainment, capped at 100 per measure. Coverage '+d.scores.length+'/8 operating measures. Ratios use decimal units. Missing measures are excluded.</p>')+'</div>';
 case 1:{const g=groupSales();return select('period','Group sales by',['Daily','Weekly','Monthly','Quarterly','Yearly'],period)+panel('Sales performance',table(['Period','Orders','Revenue','Growth','AOV','Gross margin'],g.map(([k,x],i)=>[k,x.orders,money(x.net),i?pct(ratio(x.net-g[i-1][1].net,g[i-1][1].net)):'—',money(x.aov),pct(x.margin)])))+['category','city','Channel'].map(key=>panel('Sales by '+key,bars([...group(a.rows,x=>x[key])].map(([k,g])=>[k,sum(g,'net')])))).join('')}
 case 2:return financePage();
 case 3:return panel('Product performance matrix',table(['Product','SKU','Kept units','Net revenue','COGS','Gross profit','Contribution','Returns','Decision'],a.products.map(x=>[x.label,x.name,x.units,money(x.net),money(x.cogs),money(x.gp),money(x.cm),pct(x.returnRate),x.cm<0?'Reprice':x.returnRate>settings.returnLimit/100?'Investigate returns':x.margin>=settings.marginTarget/100?'Test promotion':'Monitor'])));
 case 4:return retentionTable(a,p,table,panel,pct)+cards(card('Purchase frequency',dec(v.frequency),'Orders per active buyer'),card('Observed LTV',money(v.ltv),'Gross profit per active buyer'),card('Repeat buyers',pct(v.repeat),'At least two eligible orders'))+panel('Recency, frequency and monetary value',table(['Buyer rank','Days since order','Orders','Net spending','Segment'],d.clients.map((x,i)=>[i+1,x.recency,x.frequency,money(x.value),x.segment])));
 case 5:return panel('Inventory position',table(['Product','Stock','Unit cost','Daily demand (30d)','Cover days','Lead days','Reorder quantity','Dead capital','Annual holding cost','Turnover','Supplier','Alert'],d.stock.map(x=>[x.Product_Name,x.Current_Stock,money(x.Unit_COGS),dec(x.avg),dec(x.cover),x.Supplier_Lead_Time_Days,x.reorder,money(x.locked),money(x.annualHolding),dec(x.turnover),x.Supplier||'?',x.dead?'Dead stock':x.cover!==null&&x.cover<x.Supplier_Lead_Time_Days?'Stockout risk':x.Current_Stock<=x.Reorder_Level?'Reorder now':'OK'])))+'<p>Demand uses all channels through the selected end date. Stock is the uploaded snapshot. Reorder quantity covers lead-time demand plus the reorder level as safety stock.</p>';
 case 6:return campaignTable(perf.campaigns,table,panel,money,dec,pct)+panel('Marketing efficiency',table(['Channel','Revenue','Spend','New buyers','CAC','Cohort LTV','LTV:CAC','Health','Sales / spend','Profit after ads'],d.marketing.map(x=>[x.ch,money(x.rev),money(x.sp),x.acquired,money(x.cac),money(x.ltv),dec(x.ltvCac),x.ltvCac===null?'Unavailable':x.ltvCac>=settings.ltvTarget?'Healthy':'Unhealthy',dec(x.roas),money(x.profit)])))+'<p>Sales channel is an attribution proxy. Conversion rates require traffic and click records.</p>';
 case 7:return cards(card('Refunds',money(v.refund),'Includes partial refunds'),card('Returned orders',pct(v.returnRate),'Returned status'),card('Shipping on returned orders',money(sum(a.rows.filter(x=>x.returned),'Shipping_Cost')),'Recorded shipping'))+['Return_Reason','category','Channel','month','product'].map(k=>panel('Returns by '+k,table(['Group','Returned orders','Refunds'],[...group(a.rows.filter(x=>x.returned||x.refund),x=>x[k]||'Unspecified')].map(([k,g])=>[k,g.length,money(sum(g,'refund'))])))).join('');
 case 8:return expenseTrends(p,a,filters,table,panel,money)+panel('Recorded operating costs',bars([['Product cost',v.cogs],...['Shipping_Cost','Packaging_Cost','Gateway_Fee','Commission','Tax_Expense'].map(k=>[k,sum(a.rows,x=>x[k]||0)]),...(a.spend!==null?[['Marketing',a.spend]]:[]),...(a.overhead!==null?[['Overhead',a.overhead]]:[])]))+panel('Monthly order expenses',table(['Month','COGS','Fulfilment and fees','Contribution'],a.months.map(x=>[x.name,money(x.cogs),money(x.cost),money(x.cm)])));
 case 9:return cards(card('Closing ledger balance',money(perf.balance),'Opening and dated cash movements'))+cashView();
 case 10:{const fore=predictMeasure(forecastField,+settings.horizon,p,a,perf,filters);return '<div class="row">'+select('fcField','Measure',['net','gross','units','fulfil','contribution','expenses','net profit','cash flow'],forecastField)+select('horizon','Horizon in days',['7','30','90','182','365'],String(settings.horizon))+'</div>'+(fore?cards(card('Baseline forecast',forecastField==='units'?dec(fore.total):money(fore.total),fore.model||'Trailing seven-day mean'),card('Backtest error ? daily MAE',dec(fore.mae),fore.model?'Rolling monthly backtest, daily rate':'Rolling one-day backtest'),card('Indicative range',dec(fore.lower)+' – '+dec(fore.upper),'Historical error scaled to horizon')):empty('Insufficient history or sales density for this forecast horizon.'))+'<p>Assumes stable demand and no missing trading days. The range is a sensitivity estimate. Long horizons and seasonal changes increase uncertainty.</p>'}
 case 11:return insightView()+panel('Threshold alerts',perf.signals.length?table(['Alert','Period','Change','Investigation'],perf.signals.map(x=>[x[0],x[1],pct(x[2]),x[3]])):'<p>No configured thresholds crossed.</p>')+panel('Statistical outliers',table(['Order','Billed amount','Rule'],perf.outliers.slice(0,100).map(o=>[o.Order_ID,money(o.billed),'Above Q3 + 1.5 ? IQR'])));
 case 12:return panel('Local business analyst','<p>Rule-based answers use the active filters and eligible records.</p>'+messages.map(m=>'<p><strong>'+esc(m.q)+'</strong></p><pre>'+esc(m.answer)+'</pre>').join('')+'<form id="chat" class="row"><label>Ask about the business<input id="question" required maxlength="500" placeholder="Which product is costing me money?"></label><button class="primary">Ask</button></form>');
 case 13:return insightView(true);
 case 14:return select('report','Report',['Daily business summary','Weekly performance report','Monthly business review','Annual business report','Profitability report','Product performance','Customer analysis','Inventory report','Marketing performance','Business recommendations'],report)+panel(report,table(['Field','Result'],reportData())+'<div class="row">'+button('csv','Export CSV')+button('xlsx','Export Excel')+button('print','Print / PDF')+'</div>');
 }
}
function render(){
 if(p){a=analyze(p,filters);d=details(p,a,filters,settings);perf=performanceData(p,a,filters,d,settings);Object.assign(d,{score:perf.score,scores:perf.scores});const previous=priorWindow(d.start,d.end);comparison=previous?analyze(p,{...filters,...previous}):null}
 $('#title').textContent=pages[active];$('#source').textContent=source||'No dataset';
 document.querySelectorAll('nav button').forEach((b,i)=>b.classList.toggle('active',i===active));
 $('#filters').innerHTML=p&&active<15?rangeFilters():'';
 view.innerHTML=(notice?'<p role="status">'+esc(notice)+'</p>':'')+(notice==='Inspecting workbook data…'?skeletonBlock():content());
 if(active<15&&view.querySelector('tbody')){view.insertAdjacentHTML('afterbegin','<input type="search" id="search" aria-label="Search visible tables" placeholder="Search tables…">');$('#search').oninput=e=>view.querySelectorAll('tbody tr').forEach(r=>r.hidden=!r.textContent.toLowerCase().includes(e.target.value.toLowerCase()))}
 bind();
}
function on(id,event,fn){const el=document.getElementById(id);if(el)el[event]=fn}
function reset(){filters={};sims=blankScenario();actions={};messages=[];files=[];pending=null;review=null}
function bind(){
 on('clearFilters','onclick',()=>{filters={};messages=[];render()});
 document.querySelectorAll('[data-filter]').forEach(el=>el.onchange=()=>{filters[el.dataset.filter]=el.value;messages=[];render()});
 on('saveLocal','onclick',async()=>{try{await saveLocal({data,source,actions,fixLog});saved=true;notice='Saved in this browser profile, including action notes.'}catch(e){notice='Unable to save this workspace: '+e.message}render()});
 on('restore','onclick',async()=>{const rec=await readSaved();if(rec){reset();data=rec.data;source=rec.source;actions=rec.actions||{};fixLog=rec.fixLog||[];p=prepare(data);navigate(0)}});
 on('forget','onclick',async()=>{if(confirm('Delete the saved business workspace from this device?')){await deleteLocal();saved=false;notice='Saved workspace deleted.';render()}});
 on('demo','onclick',()=>{fixLog=[];pending=demo();pendingName='Fictional demo';review=prepare(pending);files=[];notice='';render()});
 on('upload','onchange',async e=>{const id=++taskSeq;const work=async()=>{try{const chosen=[...e.target.files];pending=null;review=null;files=[];notice='Inspecting workbook data…';render();const result=await parseFiles(chosen,window.XLSX);if(id!==taskSeq)return;files=result;pendingName=chosen.map(f=>f.name).join(', ');notice='Check table roles and column mappings before validation.'}catch(err){notice=err.message}render()};if(window.SheetlessDeck?.withLock)await window.SheetlessDeck.withLock('bi-upload',work);else await work()});
 files.forEach((t,i)=>on('kind'+i,'onchange',e=>{t.kind=e.target.value;t.map=t.kind==='Skip'?{}:mapping(t.headers,t.kind);review=null;render()}));
 view.querySelectorAll('[data-gross]').forEach(el=>el.onchange=()=>{files[+el.dataset.gross].grossLineTotal=el.checked;review=null;render()});
 view.querySelectorAll('[data-mapping]').forEach(el=>el.onchange=()=>{files[+el.dataset.mapping].map[el.dataset.field]=+el.value;review=null;render()});
 on('applyFix','onclick',()=>{const selected=[...view.querySelectorAll('[data-fix]:checked')].map(el=>fixes[+el.dataset.fix]);if(!selected.length)return;fixLog.push(...selected.map(x=>x.text));pending=applyCorrections(pending,selected);review=prepare(pending);notice='Applied '+selected.length+' approved changes to the analysis copy.';render()});
 on('review','onclick',()=>{try{fixLog=[];pending=materialize(files);review=prepare(pending);notice=''}catch(e){notice=e.message}render()});
 on('approve','onclick',()=>{data=pending;p=review;source=pendingName;if(review.currencies.length===1&&['INR','USD','GBP','EUR'].includes(review.currencies[0]))settings.currency=review.currencies[0];reset();storeKey='bi-actions-'+crypto.randomUUID();navigate(0)});
 on('delete','onclick',()=>{if(confirm('Clear this browser session’s dataset and actions?')){taskSeq++;data=p=null;source='';reset();render()}});
 on('period','onchange',e=>{period=e.target.value;render()});on('priority','onchange',e=>{priority=e.target.value;render()});on('fcField','onchange',e=>{forecastField=e.target.value;render()});on('horizon','onchange',e=>{settings.horizon=+e.target.value;render()});on('report','onchange',e=>{report=e.target.value;const days={'Daily business summary':1,'Weekly performance report':7,'Monthly business review':30,'Annual business report':365}[report];if(days&&p.rows.length){filters.end=p.rows.map(x=>x.date).sort().at(-1);filters.start=iso(Date.parse(filters.end)-(days-1)*day)}render()});
 on('chat','onsubmit',e=>{e.preventDefault();const q=$('#question').value.trim();if(q){messages.push({q,answer:analyst(q,a,d,messages.at(-1)?.q||'',perf)});render()}});
 d?.findings.forEach((x,i)=>{for(const [prefix,key] of [['action','status'],['note','note']])on(prefix+i,'onchange',e=>{actions[x.title]={...actions[x.title],[key]:e.target.value}})});
 on('currency','onchange',e=>{settings.currency=e.target.value;saveSettings()});
 view.querySelectorAll('[data-setting],[data-sim]').forEach(el=>el.onchange=()=>{if(!el.reportValidity()||!el.value)return;if(el.dataset.sim)sims[el.dataset.sim]=+el.value;else settings[el.dataset.setting]=+el.value;saveSettings()});
 on('print','onclick',()=>print());for(const type of ['csv','xlsx'])on(type,'onclick',()=>{const rows=reportData().map(r=>r.map(v=>typeof v==='string'&&/^\s*[=+@\-\t\r]/.test(v)?"'"+v:v));const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(rows),'Business report');XLSX.writeFile(book,'Sheetless-report.'+type,{bookType:type})});
}
function saveSettings(){try{localStorage.setItem('bi-settings',JSON.stringify(settings))}catch{}render()}
render();
readSaved().then(rec=>{saved=!!rec;if(active===15&&!files.length&&!pending)render()}).catch(()=>{});

document.addEventListener('click', event => {
  const control = event.target.closest('#downloadModel');
  if (!control) return;
  // The standalone preview retains its existing static download route.
  ExcelDownload.deliver(control, ExcelDownload.fetchModel, '/sample-workbook.xlsx');
});
