const test=require('node:test');
const assert=require('node:assert/strict');
const {parseTable,execute}=require('../dist/engine.js');
test('matching preserves unmatched customers and expands multiple orders',()=>{
 const left=parseTable('Customer\nOlive\nCedar'),lookup=parseTable('Customer,Order ID\nolive,0001\nOlive,0002');
 const matched=execute(left,{action:'match',column:'Customer',by:'Customer',lookup});
 assert.deepEqual(matched.rows,[['Olive','0001'],['Olive','0002'],['Cedar','']]);assert.equal(left.rows.length,2);
 assert.throws(()=>execute(left,{action:'match',column:'Customer',by:'Missing',lookup}));
});

