export const schemas={
 Orders:'Order_ID Order_Date Customer_ID SKU Quantity Selling_Price Discount Channel Payment_Method Shipping_Cost Gateway_Fee Packaging_Cost Order_Status Return_Reason Payout_Date Refund_Amount Commission Tax_Expense'.split(' '),
 Products:'SKU Product_Name Category Unit_COGS Current_Stock Reorder_Level Supplier_Lead_Time_Days'.split(' '),
 Customers:'Customer_ID First_Order_Date Channel_Acquired City'.split(' '),
 Ad_Spend:'Month Channel Spend'.split(' '),
 Expenses:'Date Category Amount'.split(' '),
 Payments:'Date Direction Category Amount'.split(' '),
 Campaigns:'Month Campaign Channel Spend Clicks Conversions Attributed_Revenue'.split(' '),
 Returns:'Return_ID Order_ID Refund_Amount Return_Reason'.split(' '),
 Suppliers:'Supplier SKU Supplier_Lead_Time_Days'.split(' ')
};
export const channels=['Instagram Ads','Google Ads','Marketplace','Organic'];
export const iso=d=>new Date(d).toISOString().slice(0,10);
export const day=86400000;
export function demo(){
 let seed=9377;
 const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const pick=a=>a[Math.floor(random()*a.length)];
 const data=Object.fromEntries(Object.keys(schemas).map(k=>[k,[]]));
 const add=(k,...values)=>data[k].push(Object.fromEntries(schemas[k].map((h,i)=>[h,values[i]??''])));
 const names=['Canvas Weekender','Travel Pouch','Linen Tote','Desk Tray','Tea Flask','Coffee Press','Lunch Box','Glass Bottle','Woven Basket','Cotton Throw','Cushion Cover','Desk Lamp','Cable Case','Laptop Sleeve','Travel Wallet','Serving Board','Spice Jars','Ceramic Mug','Foldable Stand','Archive Satchel'];
 names.forEach((n,i)=>add('Products','SK'+(101+i),n,['Travel','Home','Kitchen','Office'][i%4],i===0?1620:155+27*i,i===19?410:i===2?2:20+Math.floor(random()*85),18,7+i%8));
 for(let i=0;i<1500;i++){
 const date=Date.UTC(2025,11,1)+Math.floor(i*364/1499)*day,m=new Date(date).getUTCMonth(),j=random()<.16?0:Math.floor(random()*(i>1180?19:20)),p=data.Products[j],id='C'+(1000+(i<300?i:Math.floor(Math.pow(random(),1.6)*300))),ch=pick(channels),cod=random()<.34,q=random()<.22?2:1,price=j===0?1699:460+47*j,discount=(i>1100?85:35)*(i%3),status=random()<.035?'Cancelled':random()<(j===0?.32:.065)?'Returned':'Delivered',amount=q*price-discount;
 add('Orders','O'+(10001+i),iso(date),id,p.SKU,q,price,discount,ch,cod?'COD':'Prepaid',59+(j===0?70:0),cod?27:19,15,status,status==='Returned'?pick(['Size mismatch','Transit damage','Changed mind']):'',status==='Delivered'?iso(date+(ch==='Marketplace'?18:cod?11:2)*day):'',status==='Returned'?amount:0,ch==='Marketplace'?Math.round(.08*amount):0,0);
 if(i<300)add('Customers',id,iso(date),ch,pick(['Pune','Delhi','Mumbai','Jaipur','Bengaluru']));
 }
 for(let m=0;m<12;m++){
 let month=iso(Date.UTC(2025,11+m,1));
 channels.forEach((ch,i)=>add('Ad_Spend',month,ch,[27500,6200,1800,0][i]+(i===0?m*580:0)));
 add('Expenses',month,'Software & rent',4800);
 }
 data.Orders[713].Shipping_Cost='';data.Orders[915].SKU='sk-105';data.Orders[1122].Selling_Price=0;data.Orders.push({...data.Orders[820]});
 add('Payments','2025-12-01','Opening','Bank',10000);
 const deposits=new Map(),withdrawals=new Map();
 for(const r of data.Orders.slice(0,1500)){
 if(r.Order_Status==='Cancelled')continue;
 const actualSku=r.SKU==='sk-105'?'SK105':r.SKU;
 const prod=data.Products.find(x=>x.SKU===actualSku);
 const cost=r.Order_Status==='Delivered'?prod.Unit_COGS*r.Quantity:0;
 withdrawals.set(r.Order_Date,(withdrawals.get(r.Order_Date)||0)+cost+Number(r.Shipping_Cost||59)+r.Packaging_Cost+r.Gateway_Fee+r.Commission);
 if(r.Payout_Date)deposits.set(r.Payout_Date,(deposits.get(r.Payout_Date)||0)+r.Quantity*(r.Selling_Price||1699)-r.Discount);
 }
 for(const [dt,amount] of deposits)add('Payments',dt,'In','Processor settlement',amount);
 for(const [dt,amount] of withdrawals)add('Payments',dt,'Out','Supplier and fulfilment',amount);
 for(const x of data.Ad_Spend.filter(x=>x.Spend)){
 add('Payments',x.Month,'Out',x.Channel+' billing',x.Spend);
 const attributed=data.Orders.slice(0,1500).filter(r=>r.Order_Status==='Delivered'&&r.Channel===x.Channel&&r.Order_Date.startsWith(x.Month.slice(0,7)));
 add('Campaigns',x.Month,x.Channel+' / catalog',x.Channel,x.Spend,attributed.length*17,attributed.length,attributed.reduce((n,r)=>n+r.Quantity*r.Selling_Price-r.Discount,0));
 }
 for(const x of data.Expenses)add('Payments',x.Date,'Out',x.Category,x.Amount);
 return data;
}
