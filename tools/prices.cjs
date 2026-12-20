'use strict';
// Use exactly the same normalization on GitHub Actions and in a visitor's browser.
const {parseCSV,groupPrices,topicGroups}=require('../price-core.js');
const input=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
const result={};
for(const [id,body] of Object.entries(input)){
  const grid=typeof body==='string'?parseCSV(body.replace(/^\uFEFF/,'')):body;
  const groups=groupPrices(grid);
  const count=groups.reduce((total,g)=>total+g.items.length,0);
  if(count<3 || count>5000)throw Error('Unexpected price list size');
  const topics={};
  for(const name of ["kardiolog","sterilizaciya","stomatolog","oftalmolog","ortoped"])topics[name]=topicGroups(groups,name);
  result[id]={grid,groups,count,topics};
}
process.stdout.write(JSON.stringify(result));
