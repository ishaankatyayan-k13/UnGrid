import fs from 'node:fs';
import {Workbook,SpreadsheetFile} from '@oai/artifact-tool';
const spec=JSON.parse(fs.readFileSync('tools/model.json')),book=Workbook.create();
const col=i=>i<26?String.fromCharCode(65+i):'A'+String.fromCharCode(65+i-26);
const tabs=Object.fromEntries(Object.keys(spec).map(k=>[k,book.worksheets.add(k)]));
for(const [name,tables] of Object.entries(spec)){
 const sh=tabs[name];sh.freezePanes.freezeRows(1);
 for(const t of tables){
 const start=t.start||1,end=start+t.rows.length,last=col(t.heads.length-1),range=sh.getRange('A'+start+':'+last+end);
 range.values=[t.heads,...t.rows.map(r=>r.map(x=>x?.f?x.v:x))];
 const tab=sh.tables.add('A'+start+':'+last+end,true,t.name);tab.style='TableStyleMedium4';
 for(const [j,h] of t.heads.entries()){
 const l=col(j),c=sh.getRange(l+(start+1)+':'+l+end),examples=t.rows.map(r=>r[j]?.f?r[j].v:r[j]),width=Math.max(h.length,...examples.map(v=>String(v??'').length));
 c.format.columnWidth=Math.min(100,Math.max(13,width+3));
 c.format.font={name:'Calibri',color:t.rows[0][j]?.f?'#131F20':['Orders','Products','Customers','Ad_Spend','Assumptions'].includes(name)?'#1748A3':'#131F20'};
 if(/date|^Month$|^Cohort$|First month|First eligible order/i.test(h))c.setNumberFormat('dd mmm yyyy');
 else if(/return rate|gross margin/i.test(h))c.setNumberFormat('0.0%');
 else if(/cost|price|sales|revenue|profit|fees|fulfil|cash|ltv|cac|flow|value|spend|billed|refund|COGS|contribution|purchases|balance|overhead/i.test(h)&&!['Status','Quality','Cash alert','Health','LTV to CAC','Top five','Bottom five'].includes(h))c.setNumberFormat('"₹"#,##0;[Red]("₹"#,##0);"-"');
 }
 const head=sh.getRange('A'+start+':'+last+start);head.format.fill='#154D48';head.format.font={bold:true,color:'#FFFFFF'};head.format.rowHeight=25;
 }
}
for(const [sheet,range,fmt] of [['Dashboard','B2:B11','"₹"#,##0;[Red]("₹"#,##0)'],['Dashboard','B3','0.0%'],['Dashboard','B6','0.0%'],['Dashboard','B9','0.0%'],['Dashboard','B8','0.00"x"'],['Assumptions','B2','0%'],['Assumptions','B5','0%'],['Assumptions','B7','dd mmm yyyy'],['Data_Cleaning_Checks','B7','0.00%'],['Customer_Metrics','B4','0%'],['Profit_by_Channel','I2:I49','0.00"x"']])tabs[sheet].getRange(range).setNumberFormat(fmt);
for(const [c,v] of [['H',['Instagram Ads','Google Ads','Marketplace','Organic']],['I',['Prepaid','COD']],['M',['Delivered','Returned','Cancelled']]])tabs.Orders.getRange(c+'2:'+c+'50000').dataValidation={rule:{type:'list',values:v}};
for(const [sheet,range,expression] of [['Orders','S2:S1502','S2<>"Clean"'],['Profit_by_Channel','J2:J49','J2<0'],['Cash_Flow','H2:H13','H2<0']])tabs[sheet].getRange(range).conditionalFormats.addCustom(expression,{fill:'#FCE0DA'});
tabs.Orders.getRange('S2:S1502').conditionalFormats.addCustom('S2="Clean"',{fill:'#D8EFDD'});
tabs.Profit_by_SKU.getRange('N2:N21').conditionalFormats.add('colorScale',{colors:['#D96859','#FAE9BB','#54AB8B']});
const dash=tabs.Dashboard;
for(const [type,title,sheet,refs,p1,p2] of [
 ['line','Net revenue and paper profit','Cash_Flow',['A1:A13','L1:L13','I1:I13'],'F2','N17'],
 ['bar','Profit after ads by channel','Dashboard',['A24:A28','B24:B28'],'O2','W17'],
 ['bar','Highest contribution','Dashboard',['A32:A37','B32:B37'],'F18','N33'],
 ['bar','Lowest contribution','Dashboard',['C32:C37','D32:D37'],'O18','W33'],
 ['bar','Return rate by product','Profit_by_SKU',['B1:B21','L1:L21'],'F34','N55'],
 ['line','Cash movement','Cash_Flow',['A1:A13','G1:G13','H1:H13'],'O34','W55']]){
 const c=dash.charts.add(type,refs.map(r=>tabs[sheet].getRange(r)));c.title=title;c.setPosition(p1,p2);
}
const out=await SpreadsheetFile.exportXlsx(book);await out.save('samples/Ecommerce-Profit-Model.xlsx');