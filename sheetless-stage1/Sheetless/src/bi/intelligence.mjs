import {day,iso} from './demo.mjs';
import {sum,ratio,totals,group,inventory,forecast} from './engine.mjs';
export const defaults={currency:'INR',returnLimit:15,deadDays:60,marginTarget:40,repeatTarget:35,weightMargin:3,weightRepeat:2,weightReturns:2,horizon:30};
export function details(p,a,f,s){
 const rows=a.rows,dates=rows.map(o=>o.date).sort(),end=f.end||dates.at(-1),start=f.start||dates[0];
 const stock=end?inventory(p,end,s.deadDays).filter(x=>(!f.sku||f.sku===x.SKU)&&(!f.category||x.Category===f.category)):[];
 const byChannel=new Set([...a.channels.map(x=>x.name),...p.Ad_Spend.filter(x=>(!f.start||x.Month>=f.start)&&(!f.end||x.Month<=f.end)&&(!f.channel||x.Channel===f.channel)).map(x=>x.Channel)]);
 const marketing=[...byChannel].map(ch=>{
 const rev=a.channels.find(x=>x.name===ch)||totals([]),ads=p.Ad_Spend.filter(x=>x.Channel===ch&&(!f.start||x.Month>=f.start)&&(!f.end||x.Month<=f.end)),sp=!f.sku&&!f.category&&!f.city&&ads.length?sum(ads,'Spend'):null;
 const acquired=rows.filter(x=>p.first.get(x.Customer_ID)===x).filter(x=>x.Channel===ch).length;
 const cohort=rows.filter(x=>p.first.get(x.Customer_ID)?.Channel===ch),buyers=new Set(cohort.map(x=>x.Customer_ID)),ltv=ratio(sum(cohort,x=>x.net-x.cogs),buyers.size),cac=sp===null?null:ratio(sp,acquired);
 return {ch,rev:rev.net,cm:rev.cm,sp,acquired,cac,ltv,ltvCac:cac&&ltv!==null?ratio(ltv,cac):null,roas:sp===null?null:ratio(rev.net,sp),profit:sp===null?null:rev.cm-sp};
 }).sort((a,b)=>(a.profit??0)-(b.profit??0));
 const clients=[...group(rows,x=>x.Customer_ID)].map(([id,g])=>{
 const last=g.map(o=>o.date).sort().at(-1),recency=(Date.parse(end)-Date.parse(last))/day,value=sum(g,'net'),frequency=g.length;
 const segment=recency>120?'Inactive':recency>60?'At risk':frequency>=5&&value>=2*(a.summary.ltv||0)?'High value':frequency>=4?'Loyal':frequency===1&&recency<30?'New':frequency===2?'Potential loyal':'Occasional';
 return {id,recency,frequency,value,segment};
 }).sort((a,b)=>b.value-a.value);
 const parts=[['Gross margin',a.summary.margin,s.marginTarget/100,s.weightMargin],['Repeat purchase rate',a.summary.repeat,s.repeatTarget/100,s.weightRepeat],['Kept order rate',a.summary.orders?1-a.summary.returnRate:null,1-s.returnLimit/100,s.weightReturns]];
 const scores=parts.filter(x=>x[1]!==null&&x[2]>0&&x[3]>0).map(([name,value,target,weight])=>({name,value,target,weight,score:Math.round(Math.min(1,Math.max(0,value/target))*100)}));
 const score=ratio(sum(scores,x=>x.score*x.weight),sum(scores,'weight'));
 const findings=[];
 const add=(title,evidence,action,impact,priority='High')=>findings.push({title,evidence,action,impact,priority,confidence:'Recorded period',due:iso(Date.now()+(priority==='High'?7:21)*day)});
 for(const x of a.products.filter(x=>x.cm<0))add('Reprice '+x.label,'Negative contribution on '+x.orders+' eligible orders.','Review unit cost, discount and fulfilment before promoting this item.',-x.cm);
 for(const x of marketing.filter(x=>x.profit!==null&&x.profit<0))add('Review '+x.ch+' spend','Channel contribution falls below recorded advertising expense.','Check campaign-level attribution before reallocating budget.',-x.profit);
 for(const x of stock.filter(x=>x.dead&&x.locked>0))add('Release stock in '+x.Product_Name,'No kept units in '+s.deadDays+' days.','Pause purchasing and test a clearance price against unit cost.',x.locked);
 for(const x of a.products.filter(x=>x.returnRate>s.returnLimit/100))add('Investigate returns for '+x.label,(100*x.returnRate).toFixed(1)+'% of its orders were returned.','Inspect the recorded return reasons and product listing.',x.refund,'Medium');
 if(a.products[0]?.cm>0)add('Test growth for '+a.products[0].label,'Highest contribution in the selection.','Test a limited increase and compare incremental contribution.',a.products[0].cm,'Medium');
 findings.sort((a,b)=>(a.priority==='High'?0:1)-(b.priority==='High'?0:1)||b.impact-a.impact);
 return {start,end,stock,marketing,clients,scores,score,findings};
}
export function projection(rows,field,horizon){
 const groups=group(rows,x=>x.date),dates=[...groups.keys()].sort();
 if(dates.length<14)return null;
 const first=Date.parse(dates[0]),last=Date.parse(dates.at(-1)),n=(last-first)/day+1;
 if(n>3650||horizon>n||dates.length/n<.2)return null;
 const values=Array.from({length:n},(_,i)=>sum(groups.get(iso(first+i*day))||[],field));
 return forecast(values,horizon);
}
export function scenario(a,v){
 const base=a.summary,scale=1+v.volume/100,gross=base.gross*(1+v.price/100)*scale,discount=Math.min(gross,Math.max(0,sum(a.rows,'Discount')*scale+gross*v.discount/100)),billed=gross-discount+sum(a.rows,x=>x.shippingRevenue||0)*scale,refund=billed*Math.max(0,Math.min(1,(ratio(base.refund,sum(a.rows,'billed'))||0)+v.returns/100)),net=billed-refund,cogs=base.cogs*(1+v.cost/100)*scale,gp=net-cogs,fulfil=(base.cost+sum(a.rows,'Shipping_Cost')*v.shipping/100)*scale,cm=gp-fulfil,ads=a.spend===null?null:a.spend*(1+v.ads/100),overhead=a.overhead===null?null:a.overhead*(1+v.overhead/100);
 return {net,gp,cm,profit:ads!==null&&overhead!==null?cm-ads-overhead:null,margin:ratio(gp,net),breakEven:ads!==null&&overhead!==null&&cm>0?(ads+overhead)/(cm/net):null};
}
export function analyst(question,a,d,prior='',perf=null){
 let topic=question.toLowerCase();if(/^(why|explain|tell me more|what next)[?.! ]*$/.test(topic))topic=prior.toLowerCase();
 const currency=n=>n==null?'unavailable':n.toLocaleString('en-IN',{maximumFractionDigits:2});
 let answer,source;
 if(/profit.*(declin|decreas|fall|drop)|why.*profit/.test(topic)&&perf?.series.length>1){
 const [prev,now]=perf.series.slice(-2);
 answer=prev.profit==null||now.profit==null?'Net profit cannot be compared without spend and overhead records for both months.':now.month+' profit was '+currency(now.profit)+' versus '+currency(prev.profit)+' in '+prev.month+'. Revenue changed by '+currency(now.net-prev.net)+' and expenses by '+currency(now.expense-prev.expense)+'. These movements reconcile the profit change of '+currency(now.profit-prev.profit)+'.';
 source='Orders.Net revenue, product COGS, Ad_Spend.Spend, Expenses.Amount';
 }
 else if(/10\s*%|10 percent/.test(topic)&&/profit/.test(topic)){const target=a.profit===null?null:Math.abs(a.profit)*.1;answer='A 10% improvement from the current result requires '+currency(target)+' of additional contribution or cost savings, with other factors held constant. Test price and volume changes in Profitability.';source='Selected-period profit after recorded costs'}
 else if(/invest|allocate/.test(topic)){const x=d.marketing.filter(x=>x.sp>0&&x.profit>0).sort((a,b)=>b.profit/b.sp-a.profit/a.sp)[0];answer=x?x.ch+' returned '+currency(x.profit)+' after '+currency(x.sp)+' of channel spend. It is a candidate for a small measured test. The data do not establish the incremental return on a new budget.':'Recorded spend and positive channel profit are needed to compare budget options.';source='Orders.Channel and Ad_Spend.Spend'}
 else if(/cash|settle/.test(topic)){answer='The closing ledger balance is '+currency(perf?.balance)+'. A dated opening balance and cash movements are required to verify available funds.';source='Payments.Date, Direction and Amount'}
 else if(/stock|inventory/.test(topic)){answer='Dead-stock cost is '+currency(sum(d.stock,'locked'))+' across '+d.stock.filter(x=>x.dead).length+' products.';source='Products.Current_Stock × Unit_COGS and kept units from Orders'}
 else if(/customer|buyer/.test(topic)){answer='There are '+a.summary.customers+' active buyers. The largest recorded customer spending is '+currency(d.clients[0]?.value)+'.';source='Orders.Customer_ID and net revenue'}
 else if(/channel|adver|budget|invest/.test(topic)){let x=d.marketing.find(x=>x.profit!==null);answer=x?x.ch+' has the lowest contribution after ads at '+currency(x.profit)+'. Review attribution before changing its budget.':'Advertising expenditure is unavailable.';source='Orders.Channel and Ad_Spend.Spend'}
 else if(/product|discontinue|costing/.test(topic)){let x=a.products.at(-1);answer=x?x.label+' has the lowest contribution at '+currency(x.cm)+' on '+x.orders+' orders.':'No eligible product sales.';source='Orders, Products.Unit_COGS and recorded fulfilment costs'}
 else if(/profit|summar|problem|performance|next/.test(topic)){answer='Net revenue is '+currency(a.summary.net)+', contribution is '+currency(a.summary.cm)+' and profit after recorded expenses is '+currency(a.profit)+'. '+(d.findings[0]?.action||'');source='Orders, Products, Ad_Spend and Expenses'}
 else return 'This local analyst can explain recorded profit, products, channels, inventory and customers. There is insufficient evidence for that question.';
 return answer+'\nSource: '+source+'. Period: '+(d.start||'—')+' to '+(d.end||'—')+'.';
}
