const assert=require('node:assert/strict');
const test=require('node:test');
const {parseTable,interpret,execute,safeText}=require('../dist/engine');
const workbook=require('../dist/export');
const s=parseTable('\uFEFFCustomer,Region,Amount,Order ID\r\n"Olive, Ltd",North,0.10,0001\r\n"Olive, Ltd",South,0.20,0002\r\n"  Cedar  ",North,-3.50,0003');
const run=q=>execute(s,interpret(q,s));
test('CSV quotes, IDs, newlines and empty trailing fields',()=>{
  assert.equal(s.rows[0][0],'Olive, Ltd');assert.equal(s.rows[0][3],'0001');
  assert.deepEqual(s.types,['text','text','number','text']);
  assert.deepEqual(parseTable('A,B\n"a""b\nc",').rows,[['a"b\nc','']]);
  assert.deepEqual(parseTable('A\tB\n1\t"x\ty"','\t').rows,[['1','x\ty']]);
});
test('refuses ambiguous headers, malformed quoting and shifted data',()=>{
  for(const csv of ['A,a\n1,2','A,B\n1,2,3','A,B\n"abc','A,B\n1','A,B\n"a"x,b'])assert.throws(()=>parseTable(csv));
});
test('four actions and original data integrity',()=>{
  const before=JSON.stringify(s);
  assert.equal(run('show only North region').rows.length,2);
  assert.equal(run('sort Amount descending').rows[0][2],'0.20');
  assert.equal(run('total Amount by Customer').rows[0][1],'0.30');
  assert.equal(run('clean Customer').rows[2][0],'Cedar');assert.equal(JSON.stringify(s),before);
});
test('fails closed for unknown operations, columns and malformed model output',()=>{
  for(const a of [{action:'eval'},{action:'sort',column:'Region',direction:'sideways'},{action:'clean',column:'missing'},{action:'clean',column:'Region',code:'x'}])assert.throws(()=>execute(s,a));
  assert.throws(()=>run('total Customer by Region'));
});
test('workbook encodes formula-like text as literal strings and real negatives as numbers',async()=>{
  const dangerous=parseTable('Note,Price\n"  =1+2",-3.14\n@demo,1.20\n+demo,0\n-demo,2');
  const b=Buffer.from(await workbook(dangerous,safeText).arrayBuffer());
  assert.equal(b.readUInt32LE(0),0x04034b50);assert.ok(b.includes(Buffer.from('<v>-3.14</v>')));
  for(const r of dangerous.rows)assert.ok(b.includes(Buffer.from("'"+r[0])));
  assert.ok(!b.includes(Buffer.from('<f>')));
});
