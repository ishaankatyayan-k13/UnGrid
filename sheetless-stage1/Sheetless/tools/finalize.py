"""Install live formula bodies, cached results, and Excel calculated-column metadata."""
from pathlib import Path
import json, zipfile, xml.etree.ElementTree as E
base=Path(__file__).resolve().parents[1]
spec=json.loads((base/'tools/model.json').read_text())
target=base/'samples/Ecommerce-Profit-Model.xlsx'
ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
E.register_namespace('x',ns)
def tag(k): return '{'+ns+'}'+k
def col(i): return (chr(65+i) if i<26 else 'A'+chr(65+i-26))
def write(doc): return E.tostring(doc,encoding='utf-8',xml_declaration=True)
tables={t['name']:t for ts in spec.values() for t in ts}
with zipfile.ZipFile(target) as src, zipfile.ZipFile(target.with_suffix('.tmp'),'w',zipfile.ZIP_DEFLATED) as dest:
 for part in src.namelist():
  raw=src.read(part)
  if part.startswith('xl/worksheets/sheet') and part.endswith('.xml'):
   idx=int(part.split('sheet')[-1][:-4])-1
   name=list(spec)[idx]; root=E.fromstring(raw)
   rows={int(r.get('r')):r for r in root.find(tag('sheetData'))}
   for t in spec[name]:
    for i,values in enumerate(t['rows'],t.get('start',1)+1):
     cells={c.get('r'):c for c in rows[i]}
     for j,x in enumerate(values):
      if not isinstance(x,dict): continue
      addr=col(j)+str(i); c=cells.get(addr)
      if c is None: c=E.SubElement(rows[i],tag('c'),r=addr)
      c.set('t','str' if isinstance(x['v'],str) else 'n')
      for child in list(c): c.remove(child)
      E.SubElement(c,tag('f')).text=x['f']
      E.SubElement(c,tag('v')).text=str(x['v'])
   if name not in ('Orders','Products','Customers','Ad_Spend','Assumptions'):
    root.insert(list(root).index(root.find(tag('sheetData')))+1,E.Element(tag('sheetProtection'),sheet='1',autoFilter='0'))
   if name=='Dashboard':
    for c in root.find(tag('cols')):
     if c.get('min') in ('1','2'): c.set('width','35')
   raw=write(root)
  elif part.startswith('xl/tables/') and part.endswith('.xml'):
   root=E.fromstring(raw);t=tables[root.get('name')]
   if root.find(tag('autoFilter')) is None: root.insert(0,E.Element(tag('autoFilter'),ref=root.get('ref')))
   for j,column in enumerate(root.find(tag('tableColumns'))):
    if t['name'] in ('OrdersT','CustomersT') and isinstance(t['rows'][0][j],dict):
     E.SubElement(column,tag('calculatedColumnFormula')).text=t['rows'][0][j]['f']
   raw=write(root)
  elif part=='xl/workbook.xml':
   root=E.fromstring(raw);calc=root.find(tag('calcPr'))
   if calc is None: calc=E.SubElement(root,tag('calcPr'))
   calc.set('fullCalcOnLoad','1');raw=write(root)
  dest.writestr(part,raw)
target.with_suffix('.tmp').replace(target)
