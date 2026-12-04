import {projection} from './intelligence.mjs';
import {sum,group,forecast} from './engine.mjs';
import {iso,day} from './demo.mjs';
export function predictMeasure(key,horizon,p,a,perf,f){
 if(key==='cash flow'){
 if(perf.balance===null)return null;
 const bank=p.Payments.filter(x=>x.Direction!=='Opening'&&x.Payment_Status!=='Pending'&&(!f.start||x.Date>=f.start)&&(!f.end||x.Date<=f.end)).map(x=>({date:x.Date,amount:x.Direction==='In'?x.Amount:-x.Amount}));
 return projection(bank,'amount',horizon);
 }
 if(['net profit','expenses'].includes(key)){
 const field=key==='expenses'?'expense':'profit',months=perf.series;
 if(months.length<6||months.some(x=>x[field]===null)||horizon>months.length*30)return null;
 const rates=months.map(m=>m[field]/new Date(Date.UTC(Number(m.month.slice(0,4)),Number(m.month.slice(5,7)),0)).getUTCDate());
 const mean=i=>sum(rates.slice(i-3,i),x=>x)/3,errors=rates.slice(3).map((r,i)=>Math.abs(r-mean(i+3))),mae=sum(errors,x=>x)/errors.length,total=mean(rates.length)*horizon;
 return {total,mae,lower:total-1.96*mae*horizon,upper:total+1.96*mae*horizon,model:'Trailing three monthly daily rates'};
 }
 return projection(a.rows,key,horizon);
}
