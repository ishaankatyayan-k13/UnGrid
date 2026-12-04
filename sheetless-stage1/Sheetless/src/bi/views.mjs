import {group,sum,ratio,totals} from './engine.mjs';
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function trendChart(data,fields){
 if(!data.length)return '<p>No observed periods.</p>';
 const values=data.flatMap(r=>fields.map(([k])=>r[k])).filter(Number.isFinite),low=Math.min(0,...values),high=Math.max(1,...values),x=i=>30+i*540/Math.max(1,data.length-1),y=v=>140-115*(v-low)/(high-low);
 return '<svg viewBox="0 0 600 170" role="img" aria-label="'+escape(fields.map(s=>s[1]).join(' and '))+'"><line x1="30" x2="570" y1="'+y(0)+'" y2="'+y(0)+'" stroke="var(--chart-grid, currentColor)" opacity=".7"/>'+fields.map(([key,label,color])=>{
 let path='',connected=false;const dots=[];data.forEach((r,i)=>{if(!Number.isFinite(r[key])){connected=false;return}path+=(connected?'L':'M')+x(i)+' '+y(r[key])+' ';connected=true;dots.push('<circle tabindex="0" cx="'+x(i)+'" cy="'+y(r[key])+'" r="4" fill="'+color+'"><title>'+escape(r.month+' · '+label+' '+r[key].toLocaleString('en-IN'))+'</title></circle>')});return '<path d="'+path+'" stroke="'+color+'" fill="none" stroke-width="3"/>'+dots.join('')}).join('')+'<text x="30" y="164" fill="var(--text-muted, currentColor)">'+escape(data[0].month)+'</text><text x="570" y="164" text-anchor="end" fill="var(--text-muted, currentColor)">'+escape(data.at(-1).month)+'</text></svg><div class="chartLegend"><small>'+fields.map(([,name,color])=>'<b style="color:'+color+'">●</b> '+escape(name)).join(' &nbsp; ')+'</small></div>';
}
export function overviewTrends(a,perf,prev,money,pct,table,panel,card,cards){
 const current=a.summary,prior=prev?.summary;
 const comparisons=[['Net revenue','net',money],['Gross profit','gp',money],['Gross margin','margin',pct],['Orders','orders',String],['AOV','aov',money],['Customers','customers',String],['Return rate','returnRate',pct]];
 return '<div class="split">'+panel('Revenue, expenses and profit',trendChart(perf.series,[['net','Net revenue','var(--chart-1)'],['expense','Expenses','var(--chart-2)'],['profit','Profit','var(--chart-3)']]))+panel('New buyers and order volume',trendChart(perf.series,[['newBuyers','New buyers','var(--chart-1)'],['orders','Orders','var(--chart-3)']]))+'</div>'+panel('Previous period comparison',table(['Measure','Current','Previous equal-length period','Change'],comparisons.map(([label,k,fmt])=>[label,fmt(current[k]),prior?.orders?fmt(prior[k]):'No history',prior?.orders?pct(ratio(current[k]-prior[k],Math.abs(prior[k]))):'—'])))+cards(card('Actual cash balance',money(perf.balance),'From the supplied bank ledger'));
}
export function campaignTable(campaigns,table,panel,money,dec,pct){
 if(!campaigns.length)return '';
 return panel('Attributed campaigns',table(['Campaign','Ad spend','Attributed revenue','ROAS','Conversions','Conversion rate','Cost per conversion'],[...group(campaigns,x=>x.Campaign)].map(([name,g])=>{const cost=sum(g,'Spend'),rev=sum(g,'Attributed_Revenue'),con=sum(g,'Conversions');return [name,money(cost),money(rev),dec(ratio(rev,cost)),con,pct(ratio(con,sum(g,'Clicks'))),money(ratio(cost,con))]})));
}
export function expenseTrends(p,a,f,table,panel,money){
 if(f.sku||f.channel||f.city||f.category)return '';
 const src=p.Expenses.filter(x=>(!f.start||x.Date>=f.start)&&(!f.end||x.Date<=f.end));
 return panel('Operating expense comparison',table(['Category','Period','Expense','Change from prior recorded month','Occurrence'],[...group(src,x=>x.Category)].flatMap(([cat,rs])=>{let prior=null;const groups=[...group(rs,x=>x.Date.slice(0,7))].sort();return groups.map(([month,rows])=>{const amt=sum(rows,'Amount'),change=prior===null?null:amt-prior;prior=amt;return [cat,month,money(amt),money(change),groups.length>=3?'Recurring':'Observed']})})));
}
export function retentionTable(a,p,table,panel,pct){
 const g=group(a.rows,x=>x.month),months=[...g.keys()].sort();
 return panel('Month-to-month buyer retention',table(['Month','Prior active buyers','Retained buyers','Retention'],months.map(m=>{const dt=new Date(m+'-01');dt.setUTCMonth(dt.getUTCMonth()-1);const prev=new Set((g.get(dt.toISOString().slice(0,7))||[]).map(o=>o.Customer_ID)),curr=new Set(g.get(m).map(o=>o.Customer_ID)),retained=[...curr].filter(id=>prev.has(id)).length;return [m,prev.size,retained,pct(ratio(retained,prev.size))]})));
}