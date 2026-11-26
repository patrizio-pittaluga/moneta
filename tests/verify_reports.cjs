'use strict';
const assert=require('node:assert/strict');
const Report=require('../frontend/reporting.js');
const isConsumption=t=>t.type==='expense'&&!['Risparmio','Investimenti'].includes(t.category)&&!t.isTransfer&&!t.isCorrection&&!t.isReversed&&(t.isLoanLoss||t.affectsBalance!==false);
const rows=[
 {id:'1',date:'2026-10-05',type:'expense',amount:50,category:'Alimentari',description:'Supermercato',accountId:'bank'},
 {id:'2',date:'2026-10-15',type:'expense',amount:25,category:'Calcetto',description:'Campo calcetto',accountId:'cash',recurringId:'r1'},
 {id:'3',date:'2026-10-20',type:'expense',amount:100,category:'Risparmio',description:'Accantonamento',accountId:'bank'},
 {id:'4',date:'2026-10-21',type:'expense',amount:200,category:'Investimenti',description:'ETF',accountId:'bank'},
 {id:'5',date:'2026-10-22',type:'transfer',amount:300,category:'Risparmio',description:'Giroconto deposito',fromAccountId:'bank',toAccountId:'deposit',accountId:'bank'},
 {id:'6',date:'2026-10-23',type:'expense',amount:200,category:'Prestiti',description:'Prestito a Marco',accountId:'bank',isLoan:true,isTransfer:true},
 {id:'7',date:'2026-10-25',type:'income',amount:80,category:'Prestiti',description:'Restituzione',accountId:'cash',isTransfer:true},
 {id:'8',date:'2026-10-26',type:'expense',amount:15,category:'Altro',description:'Movimento stornato',accountId:'bank',isReversed:true},
 {id:'9',date:'2026-10-27',type:'expense',amount:20,category:'Prestiti',description:'Prestito non recuperabile',accountId:'bank',isLoanLoss:true,affectsBalance:false},
 {id:'10',date:'2026-10-28',type:'expense',amount:90,category:'Alimentari',description:'Spesa simulata',accountId:'bank',affectsBalance:false},
 {id:'11',date:'2026-10-29',type:'expense',amount:12.75,category:'Alimentari',description:'Rimborso già stornato',accountId:'bank',isCorrection:true},
 {id:'12',date:'2026-09-05',type:'expense',amount:40,category:'Alimentari',description:'Spesa settembre',accountId:'bank'},
 {id:'13',date:'2026-09-10',type:'expense',amount:30,category:'Calcetto',description:'Campo settembre',accountId:'cash'},
 {id:'14',date:'2026-11-03',type:'expense',amount:1000,category:'Viaggi',description:'Futuro',accountId:'bank'},
 {id:'15',date:'2026-10-30',type:'expense',amount:30,category:'Shopping',description:'<img src=x onerror=alert(1)>',accountId:'cc1'},
];
const original=structuredClone(rows);
const base={period:'custom',from:'2026-10-01',to:'2026-10-31'};
const build=(criteria={})=>Report.build(rows,{...base,...criteria},{today:'2026-10-31',isConsumption,accountLabel:id=>id});
let report=build();
assert.equal(report.total,12500,'50+25+20+30 = 125 EUR consumption');
assert.equal(report.previousTotal,7000,'previous 31 days (Sep 1–30)');
assert.equal(report.delta,5500);
assert.equal(report.count,4);
assert.equal(report.excluded.savings,10000);
assert.equal(report.excluded.investments,20000);
assert.equal(report.excluded.transfers,30000);
assert.equal(report.excluded.loans,20000);
assert.equal(report.avgDailyCents,403);
assert.equal(report.recurringCents,2500);
assert.deepEqual(report.categories.map(x=>x.label),['Alimentari','Shopping','Calcetto','Prestiti']);
assert.equal(report.trend.reduce((t,x)=>t+x.amountCents,0),report.total);
assert.equal(report.top[0].amountCents,5000);
assert.equal(build({category:'Calcetto'}).total,2500);
assert.equal(build({account:'cash'}).total,2500);
assert.equal(build({query:'Prestito non recuperabile'}).total,2000);
assert.equal(build({recurrence:'recurring'}).total,2500);
assert.equal(build({recurrence:'single'}).total,10000);
assert.equal(build({min:'25',max:'30'}).total,5500);
assert.equal(build({from:'2026-10-20',to:'2026-10-22'}).total,0);
assert.equal(build({period:'all'}).total,19500,'all history ignores future movements');
assert.equal(Report.bounds({period:'90days'},'2026-11-26').days,90);
assert.equal(Report.bounds({period:'year'},'2026-11-26').from,'2026-01-01');
assert.equal(Report.bounds({period:'previous'},'2026-11-26').to,'2026-10-31');
assert.throws(()=>build({from:'2026-10-20',to:'2026-10-01'}),/data iniziale/);
assert.throws(()=>build({from:'2026-02-30',to:'2026-10-01'}),/valide/);
assert.throws(()=>build({min:'100',max:'20'}),/importi/);
assert.throws(()=>build({period:'custom',from:'',to:'2026-10-31'}),/valide/);
const printable=Report.printable(report,{workspace:'<script>alert(1)</script>',accountLabel:id=>id});
assert.match(printable,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
assert.ok(!printable.includes('<img src=x onerror=alert(1)>'));
assert.ok(!printable.includes('Rimborso già stornato'),'storni excluded from printable report');
assert.deepEqual(rows,original,'No source data mutations');
const shared=[{id:'a',date:'2026-10-05',type:'expense',amount:60,category:'Casa',description:'Fondo',paymentSource:'fund'},
{id:'b',date:'2026-10-05',type:'expense',amount:15,category:'Casa',description:'Personal',paymentSource:'personal'}];
const sc=(f)=>Report.build(shared,{...base,...f},{today:'2026-10-31',scope:'space1',isConsumption});
assert.equal(sc({account:'fund'}).total,6000);
assert.equal(sc({account:'personal'}).total,1500);
console.log('OK: report, periodi, confronto, categorie, conti, ricorrenze, esclusioni, prestiti, sicurezza HTML, fondi condivisi e nessuna mutazione.');
