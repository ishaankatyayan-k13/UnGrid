import {sum,totals,ratio,group} from './engine.mjs';
import {iso,day} from './demo.mjs';
const within=(dt,f)=>(!f.start||dt>=f.start)&&(!f.end||dt<=f.end);
export function performance(p,a,f,d,s){
 const dimensional=!!(f.channel||f.category||f.city||f.sku);
 const months=Array.from(new Set([...a.months.map(x=>x.name),...p.Ad_Spend.filter(x=>within(x.Month,f)&&(!f.channel||x.Channel===f.channel)).map(x=>x.Month.slice(0,7))])).sort();
 const series=months.map(m=>{
 const sales=a.months.find(x=>x.name===m)||totals([]),sp=p.Ad_Spend.filter(x=>x.Month.startsWith(m)&&within(x.Month,f)&&(!f.channel||x.Channel===f.channel)),op=p.Expenses.filter(x=>x.Date.startsWith(m)&&within(x.Date,f));
 const expense=dimensional||!sp.length||!op.length?null:sales.cogs+sales.cost+sum(sp,'Spend')+sum(op,'Amount');
 return {...sales,month:m,expense,profit:expense===null?null:sales.net-expense,newBuyers:[...p.first.values()].filter(x=>x.month===m&&within(x.date,f)&&(!f.channel||x.Channel===f.channel)&&(!f.city||x.city===f.city)&&(!f.sku||x.SKU===f.sku)&&(!f.category||x.category===f.category)).length};
 });
 const latest=series.at(-1),prior=series.at(-2);
 const cutoff=f.end||d.end;
 const bank=p.Payments.filter(x=>x.Payment_Status!=='Pending'&&(!cutoff||x.Date<=cutoff)),open=bank.filter(x=>x.Direction==='Opening');
 const balance=!dimensional&&open.length===1?open[0].Amount+sum(bank.filter(x=>x.Direction!=='Opening'&&x.Date>=open[0].Date),x=>x.Direction==='In'?x.Amount:-x.Amount):null;
 const dead=sum(d.stock,'locked'),stock=sum(d.stock,x=>x.Current_Stock*x.Unit_COGS);
 const tests=[
 ['Gross margin',a.summary.margin,s.marginTarget/100,s.weightMargin],['Repeat purchase rate',a.summary.repeat,s.repeatTarget/100,s.weightRepeat],['Kept order rate',a.summary.orders?1-a.summary.returnRate:null,1-s.returnLimit/100,s.weightReturns],
 ['Revenue growth index',prior&&latest?ratio(latest.net,prior.net):null,1+s.growthTarget/100,s.weightGrowth],['Cash at or above opening',balance===null?null:ratio(balance,open[0].Amount),1,s.weightCash],['Active inventory share',stock?1-dead/stock:null,s.inventoryTarget/100,s.weightInventory],['Revenue / expenses',a.profit===null?null:ratio(a.summary.net,a.summary.net-a.profit),1,s.weightExpenses],['Gross profit LTV / CAC',a.cac?ratio(a.summary.ltv,a.cac):null,s.ltvTarget,s.weightMarketing]];
 const scores=tests.filter(x=>x[1]!==null&&x[1]!==undefined&&x[2]>0&&x[3]>0).map(([name,value,target,weight])=>({name,value,target,weight,score:Math.round(100*Math.max(0,Math.min(1,value/target)))}));
 const score=ratio(sum(scores,x=>x.score*x.weight),sum(scores,'weight'));
 const signals=[];
 if(prior&&latest){const change=ratio(latest.net-prior.net,prior.net);if(change!==null&&change< -s.declineLimit/100)signals.push(['Revenue decline',latest.month,change,'Change from the previous displayed month. Compare discounts, units and refunds.']);if(prior.expense&&latest.expense>prior.expense*(1+s.expenseLimit/100))signals.push(['Expense increase',latest.month,latest.expense/prior.expense-1,'Recorded costs exceed the configured growth threshold.']);}
 if(balance!==null&&balance<0)signals.push(['Negative ledger balance',f.end||'Latest ledger',null,'Reconcile the account and review upcoming payments.']);
 const values=a.rows.map(o=>o.billed).sort((x,y)=>x-y),q=x=>values[Math.floor((values.length-1)*x)],fence=q(.75)+1.5*(q(.75)-q(.25)),outliers=values.length>=8?a.rows.filter(o=>o.billed>fence):[];
 const campaigns=dimensional&&(f.city||f.sku||f.category)?[]:p.Campaigns.filter(x=>within(x.Month,f)&&(!f.channel||x.Channel===f.channel));
 return {series,balance,scores,score,signals,outliers,campaigns};
}
export const settingsExtra={growthTarget:5,inventoryTarget:80,ltvTarget:3,declineLimit:15,expenseLimit:20,weightGrowth:2,weightCash:2,weightInventory:1,weightExpenses:2,weightMarketing:1};
export function priorWindow(start,end){
 if(!start||!end)return null;const duration=Date.parse(end)-Date.parse(start)+day;
 return {start:iso(Date.parse(start)-duration),end:iso(Date.parse(start)-day)};
}
