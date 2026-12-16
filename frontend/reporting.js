/* Moneta 2.3.9: report di spesa, elaborati localmente sui movimenti già autorizzati. */
'use strict';
(function(root){
 const dateMs=s=>Date.parse(String(s)+'T00:00:00Z');
 const iso=n=>new Date(n).toISOString().slice(0,10);
 const validDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&Number.isFinite(dateMs(s))&&iso(dateMs(s))===s;
 const cents=n=>Math.round(Number(n)*100);
 const euro=n=>new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'}).format(n/100);
 const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const sortDesc=(a,b)=>(b.amountCents-a.amountCents)||String(b.date).localeCompare(String(a.date));
 const sum=a=>a.reduce((t,row)=>t+row.amountCents,0);
 const ratio=(num,den)=>den?Math.round(num/den*1000)/10:0;
 const labelDay=s=>new Date(s+'T12:00:00Z').toLocaleDateString('it-IT',{day:'2-digit',month:'short',timeZone:'UTC'});
 function bounds(input,today){
  if(!validDate(today))throw Error('Data corrente non valida.');
  const d=new Date(dateMs(today)), y=d.getUTCFullYear(),m=d.getUTCMonth();
  let from='',to=today;
  switch(input.period){
   case 'month':from=iso(Date.UTC(y,m,1));break;
   case 'previous':from=iso(Date.UTC(y,m-1,1));to=iso(Date.UTC(y,m,0));break;
   case '90days':from=iso(dateMs(today)-89*86400000);break;
   case 'year':from=iso(Date.UTC(y,0,1));break;
   case 'custom':from=input.from||'';to=input.to||'';break;
   case 'all':from=input.oldest||today;break;
   default:throw Error('Periodo non riconosciuto.');
  }
  if(!validDate(from)||!validDate(to))throw Error('Seleziona una data di inizio e fine valide.');
  if(from>to)throw Error('La data iniziale non può essere successiva alla data finale.');
  if(from>today)throw Error('La data iniziale non può essere successiva a oggi.');
  const shortened=to>today; if(shortened)to=today;
  const days=Math.round((dateMs(to)-dateMs(from))/86400000)+1;
  if(days>366*20)throw Error('Il periodo massimo analizzabile è 20 anni.');
  const previousTo=iso(dateMs(from)-86400000);
  const previousFrom=iso(dateMs(from)-days*86400000);
  return {from,to,days,previousFrom,previousTo,shortened};
 }
 function matches(tx,criteria,from,to,scope,today){
  if(!validDate(tx.date)||tx.date<from||tx.date>to||tx.date>today)return false;
  if(criteria.category&&tx.category!==criteria.category)return false;
  if(criteria.account){
   if(scope){if((tx.paymentSource||'fund')!==criteria.account)return false;}
   else if((tx.accountId||'bank')!==criteria.account)return false;
  }
  if(criteria.recurrence==='recurring'&&!tx.recurringId)return false;
  if(criteria.recurrence==='single'&&tx.recurringId)return false;
  if(criteria.query){const q=criteria.query.trim().toLocaleLowerCase('it-IT');if(!`${tx.description||''} ${tx.note||''} ${tx.category||''}`.toLocaleLowerCase('it-IT').includes(q))return false;}
  const n=Number(tx.amount);
  if(!Number.isFinite(n)||n<0)return false;
  if(criteria.min!==''&&criteria.min!=null&&n<Number(criteria.min))return false;
  if(criteria.max!==''&&criteria.max!=null&&n>Number(criteria.max))return false;
  return true;
 }
 function grouping(rows,key){
  const map=new Map();
  for(const t of rows){const label=key(t)||'Senza categoria',v=map.get(label)||{label,amountCents:0,count:0};v.amountCents+=t.amountCents;v.count++;map.set(label,v);}
  return [...map.values()].sort((a,b)=>b.amountCents-a.amountCents||a.label.localeCompare(b.label,'it'));
 }
 function build(rows,criteria,options={}){
  const today=options.today||iso(Date.now()),scope=options.scope||'',isConsumption=options.isConsumption;
  if(typeof isConsumption!=='function')throw Error('Classificazione contabile mancante.');
  const base={period:'90days',from:'',to:'',category:'',account:'',recurrence:'',query:'',min:'',max:'',...criteria};
  const numbers=['min','max'].map(k=>base[k]===''||base[k]==null?null:Number(base[k]));
  if(numbers.some(n=>n!==null&&(!Number.isFinite(n)||n<0))||(numbers[0]!==null&&numbers[1]!==null&&numbers[0]>numbers[1]))throw Error('Controlla gli importi minimo e massimo.');
  const allValid=rows.filter(r=>validDate(r.date)&&r.date<=today);
  const oldest=allValid.length?allValid.map(r=>r.date).sort()[0]:today;
  const date=bounds({...base,oldest},today);
  const mapRows=(start,end)=>allValid.filter(t=>matches(t,base,start,end,scope,today));
  const current=mapRows(date.from,date.to), previous=mapRows(date.previousFrom,date.previousTo);
  const useExpense=arr=>arr.filter(isConsumption).map(t=>({...t,amountCents:cents(t.personalAmount??t.amount),grossAmountCents:cents(t.amount)}));
  const expenses=useExpense(current),previousExpenses=useExpense(previous),total=sum(expenses),previousTotal=sum(previousExpenses);
  const categories=grouping(expenses,t=>t.category), accounts=grouping(expenses,t=>scope?(t.paymentSource==='personal'?'Pagamento personale':'Fondo comune'):(options.accountLabel?options.accountLabel(t.accountId||'bank'):t.accountId||'bank'));
  categories.forEach(cat=>{cat.share=ratio(cat.amountCents,total);cat.previousCents=sum(previousExpenses.filter(t=>t.category===cat.label));cat.deltaCents=cat.amountCents-cat.previousCents;});
  const monthCount=date.days;
  const unit=monthCount<=45?'day':monthCount<=140?'week':monthCount<=900?'month':'quarter';
  function keyFor(t){
   if(unit==='day')return t.date;
   if(unit==='week'){const weeks=Math.floor((dateMs(t.date)-dateMs(date.from))/604800000);return iso(dateMs(date.from)+weeks*604800000);}
   if(unit==='month')return t.date.slice(0,7);
   const d=new Date(dateMs(t.date));return `${d.getUTCFullYear()}-T${Math.floor(d.getUTCMonth()/3)+1}`;
  }
  const trendMap=new Map();
  for(let ms=dateMs(date.from);ms<=dateMs(date.to);){
   const stamp=iso(ms),key=keyFor({date:stamp});if(!trendMap.has(key))trendMap.set(key,{label:unit==='day'||unit==='week'?labelDay(key):key,amountCents:0,count:0,key});
   if(unit==='day')ms+=86400000;
   else if(unit==='week')ms+=604800000;
   else if(unit==='month'){const d=new Date(ms);ms=Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1);}
   else {const d=new Date(ms);ms=Date.UTC(d.getUTCFullYear(),Math.floor(d.getUTCMonth()/3)*3+3,1);}
  }
  for(const t of expenses){const item=trendMap.get(keyFor(t));if(item){item.amountCents+=t.amountCents;item.count++;}}
  const recurring=expenses.filter(t=>!!t.recurringId),oneOff=expenses.filter(t=>!t.recurringId);
  const values=expenses.map(t=>t.amountCents).sort((a,b)=>a-b);
  const median=values.length?(values.length%2?values[(values.length-1)/2]:Math.round((values[values.length/2-1]+values[values.length/2])/2)):0;
  const excluded={savings:0,investments:0,transfers:0,loans:0,excludedCount:0};
  for(const t of current){
   if(isConsumption(t)||t.isReversed||t.isCorrection||t.reversed)continue;
   if(t.type==='transfer'){excluded.transfers+=Math.max(0,cents(t.amount));excluded.excludedCount++;}
   else if(t.isLoan&&!t.isLoanLoss&&t.type==='expense'){excluded.loans+=Math.max(0,cents(t.amount));excluded.excludedCount++;}
   else if(t.type==='expense'&&t.category==='Risparmio'){excluded.savings+=Math.max(0,cents(t.amount));excluded.excludedCount++;}
   else if(t.type==='expense'&&t.category==='Investimenti'){excluded.investments+=Math.max(0,cents(t.amount));excluded.excludedCount++;}
  }
  const advice=[];
  if(!expenses.length)advice.push('Nessuna spesa effettiva nel periodo e con i filtri selezionati.');
  else{
   if(previousTotal&&total>previousTotal*1.15)advice.push(`Le spese filtrate sono aumentate del ${ratio(total-previousTotal,previousTotal).toLocaleString('it-IT')}% rispetto ai ${date.days} giorni precedenti.`);
   if(categories[0]?.share>=35)advice.push(`La categoria ${categories[0].label} rappresenta il ${categories[0].share.toLocaleString('it-IT')}% delle spese: controlla le voci più rilevanti.`);
   if(sum(recurring)>=total*.35)advice.push(`Le operazioni marcate come ricorrenti rappresentano il ${ratio(sum(recurring),total).toLocaleString('it-IT')}% del totale: verifica abbonamenti e costi fissi.`);
   if(expenses.some(t=>t.amountCents>total*.40)&&expenses.length>1)advice.push('Un singolo movimento supera il 40% delle spese del periodo: può essere una spesa straordinaria.');
   if(!advice.length)advice.push('Le spese selezionate non mostrano concentrazioni particolarmente elevate secondo le soglie automatiche.');
  }
  return {filters:base,dates:date,scope,total,previousTotal,delta:total-previousTotal,
   count:expenses.length,avgDailyCents:Math.round(total/date.days),avgMovementCents:expenses.length?Math.round(total/expenses.length):0,medianCents:median,
   categories,accounts,recurringCents:sum(recurring),recurringCount:recurring.length,oneOffCents:sum(oneOff),excluded,
   trend:[...trendMap.values()],top:[...expenses].sort(sortDesc).slice(0,10),expenses:[...expenses].sort((a,b)=>String(b.date).localeCompare(a.date)||sortDesc(a,b)),advice,generatedAt:options.generatedAt||new Date().toISOString()};
 }
 function printable(report,{workspace='Il mio bilancio',accountLabel}={}){
  const r=report,fmt=euro,date=r.dates;
  const safe=(s)=>escape(s);
  const table=(header,rows)=>`<table><thead><tr>${header.map(h=>`<th>${safe(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${safe(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const cate=table(['Categoria','Movimenti','Totale','%'],r.categories.map(x=>[x.label,x.count,fmt(x.amountCents),x.share+'%']));
  const accounts=table(['Conto / metodo','Movimenti','Totale'],r.accounts.map(x=>[x.label,x.count,fmt(x.amountCents)]));
  const trend=table(['Periodo','Movimenti','Spese'],r.trend.map(x=>[x.label,x.count,fmt(x.amountCents)]));
  const movements=table(['Data','Descrizione','Categoria','Conto','Importo','Ricorrente'],r.expenses.map(t=>[t.date,t.description,t.category,r.scope?(t.paymentSource==='personal'?'Personale':'Fondo comune'):(accountLabel?accountLabel(t.accountId||'bank'):t.accountId||'bank'),fmt(t.amountCents),t.recurringId?'Sì':'No']));
  const comp=r.previousTotal?`${fmt(r.previousTotal)} (${r.delta>=0?'+':''}${(100*r.delta/r.previousTotal).toFixed(1)}%)`:fmt(r.previousTotal)+' (nessuna base per una variazione %)';
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Moneta · Report spese ${safe(date.from)} – ${safe(date.to)}</title><style>body{font:13px/1.5 system-ui,-apple-system,sans-serif;color:#17283a;max-width:960px;padding:32px;margin:auto}h1{margin:0;font-size:28px}h2{font-size:17px;margin:28px 0 8px;border-bottom:2px solid #d7e1e7;padding-bottom:5px}.sub{color:#536579}.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:22px}.stat{background:#f1f7f6;padding:12px;border-radius:9px}.stat strong{display:block;font-size:19px}table{border-collapse:collapse;width:100%;margin:10px 0 15px;page-break-inside:auto}td,th{padding:8px;border-bottom:1px solid #dbe3e9;text-align:left;font-size:11px;overflow-wrap:anywhere}th{background:#e9f0f2}tr{break-inside:avoid}ul{padding-left:22px}.note{font-size:11px;color:#536579;padding:10px 0}.footer{margin-top:30px;border-top:1px solid #bacbd5;padding-top:10px}@media(max-width:560px){body{padding:12px}.stats{grid-template-columns:1fr 1fr}}@media print{@page{size:A4;margin:14mm}body{padding:0;max-width:none}h2{break-after:avoid}.stat{background:#f1f7f6!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head><body><header><p class="sub">MONETA · REPORT PERSONALE</p><h1>Analisi dettagliata delle spese</h1><p class="sub">${safe(workspace)} · ${safe(date.from)} → ${safe(date.to)} (${date.days} giorni) · Creato ${safe(r.generatedAt.slice(0,10))}</p><p class="sub">Filtri: ${safe([r.filters.category||'Tutte le categorie',r.filters.account||'Tutti i conti',r.filters.recurrence||'Tutte le operazioni',r.filters.query||'Nessuna ricerca'].join(' · '))}</p></header><div class="stats"><div class="stat">Spese effettive<strong>${fmt(r.total)}</strong></div><div class="stat">Numero operazioni<strong>${r.count}</strong></div><div class="stat">Media giornaliera<strong>${fmt(r.avgDailyCents)}</strong></div><div class="stat">Media per movimento<strong>${fmt(r.avgMovementCents)}</strong></div><div class="stat">Spese ricorrenti<strong>${fmt(r.recurringCents)}</strong></div><div class="stat">Periodo precedente<strong>${comp}</strong></div></div><h2>Analisi automatica</h2><ul>${r.advice.map(s=>`<li>${safe(s)}</li>`).join('')}</ul><h2>Ripartizione per categoria</h2>${cate}<h2>Andamento nel periodo</h2>${trend}<h2>Metodi di pagamento</h2>${accounts}<h2>Operazioni escluse dai consumi</h2><p>Risparmio registrato come uscita: ${fmt(r.excluded.savings)} · Investimenti: ${fmt(r.excluded.investments)} · Prestiti concessi: ${fmt(r.excluded.loans)} · Giroconti: ${fmt(r.excluded.transfers)}</p><h2>Elenco completo delle spese (${r.count})</h2>${movements||'<p>Nessuna spesa.</p>'}<p class="note footer">I dati sono elaborati localmente dai movimenti caricati. Giroconti, prestiti concessi/restituiti, accantonamenti e investimenti sono esclusi dai consumi; eventuali perdite definitive sui prestiti sono spese. Le analisi automatiche sono descrittive e non sostituiscono la riconciliazione bancaria.</p></body></html>`;
 }
 const API={build,bounds,printable,euro,escape,validDate};
 root.MonetaReports=API;
 if(typeof module==='object'&&module.exports)module.exports=API;
})(typeof window!=='undefined'?window:globalThis);
