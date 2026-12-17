'use strict';
(() => {
const CATS=["Casa", "Affitto e mutuo", "Condominio", "Alimentari", "Ristoranti", "Bar e caffè", "Bollette", "Telefonia e Internet", "Abbonamenti", "Trasporti", "Carburante", "Auto e manutenzione", "Assicurazioni", "Salute", "Farmacia", "Istruzione", "Animali domestici", "Abbigliamento", "Shopping", "Tecnologia", "Svago", "Calcetto", "Investimenti", "Risparmio", "Viaggi", "Regali", "Tasse", "Spese bancarie", "Altro"].sort((a,b)=>a.localeCompare(b,'it'));
const INCOME=["Stipendio", "Bonus e premi", "Straordinari", "Lavoro autonomo", "Affitti percepiti", "Vendite", "Regali ricevuti", "Interessi", "Dividendi", "Rimborsi", "Extra", "Altre entrate"].sort((a,b)=>a.localeCompare(b,'it'));
const DEFAULT_BUDGETS={Casa:700,Alimentari:400,Trasporti:180,Bollette:220,Salute:100,Svago:160,Shopping:140,Altro:100};
const $=id=>document.getElementById(id);
const html=s=>String(s??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
// La visibilità è solo nella memoria della pagina: a ogni nuova apertura il saldo è nascosto.
let balancesVisible=false;
const BALANCE_MASK='••••••';
function displayBalance(id,amount){
 const node=$(id);
 node.dataset.balanceValue=money(amount);
 node.textContent=balancesVisible?node.dataset.balanceValue:BALANCE_MASK;
 node.dataset.balanceMasked=String(!balancesVisible);
}
function displayPrivateValue(id,amount){
 const node=$(id);
 node.dataset.privateValue=money(amount);
 node.textContent=balancesVisible?node.dataset.privateValue:BALANCE_MASK;
}
function updateBalanceVisibility(){
 for(const id of ['totalBalance','fundBalance']){
  const node=$(id);if(!node)continue;
  node.textContent=balancesVisible?(node.dataset.balanceValue||BALANCE_MASK):BALANCE_MASK;
  node.dataset.balanceMasked=String(!balancesVisible);
 }
 document.querySelectorAll('[data-private-value]').forEach(node=>{node.textContent=balancesVisible?node.dataset.privateValue:BALANCE_MASK;});
 document.querySelectorAll('[data-balance-toggle]').forEach(btn=>{
  btn.setAttribute('aria-label',balancesVisible?'Nascondi saldo':'Mostra saldo');
  btn.setAttribute('title',balancesVisible?'Nascondi saldo':'Mostra saldo');
  btn.setAttribute('aria-pressed',String(balancesVisible));
  btn.classList.toggle('balance-visible',balancesVisible);
 });
}
function bindBalancePrivacy(){
 document.querySelectorAll('[data-balance-toggle]').forEach(btn=>btn.addEventListener('click',()=>{
  balancesVisible=!balancesVisible;updateBalanceVisibility();
 }));
 updateBalanceVisibility();
}
const money=n=>new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'}).format(Number(n)||0);
const usd=n=>new Intl.NumberFormat('it-IT',{style:'currency',currency:'USD'}).format(Number(n)||0);
const base64url=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const localDay=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const monthKey=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
const dateName=s=>new Date(s+'T12:00:00').toLocaleDateString('it-IT',{day:'2-digit',month:'short',year:'numeric'});
let fundData=null,fundMembers=[],insightsData=null,reverseOperationId=null,capitalEditId=null;
let insightsDirty=true,insightsVersion=0,insightsRequest=null;
let accountsData=null,cardEditId=null,loanAction=null,shareCollectAction=null,quickEditingId=null,quickAdvanceEditingId=null,quickAdvanceRevision=null,quickManualCategory=false;
let config,token=null,state={transactions:[],budgets:{},recurring:[],planned:[],transferRules:[],categoryRules:[]},favorites=[],calendarMonth=new Date(),calendarDate='',editPlanId=null,completePlanId=null,costs=null,month=new Date(),view='home',editId=null,editRecId=null,busy=false,me=null,activeSpace='',members=[];
function isCreditPaid(t){
 const card=accountsData?.accounts?.find(x=>x.id===t.accountId&&x.kind==='credit');
 if(!card)return false;const date=new Date(t.date+'T12:00:00');let y=date.getFullYear(),m=date.getMonth(),cutoff=Math.min(card.closingDay,new Date(y,m+1,0).getDate());if(date.getDate()>cutoff){m++;if(m===12){m=0;y++;}}const cycle=String(y)+'-'+String(m+1).padStart(2,'0');return !!accountsData?.cycles?.some(x=>x.cardId===card.id&&x.cycle===cycle&&x.status==='paid');
}
const selectedSpace=()=>me?.spaces?.find(s=>s.id===activeSpace);
const canWrite=()=>!activeSpace||selectedSpace()?.role!=='viewer';
const scopedPath=path=>activeSpace&&/^\/(?:state|transactions|budgets|recurring|planned|favorites|fund|insights|capital)(?:\/|$|\?)/.test(path)?path+(path.includes('?')?'&':'?')+'spaceId='+encodeURIComponent(activeSpace):path;
month.setDate(1);
function error(msg){$('errorBanner').textContent=msg;$('errorBanner').classList.remove('hidden');window.scrollTo({top:0,behavior:'smooth'});}
function clearError(){$('errorBanner').classList.add('hidden');}
function jwtExpired(jwt){try{const c=JSON.parse(atob(jwt.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));return c.exp*1000<=Date.now()+15000;}catch{return true;}}
const callbackUrl=()=>location.origin+'/';
async function login(){const verifier=base64url(crypto.getRandomValues(new Uint8Array(32)));const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));const nonce=base64url(crypto.getRandomValues(new Uint8Array(24)));sessionStorage.setItem('moneta-pkce',verifier);sessionStorage.setItem('moneta-state',nonce);const q=new URLSearchParams({response_type:'code',client_id:config.clientId,redirect_uri:callbackUrl(),scope:'openid email',state:nonce,code_challenge:base64url(digest),code_challenge_method:'S256'});location.assign(config.cognitoUrl+'/oauth2/authorize?'+q);}
async function handleCallback(){const q=new URLSearchParams(location.search);if(q.has('error'))throw Error('Cognito: '+(q.get('error_description')||q.get('error')));if(!q.has('code'))return;const verifier=sessionStorage.getItem('moneta-pkce');const saved=sessionStorage.getItem('moneta-state');sessionStorage.removeItem('moneta-pkce');sessionStorage.removeItem('moneta-state');const code=q.get('code');const valid=Boolean(verifier&&saved&&saved===q.get('state'));history.replaceState({},'',location.pathname);if(!valid)throw Error('Stato di autenticazione non valido.');const body=new URLSearchParams({grant_type:'authorization_code',client_id:config.clientId,code,code_verifier:verifier,redirect_uri:callbackUrl()});const r=await fetch(config.cognitoUrl+'/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});const data=await r.json();if(!r.ok||!data.access_token)throw Error('Login fallito: '+(data.error||r.status));token=data.access_token;sessionStorage.setItem('moneta-token',token);}
function logout(){sessionStorage.removeItem('moneta-token');token=null;location.assign(config.cognitoUrl+'/logout?'+new URLSearchParams({client_id:config.clientId,logout_uri:callbackUrl()}));}
// Solo letture e aggiornamenti idempotenti possono essere ritentati automaticamente.
// Non ripetere POST di movimenti, rimborsi o trasferimenti: potrebbero creare duplicati.
async function api(path,method='GET',obj){
 if(!token||jwtExpired(token)){sessionStorage.removeItem('moneta-token');throw Error('Sessione scaduta. Effettua nuovamente il login.');}
 const url=config.apiUrl+scopedPath(path);
 const opts={method,headers:{Authorization:'Bearer '+token,...(obj===undefined?{}:{'Content-Type':'application/json'})},body:obj===undefined?undefined:JSON.stringify(obj),cache:'no-store'};
 const retryable=method==='GET'||method==='PUT';
 for(let attempt=0;attempt<3;attempt++){
  const r=await fetch(url,opts);
  if(r.status===429&&retryable&&attempt<2){
   const retryAfter=Number(r.headers?.get?.('Retry-After'));
   const wait=Number.isFinite(retryAfter)&&retryAfter>0?Math.min(2500,retryAfter*1000):(350*(2**attempt)+Math.floor(Math.random()*160));
   await new Promise(resolve=>setTimeout(resolve,wait));
   continue;
  }
  if(r.status===204)return null;
  const data=await r.json().catch(()=>({}));
  if(!r.ok){
   if(r.status===429)throw Error('Troppe richieste contemporanee (429). Attendi qualche secondo e aggiorna; verifica il movimento prima di reinserirlo.');
   throw Error(data.error||'Errore API '+r.status);
  }
  return data;
 }
}
// Il refresh completo serve al login, al cambio di bilancio e al pulsante Aggiorna.
// Le normali modifiche usano invece la risposta della scrittura (vedi applyTransactionChange).
async function reload(){clearError();const scope=activeSpace;try{const [data,favs,accounts]=await Promise.all([api('/state'),api('/favorites'),activeSpace?Promise.resolve(null):api('/accounts')]);if(scope!==activeSpace)return true;accountsData=accounts;state={transactions:Array.isArray(data.transactions)?data.transactions:[],budgets:{...DEFAULT_BUDGETS,...data.budgets},recurring:Array.isArray(data.recurring)?data.recurring:[],planned:Array.isArray(data.planned)?data.planned:[],transferRules:Array.isArray(data.transferRules)?data.transferRules:[],categoryRules:Array.isArray(data.categoryRules)?data.categoryRules:[]};favorites=Array.isArray(favs.favorites)?favs.favorites:[];invalidateInsights();render();if(view==='fund'&&activeSpace)await loadFund();if(!activeSpace&&['home','insights'].includes(view))await loadInsights();if(view==='accounts'&&!activeSpace)renderAccounts();return true;}catch(e){error(e.message);return false;}}
function navigate(target){if(target==='recurring')target='calendar';if(target==='accounts'&&activeSpace){error('I conti appartengono al bilancio personale.');target='home';}if(target==='fund'&&!activeSpace){error('Per il Fondo comune seleziona prima un bilancio condiviso.');target='spaces';}if(target==='insights'&&activeSpace){error('Per gli Insights personali seleziona Il mio bilancio.');target='home';}if(['costs','users'].includes(target)&&!me?.isAdmin){error('Accesso ai costi AWS riservato agli amministratori');return;}view=target;document.querySelectorAll('.view').forEach(el=>el.classList.toggle('hidden',el.id!=='view-'+target));document.querySelectorAll('.nav-btn').forEach(el=>el.classList.toggle('active',el.dataset.view===target));$('topSection').textContent={home:'Panoramica',accounts:'I miei conti',movements:'Movimenti',recurring:'Ricorrenze',costs:'Costi AWS',users:'Gestione utenti',spaces:'Bilanci condivisi',settings:'Budget e dati',calendar:'Scadenze e ricorrenze',fund:'Fondo comune',insights:'Moneta Insights',reports:'Report spese'}[target];window.scrollTo({top:0});if(target==='costs'&&costs)renderCosts();if(target==='users')loadUsers();if(target==='spaces')renderSpaces();if(target==='calendar')renderCalendar();if(target==='fund')loadFund();if(target==='accounts')renderAccounts();if(target==='reports'){prepareReportOptions();runExpenseReport();}if(['home','insights'].includes(target)&&!activeSpace)loadInsights();if($('mobileMoreMenu'))$('mobileMoreMenu').classList.add('hidden');document.querySelectorAll('[data-mobile-view]').forEach(el=>el.classList.toggle('active',el.dataset.mobileView===target));}
const isConsumption=t=>t.type==='expense'&&(!t.isSharedExpense||Number(t.personalAmount)>0)&&!['Risparmio','Investimenti'].includes(t.category)&&!t.isTransfer&&!t.isCorrection&&!t.isReversed&&(t.isLoanLoss||t.affectsBalance!==false);
const sum=(list,type)=>list.filter(t=>type==='expense'?isConsumption(t):t.type==='income'&&!t.isTransfer&&!t.isCorrection&&!t.isReversed&&(activeSpace||t.affectsBalance!==false)).reduce((a,x)=>a+Math.round(Number(type==='expense'?(x.personalAmount??x.amount):x.amount)*100),0)/100;
function balance(list){return Math.round(list.reduce((acc,t)=>acc+(t.affectsBalance===false?0:(t.type==='income'?1:-1)*Math.round(Number(t.amount)*100)),0))/100;}
const txSort=(a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id);
function table(items,actions=false){if(!items.length)return '<div class="empty">Nessun movimento presente.</div>';return `<table class="data-table"><thead><tr><th>DESCRIZIONE</th><th>CATEGORIA</th><th>DATA</th><th class="right">IMPORTO</th>${actions?'<th class="right">AZIONI</th>':''}</tr></thead><tbody>${items.map(t=>`<tr><td><strong>${html(t.description)}</strong>${t.recurringId?'<div class="muted">↻ Ricorrente</div>':''}${isCreditPaid(t)?'<div class="muted">Estratto conto saldato · non modificabile</div>':''}${!activeSpace?'<div class="muted">'+html(t.type==='transfer'?paymentAccountLabel(t.fromAccountId)+' → '+paymentAccountLabel(t.toAccountId):paymentAccountLabel(t.accountId||'bank'))+'</div>':''}${t.isTransfer?'<div class="muted">⇄ Trasferimento · escluso da entrate e spese</div>':''}${t.isCorrection?'<div class="muted">↶ Storno tracciato · escluso dalle statistiche</div>':''}${t.isReversed?'<div class="muted">Stornato · escluso dalle statistiche</div>':''}${t.linkedSpaceId?'<div class="muted">♧ Collegato a un bilancio condiviso'+(t.affectsBalance===false?' · nessun addebito personale':'')+'</div>':''}${activeSpace&&t.paymentSource==='personal'?'<div class="muted">Pagato con denaro personale</div>':''}</td><td><span class="pill">${html(t.category)}</span></td><td class="date-text">${html(dateName(t.date))}</td><td class="right ${t.type==='income'?'positive':'negative'}"><strong>${t.type==='transfer'?'↔ ':t.type==='income'?'+':'−'}${money(t.amount)}</strong></td>${actions?`<td class="right">${t.isAdvance&&!activeSpace&&canWrite()?`<button class="table-action" data-edit="${html(t.id)}">Modifica anticipo</button>`:!t.readOnly&&!t.isLoan&&!t.isLoanLoss&&!t.isAdvance&&!t.isSharedExpense&&!t.isSharedContribution&&!t.ledgerOperationId&&!isCreditPaid(t)&&canWrite()?`<button class="table-action" data-fav-tx="${html(t.id)}" title="Aggiungi ai preferiti">☆</button><button class="table-action" data-edit="${html(t.id)}">Modifica</button><button class="table-action danger" data-delete="${html(t.id)}">Elimina</button>`:'<span class="muted">Solo lettura</span>'}</td>`:''}</tr>`).join('')}</tbody></table>`;}
// Il desktop mantiene la tabella; sui telefoni le righe diventano schede con azioni touch.
function allMovementRows(){
 const moves=[...state.transactions];
 if(activeSpace||!accountsData)return moves;
 for(const tr of accountsData.transfers||[]){
  const cat=tr.category||('deposit'===tr.fromAccountId||'deposit'===tr.toAccountId?'Risparmio':'Trasferimento');
  moves.push({id:'view-'+tr.id,transferId:tr.id,date:tr.date,amount:Number(tr.amount),
   type:'transfer',category:cat,isTransfer:true,readOnly:true,reversed:tr.reversed,isReversed:!!tr.reversed,reversalOf:tr.reversalOf,isCorrection:!!tr.reversalOf,
   recurringId:tr.transferRuleId||'',fromAccountId:tr.fromAccountId,toAccountId:tr.toAccountId,
   description:(tr.note&&!tr.reversalOf?tr.note:'Giroconto')+' · '+paymentAccountLabel(tr.fromAccountId)+' → '+paymentAccountLabel(tr.toAccountId),
   note:tr.note||'',accountId:tr.fromAccountId});
 }
 return moves;
}
function movementActions(t){
 if(t.isAdvance&&!activeSpace&&canWrite())return `<button class="table-action" data-edit="${html(t.id)}">Modifica anticipo</button>`;
 const editable=!t.readOnly&&!t.ledgerOperationId&&!t.isLoan&&!t.isLoanLoss&&!t.isAdvance&&!t.isSharedExpense&&!t.isSharedContribution&&!isCreditPaid(t)&&canWrite();
 if(!editable)return `<span class="muted">${t.isLoan?'Gestisci da I miei conti':t.type==='transfer'?'Giroconto tracciato':t.isLoanLoss?'Perdita contabilizzata':'Solo lettura'}</span>`;
 return `<button class="table-action" data-fav-tx="${html(t.id)}" title="Aggiungi ai preferiti">☆</button><button class="table-action" data-edit="${html(t.id)}">Modifica</button><button class="table-action danger" data-delete="${html(t.id)}">Elimina</button>`;
}
function movementCards(items){
 return '<div class="movement-card-list">'+items.map(t=>{
  const transfer=t.type==='transfer',loan=Boolean(t.isLoan),loss=Boolean(t.isLoanLoss);
  const label=transfer?`${paymentAccountLabel(t.fromAccountId)} → ${paymentAccountLabel(t.toAccountId)}`:paymentAccountLabel(t.accountId||'bank');
  const sign=transfer?'↔':t.type==='income'?'+':'−';
  const amountClass=transfer?'movement-neutral':t.type==='income'?'positive':loan?'movement-neutral':'negative';
  return `<article class="movement-card" aria-label="${html(t.description)} ${html(money(t.amount))}">
   <div class="movement-card-top"><div class="movement-card-main"><strong>${html(t.description)}</strong><small>${html(label)}</small></div>
   <div class="movement-card-price ${amountClass}"><strong>${sign}${html(money(t.amount))}</strong><small>${html(dateName(t.date))}</small></div></div>
   <div class="movement-card-bottom"><span class="pill">${html(t.category)}</span>${loan?'<span class="movement-tag">Credito personale</span>':''}${t.isAdvance?'<span class="movement-tag">Anticipo · non è reddito</span>':''}${t.isSharedExpense?`<span class="movement-tag">Tua quota ${html(money(t.personalAmount))}</span>`:''}${t.isSharedContribution?'<span class="movement-tag">Quota incassata · non reddito</span>':''}${transfer?'<span class="movement-tag">Non è una spesa</span>':''}${loss?'<span class="movement-tag">Nessun secondo addebito</span>':''}${t.reversed?'<span class="movement-tag">Stornato</span>':''}</div>
   <div class="movement-card-actions">${movementActions(t)}</div></article>`;
 }).join('')+'</div>';
}
function chartSvg(series,labels,{colors=['#55e8bb'],currency='EUR',includeZero=false}={}){
 const W=670,H=245,L=58,R=20,T=20,B=42;
 const values=series.flatMap(s=>s);let max=Math.max(...values,0),min=Math.min(...values,0);
 if(includeZero){min=Math.min(0,min);max=Math.max(0,max);}if(max===min){max+=1;min-=1;}
 const padding=(max-min)*.12;max+=padding;min-=padding;
 const x=i=>L+(W-L-R)*(labels.length===1?.5:i/(labels.length-1));
 const y=n=>T+(H-T-B)*(max-n)/(max-min);
 const fmt=v=>currency==='USD'?usd(v):money(v);
 const grid=Array.from({length:4},(_,i)=>{const v=min+(max-min)*i/3,py=y(v);return `<line class="chart-gridline" x1="${L}" y1="${py.toFixed(1)}" x2="${W-R}" y2="${py.toFixed(1)}"/><text x="${L-8}" y="${(py+4).toFixed(1)}" text-anchor="end">${html(new Intl.NumberFormat('it-IT',{maximumFractionDigits:0,notation:Math.abs(v)>10000?'compact':'standard'}).format(v))}</text>`;}).join('');
 const paths=series.map((s,j)=>{const pts=s.map((v,i)=>`${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');const circles=s.map((v,i)=>`<circle cx="${x(i)}" cy="${y(v)}" r="3.4" fill="${colors[j%colors.length]}"><title>${html(labels[i])}: ${html(fmt(v))}</title></circle>`).join('');return `<polyline points="${pts}" fill="none" stroke="${colors[j%colors.length]}" stroke-width="3.0" stroke-linejoin="round" stroke-linecap="round"/>${circles}`;}).join('');
 return `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Grafico a linee"><g>${grid}<line class="chart-zero" x1="${L}" y1="${y(0)}" x2="${W-R}" y2="${y(0)}"/></g>${paths}${labels.map((name,i)=>`<text x="${x(i)}" y="${H-13}" text-anchor="middle">${html(name)}</text>`).join('')}</svg>`;
}
function render(){$('addButton').classList.toggle('hidden',!canWrite());$('addMovementButton').classList.toggle('hidden',!canWrite());$('addRecurringButton').classList.toggle('hidden',!canWrite());const today=localDay(),valid=state.transactions.filter(t=>t.date<=today),monthNow=today.slice(0,7),m=valid.filter(t=>t.date.startsWith(monthNow));displayBalance('totalBalance',!activeSpace&&accountsData?accountsData.spendable:balance(valid));displayPrivateValue('netLiquidity',!activeSpace&&accountsData?(accountsData.spendable-accountsData.creditDebt):balance(valid));const showPersonalAccounts=!activeSpace&&!!accountsData;$('homeAccountBreakdown').classList.toggle('hidden',!showPersonalAccounts);if(showPersonalAccounts){displayPrivateValue('homeBankBalance',accountsData.bankBalance);displayPrivateValue('homeCashBalance',accountsData.cashBalance);}$('totalMovements').textContent=`${valid.length} movimenti`;$('incomeTotal').textContent=money(sum(m,'income'));$('expenseTotal').textContent=money(sum(m,'expense'));$('balanceTotal').textContent=money(sum(m,'income')-sum(m,'expense'));$('incomeMonth').textContent=$('expenseMonth').textContent=new Date().toLocaleDateString('it-IT',{month:'long',year:'numeric'});$('recentRows').innerHTML=table([...state.transactions].sort(txSort).slice(0,7));const showAdvances=!activeSpace&&!!accountsData;$('homeAdvances').classList.toggle('hidden',!showAdvances);if(showAdvances){displayPrivateValue('homeAdvancesOpenAmount',accountsData.openAdvances||0);displayPrivateValue('homeUncommitted',accountsData.uncommittedLiquidity??accountsData.spendable);}
 const months=Array.from({length:6},(_,i)=>new Date(new Date().getFullYear(),new Date().getMonth()-5+i,1));const labels=months.map(d=>d.toLocaleDateString('it-IT',{month:'short'}));const inc=[],out=[],balances=[];
 months.forEach((d,i)=>{const key=monthKey(d),dateEnd=i===5?today:new Date(d.getFullYear(),d.getMonth()+1,0).toLocaleDateString('en-CA');const rows=valid.filter(t=>t.date.startsWith(key));inc.push(sum(rows,'income'));out.push(sum(rows,'expense'));const last=i===5?today:`${key}-${String(new Date(d.getFullYear(),d.getMonth()+1,0).getDate()).padStart(2,'0')}`;balances.push(balance(valid.filter(t=>t.date<=last)));});
 $('balanceChart').innerHTML=chartSvg([balances],labels,{colors:['#72e6d6']});$('flowChart').innerHTML=chartSvg([inc,out],labels,{colors:['#55e8bb','#ff8d9e'],includeZero:true});
 renderMovements();
 $('recurringCount').textContent=state.recurring.length+' regole';$('recurringRows').innerHTML=recurringTable();renderBudgets();extraRender();if(view==='reports'){prepareReportOptions();runExpenseReport();}}
// Filtri locali sullo storico già autorizzato e caricato: nessuna richiesta API aggiuntiva.
const movementFilters={period:'month',category:'',type:'',account:'',recurrence:'',query:'',from:'',to:'',min:'',max:''};
function movementPeriodBounds(filters,now=localDay()){
 const year=Number(now.slice(0,4)),monthNumber=Number(now.slice(5,7));
 const first=monthKey(month)+'-01';
 const monthEnd=String(new Date(month.getFullYear(),month.getMonth()+1,0).getDate()).padStart(2,'0');
 if(filters.period==='month')return {from:first,to:monthKey(month)+'-'+monthEnd};
 if(filters.period==='previous'){const d=new Date(year,monthNumber-2,1),end=new Date(year,monthNumber-1,0);return {from:monthKey(d)+'-01',to:monthKey(d)+'-'+String(end.getDate()).padStart(2,'0')};}
 if(filters.period==='90days'){const d=new Date(year,monthNumber-1,Number(now.slice(8,10)));d.setDate(d.getDate()-89);return {from:`${monthKey(d)}-${String(d.getDate()).padStart(2,'0')}`,to:now};}
 if(filters.period==='year')return {from:String(year)+'-01-01',to:now};
 if(filters.period==='custom')return {from:filters.from,to:filters.to};
 return {from:'',to:''};
}
function filterMovementRows(rows,filters,scope='',now=localDay()){
 const bounds=movementPeriodBounds(filters,now);
 if(filters.period==='custom'&&!bounds.from&&!bounds.to)return {rows:[],error:'Seleziona almeno una data per l’intervallo personalizzato.'};
 if(bounds.from&&bounds.to&&bounds.from>bounds.to)return {rows:[],error:'La data iniziale non può essere successiva a quella finale.'};
 const min=filters.min==null||filters.min===''?null:Number(filters.min),max=filters.max==null||filters.max===''?null:Number(filters.max);
 if((min!==null&&(!Number.isFinite(min)||min<0))||(max!==null&&(!Number.isFinite(max)||max<0))||(min!==null&&max!==null&&min>max))return {rows:[],error:'Controlla gli importi minimi e massimi inseriti.'};
 const query=(filters.query||'').trim().toLocaleLowerCase('it-IT');
 return {rows:rows.filter(t=>{
  if(bounds.from&&t.date<bounds.from||bounds.to&&t.date>bounds.to)return false;
  if(filters.category&&t.category!==filters.category)return false;
  if(filters.type&&t.type!==filters.type)return false;
  if(filters.account&&(scope?(t.paymentSource||'fund')!==filters.account:![t.accountId||'bank',t.fromAccountId,t.toAccountId].includes(filters.account)))return false;
  if(filters.recurrence==='recurring'&&!t.recurringId)return false;
  if(filters.recurrence==='single'&&!!t.recurringId)return false;
  if(filters.recurrence==='reversed'&&!(t.isCorrection||t.isReversed))return false;
  if(filters.recurrence==='active'&&(t.isCorrection||t.isReversed))return false;
  const amount=Number(t.amount);
  if(min!==null&&amount<min||max!==null&&amount>max)return false;
  if(query&&!`${t.description||''} ${t.note||''} ${t.category||''} ${t.fromAccountId||''} ${t.toAccountId||''}`.toLocaleLowerCase('it-IT').includes(query))return false;
  return true;
 }).sort(txSort),error:''};
}
function updateMovementFilterOptions(){
 const cat=$('txFilterCategory'),account=$('txFilterAccount');
 const chosenCategory=movementFilters.category,chosenAccount=movementFilters.account;
 const source=movementFilters.type==='income'?INCOME:movementFilters.type==='expense'?CATS:movementFilters.type==='transfer'?['Risparmio','Trasferimento']:[...CATS,...INCOME,'Prestiti','Trasferimento'];
 const categoryRows=allMovementRows().filter(t=>!movementFilters.type||t.type===movementFilters.type);
 const catNames=[...new Set([...source,...categoryRows.map(t=>t.category).filter(Boolean)])].sort((a,b)=>a.localeCompare(b,'it'));
 cat.innerHTML='<option value="">Tutte le categorie</option>'+catNames.map(name=>`<option value="${html(name)}">${html(name)}</option>`).join('');
 cat.value=catNames.includes(chosenCategory)?chosenCategory:'';
 movementFilters.category=cat.value;
 $('txFilterAccountLabel').textContent=activeSpace?'Origine del pagamento':'Conto / carta';
 let options;
 if(activeSpace){options=[['fund','Fondo comune'],['personal','Pagamento personale']];}
 else{
  const ids=[...new Set(['bank','cash','deposit',...state.transactions.map(t=>t.accountId||'bank')])];
  options=ids.map(id=>[id,paymentAccountLabel(id)]);
 }
 account.innerHTML='<option value="">Tutti i conti</option>'+options.map(([id,label])=>`<option value="${html(id)}">${html(label)}</option>`).join('');
 account.value=options.some(([id])=>id===chosenAccount)?chosenAccount:'';
 movementFilters.account=account.value;
}
function renderMovements(){
 updateMovementFilterOptions();
 $('txMonthNav').classList.toggle('hidden',movementFilters.period!=='month');
 $('monthLabel').textContent=month.toLocaleDateString('it-IT',{month:'long',year:'numeric'});
 $('txFilterFrom').disabled=$('txFilterTo').disabled=movementFilters.period!=='custom';
 $('txFilterCustomDates').classList.toggle('hidden',movementFilters.period!=='custom');
 const advancedActive=['account','recurrence','min','max'].filter(key=>movementFilters[key]!=='').length;
 $('txFilterAdvancedCount').textContent=advancedActive?'· '+advancedActive+' attivi':'';
 const result=filterMovementRows(allMovementRows(),movementFilters,activeSpace);
 const count=result.rows.length;
 const income=sum(result.rows,'income'),expenses=sum(result.rows,'expense');
 const transfers=result.rows.filter(t=>t.type==='transfer');
 const savings=transfers.reduce((v,t)=>v+(t.toAccountId==='deposit'?t.amount:0)-(t.fromAccountId==='deposit'?t.amount:0),0);
 $('txFilterFeedback').textContent=result.error||`${count} ${count===1?'movimento trovato':'movimenti trovati'} · Entrate ${money(income)} · Spese ${money(expenses)} · Giroconti ${transfers.length} · Risparmio netto deposito ${money(savings)}`;
 $('txFilterFeedback').classList.toggle('filter-error',!!result.error);
 $('transactionRows').innerHTML=result.error?'<div class="empty">'+html(result.error)+'</div>':count?'<div class="movement-desktop">'+table(result.rows,true)+'</div><div class="movement-mobile">'+movementCards(result.rows)+'</div>':'<div class="empty">Nessun movimento corrisponde ai filtri selezionati.</div>';
}
function bindMovementFilters(){
 $('txFilterPeriod').onchange=e=>{movementFilters.period=e.target.value;renderMovements();};
 const fields={txFilterCategory:'category',txFilterType:'type',txFilterAccount:'account',txFilterRecurrence:'recurrence',txFilterQuery:'query',txFilterFrom:'from',txFilterTo:'to',txFilterMin:'min',txFilterMax:'max'};
 for(const [id,key] of Object.entries(fields)){
  $(id).addEventListener(['query','min','max'].includes(key)?'input':'change',e=>{movementFilters[key]=e.target.value;renderMovements();});
 }
 $('txFilterReset').onclick=()=>resetMovementFilters();
}
function resetMovementFilters(){
 Object.assign(movementFilters,{period:'month',category:'',type:'',account:'',recurrence:'',query:'',from:'',to:'',min:'',max:''});
 month=new Date(new Date().getFullYear(),new Date().getMonth(),1);
 $('txFilterPeriod').value='month';
 for(const id of ['txFilterCategory','txFilterType','txFilterAccount','txFilterRecurrence','txFilterQuery','txFilterFrom','txFilterTo','txFilterMin','txFilterMax'])$(id).value='';
 renderMovements();
}
// Report spese 2.3.8: calcolo locale, nessuna chiamata API e nessun dato in storage del browser.
let reportSnapshot=null;
function reportFields(){return {period:$('reportPeriod').value,from:$('reportFrom').value,to:$('reportTo').value,
 category:$('reportCategory').value,account:$('reportAccount').value,recurrence:$('reportRecurrence').value,
 query:$('reportQuery').value,min:$('reportMin').value,max:$('reportMax').value};}
function toggleReportDates(){const on=$('reportPeriod').value==='custom';$('reportCustomDates').classList.toggle('hidden',!on);$('reportFrom').disabled=$('reportTo').disabled=!on;}
function prepareReportOptions(){
 const cat=$('reportCategory'),account=$('reportAccount'),selectedCat=cat.value,selectedAccount=account.value;
 const types=[...new Set([...CATS,...allMovementRows().filter(isConsumption).map(t=>t.category||'Altro')])].sort((a,b)=>a.localeCompare(b,'it'));
 cat.innerHTML='<option value="">Tutte le categorie</option>'+types.map(v=>`<option value="${html(v)}">${html(v)}</option>`).join('');
 cat.value=types.includes(selectedCat)?selectedCat:'';
 const accountIds=activeSpace?['fund','personal']:[...new Set(['bank','cash',...(accountsData?.accounts||[]).filter(x=>x.kind!=='deposit').map(x=>x.id),...state.transactions.map(x=>x.accountId).filter(Boolean)])];
 const nameFor=id=>activeSpace?(id==='fund'?'Fondo comune':'Pagamento personale'):paymentAccountLabel(id);
 account.innerHTML='<option value="">Tutti i conti</option>'+accountIds.map(id=>`<option value="${html(id)}">${html(nameFor(id))}</option>`).join('');
 account.value=accountIds.includes(selectedAccount)?selectedAccount:'';
 toggleReportDates();
}
function reportBarRows(groups,total,empty='Nessun dato per il periodo e i filtri selezionati.'){
 if(!groups.length)return `<p class="muted">${html(empty)}</p>`;
 const max=Math.max(1,...groups.map(x=>x.amountCents));
 return groups.map(x=>`<div class="report-bar-row"><div class="report-bar-title"><strong>${html(x.label)}</strong><span>${money(x.amountCents/100)} · ${x.count} ${x.count===1?'mov.':'mov.'}</span></div><div class="report-bar-track"><div class="report-bar-fill" style="width:${Math.min(100,100*x.amountCents/max).toFixed(2)}%"></div></div>${total&&x.share!=null?`<small>${x.share.toLocaleString('it-IT')}% del totale${x.previousCents!=null?' · precedente '+money(x.previousCents/100):''}</small>`:''}</div>`).join('');
}
function renderExpenseReport(r){
 $('reportResults').classList.remove('hidden');
 $('reportHeading').textContent='Report spese · '+(selectedSpace()?.name||'Il mio bilancio');
 $('reportSubtitle').textContent=`${r.dates.from} → ${r.dates.to} · ${r.dates.days} giorni · ${r.count} spese effettive`;
 const previous=r.previousTotal?`${money(r.previousTotal/100)} (${r.delta>=0?'+':''}${(r.delta/r.previousTotal*100).toFixed(1).replace('.',',')}%)`:money(0)+' (nessuna base di confronto)';
 const cards=[['Spese effettive',money(r.total/100),'Escluse allocazioni e giroconti'],['Spese registrate',String(r.count),'Operazioni di consumo'],['Media giornaliera',money(r.avgDailyCents/100),`Su ${r.dates.days} giorni`],['Spesa media',money(r.avgMovementCents/100),'Per movimento'],['Ricorrenti',money(r.recurringCents/100),`${r.recurringCount} movimenti`],['Periodo precedente',previous,`${r.dates.previousFrom} → ${r.dates.previousTo}`]];
 $('reportMetrics').innerHTML=cards.map(([name,value,sub])=>`<div class="report-metric"><span>${html(name)}</span><strong>${html(value)}</strong><small>${html(sub)}</small></div>`).join('');
 $('reportCategories').innerHTML=reportBarRows(r.categories,r.total);
 $('reportTrend').innerHTML=reportBarRows(r.trend,r.total);
 $('reportAccounts').innerHTML=reportBarRows(r.accounts,r.total);
 $('reportAdvice').innerHTML=r.advice.map(t=>`<p class="report-tip">${html(t)}</p>`).join('')+`<p class="muted">Fuori dai consumi nel periodo filtrato: Risparmio ${money(r.excluded.savings/100)}, Investimenti ${money(r.excluded.investments/100)}, prestiti ${money(r.excluded.loans/100)}, giroconti ${money(r.excluded.transfers/100)}.</p>`;
 $('reportTop').innerHTML=r.top.length?r.top.map(t=>`<div class="report-expense-line"><span><strong>${html(t.description||'Senza descrizione')}</strong><small>${html(t.date)} · ${html(t.category||'Altro')}</small></span><strong>${money(t.amountCents/100)}</strong></div>`).join(''):'<p class="muted">Nessuna spesa nel periodo.</p>';
}
function runExpenseReport(){
 const controls=$('reportForm');if(!controls)return;
 try{
  const filters=reportFields();const rows=allMovementRows();const r=MonetaReports.build(rows,filters,{scope:activeSpace,today:localDay(),isConsumption,accountLabel:paymentAccountLabel});
  reportSnapshot={result:r,scope:activeSpace,workspace:selectedSpace()?.name||'Il mio bilancio'};
  renderExpenseReport(r);
  $('reportStatus').textContent=`Report aggiornato: ${r.count} spese analizzate${r.dates.shortened?' (fino a oggi)':''}. Calcolo locale, nessuna chiamata API.`;
  $('reportStatus').classList.remove('filter-error');return true;
 }catch(e){reportSnapshot=null;$('reportResults').classList.add('hidden');$('reportStatus').textContent=e.message;$('reportStatus').classList.add('filter-error');return false;}
}
function setReportFromMovements(){
 const from=movementPeriodBounds(movementFilters);const reportPeriod=movementFilters.period==='month'?'custom':movementFilters.period;
 $('reportPeriod').value=reportPeriod;
 if(reportPeriod==='custom'){$('reportFrom').value=from.from;$('reportTo').value=from.to;}
 prepareReportOptions();
 $('reportCategory').value=movementFilters.category||'';
 $('reportAccount').value=movementFilters.account||'';
 $('reportRecurrence').value=['recurring','single'].includes(movementFilters.recurrence)?movementFilters.recurrence:'';
 $('reportQuery').value=movementFilters.query||'';
 $('reportMin').value=movementFilters.min||'';$('reportMax').value=movementFilters.max||'';
 toggleReportDates();navigate('reports');
}
function resetReportFilters(){
 $('reportForm').reset();$('reportPeriod').value='90days';$('reportFrom').value=$('reportTo').value='';
 prepareReportOptions();runExpenseReport();
}
function reportCsv(){if(!reportSnapshot||reportSnapshot.scope!==activeSpace)return;
 const safe=s=>{const val=String(s??'');return '"'+(/^[\s]*[=+@-]/.test(val)?"'"+val:val).replace(/"/g,'""')+'"';};
 const rows=[['Data','Descrizione','Categoria','Conto','Importo EUR','Ricorrente','Note'],...reportSnapshot.result.expenses.map(t=>[t.date,t.description||'',t.category||'',activeSpace?(t.paymentSource==='personal'?'Personale':'Fondo comune'):paymentAccountLabel(t.accountId||'bank'),(t.amountCents/100).toFixed(2).replace('.',','),t.recurringId?'Si':'No',t.note||''])];
 const csv='\uFEFF'+rows.map(row=>row.map(safe).join(';')).join('\r\n');
 download(`moneta-report-${reportSnapshot.result.dates.from}-${reportSnapshot.result.dates.to}.csv`,csv,'text/csv;charset=utf-8');
}
function reportPrintable(){if(!reportSnapshot||reportSnapshot.scope!==activeSpace)throw Error('Genera nuovamente il report per il bilancio corrente.');return MonetaReports.printable(reportSnapshot.result,{workspace:reportSnapshot.workspace,accountLabel:paymentAccountLabel});}
function reportHtml(){try{const r=reportSnapshot.result;download(`moneta-report-${r.dates.from}-${r.dates.to}.html`,reportPrintable(),'text/html;charset=utf-8');}catch(e){error(e.message);}}
function printExpenseReport(){
 try{const content=reportPrintable();const w=window.open('','_blank');if(!w){error('Consenti l’apertura di una nuova scheda per stampare il report. In alternativa scarica il report HTML.');return;}
  w.opener=null;w.document.open();w.document.write(content);w.document.close();w.focus();w.print();
 }catch(e){error(e.message);}
}
function bindExpenseReports(){
 $('reportForm').addEventListener('input',()=>{reportSnapshot=null;$('reportResults').classList.add('hidden');$('reportStatus').textContent='Filtri modificati: premi Genera report per aggiornare i risultati.';});
 $('reportForm').addEventListener('change',()=>{reportSnapshot=null;$('reportResults').classList.add('hidden');$('reportStatus').textContent='Filtri modificati: premi Genera report per aggiornare i risultati.';});
 $('reportForm').onsubmit=e=>{e.preventDefault();runExpenseReport();};
 $('reportPeriod').onchange=toggleReportDates;
 $('reportFromMovements').onclick=setReportFromMovements;
 $('reportReset').onclick=resetReportFilters;
 $('reportCsv').onclick=reportCsv;
 $('reportHtml').onclick=reportHtml;
 $('reportPrint').onclick=printExpenseReport;
}
function recurringTable(){const rows=[...state.recurring].sort((a,b)=>a.startDate.localeCompare(b.startDate));if(!rows.length)return '<div class="empty">Non hai ancora creato ricorrenze. Puoi iniziare con affitto, stipendi o abbonamenti.</div>';const freq={weekly:'settimanale',monthly:'mensile',quarterly:'trimestrale',yearly:'annuale'};return `<table class="data-table"><thead><tr><th>REGOLA</th><th>CADENZA</th><th>PROSSIMA/INIZIO</th><th class="right">IMPORTO</th><th class="right">AZIONI</th></tr></thead><tbody>${rows.map(r=>`<tr><td><strong>${html(r.description)}</strong><div class="muted">${r.active?'● Attiva':'○ In pausa'}</div></td><td><span class="pill">${r.interval>1?'ogni '+r.interval+' × ':''}${html(freq[r.frequency])}</span></td><td>${html(dateName(r.startDate))}</td><td class="right ${r.type==='income'?'positive':'negative'}">${r.type==='income'?'+':'−'}${money(r.amount)}</td><td class="right"><button class="table-action" ${canWrite()?'':'disabled'} data-rec-edit="${html(r.id)}">Modifica</button><button class="table-action danger" ${canWrite()?'':'disabled'} data-rec-delete="${html(r.id)}">Elimina</button></td></tr>`).join('')}</tbody></table>`;}
function renderBudgets(){const monthTx=state.transactions.filter(t=>t.date.slice(0,7)===monthKey(month));$('budgetRows').innerHTML=CATS.map(cat=>{const cap=Number(state.budgets[cat]||0),spent=sum(monthTx.filter(x=>x.category===cat),'expense'),p=cap?spent/cap*100:0;return `<div class="budget"><div class="budget-head"><strong>${html(cat)}</strong><input class="input budget-input" type="number" step="0.01" min="0" max="1000000" data-budget="${html(cat)}" aria-label="Budget ${html(cat)}" value="${cap}" ${canWrite()?'':'disabled'}></div><div class="track"><div class="fill ${p>100?'over':''}" style="width:${Math.min(100,Math.max(0,p))}%"></div></div><div class="muted">${money(spent)} di ${money(cap)}</div></div>`;}).join('');}
async function loadCosts(){clearError();$('costStatus').textContent='Caricamento costi AWS…';$('loadCostsButton').disabled=true;try{costs=await api('/costs');renderCosts();}catch(e){error(e.message);$('costStatus').textContent='Impossibile caricare i costi.';}finally{$('loadCostsButton').disabled=false;}}
function renderCosts(){if(!costs)return;$('awsBudget').textContent=usd(costs.budgetUSD||3);if(!costs.available){$('costStatus').textContent=costs.message||'Cost Explorer non disponibile.';return;}$('awsSpent').textContent=usd(costs.total);$('awsRemaining').textContent=usd((costs.budgetUSD||3)-costs.total);$('awsRemaining').classList.toggle('negative',costs.total>(costs.budgetUSD||3));$('awsCostUpdated').textContent='Aggiornato '+new Date(costs.updatedAt).toLocaleString('it-IT');const days=costs.daily||[];$('costChart').innerHTML=days.length?chartSvg([days.map(d=>d.amount)],days.map((d,i)=>i%Math.max(1,Math.ceil(days.length/8))===0?d.date.slice(-2):''),{colors:['#9fbbff'],currency:'USD',includeZero:true}):'<p class="empty">Ancora nessun costo registrato.</p>';$('costServices').innerHTML=(costs.services||[]).length?costs.services.map(s=>`<div class="service"><span>${html(s.name)}</span><strong>${usd(s.amount)}</strong></div>`).join(''):'<p class="empty">Nessun costo per servizio.</p>';$('costStatus').textContent=costs.scope;}
function categories(type,target){const selected=$(target).value;$(target).innerHTML=(type==='income'?INCOME:CATS).map(x=>`<option value="${html(x)}">${html(x)}</option>`).join('');if([...$(target).options].some(opt=>opt.value===selected))$(target).value=selected;}
function updateTxKind(){
 const isLoan=$('txType').value==='loan';
 if(isLoan&&activeSpace){$('txType').value='expense';error('I prestiti sono disponibili soltanto nel bilancio personale.');return;}
 $('txDescriptionWrap').classList.toggle('hidden',isLoan);
 $('txDescription').required=!isLoan;
 $('txLoanPersonWrap').classList.toggle('hidden',!isLoan);
 $('txCategoryWrap').classList.toggle('hidden',isLoan);
 $('txRepeatBox').classList.toggle('hidden',isLoan||!!editId);
 $('txRepeat').checked=isLoan?false:$('txRepeat').checked;
 $('txRepeatFields').classList.add('hidden');
 $('txPerson').required=isLoan;
}
function editAdvance(id){
 if(activeSpace)return error('Gli anticipi appartengono al bilancio personale.');
 const advance=accountsData?.advances?.find(a=>a.id===id);
 if(!advance)return error('Anticipo non trovato. Premi Aggiorna e riprova.');
 openQuick({id:'advance-'+advance.id,advanceId:advance.id,revision:advance.revision,
  type:'advance',person:advance.person,description:advance.purpose,amount:advance.amount,
  date:advance.date,accountId:advance.accountId,allocated:advance.allocated},true);
 $('quickStatus').textContent=advance.allocated>0
  ?'Già utilizzati '+money(advance.allocated)+'. Non puoi ridurre il totale sotto questo importo o impostare una data successiva alle spese collegate.'
  :'Puoi correggere importo, persona, causale, data e conto di accredito.';
}
function editTransaction(id=null){
 const row=id?state.transactions.find(t=>t.id===id):null;
 if(id&&!row)return error('Movimento non trovato.');
 if(row?.isAdvance)return editAdvance(row.advanceId);
 if(row&&(row.isLoan||row.isSharedExpense||row.isSharedContribution))return error('Questa operazione contabile si gestisce nella relativa sezione.');
 openQuick(row,!!row);
}
function editRecurring(id=null){editRecId=id;const r=state.recurring.find(r=>r.id===id);$('recForm').reset();$('recDialogTitle').textContent=r?'Modifica ricorrenza':'Nuova ricorrenza';$('recType').value=r?.type||'expense';categories($('recType').value,'recCategory');$('recDescription').value=r?.description||'';$('recAmount').value=r?.amount??'';$('recStart').value=r?.startDate||localDay();$('recCategory').value=r?.category||(r?.type==='income'?'Stipendio':'Alimentari');$('recFrequency').value=r?.frequency||'monthly';$('recInterval').value=r?.interval??1;$('recEnd').value=r?.endDate||'';$('recNote').value=r?.note||'';$('recActive').checked=r?.active??true;$('recFundingWrap').classList.toggle('hidden',!activeSpace);$('recAccountWrap').classList.toggle('hidden',!!activeSpace);fillPaymentAccounts('recAccount',r?.accountId||'bank',$('recType').value);$('recFunding').value=r?.paymentSource||'fund';$('recDialog').showModal();}
// Le operazioni complesse mantengono il refresh completo, per prudenza contabile.
async function mutate(work){if(busy)return;busy=true;clearError();try{await work();if(!await reload())error('Operazione salvata, ma l’aggiornamento della schermata non è riuscito. Attendi e premi Aggiorna; non registrare due volte il movimento.');}catch(e){error(e.message);}finally{busy=false;}}
// In una correzione di sola categoria/descrizione NON cambia nessun saldo.
// Una modifica di importo, data, conto o tipo richiede invece il saldo autorevole dal backend.
function transactionAffectsAccounts(before,after){
 if(!before||!after)return true;
 return ['type','amount','date','accountId','paymentSource','affectsBalance'].some(k=>String(before[k]??'')!==String(after[k]??''));
}
function upsertLocalRecord(rows,record){
 if(!record||typeof record.id!=='string'||!record.id)throw Error('Risposta incompleta dal backend');
 const at=rows.findIndex(t=>t.id===record.id);
 return at<0?[...rows,record]:rows.map((t,i)=>i===at?record:t);
}
async function applyTransactionChange(record,{previous=null,deletedId=null,scope=activeSpace}={}){
 if(scope!==activeSpace)return; // Il cambio bilancio ha già avviato un caricamento autonomo.
 if(!deletedId&&(!record||typeof record.id!=='string'))throw Error('Risposta incompleta: aggiorna la pagina');
 // Prima di mostrare i nuovi saldi, recupera il calcolo effettuato da DynamoDB.
 if(!activeSpace&&(deletedId||transactionAffectsAccounts(previous,record))){
  const data=await api('/accounts');
  if(scope!==activeSpace)return;
  accountsData=data;
 }
 if(deletedId)state.transactions=state.transactions.filter(t=>t.id!==deletedId);
 else state.transactions=upsertLocalRecord(state.transactions,record);
 invalidateInsights();render();
 if(view==='fund'&&activeSpace)await loadFund();
 if(['home','insights'].includes(view)&&!activeSpace)await loadInsights();
}
// Salvataggio server confermato prima di modificare la UI: nessun saldo ottimistico.
async function mutateTransaction(work,options={}){
 if(busy)return;busy=true;clearError();let saved=false;const scope=activeSpace;
 try{const record=await work();saved=true;await applyTransactionChange(record,{...options,scope});}
 catch(e){error(saved?'Movimento salvato, ma la sincronizzazione non è riuscita: premi Aggiorna prima di procedere. '+e.message:e.message);}
 finally{busy=false;}
}
// I trasferimenti e gli addebiti carta modificano soltanto i conti, non lo storico spese.
async function mutateAccounts(work){
 if(busy)return;busy=true;clearError();const scope=activeSpace;let saved=false;
 try{
  await work();saved=true;
  const summary=await api('/accounts');
  if(scope!==activeSpace)return;
  accountsData=summary;invalidateInsights();render();renderAccounts();
  if(['home','insights'].includes(view))await loadInsights();
 }catch(e){error(saved?'Operazione eseguita, ma i saldi non sono sincronizzati: premi Aggiorna prima di ripeterla. '+e.message:e.message);}
 finally{busy=false;}
}
async function mutatePlanned(work,{deletedId=null}={}){
 if(busy)return;busy=true;clearError();const scope=activeSpace;let saved=false;
 try{const record=await work();saved=true;if(scope!==activeSpace)return;
  if(deletedId)state.planned=state.planned.filter(p=>p.id!==deletedId);
  else state.planned=upsertLocalRecord(state.planned,record);
  render();
 }catch(e){error(saved?'Scadenza salvata, ma la schermata non è sincronizzata: premi Aggiorna. '+e.message:e.message);}
 finally{busy=false;}
}
async function mutateBudget(category,amount){
 if(busy)return;busy=true;clearError();let saved=false;const scope=activeSpace;
 try{const result=await api('/budgets/'+encodeURIComponent(category),'PUT',{amount});saved=true;
  if(scope===activeSpace){state.budgets[result.category]=result.amount;invalidateInsights();render();if(['home','insights'].includes(view)&&!activeSpace)await loadInsights();}
 }catch(e){error(saved?'Budget salvato, ma l’aggiornamento non è riuscito: premi Aggiorna.':e.message);}finally{busy=false;}
}
async function mutateRecurring(work,{deletedId=null,firstOccurrence=false}={}){
 if(busy)return;busy=true;clearError();const scope=activeSpace;let saved=false;
 try{const record=await work();saved=true;await applyRecurringChange(record,{deletedId,firstOccurrence,scope});}
 catch(e){error(saved?'Ricorrenza salvata, ma la schermata non è aggiornata: premi Aggiorna. '+e.message:e.message);}
 finally{busy=false;}
}
async function mutateFavorite(work,{deletedId=null}={}){
 if(busy)return;busy=true;clearError();const scope=activeSpace;let saved=false;
 try{const record=await work();saved=true;if(scope===activeSpace){
  if(deletedId)favorites=favorites.filter(f=>f.id!==deletedId);
  else favorites=upsertLocalRecord(favorites,record);
  renderFavorites();
 }}catch(e){error(saved?'Preferito salvato, ma la schermata non è stata aggiornata: premi Aggiorna.':e.message);}finally{busy=false;}
}
async function applyRecurringChange(record,{deletedId=null,firstOccurrence=false,scope=activeSpace}={}){
 if(scope!==activeSpace)return;
 if(deletedId)state.recurring=state.recurring.filter(r=>r.id!==deletedId);
 else state.recurring=upsertLocalRecord(state.recurring,record);
 if(firstOccurrence){ // Il backend crea atomicamente regola e prima spesa: leggiamo la verità server.
  const [data,accounts]=await Promise.all([api('/state'),activeSpace?Promise.resolve(null):api('/accounts')]);
  if(scope!==activeSpace)return;
  state={transactions:data.transactions||[],budgets:{...DEFAULT_BUDGETS,...data.budgets},recurring:data.recurring||[],planned:data.planned||[],transferRules:data.transferRules||[],categoryRules:data.categoryRules||[]};
  if(!activeSpace)accountsData=accounts;
  invalidateInsights();
 }
 render();
 if(firstOccurrence&&['home','insights'].includes(view)&&!activeSpace)await loadInsights();
}

function download(name,text,type){const url=URL.createObjectURL(new Blob([text],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);}
function exportCsv(){const safe=s=>{const val=String(s??'');return '"'+(/^[\s]*[=+@-]/.test(val)?"'"+val:val).replace(/"/g,'""')+'"';};const rows=[['Data','Tipo','Descrizione','Categoria','Importo EUR','Note'],...allMovementRows().map(t=>[t.date,t.type,t.description,t.category,t.amount,t.note])];download('moneta-movimenti.csv',rows.map(r=>r.map(safe).join(';')).join('\r\n'),'text/csv;charset=utf-8');}

function paymentAccountLabel(id){
 if(id==='bank'||!id)return 'Conto corrente / Carta di debito';
 if(id==='cash')return 'Contanti';
 if(id==='deposit')return 'Conto deposito';
 return accountsData?.accounts?.find(a=>a.id===id)?.name||'Carta di credito';
}
function fillPaymentAccounts(inputId,selected='bank',type='expense'){
 const el=$(inputId);if(!el)return;
 const options=(accountsData?.accounts||[{id:'bank',name:'Conto corrente',kind:'bank'},{id:'cash',name:'Contanti',kind:'cash'}]);
 el.innerHTML=options.filter(a=>a.kind!=='deposit'&&(a.kind!=='credit'||type==='expense')).map(a=>`<option value="${html(a.id)}">${html(a.name)}${a.kind==='credit'?' (a saldo)':''}</option>`).join('');
 el.value=[...el.options].some(o=>o.value===selected)?selected:'bank';
}
function privateMoney(value){return `<strong data-private-value="${html(money(value))}">${balancesVisible?html(money(value)):BALANCE_MASK}</strong>`;}
function renderAccounts(){
 if(activeSpace||!accountsData)return;
 const a=accountsData;
 $('accountsSummary').innerHTML=`<div class="account-summary-card"><span>Conto corrente</span>${privateMoney(a.bankBalance)}</div><div class="account-summary-card"><span>Contanti</span>${privateMoney(a.cashBalance)}</div><div class="account-summary-card"><span>Conto deposito</span>${privateMoney(a.depositBalance||0)}</div><div class="account-summary-card"><span>Spendibile (banca + contanti)</span>${privateMoney(a.spendable)}</div><div class="account-summary-card"><span>Debito carte</span>${privateMoney(a.creditDebt)}</div><div class="account-summary-card"><span>Al netto delle carte</span>${privateMoney(a.netLiquidity)}</div><div class="account-summary-card"><span>Prestiti da recuperare</span>${privateMoney(a.outstandingLoans||0)}</div><div class="account-summary-card"><span>Anticipi ancora impegnati</span>${privateMoney(a.openAdvances||0)}</div><div class="account-summary-card"><span>Liquidità libera da anticipi</span>${privateMoney(a.uncommittedLiquidity??a.spendable)}</div>`;
 $('transferRows').innerHTML=a.transfers.length?a.transfers.slice(0,20).map(x=>`<div class="service"><span><strong>${html(paymentAccountLabel(x.fromAccountId))} → ${html(paymentAccountLabel(x.toAccountId))}</strong><small class="muted">${html(dateName(x.date))} · ${html(x.note||'Trasferimento')}</small></span>${privateMoney(x.amount)} ${x.reversalOf||x.reversed?'':'<button type="button" class="btn btn-soft btn-small" data-reverse-transfer="'+html(x.id)+'">Storna</button>'}</div>`).join(''):'<p class="empty">Nessun trasferimento.</p>';
 $('loanRows').innerHTML=(a.loans||[]).length?a.loans.map(l=>`<div class="loan-row"><div class="loan-copy"><strong>${html(l.person)}</strong><span>${html(dateName(l.date))} · Prestati ${money(l.amount)} · Restituiti ${money(l.repaid)}${l.writtenOff?' · Persi '+money(l.writtenOff):''}</span><strong class="${l.outstanding>0?'negative':'positive'}">Da recuperare: ${money(l.outstanding)}</strong>${l.note?'<small>'+html(l.note)+'</small>':''}</div>${l.outstanding>0?`<div class="loan-actions"><button type="button" class="btn btn-main btn-small" data-loan-repay="${html(l.id)}">Registra restituzione</button><button type="button" class="btn btn-soft btn-small" data-loan-writeoff="${html(l.id)}">Non recuperabile</button></div>`:'<span class="pill">Chiuso</span>'}</div>`).join(''):'<p class="empty">Nessun prestito registrato. Crea un nuovo movimento di tipo Prestito.</p>';
 $('advanceRows').innerHTML=(a.advances||[]).length?a.advances.map(x=>`<div class="loan-row"><div class="loan-copy"><strong>${html(x.person)} · ${html(x.purpose)}</strong><span>Ricevuti ${html(dateName(x.date))} su ${html(paymentAccountLabel(x.accountId))}</span><strong>Ricevuti ${html(money(x.amount))} · Da utilizzare ${html(money(x.remaining))}</strong></div><div class="loan-actions"><span class="pill">${x.remaining>0?'Aperto':'Utilizzato'}</span><button type="button" class="btn btn-soft btn-small" data-edit-advance="${html(x.id)}">Modifica</button></div></div>`).join(''):'<p class="empty">Nessun anticipo registrato.</p>';
 $('sharedExpenseRows').innerHTML=(a.sharedExpenses||[]).length?a.sharedExpenses.map(x=>`<div class="loan-row"><div class="loan-copy"><strong>${html(x.description)} · ${html(dateName(x.date))}</strong><span>Totale ${html(money(x.amount))} · Tua quota ${html(money(x.personalAmount))}</span>${x.advances.map(v=>`<small>Anticipo ${html(v.person)}: ${html(money(Number(v.amountCents)/100))}</small>`).join('')}${x.receivables.map(r=>`<div class="service"><span>${html(r.person)} · Residuo ${html(money(r.remaining))}</span>${r.remaining>0?`<button type="button" class="btn btn-main btn-small" data-collect-shared="${html(x.id)}" data-collect-share="${html(r.id)}">Registra incasso</button>`:'<span class="pill">Saldato</span>'}</div>`).join('')}</div></div>`).join(''):'<p class="empty">Nessuna spesa condivisa registrata.</p>';
 $('transferRuleRows').innerHTML=(state.transferRules||[]).length?state.transferRules.map(r=>`<div class="service"><span><strong>${html(paymentAccountLabel(r.fromAccountId))} → ${html(paymentAccountLabel(r.toAccountId))}</strong><small class="muted">${money(r.amount)} · ${html(r.frequency==='once'?'Una volta':r.frequency)} · dal ${html(dateName(r.startDate))} · ${r.mode==='automatic'?'Automatica':'Con conferma'}</small></span><button type="button" class="table-action danger" data-delete-transfer-rule="${html(r.id)}">Termina</button></div>`).join(''):'<p class="empty">Nessun trasferimento programmato.</p>';
 $('creditCardsRows').innerHTML=a.accounts.filter(x=>x.kind==='credit').map(x=>`<div class="service"><span><strong>${html(x.name)}</strong><small class="muted">Chiusura giorno ${x.closingDay}, addebito giorno ${x.chargeDay} (${x.chargeMonthOffset?'mese successivo':'stesso mese'}) · ${x.settlementMode==='automatic'?'Automatico':'Con conferma'}</small></span><span>${privateMoney(-x.balance)} <button type="button" class="btn btn-soft btn-small" data-edit-card="${html(x.id)}">Configura</button></span></div>`).join('')||'<p class="empty">Nessuna carta di credito configurata.</p>';
 $('creditCyclesRows').innerHTML=a.cycles.length?a.cycles.map(x=>{const card=a.accounts.find(c=>c.id===x.cardId),canSettle=x.status!=='paid'&&x.closingDate<=localDay();return `<div class="service"><span><strong>${html(card?.name||'Carta')} · ${html(x.cycle)}</strong><small class="muted">Chiusura ${html(dateName(x.closingDate))} · Addebito previsto ${html(dateName(x.dueDate))} · ${x.status==='paid'?'Saldato':x.status==='overdue'?'Da verificare (scaduto)':'In attesa'}</small></span><span>${privateMoney(x.amount)} ${canSettle?`<button type="button" class="btn btn-main btn-small" data-settle-card="${html(x.cardId)}" data-cycle="${html(x.cycle)}">Conferma addebito</button>`:''}</span></div>`}).join(''):'<p class="empty">Nessuna spesa su carta.</p>';
 const acct=a.accounts.find(x=>x.id===$('openingAccount').value)||a.accounts.find(x=>x.id==='bank');
 if(document.activeElement!==$('openingBalance'))$('openingBalance').value=acct.openingBalance;
 updateBalanceVisibility();
}
function resetCardForm(){cardEditId=null;$('cardForm').reset();$('cardSubmit').textContent='Aggiungi carta di credito';$('cardCancel').classList.add('hidden');}
async function confirmCardSettlement(cardId,cycle){
 const item=accountsData?.cycles?.find(x=>x.cardId===cardId&&x.cycle===cycle);
 if(!item||item.status==='paid'||item.closingDate>localDay())return;
 if(!confirm('Confermi che '+money(item.amount)+' sono già stati addebitati dalla banca? Il conto corrente diminuirà di questo importo, senza nuova spesa.'))return;
 await mutateAccounts(async()=>{await api('/cards/'+encodeURIComponent(cardId)+'/cycles/'+encodeURIComponent(cycle)+'/settle','POST',{paidDate:localDay()});});
}
function bindAccounts(){
 $('transferDate').value=localDay();
 $('transferSchedule').onchange=()=>{$('transferScheduleFields').classList.toggle('hidden',!$('transferSchedule').checked);$('transferDateLabel').textContent=$('transferSchedule').checked?'Data prima scadenza':'Data';};
 $('newAdvance').onclick=()=>{openQuick();document.querySelector('input[name="quickType"][value="advance"]').checked=true;updateQuickCategories();$('quickAccount').value='cash';};
 $('advanceRows').onclick=e=>{const btn=e.target.closest('[data-edit-advance]');if(btn)editAdvance(btn.dataset.editAdvance);};
 $('sharedExpenseRows').onclick=e=>{const btn=e.target.closest('[data-collect-shared]');if(!btn)return;
  const item=accountsData?.sharedExpenses?.find(x=>x.id===btn.dataset.collectShared);
  const share=item?.receivables?.find(x=>x.id===btn.dataset.collectShare);if(!share)return;
  shareCollectAction={id:item.id,shareId:share.id};
  $('shareCollectLabel').textContent='Quota di '+share.person+' per '+item.description;
  $('shareCollectAmount').max=String(share.remaining);$('shareCollectAmount').value=String(share.remaining);
  $('shareCollectDate').min=item.date;$('shareCollectDate').value=localDay();$('shareCollectAccount').value='cash';
  $('shareCollectDialog').showModal();};
 $('shareCollectClose').onclick=()=>$('shareCollectDialog').close();
 $('shareCollectForm').onsubmit=e=>{e.preventDefault();const act=shareCollectAction;if(!act)return;
  const payload={id:'col-'+crypto.randomUUID(),shareId:act.shareId,amount:Number($('shareCollectAmount').value),date:$('shareCollectDate').value,accountId:$('shareCollectAccount').value};
  mutate(async()=>{await api('/shared-expenses/'+encodeURIComponent(act.id)+'/collect','POST',payload);$('shareCollectDialog').close();});};
 $('loanRows').onclick=e=>{const pay=e.target.closest('[data-loan-repay]'),loss=e.target.closest('[data-loan-writeoff]');if(!pay&&!loss)return;const id=(pay||loss).dataset.loanRepay||(pay||loss).dataset.loanWriteoff;const loan=accountsData?.loans?.find(l=>l.id===id);if(!loan)return;loanAction={id,writeoff:!!loss};$('loanActionTitle').textContent=loss?'Registra credito non recuperabile':'Registra restituzione';$('loanActionAmount').max=String(loan.outstanding);$('loanActionAmount').value=loan.outstanding;$('loanActionDate').value=localDay();$('loanActionAccountWrap').classList.toggle('hidden',!!loss);$('loanActionAccount').value=loan.accountId; $('loanActionDialog').showModal();};
 $('loanActionForm').onsubmit=e=>{e.preventDefault();const action=loanAction;if(!action)return;const data={id:'lp-'+crypto.randomUUID(),amount:Number($('loanActionAmount').value),date:$('loanActionDate').value};if(!action.writeoff)data.accountId=$('loanActionAccount').value;mutate(async()=>{await api('/loans/'+encodeURIComponent(action.id)+(action.writeoff?'/writeoff':'/repay'),'POST',data);$('loanActionDialog').close();});};
 $('loanActionCancel').onclick=()=>{$('loanActionDialog').close();loanAction=null;};
 $('transferRuleRows').onclick=e=>{const btn=e.target.closest('[data-delete-transfer-rule]');if(!btn||!confirm('Terminare la programmazione? I giroconti già registrati resteranno.'))return;mutate(async()=>{await api('/transfer-rules/'+encodeURIComponent(btn.dataset.deleteTransferRule),'DELETE');});};
 $('transferFrom').onchange=()=>{if($('transferFrom').value===$('transferTo').value)$('transferTo').value=$('transferFrom').value==='bank'?'cash':'bank';};
 $('transferTo').onchange=()=>{if($('transferFrom').value===$('transferTo').value)$('transferFrom').value=$('transferTo').value==='bank'?'cash':'bank';};
 $('transferRows').onclick=e=>{const btn=e.target.closest('[data-reverse-transfer]');if(!btn)return;const id=btn.dataset.reverseTransfer;const reason=prompt('Motivo dello storno (almeno 8 caratteri):');if(reason===null)return;mutateAccounts(async()=>{await api('/transfers/'+encodeURIComponent(id)+'/reverse','POST',{reason});});};
 $('transferForm').onsubmit=e=>{e.preventDefault();const recurring=$('transferSchedule').checked;
  if(!confirm(recurring?'Creare il trasferimento programmato? Moneta NON effettua bonifici bancari.':'Registrare il trasferimento? Non è una spesa.'))return;
  const data={id:(recurring?'xr-':'tr-')+crypto.randomUUID(),fromAccountId:$('transferFrom').value,toAccountId:$('transferTo').value,
   amount:Number($('transferAmount').value),note:$('transferNote').value};
  if(recurring){data.startDate=$('transferDate').value;data.frequency=$('transferFrequency').value;data.interval=1;data.mode=$('transferMode').value;
   mutate(async()=>{await api('/transfer-rules','POST',data);$('transferForm').reset();$('transferDate').value=localDay();$('transferScheduleFields').classList.add('hidden');$('transferDateLabel').textContent='Data';});}
  else{data.date=$('transferDate').value;mutateAccounts(async()=>{await api('/transfers','POST',data);$('transferForm').reset();$('transferDate').value=localDay();});}
 };
 $('openingAccount').onchange=()=>{const a=accountsData?.accounts?.find(x=>x.id===$('openingAccount').value);$('openingBalance').value=a?.openingBalance??0;};
 $('openingForm').onsubmit=e=>{e.preventDefault();const id=$('openingAccount').value,val=Number($('openingBalance').value);if(!confirm('Impostare il saldo iniziale di '+paymentAccountLabel(id)+' a '+money(val)+'? Verifica di non averlo già registrato come movimento.'))return;mutateAccounts(async()=>{await api('/accounts/'+encodeURIComponent(id),'PUT',{name:paymentAccountLabel(id),openingBalance:val});});};
 $('cardCancel').onclick=resetCardForm;
 $('cardForm').onsubmit=e=>{e.preventDefault();const payload={name:$('cardName').value,closingDay:Number($('cardClosing').value),chargeDay:Number($('cardCharge').value),chargeMonthOffset:Number($('cardOffset').value),settlementMode:$('cardMode').value};const id=cardEditId;if(!id)payload.id='cc-'+crypto.randomUUID();mutateAccounts(async()=>{await api(id?'/accounts/'+encodeURIComponent(id):'/accounts',id?'PUT':'POST',payload);resetCardForm();});};
 $('creditCardsRows').onclick=e=>{const btn=e.target.closest('[data-edit-card]');if(!btn)return;const a=accountsData?.accounts?.find(x=>x.id===btn.dataset.editCard);if(!a)return;cardEditId=a.id;$('cardName').value=a.name;$('cardClosing').value=a.closingDay;$('cardCharge').value=a.chargeDay;$('cardOffset').value=a.chargeMonthOffset;$('cardMode').value=a.settlementMode;$('cardSubmit').textContent='Salva configurazione carta';$('cardCancel').classList.remove('hidden');$('cardName').focus();};
 $('creditCyclesRows').onclick=e=>{const btn=e.target.closest('[data-settle-card]');if(btn)confirmCardSettlement(btn.dataset.settleCard,btn.dataset.cycle);};
 for(const [type,id] of [['txType','txAccount'],['recType','recAccount'],['planType','planAccount']])$(type).addEventListener('change',()=>fillPaymentAccounts(id,$(id).value,$(type).value));
 document.querySelectorAll('input[name="quickType"]').forEach(el=>el.addEventListener('change',()=>fillPaymentAccounts('quickAccount',$('quickAccount').value,el.value)));
}

async function loadUsers(){if(!me?.isAdmin)return;const host=$('usersRows');host.innerHTML='<p class="muted">Caricamento utenti…</p>';try{const data=await api('/admin/users');host.innerHTML=data.users.length?data.users.map(u=>`<div class="fund-extra admin-user"><strong>${html(u.email||u.username)}</strong><div class="muted">${html(u.status)} · ${u.enabled?'Attivo':'Disabilitato'}${u.admin?' · Admin':''}</div><div class="button-row"><button type="button" class="btn btn-soft" data-user-reset="${html(u.username)}">Password temporanea</button><button type="button" class="btn btn-soft" data-user-toggle="${html(u.username)}" data-enabled="${u.enabled}">${u.enabled?'Disabilita':'Riabilita'}</button></div></div>`).join(''):'<p class="muted">Nessun utente trovato.</p>';}catch(e){host.textContent='Errore: '+e.message;}}
function bindUserAdmin(){ $('refreshUsers').onclick=loadUsers;$('userCreateForm').onsubmit=async e=>{e.preventDefault();const email=$('userEmail').value.trim(),password=$('userPassword').value,sendEmail=$('userWelcomeEmail').checked;if(!confirm('Creare il nuovo account '+email+'?'))return;try{await api('/admin/users','POST',{email,password,sendEmail});$('userPassword').value='';$('userEmail').value='';await loadUsers();}catch(err){error(err.message);}};$('usersRows').onclick=async e=>{const reset=e.target.closest('[data-user-reset]'),toggle=e.target.closest('[data-user-toggle]');if(!reset&&!toggle)return;const username=(reset||toggle).dataset.userReset||(reset||toggle).dataset.userToggle;let payload;if(reset){const password=prompt('Nuova password TEMPORANEA (minimo 14 caratteri, maiuscola, minuscola, numero e simbolo):');if(password===null)return;payload={action:'resetPassword',password};}else{const enabled=toggle.dataset.enabled==='true';if(!confirm((enabled?'Disabilitare':'Riabilitare')+' l’utente '+username+'?'))return;payload={action:enabled?'disable':'enable'};}try{await api('/admin/users/'+encodeURIComponent(username),'POST',payload);await loadUsers();}catch(err){error(err.message);}};}

async function refreshMe(){
 me=await api('/me');if(activeSpace&&!selectedSpace())activeSpace='';
 renderWorkspacePicker();
 document.querySelector('[data-view="costs"]').classList.toggle('hidden',!me.isAdmin);document.querySelector('[data-view="users"]').classList.toggle('hidden',!me.isAdmin);$('mobileMoreMenu').querySelector('[data-mobile-view="costs"]').classList.toggle('hidden',!me.isAdmin);$('mobileMoreMenu').querySelector('[data-mobile-view="users"]').classList.toggle('hidden',!me.isAdmin);
 if(!me.isAdmin&&['costs','users'].includes(view))navigate('home');
 document.querySelector('[data-view="accounts"]').classList.toggle('hidden',!!activeSpace);
 renderSpaces();
}
function closeWorkspaceMenu(){ $('workspaceMenu').classList.add('hidden');$('workspaceToggle').setAttribute('aria-expanded','false'); }
function renderWorkspacePicker(){
 const selected=selectedSpace();$('workspaceLabel').textContent=selected?.name||'Il mio bilancio';$('workspaceIcon').textContent=selected?'⌂':'♙';
 const option=(id,name,subtitle,icon)=>`<button type="button" class="workspace-option ${activeSpace===id?'selected':''}" role="menuitemradio" aria-checked="${activeSpace===id}" data-pick-space="${html(id)}"><span class="workspace-option-icon">${icon}</span><span class="workspace-option-text"><strong>${html(name)}</strong><small>${html(subtitle)}</small></span>${activeSpace===id?'<span class="workspace-check">✓</span>':''}</button>`;
 $('workspaceOptions').innerHTML=option('','Il mio bilancio','Privato · Solo tu','♙')+(me?.spaces||[]).map(s=>option(s.id,s.name,s.role==='owner'?'Condiviso · Proprietario':s.role==='viewer'?'Condiviso · Lettura':'Condiviso · Membro','⌂')).join('');
}
async function selectWorkspace(value){closeWorkspaceMenu();activeSpace=value||'';reportSnapshot=null;$('reportResults').classList.add('hidden');movementFilters.category='';movementFilters.account='';$('txFilterCategory').value='';$('txFilterAccount').value='';fundData=null;fundMembers=[];invalidateInsights();if(view==='fund'&&!activeSpace||['insights','accounts'].includes(view)&&activeSpace)navigate('home');renderWorkspacePicker();document.querySelector('[data-view="accounts"]').classList.toggle('hidden',!!activeSpace);state={transactions:[],budgets:{},recurring:[],planned:[],transferRules:[]};accountsData=null;favorites=[];costs=null;await reload();if(view==='spaces')await renderSpaces();}
async function renderSpaces(){if(!me)return;
 $('spaceList').innerHTML=(me.spaces||[]).length?me.spaces.map(s=>`<div class="service"><span><strong>${html(s.name)}</strong><span class="muted"> · ${html(s.role)}</span></span><button class="btn btn-soft space-action" data-space="${html(s.id)}">Apri</button></div>`).join(''):'<div class="empty">Non hai ancora bilanci condivisi.</div>';
 $('inviteList').innerHTML=(me.invites||[]).length?me.invites.map(inv=>`<div class="service"><span><strong>${html(inv.spaceName)}</strong><span class="muted"> · ${html(inv.role)}</span></span><span><button class="btn btn-soft" data-accept="${html(inv.id)}">Accetta</button> <button class="btn btn-soft" data-decline="${html(inv.id)}">Rifiuta</button></span></div>`).join(''):'<div class="empty">Non ci sono inviti in attesa.</div>';
 $('spaceInviteForm').classList.add('hidden');$('membersList').innerHTML='';
 $('membershipHint').textContent=activeSpace?`Membri di ${selectedSpace()?.name||'bilancio'} · ${selectedSpace()?.role==='owner'?'Puoi invitare nuove persone':'Gestione riservata al proprietario'}`:'Apri prima un bilancio condiviso dal selettore in alto.';
 $('inviteOwnerNotice').classList.add('hidden');
 if(!activeSpace)return;
 try{const data=await api('/spaces/'+encodeURIComponent(activeSpace)+'/members');members=data.members||[];
  $('membersList').innerHTML=members.map(m=>`<div class="service"><span>${html(m.email||((m.id===me.userId)?"Tu":m.id.slice(0,8)+"…"))} <span class="muted">${html(m.role)}</span>${m.id===me.userId?' (tu)':''}</span>${selectedSpace()?.role==='owner'&&m.role!=='owner'?`<button class="btn btn-soft" data-remove="${html(m.id)}">Rimuovi</button>`:''}</div>`).join('');
  $('spaceInviteForm').classList.toggle('hidden',selectedSpace()?.role!=='owner');
  $('inviteOwnerNotice').classList.toggle('hidden',selectedSpace()?.role==='owner');
 }catch(e){error(e.message);}
}
// Moneta 2.1: preferences are stored in DynamoDB, not in browser localStorage.
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const daysBetween=(a,b)=>Math.floor((Date.UTC(b.getFullYear(),b.getMonth(),b.getDate())-Date.UTC(a.getFullYear(),a.getMonth(),a.getDate()))/86400000);
const monthAt=(start,n)=>{
 const y=start.getFullYear(),m=start.getMonth()+n,d=start.getDate();
 return new Date(y,m,Math.min(d,new Date(y,m+1,0).getDate()));
};
function recurringOccurrences(rule,from,to){
 if(!rule.active)return [];
 const start=new Date(rule.startDate+'T00:00:00');
 const end=rule.endDate||'';
 const count=Math.max(1,Number(rule.interval)||1);
 const width={monthly:1,quarterly:3,yearly:12}[rule.frequency];
 let index=0;
 if(rule.frequency==='weekly')index=Math.max(0,Math.floor(daysBetween(start,from)/(7*count))-1);
 else if(width)index=Math.max(0,Math.floor(((from.getFullYear()-start.getFullYear())*12+from.getMonth()-start.getMonth())/(width*count))-2);
 else return [];
 const out=[];
 for(let i=index;i<index+400;i++){
  const date=rule.frequency==='weekly'?new Date(start.getFullYear(),start.getMonth(),start.getDate()+i*7*count):monthAt(start,i*width*count);
  if(date>to)break;
  const day=iso(date);
  if(end&&day>end)break;
  if(date>=from&&date>=start)out.push({id:rule.id,date:day,type:rule.type,description:rule.description,category:rule.category,amount:rule.amount,kind:'recurring',status:state.transactions.some(t=>t.recurringId===rule.id&&t.date===day)?'completed':'scheduled'});
 }
 return out;
}
function timeline(from,to){
 const result=state.planned.filter(p=>p.dueDate>=iso(from)&&p.dueDate<=iso(to)).map(p=>({...p,date:p.dueDate,kind:'planned'}));
 for(const rule of state.recurring)result.push(...recurringOccurrences(rule,from,to));
 if(!activeSpace&&accountsData){
  for(const rule of state.transferRules||[]){
   const occurrences=rule.frequency==='once'?[(rule.startDate)]:recurringOccurrences({...rule,type:'transfer',description:'Giroconto programmato',category:rule.category,amount:rule.amount},from,to).map(x=>x.date);
   for(const date of occurrences){if(date<iso(from)||date>iso(to))continue;
    const recorded=(accountsData.transfers||[]).some(x=>x.transferRuleId===rule.id&&x.scheduledDate===date);
    result.push({id:rule.id,date,type:'transfer',description:'Giroconto · '+paymentAccountLabel(rule.fromAccountId)+' → '+paymentAccountLabel(rule.toAccountId),category:rule.category,
     amount:rule.amount,kind:'transfer-rule',mode:rule.mode,status:recorded?'completed':'scheduled'});
   }
  }
 }
 if(!activeSpace&&accountsData){
  for(const c of accountsData.cycles||[]){
   if(c.dueDate<iso(from)||c.dueDate>iso(to))continue;
   const card=accountsData.accounts.find(a=>a.id===c.cardId);
   result.push({id:c.cardId,date:c.dueDate,type:'expense',
     description:'Addebito carta · '+(card?.name||'Carta di credito'),category:'Giroconto (non nuova spesa)',
     amount:c.amount,kind:'card',cardId:c.cardId,cycle:c.cycle,closingDate:c.closingDate,status:c.status==='paid'?'completed':'scheduled'});
  }
 }
 return result.sort((a,b)=>a.date.localeCompare(b.date)||a.description.localeCompare(b.description));
}
function stateLabel(item){return item.status==='completed'?(item.kind==='card'?'Addebitata':'Registrata'):item.date<localDay()?'Scaduta':item.kind==='card'?'Addebito previsto':item.kind==='recurring'?'Ricorrente':'Prevista';}
function eventRow(item,preview=false){
 const canManage=!preview&&item.kind==='planned'&&canWrite()&&item.status==='scheduled';
 const transferControl=!preview&&item.kind==='transfer-rule'&&item.status==='scheduled'&&item.mode==='confirm'&&item.date<=localDay()?`<div class="event-actions"><button type="button" class="btn btn-main btn-small" data-confirm-transfer="${html(item.id)}" data-date="${html(item.date)}">Conferma giroconto</button></div>`:'';
 const controls=transferControl|| (canManage?`<div class="event-actions"><button type="button" class="btn btn-main btn-small" data-plan-complete="${html(item.id)}">Segna pagata</button><button type="button" class="table-action" data-plan-edit="${html(item.id)}">Modifica</button><button type="button" class="table-action danger" data-plan-delete="${html(item.id)}">Elimina</button></div>`:(!preview&&item.kind==='card'&&item.status!=='completed'&&item.closingDate<=localDay()?`<div class="event-actions"><button type="button" class="btn btn-main btn-small" data-settle-card="${html(item.cardId)}" data-cycle="${html(item.cycle)}">Conferma addebito</button></div>`:''));
 return `<div class="event-row"><div class="event-date"><strong>${html(new Date(item.date+'T12:00:00').toLocaleDateString('it-IT',{day:'2-digit'}))}</strong><small>${html(new Date(item.date+'T12:00:00').toLocaleDateString('it-IT',{month:'short'}))}</small></div><div class="event-info"><strong>${html(item.description)}</strong><span class="muted">${html(item.category)} · <span class="event-badge ${item.status==='completed'?'is-done':item.date<localDay()?'is-late':''}">${html(stateLabel(item))}</span></span>${controls}</div><strong class="event-value ${item.type==='income'?'positive':'negative'}">${item.type==='income'?'+':'−'}${money(item.amount)}</strong></div>`;
}
function renderFavorites(){
 const area=$('favoriteChips');
 if(!area)return;
 area.innerHTML=favorites.length?favorites.map(f=>`<div class="favorite-chip"><button type="button" data-use-fav="${html(f.id)}" title="Precompila un movimento">☆ ${html(f.description)} <span>${money(f.amount)}</span></button><button type="button" class="favorite-remove" data-delete-fav="${html(f.id)}" aria-label="Rimuovi ${html(f.description)} dai preferiti">×</button></div>`).join(''):'<p class="muted">Nessun preferito. Aggiungi un movimento abituale dal modulo rapido o dallo storico.</p>';
}
function renderUpcoming(){
 const now=new Date(localDay()+'T12:00:00'),from=new Date(now.getFullYear(),now.getMonth(),now.getDate()-7),to=new Date(now.getFullYear(),now.getMonth(),now.getDate()+30);
 const items=timeline(from,to).filter(i=>i.status==='scheduled'&&(i.date>=localDay()||i.kind==='planned')).slice(0,5);
 $('homeUpcoming').innerHTML=items.length?items.map(item=>eventRow(item,true)).join(''):'<div class="empty">Nessuna scadenza prevista nei prossimi 30 giorni.</div>';
}
function renderCalendar(){
 const from=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth(),1);
 const to=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()+1,0);
 const items=timeline(from,to);
 $('calendarMonth').textContent=from.toLocaleDateString('it-IT',{month:'long',year:'numeric'});
 const day0=(from.getDay()+6)%7;
 const last=to.getDate();
 const byDate={};items.forEach(e=>{(byDate[e.date]??=[]).push(e);});
 const cells=[];
 for(let i=0;i<day0;i++)cells.push('<span class="calendar-cell blank" aria-hidden="true"></span>');
 for(let n=1;n<=last;n++){
  const key=iso(new Date(from.getFullYear(),from.getMonth(),n)),dayItems=byDate[key]||[];
  const hasPending=dayItems.some(i=>i.status==='scheduled');
  cells.push(`<button class="calendar-cell ${key===localDay()?'today':''} ${calendarDate===key?'selected':''}" type="button" data-calendar-day="${key}" aria-label="${html(dateName(key))}, ${dayItems.length} scadenze"><span class="day-number">${n}</span>${dayItems.length?`<span class="calendar-dot ${hasPending?'pending':'done'}"></span><small>${dayItems.length}</small>`:''}</button>`);
 }
 $('calendarGrid').innerHTML=cells.join('');
 const filtered=calendarDate&&calendarDate.startsWith(monthKey(from))?items.filter(i=>i.date===calendarDate):items;
 $('calendarList').innerHTML=filtered.length?filtered.map(eventRow).join(''):'<div class="empty">Nessuna scadenza in questo periodo.</div>';
}
function extraRender(){
 $('mobileDock').classList.remove('hidden');
 $('mobileDock').querySelectorAll('[data-mobile-view]').forEach(b=>b.classList.toggle('active',b.dataset.mobileView===view));
 renderFavorites();renderUpcoming();renderCalendar();
 $('addPlannedButton').classList.toggle('hidden',!canWrite());
}
// Moneta 2.3.9: un solo modulo, dal + Home, Movimenti e modifica di un'operazione.
const DEFAULT_CATEGORY_RULES=[
 {type:'expense',keyword:'regalo',category:'Regali'},{type:'expense',keyword:'compleanno',category:'Regali'},
 {type:'expense',keyword:'bolletta',category:'Bollette'},{type:'expense',keyword:'luce',category:'Bollette'},
 {type:'expense',keyword:'calcetto',category:'Calcetto'},
 {type:'expense',keyword:'supermercato',category:'Alimentari'},
 {type:'expense',keyword:'benzina',category:'Carburante'},
 {type:'expense',keyword:'netflix',category:'Abbonamenti'}
];
const normalizeCategoryText=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('it-IT').trim();
function categorySuggestion(value,type){
 const text=' '+normalizeCategoryText(value).replace(/[^a-z0-9]+/g,' ')+' ';
 const rules=[...(state.categoryRules||[]).filter(r=>r.type===type),...DEFAULT_CATEGORY_RULES.filter(r=>r.type===type)];
 return rules.find(r=>text.includes(' '+normalizeCategoryText(r.keyword).replace(/[^a-z0-9]+/g,' ')+' '))?.category||'';
}
function suggestQuickCategory(){
 const kind=document.querySelector('input[name="quickType"]:checked')?.value;
 if(quickManualCategory||!['expense','income'].includes(kind))return;
 const suggested=categorySuggestion($('quickDescription').value,kind);
 if(suggested){$('quickCategory').value=suggested;$('quickCategoryHint').textContent='Categoria suggerita automaticamente: '+suggested;}
 else $('quickCategoryHint').textContent='Categoria selezionabile manualmente.';
}
function updateQuickCategories(){
 const type=document.querySelector('input[name="quickType"]:checked')?.value||'expense';
 const special=type==='advance'||type==='loan', isExpense=type==='expense';
 categories(type==='income'||type==='advance'?'income':'expense','quickCategory');
 $('quickCategoryWrap').classList.toggle('hidden',special);
 $('quickPersonWrap').classList.toggle('hidden',!special);
 $('quickPerson').required=special;
 $('quickDescriptionWrap').classList.toggle('hidden',type==='loan');
 $('quickDescription').required=type!=='loan';
 $('quickSharedBox').classList.toggle('hidden',!isExpense||!!activeSpace||!!quickEditingId);
 $('quickRepeatBox').classList.toggle('hidden',special||!!quickEditingId);
 $('quickFavoriteWrap').classList.toggle('hidden',special||!!quickEditingId);
 $('quickRuleBox').classList.toggle('hidden',special||!!quickEditingId);
 if(type!=='expense'){$('quickSharedCheck').checked=false;$('quickShareDetails').classList.add('hidden');}
 if(special)$('quickRepeat').checked=false;
 if(type==='advance')$('quickDescription').placeholder='Es. Bolletta luce dicembre';
 else $('quickDescription').placeholder='Es. Regalo Natale mamma';
 fillPaymentAccounts('quickAccount',$('quickAccount').value,type==='expense'?'expense':'income');
 // I prestiti e gli anticipi non possono usare carte a saldo o deposito.
 $('quickCategoryHint').textContent='Categoria selezionabile manualmente.';
 suggestQuickCategory();
}
function showQuickAdvanced(open){
 $('quickExtraDetails').classList.toggle('hidden',!open);
 $('quickDetails').setAttribute('aria-expanded',String(open));
 $('quickDetails').textContent=(open?'▴ Meno dettagli':'▾ Altri dettagli');
}
function renderQuickShares(){
 const container=$('quickAdvanceList');
 const advances=(accountsData?.advances||[]).filter(a=>a.remaining>0);
 container.innerHTML=advances.length?advances.map(a=>`<label class="quick-share-entry"><span><strong>${html(a.person)}</strong><small>${html(a.purpose)} · disponibili ${html(money(a.remaining))}</small></span><input type="number" class="input" data-advance-amount="${html(a.id)}" min="0" max="${Number(a.remaining)}" step="0.01" value="0" aria-label="Usa anticipo ${html(a.person)}"></label>`).join(''):'<p class="muted">Nessun anticipo aperto. Puoi registrarlo separatamente come «Anticipo ricevuto».</p>';
 $('quickShareRows').innerHTML='';
 updateQuickPersonalPreview();
}
function addQuickShareRow(){
 const wrap=document.createElement('div');wrap.className='quick-share-entry quick-share-person';
 wrap.innerHTML='<input class="input" data-share-person maxlength="100" placeholder="Nome persona" aria-label="Nome partecipante"><input class="input" type="number" data-share-amount min="0.01" step="0.01" placeholder="Quota €" aria-label="Importo da ricevere"><button type="button" class="btn btn-soft btn-small" data-remove-share aria-label="Rimuovi quota">×</button>';
 $('quickShareRows').appendChild(wrap);
}
function quickShareAmounts(){
 const advances=[...document.querySelectorAll('#quickAdvanceList [data-advance-amount]')]
  .filter(e=>Number(e.value)>0).map(e=>({id:e.dataset.advanceAmount,amount:Number(e.value)}));
 const receivables=[...$('quickShareRows').querySelectorAll('.quick-share-person')]
  .map(el=>({id:'share-'+crypto.randomUUID(),person:el.querySelector('[data-share-person]').value.trim(),amount:Number(el.querySelector('[data-share-amount]').value)}));
 return {advances,receivables};
}
function updateQuickPersonalPreview(){
 if(!$('quickPersonalPreview'))return;
 const total=Number($('quickAmount').value)||0;
 let advances=0;for(const e of document.querySelectorAll('#quickAdvanceList [data-advance-amount]'))advances+=Number(e.value)||0;
 let pending=0;for(const e of document.querySelectorAll('#quickShareRows [data-share-amount]'))pending+=Number(e.value)||0;
 const personal=total-advances-pending;
 $('quickPersonalPreview').textContent='Tua quota: '+money(personal)+' · Anticipi: '+money(advances)+' · Da ricevere: '+money(pending);
 $('quickPersonalPreview').classList.toggle('negative',personal<0);
}
function renderQuickRules(){
 $('quickRulesList').innerHTML=(state.categoryRules||[]).map(r=>`<div class="service"><span>${html(r.keyword)} → ${html(r.category)}</span><button type="button" class="table-action danger" data-remove-cat-rule="${html(r.id)}">Rimuovi</button></div>`).join('')||'<small>Nessuna regola personale. Si applicano i suggerimenti predefiniti.</small>';
}
function openQuick(fav=null,editing=false){
 if(!canWrite())return error('Accesso in sola lettura.');
 quickEditingId=editing?fav?.id||null:null;
 quickAdvanceEditingId=editing&&fav?.type==='advance'?fav.advanceId:null;
 quickAdvanceRevision=quickAdvanceEditingId?fav.revision:null;
 quickManualCategory=!!fav;
 $('quickForm').reset();$('quickStatus').textContent='';
 $('quickTitle').textContent=editing?'Modifica movimento':'Nuovo movimento';
 document.querySelectorAll('.quick-type label').forEach(el=>{
  const radio=el.querySelector('input[name="quickType"]');
  const locked=editing&&fav?.type==='advance';
  el.classList.toggle('hidden',locked?radio?.value!=='advance':(!!activeSpace||!!editing)&&el.classList.contains('personal-only'));
  radio.disabled=!!locked&&radio.value!=='advance';
 });
 const type=editing?fav.type:(fav?.type||'expense');
 const radio=document.querySelector(`input[name="quickType"][value="${type}"]`);
 if(radio)radio.checked=true;
 $('quickRepeatFields').classList.add('hidden');
 showQuickAdvanced(false);
 $('quickSharedCheck').checked=false;$('quickShareDetails').classList.add('hidden');
 $('quickDate').value=fav?.date||localDay();
 $('quickAmount').value=fav?.amount??'';
 $('quickDescription').value=fav?.description||'';
 $('quickNote').value=fav?.note||'';
 $('quickPerson').value=fav?.person||'';
 $('quickFundingWrap').classList.toggle('hidden',!activeSpace);
 $('quickAccountWrap').classList.toggle('hidden',!!activeSpace);
 $('quickFunding').value=fav?.paymentSource||'fund';
 updateQuickCategories();
 $('quickCategory').value=fav?.category||(type==='income'?'Stipendio':'Alimentari');
 if(!editing)suggestQuickCategory();
 fillPaymentAccounts('quickAccount',fav?.accountId||(type==='advance'?'cash':'bank'),type==='expense'?'expense':'income');
 renderQuickShares();renderQuickRules();
 $('quickSubmit').textContent=editing?'Salva modifiche':'Salva movimento';
 $('quickSaveMore').classList.toggle('hidden',!!editing);
 if(editing)showQuickAdvanced(true);
 $('quickDialog').showModal();
}
function quickPayload(){
 const type=document.querySelector('input[name="quickType"]:checked')?.value||'expense';
 const amount=Number($('quickAmount').value);
 if(!Number.isFinite(amount)||amount<=0||amount>1000000)throw Error('Inserisci un importo valido.');
 const date=$('quickDate').value;
 const data={id:quickEditingId||'tx-'+crypto.randomUUID(),type,amount,date,
  description:$('quickDescription').value.trim(),category:$('quickCategory').value,note:$('quickNote').value.trim()};
 if(!data.description&&type!=='loan')throw Error('Inserisci una descrizione.');
 if(activeSpace)data.paymentSource=$('quickFunding').value;else data.accountId=$('quickAccount').value;
 if(type==='loan'||type==='advance'){
  if(activeSpace)throw Error('Operazione disponibile solo sul bilancio personale.');
  const person=$('quickPerson').value.trim();if(!person)throw Error('Indica la persona.');
  if(type==='loan')return {id:'loan-'+crypto.randomUUID(),person,amount,date,accountId:data.accountId,note:data.note,type};
  return {id:quickAdvanceEditingId||'adv-'+crypto.randomUUID(),revision:quickAdvanceEditingId?quickAdvanceRevision:undefined,person,purpose:data.description,amount,date,accountId:data.accountId,type};
 }
 if(!quickEditingId&&type==='expense'&&$('quickSharedCheck').checked&&!activeSpace){
  const {advances,receivables}=quickShareAmounts();
  for(const a of advances){const existing=accountsData?.advances?.find(x=>x.id===a.id);if(!existing||a.amount>existing.remaining+0.001)throw Error('Anticipo superiore al residuo.');}
  for(const r of receivables)if(!r.person||!Number.isFinite(r.amount)||r.amount<=0)throw Error('Completa nome e importo delle quote.');
  const personal=Math.round((amount-advances.reduce((x,v)=>x+v.amount,0)-receivables.reduce((x,v)=>x+v.amount,0))*100);
  if(personal<0)throw Error('Le quote e gli anticipi superano il totale.');
  return {...data,shared:true,advances,receivables};
 }
 return data;
}
async function saveQuick(keepOpen){
 if(busy)return;
 let tx;try{tx=quickPayload();}catch(err){$('quickStatus').textContent=err.message;return;}
 if($('quickRepeat').checked&&(!['expense','income'].includes(tx.type)||quickEditingId||tx.shared)){$('quickStatus').textContent='La ricorrenza è disponibile solo per movimenti ordinari nuovi.';return;}
 busy=true;clearError();$('quickStatus').textContent='Salvataggio in corso…';
 try{
  const scope=activeSpace;
  if(tx.type==='loan'||tx.type==='advance'||tx.shared||$('quickRepeat').checked){
   if($('quickRepeat').checked){
    const interval=Number($('quickInterval').value),endDate=$('quickEnd').value||null;
    if(!Number.isInteger(interval)||interval<1||interval>12||(endDate&&endDate<tx.date))throw Error('Ricorrenza non valida');
    await api('/recurring','POST',{...tx,id:'rec-'+crypto.randomUUID(),startDate:tx.date,frequency:$('quickFrequency').value,interval,endDate,active:true,recordFirstOccurrence:true});
   }else if(tx.type==='loan')await api('/loans','POST',tx);
   else if(tx.type==='advance')await api(quickAdvanceEditingId?'/advances/'+encodeURIComponent(quickAdvanceEditingId):'/advances',quickAdvanceEditingId?'PUT':'POST',tx);
   else await api('/shared-expenses','POST',tx);
   $('quickDialog').close();
   if(!await reload())error('Movimento salvato ma aggiornamento non riuscito: premi Aggiorna. Non reinserire il movimento.');
   if(keepOpen)openQuick();
   return;
  }
  const prev=quickEditingId?state.transactions.find(t=>t.id===quickEditingId):null;
  const record=await api(quickEditingId?'/transactions/'+encodeURIComponent(quickEditingId):'/transactions',quickEditingId?'PUT':'POST',tx);
  let favoriteError=false;
  if(!quickEditingId&&$('quickFavorite').checked){
   try{const fav=await api('/favorites','POST',{id:'fav-'+crypto.randomUUID(),type:tx.type,amount:tx.amount,description:tx.description,category:tx.category,paymentSource:tx.paymentSource||'fund',accountId:tx.accountId||'bank',spaceId:activeSpace,note:''});if(scope===activeSpace)favorites=upsertLocalRecord(favorites,fav);}
   catch(e){favoriteError=true;}
  }
  try{await applyTransactionChange(record,{scope,previous:prev});}
  catch(e){$('quickDialog').close();error('Movimento salvato, ma la sincronizzazione non è riuscita. Premi Aggiorna prima di continuare. '+e.message);return;}
  if(keepOpen&&!quickEditingId)openQuick();else $('quickDialog').close();
  if(favoriteError)error('Movimento registrato, ma non è stato possibile salvare il preferito.');
  else if(keepOpen)$('quickStatus').textContent='✓ Salvato. Puoi aggiungere un altro movimento.';
 }catch(e){$('quickStatus').textContent='Errore: '+e.message;}
 finally{busy=false;}
}
function quickToFull(){showQuickAdvanced($('quickExtraDetails').classList.contains('hidden'));}
async function storeFavorite(tx){
 if(!canWrite())return error('Solo lettura');
 await mutateFavorite(async()=>api('/favorites','POST',{id:'fav-'+crypto.randomUUID(),type:tx.type,description:tx.description,
   category:tx.category,amount:tx.amount,note:tx.note||'',paymentSource:tx.paymentSource||'fund',accountId:tx.accountId||'bank',spaceId:activeSpace}));
}
function openPlanned(id=null){
 if(!canWrite())return;
 const plan=state.planned.find(p=>p.id===id);
 if(id&&!plan)return;
 if(plan&&plan.status!=='scheduled')return error('Le scadenze registrate non sono modificabili.');
 editPlanId=id;
 $('plannedForm').reset();$('plannedTitle').textContent=plan?'Modifica scadenza':'Nuova scadenza';
 $('planType').value=plan?.type||'expense';categories($('planType').value,'planCategory');
 $('planDescription').value=plan?.description||'';$('planAmount').value=plan?.amount??'';
 $('planDate').value=plan?.dueDate||localDay();$('planCategory').value=plan?.category||(plan?.type==='income'?INCOME[0]:CATS[0]);
 $('planNote').value=plan?.note||'';$('planFundingWrap').classList.toggle('hidden',!activeSpace);
 $('planFunding').value=plan?.paymentSource||'fund';$('planAccountWrap').classList.toggle('hidden',!!activeSpace);fillPaymentAccounts('planAccount',plan?.accountId||'bank',$('planType').value);$('plannedDialog').showModal();
}
function planPayload(){
 const data={id:editPlanId||'p-'+crypto.randomUUID(),type:$('planType').value,description:$('planDescription').value.trim(),amount:Number($('planAmount').value),dueDate:$('planDate').value,category:$('planCategory').value,note:$('planNote').value.trim()};
 if(activeSpace)data.paymentSource=$('planFunding').value;else data.accountId=$('planAccount').value;
 return data;
}
function openComplete(id){
 const plan=state.planned.find(p=>p.id===id);
 if(!plan||plan.status!=='scheduled'||!canWrite())return;
 completePlanId=id;$('completeDate').value=localDay();
 $('completeSummary').textContent=`${plan.description} · ${money(plan.amount)} · Scadenza ${dateName(plan.dueDate)}`;
 $('completeDialog').showModal();
}
async function handleCalendarClick(e){
 const day=e.target.closest('[data-calendar-day]');
 if(day){calendarDate=calendarDate===day.dataset.calendarDay?'':day.dataset.calendarDay;renderCalendar();return;}
 const tr=e.target.closest('[data-confirm-transfer]');
 if(tr){if(!confirm('Confermi di avere effettuato il giroconto? Moneta registrerà solo i saldi, non eseguirà un bonifico.'))return;
  await mutateAccounts(async()=>{await api('/transfer-rules/'+encodeURIComponent(tr.dataset.confirmTransfer)+'/complete','POST',{dueDate:tr.dataset.date,paidDate:localDay()});});return;
 }
 const settle=e.target.closest('[data-settle-card]');if(settle){await confirmCardSettlement(settle.dataset.settleCard,settle.dataset.cycle);return;}
 const mark=e.target.closest('[data-plan-complete]');if(mark){openComplete(mark.dataset.planComplete);return;}
 const edit=e.target.closest('[data-plan-edit]');if(edit){openPlanned(edit.dataset.planEdit);return;}
 const del=e.target.closest('[data-plan-delete]');
 if(del&&confirm('Eliminare questa scadenza? Il saldo e i movimenti esistenti non cambieranno.'))await mutatePlanned(()=>api('/planned/'+encodeURIComponent(del.dataset.planDelete),'DELETE'),{deletedId:del.dataset.planDelete});
}
// Moneta 2.2: letture separate per fondo condiviso e patrimonio privato.
const fundName=id=>id===me?.userId?'Tu':(fundMembers.find(m=>m.id===id)?.email||id.slice(0,8)+'…');
const amountCents=n=>Math.round(Number(n)*100);
async function loadFund(){
 if(!activeSpace){$('fundNeedsSpace').classList.remove('hidden');$('fundContents').classList.add('hidden');return;}
 const scope=activeSpace;
 try{
  const [fund,people]=await Promise.all([api('/fund'),api('/spaces/'+encodeURIComponent(scope)+'/members')]);
  if(activeSpace!==scope)return;
  fundData=fund;fundMembers=people.members||[];
  $('fundNeedsSpace').classList.add('hidden');$('fundContents').classList.remove('hidden');renderFund();
 }catch(e){error(e.message);}
}
function renderFund(){
 if(!fundData)return;
 displayBalance('fundBalance',fundData.balance);
 $('fundContributions').innerHTML=fundData.contributions.length?fundData.contributions.map(c=>`<div class="fund-row"><span>${html(fundName(c.userId))}</span><strong class="positive">${money(c.amount)}</strong></div>`).join(''):'<p class="empty">Nessun nuovo versamento registrato.</p>';
 $('fundAdvanceList').innerHTML=fundData.advances.length?fundData.advances.map(a=>{
  const outstanding=Object.entries(a.outstanding||{}).filter(([,val])=>val>0);
  const status=outstanding.length?outstanding.map(([who,v])=>`${html(who==='fund'?'Fondo':fundName(who))}: ${money(v)}`).join(' · '):'Nessun credito residuo';
  return `<div class="fund-entry ${a.isReversed?'is-reversed':''}"><strong>${html(a.description)}</strong><span class="muted">${html(dateName(a.date))} · Anticipato da ${html(fundName(a.payerId))}</span><span>${money(a.amount)} · <span class="${outstanding.length?'negative':'positive'}">${a.isReversed?'Operazione stornata':status}</span></span></div>`;
 }).join(''):'<p class="empty">Nessun anticipo registrato.</p>';
 const titles={contribution:'Versamento',advance:'Anticipo',reimbursement:'Rimborso',reversal:'Storno'};
 $('fundOperations').innerHTML=fundData.operations.length?fundData.operations.map(o=>{
  const canReverse=!o.isReversed&&o.kind!=='reversal'&&canWrite()&&(o.createdBy===me?.userId||selectedSpace()?.role==='owner');
  return `<div class="fund-entry ${o.isReversed?'is-reversed':''}"><strong>${html(titles[o.kind]||o.kind)} · ${html(o.description)}</strong><span class="muted">${html(dateName(o.date))} · ${html(fundName(o.createdBy))}${o.isReversed?' · STORNATO':''}${o.kind==='reversal'?' · Rettifica di '+html(o.reverses):''}</span><strong>${money(o.amount)}</strong>${o.reason?`<span class="muted">Motivo: ${html(o.reason)}</span>`:''}${canReverse?`<button type="button" class="btn btn-soft btn-small fund-ledger-action" data-reverse-op="${html(o.id)}">↶ Storna questa operazione</button>`:''}</div>`;
 }).join(''):'<p class="empty">Nessuna operazione avanzata.</p>';
 $('fundSubmit').disabled=!canWrite();
 const currentMembers=new Set(fundMembers.map(m=>m.id));
 const saved=Object.fromEntries([...document.querySelectorAll('[data-fund-member]')].map(el=>[el.dataset.fundMember,el.value]));
 $('fundAllocationRows').innerHTML=fundMembers.map(m=>`<label class="fund-portion"><span>${html(fundName(m.id))}</span><input type="number" class="input" data-fund-member="${html(m.id)}" min="0" max="1000000" step="0.01" inputmode="decimal" value="${html(currentMembers.has(m.id)?(saved[m.id]||'0'):'0')}"></label>`).join('');
 fundEqualSplit();updateFundFields();
}
function fundEqualSplit(){
 const fields=[...document.querySelectorAll('[data-fund-member]')];
 const amount=amountCents($('fundAmount').value);
 if(!fields.length||!Number.isSafeInteger(amount)||amount<0)return;
 const each=Math.floor(amount/fields.length),remainder=amount%fields.length;
 fields.forEach((field,i)=>field.value=((each+(i<remainder?1:0))/100).toFixed(2));
 updateAllocationStatus();
}
function updateAllocationStatus(){
 const values=[...document.querySelectorAll('[data-fund-member]')].map(el=>amountCents(el.value));
 const total=values.reduce((a,b)=>a+b,0),target=amountCents($('fundAmount').value);
 $('fundAllocationStatus').textContent=`Quote assegnate: ${money(total/100)} di ${money(target/100)}${total===target?' ✓':' · Verifica gli importi prima di salvare'}`;
 $('fundAllocationStatus').classList.toggle('negative',total!==target);
}
function openReimbursementChoices(){
 const old=$('fundAdvanceSelect').value;
 const claims=(fundData?.advances||[]).filter(a=>!a.isReversed&&Object.values(a.outstanding||{}).some(x=>x>0));
 $('fundAdvanceSelect').innerHTML=claims.map(a=>`<option value="${html(a.id)}">${html(a.description)} · ${money(a.amount)}</option>`).join('');
 if(claims.some(a=>a.id===old))$('fundAdvanceSelect').value=old;
 const claim=claims.find(a=>a.id===$('fundAdvanceSelect').value), selected=$('fundDebtorSelect').value;
 $('fundDebtorSelect').innerHTML=claim?Object.entries(claim.outstanding).filter(([,v])=>v>0).map(([id,v])=>`<option value="${html(id)}">${html(id==='fund'?'Fondo comune':fundName(id))} · residuo ${money(v)}</option>`).join(''):'';
 if(claim?.outstanding[selected]>0)$('fundDebtorSelect').value=selected;
 $('fundSubmit').disabled=!canWrite()||!claims.length;
}
function updateFundFields(){
 const kind=$('fundKind').value;
 $('fundAdvanceFields').classList.toggle('hidden',kind!=='advance');
 $('fundReimbursementFields').classList.toggle('hidden',kind!=='reimbursement');
 $('fundOperationHint').textContent={contribution:'Il denaro passa dal tuo bilancio al fondo: non è un costo familiare.',advance:'La spesa viene attribuita al bilancio condiviso ma pagata da te. Indica chi ne sostiene il costo e come regolare il pagamento.',reimbursement:'Registra solo un rimborso già avvenuto. Il credito residuo si riduce senza creare una nuova spesa.'}[kind];
 if(kind==='reimbursement')openReimbursementChoices();
 else $('fundSubmit').disabled=!canWrite();
}
async function saveFundOperation(e){
 e.preventDefault();if(!activeSpace||busy||!canWrite())return;
 const kind=$('fundKind').value;
 const payload={id:'op-'+crypto.randomUUID(),kind,description:$('fundDescription').value.trim(),amount:Number($('fundAmount').value),date:$('fundDate').value};
 if(kind==='advance'){
  payload.category=$('fundCategory').value;payload.settlementMode=$('fundSettlementMode').value;
  payload.allocations=Object.fromEntries([...document.querySelectorAll('[data-fund-member]')].map(el=>[el.dataset.fundMember,Number(el.value)]));
  if(Object.values(payload.allocations).reduce((a,b)=>a+amountCents(b),0)!==amountCents(payload.amount)){error('La somma delle quote deve coincidere con il totale.');return;}
 }else if(kind==='reimbursement'){
  payload.advanceId=$('fundAdvanceSelect').value;payload.debtorId=$('fundDebtorSelect').value;
  const claim=fundData?.advances?.find(a=>a.id===payload.advanceId);
  if(!claim||Number(claim.outstanding[payload.debtorId])<payload.amount){error('Rimborso maggiore del credito aperto.');return;}
 }
 busy=true;clearError();$('fundSubmit').disabled=true;
 try{
  await api('/fund/operations','POST',payload);
  $('fundDescription').value='';$('fundAmount').value='';
  await reload();await loadFund();
 }catch(err){error(err.message);}finally{busy=false;updateFundFields();}
}
function invalidateInsights(){
 insightsVersion++;insightsDirty=true;insightsData=null;
 renderHomeInsights(null);
 if(view==='insights')$('insightsContents').classList.add('hidden');
}
async function loadInsights(){
 if(activeSpace){$('insightsContents').classList.add('hidden');$('insightsNeedsPersonal').classList.remove('hidden');return;}
 if(!insightsDirty&&insightsData){renderInsights();return;}
 if(insightsRequest)return insightsRequest;
 const scope=activeSpace,version=insightsVersion;
 const pending=(async()=>{
  try{
   const result=await api('/insights');
   if(activeSpace!==scope||insightsVersion!==version)return;
   insightsData=result;insightsDirty=false;$('insightsContents').classList.remove('hidden');$('insightsNeedsPersonal').classList.add('hidden');renderInsights();
  }catch(e){if(activeSpace===scope)error(e.message);}
 })();
 insightsRequest=pending;
 try{await pending;}finally{
  if(insightsRequest===pending)insightsRequest=null;
  if(!activeSpace&&insightsDirty&&insightsVersion!==version&&['home','insights'].includes(view))void loadInsights();
 }
}
function renderHomeInsights(data){
 const host=$('homeInsights');if(!host)return;
 if(activeSpace){host.innerHTML='<p class="muted">Gli Insights personali sono visibili soltanto nel tuo bilancio privato.</p>';return;}
 const insights=data?.spending;
 if(!insights){host.innerHTML='<p class="muted">Registra entrate e uscite per ricevere consigli basati sui tuoi movimenti.</p>';return;}
 const cards=(insights.suggestions||[]).slice(0,3);
 host.innerHTML=cards.length?cards.map(n=>`<div class="insight-advice ${n.type==='warning'?'warning':''}"><strong>${html(n.title)}</strong><p>${html(n.description)}</p></div>`).join(''):'<p class="muted">Nessuna segnalazione urgente: continua a classificare le spese.</p>';
}
function renderInsights(){
 if(!insightsData)return;const data=insightsData;
 $('insightLoan').textContent=money(data.loanReceivables||0);$('insightDepositNet').textContent=money(data.monthlyDepositNet||0);$('insightNet').textContent=money(data.netWorth);$('insightCash').textContent=money(data.liquidity);$('insightSaving').textContent=money(data.spending?.monthlySavings||0);renderHomeInsights(data);
 $('insightNotices').innerHTML=(data.notices||[]).map(n=>`<div class="insight-advice ${n.type==='warning'?'warning':''}"><strong>${n.type==='warning'?'⚠️':'✦'} ${html(n.title)}</strong><p>${html(n.description)}</p></div>`).join('')||'<p class="empty">Nessuna segnalazione in questo momento.</p>';
 $('insightMonthly').innerHTML=(data.lastThreeMonths||[]).map(n=>`<div class="fund-entry"><strong>${html(n.month)}</strong><span class="positive">Entrate ${money(n.income)}</span><span>Spese ${money(n.expenses)} · Saldo ${money(n.saved)}</span></div>`).join('');
 $('capitalRows').innerHTML=data.assets.filter(a=>a.kind!=='investment').length?data.assets.filter(a=>a.kind!=='investment').map(a=>`<div class="fund-row"><div class="fund-entry"><strong>${html(a.name)}</strong><span class="muted">${html(({investment:'Investimento',other:'Altro bene o credito',debt:'Debito',cash_outside_ledger:'Liquidità esterna'})[a.kind]||a.kind)} · al ${html(dateName(a.asOf))}</span><strong>${money(a.amount)}</strong></div><div class="portfolio-actions"><button type="button" class="table-action" data-edit-capital="${html(a.id)}">Modifica</button><button type="button" class="table-action danger" data-delete-capital="${html(a.id)}">Elimina</button></div></div>`).join(''):'<p class="empty">Non ci sono ancora attività o passività aggiuntive.</p>';
 const categories=data.spending?.categories||[];
 $('insightCategories').innerHTML=categories.length?categories.map(c=>`<div class="insight-category"><div class="budget-head"><strong>${html(c.name)}</strong><span>${money(c.monthlyAverage)}/mese · ${c.percentage}%</span></div><div class="track"><div class="fill" style="width:${Math.max(0,Math.min(100,c.percentage))}%"></div></div></div>`).join(''):'<p class="empty">Ancora pochi movimenti categorizzati.</p>';
}
function updateCapitalFields(){
 const investment=$('capitalKind').value==='investment';
 $('capitalInvestmentFields').classList.toggle('hidden',!investment);
}
function recalcCapitalValue(){
 if($('capitalKind').value!=='investment')return;
 const qty=Number($('capitalQuantity').value),price=Number($('capitalUnitPrice').value);
 if($('capitalQuantity').value&&$('capitalUnitPrice').value&&Number.isFinite(qty)&&Number.isFinite(price)&&qty>0&&price>=0){
  $('capitalValue').value=(Math.round(qty*price*100)/100).toFixed(2);
 }
}
function resetCapitalEdit(){
 capitalEditId=null;$('capitalForm').reset();$('capitalAsOf').value=localDay();
 $('capitalSave').textContent='Aggiungi al patrimonio';$('capitalCancelEdit').classList.add('hidden');
 updateCapitalFields();
}
function editCapital(id){
 const item=insightsData?.assets?.find(a=>a.id===id);
 if(!item)return;
 capitalEditId=id;
 $('capitalName').value=item.name;$('capitalKind').value=item.kind;$('capitalValue').value=item.amount;
 $('capitalAsOf').value=item.asOf;
 $('capitalAssetClass').value=item.assetClass||'other';$('capitalSymbol').value=item.symbol||'';
 $('capitalQuantity').value=item.quantity||'';$('capitalUnitPrice').value=item.unitPrice||'';
 $('capitalCostBasis').value=item.costBasis??'';$('capitalFees').value=item.feesPaid??'';
 $('capitalSave').textContent='Aggiorna elemento';$('capitalCancelEdit').classList.remove('hidden');
 updateCapitalFields();$('capitalForm').scrollIntoView({behavior:'smooth',block:'center'});
}
async function saveCapital(e){
 e.preventDefault();if(busy||activeSpace)return;
 const old=insightsData?.assets?.find(a=>a.id===capitalEditId);
 const data={id:capitalEditId||'asset-'+crypto.randomUUID(),kind:$('capitalKind').value,
   name:$('capitalName').value.trim(),value:Number($('capitalValue').value),asOf:$('capitalAsOf').value};
 if(data.kind==='investment'){
  data.assetClass=$('capitalAssetClass').value;data.symbol=$('capitalSymbol').value.trim();
  const qty=$('capitalQuantity').value,price=$('capitalUnitPrice').value;
  if(Boolean(qty)!==Boolean(price)){error('Inserisci sia quantità sia prezzo unitario, oppure lasciali entrambi vuoti.');return;}
  if(qty&&price){data.quantity=qty;data.unitPrice=price;}
  if($('capitalCostBasis').value)data.costBasis=$('capitalCostBasis').value;
  if($('capitalFees').value)data.feesPaid=$('capitalFees').value;
 }
 if(old)data.revision=old.revision||1;
 busy=true;clearError();$('capitalSave').disabled=true;
 try{
  await api(old?'/capital/items/'+encodeURIComponent(old.id):'/capital/items',old?'PUT':'POST',data);
  resetCapitalEdit();invalidateInsights();await loadInsights();
 }catch(err){error(err.message);}finally{busy=false;$('capitalSave').disabled=false;}
}
function beginReversal(id){
 if(!fundData||!activeSpace||!canWrite())return;
 const op=fundData.operations.find(x=>x.id===id);
 if(!op||op.kind==='reversal'||op.isReversed)return;
 reverseOperationId=id;$('reverseReason').value='';
 $('reverseSummary').textContent=`${op.description} · ${money(op.amount)} · ${dateName(op.date)}. Conserviamo la registrazione originale e creiamo movimenti di storno. Per un anticipo con rimborsi già eseguiti, storna prima i rimborsi.`;
 $('reverseDialog').showModal();
}
async function saveReversal(e){
 e.preventDefault();if(!reverseOperationId||busy)return;
 const reason=$('reverseReason').value.trim();
 if(reason.length<8){error('Descrivi il motivo dello storno, minimo 8 caratteri.');return;}
 busy=true;clearError();
 try{
  await api('/fund/operations/'+encodeURIComponent(reverseOperationId)+'/reverse','POST',{reason});
  $('reverseDialog').close();reverseOperationId=null;await reload();await loadFund();
 }catch(err){error(err.message);}finally{busy=false;}
}
async function simulateFinancials(e){
 e.preventDefault();if(activeSpace||busy)return;
 const req={months:Number($('simMonths').value),monthlyReserve:Number($('simReserve').value),
   extraExpenses:Number($('simExtra').value),incomeReduction:Number($('simReduce').value),
   oneTimeExpense:Number($('simOnce').value)};
 busy=true;clearError();$('simulationResult').textContent='Calcolo in corso…';
 try{
  const data=await api('/insights/simulate','POST',req);
  const last=data.projection.at(-1);
  $('simulationResult').innerHTML=`<div class="portfolio-summary"><div class="portfolio-kpi"><span>Liquidità finale stimata</span><strong class="${last.available<0?'negative':''}">${money(last.available)}</strong></div><div class="portfolio-kpi"><span>Riserva accumulata</span><strong>${money(last.reserved)}</strong></div><div class="portfolio-kpi"><span>Scenario senza variazioni</span><strong>${money(last.baseline)}</strong></div></div>
  <div class="scenario-legend"><span>Entrate medie: ${money(data.monthlyIncomeEstimate)}/mese</span><span>Spese medie: ${money(data.monthlyExpenseEstimate)}/mese</span><span>Campione: ${data.monthsWithData}/3 mesi con movimenti</span></div>
  ${(data.warnings||[]).map(w=>`<p class="tip scenario-warning">⚠ ${html(w)}</p>`).join('')}
  <div class="simulation-scroll"><table class="simulation-table"><thead><tr><th>Mese</th><th>Base</th><th>Liquidità scenario</th><th>Riserva</th><th>Totale disponibile + riserva</th></tr></thead><tbody>${data.projection.map(p=>`<tr><td>${html(p.month)}</td><td>${money(p.baseline)}</td><td class="${p.available<0?'negative':''}">${money(p.available)}</td><td>${money(p.reserved)}</td><td>${money(p.combined)}</td></tr>`).join('')}</tbody></table></div>
  <div class="tip">${data.assumptions.map(x=>html(x)).join(' · ')}</div>`;
 }catch(err){error(err.message);$('simulationResult').textContent='Calcolo non disponibile.';}finally{busy=false;}
}

function initPwa(){
 if(!('serviceWorker' in navigator)||!window.isSecureContext)return;
 window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(()=>{}));
}

function bind(){
 $('fundDate').value=localDay();$('capitalAsOf').value=localDay();$('fundCategory').innerHTML=CATS.map(cat=>`<option value="${html(cat)}">${html(cat)}</option>`).join('');
 $('fundKind').onchange=updateFundFields;
 $('fundAmount').addEventListener('input',()=>{if($('fundKind').value==='advance')fundEqualSplit();});
 $('fundEqualSplit').onclick=fundEqualSplit;
 $('fundAllocationRows').addEventListener('input',updateAllocationStatus);
 $('fundAdvanceSelect').onchange=openReimbursementChoices;
 $('fundOperationForm').onsubmit=saveFundOperation;
 $('capitalForm').onsubmit=saveCapital;
 $('capitalKind').onchange=updateCapitalFields;
 $('capitalQuantity').addEventListener('input',recalcCapitalValue);
 $('capitalUnitPrice').addEventListener('input',recalcCapitalValue);
 $('capitalCancelEdit').onclick=resetCapitalEdit;
 $('simulateForm').onsubmit=simulateFinancials;
 $('fundOperations').addEventListener('click',e=>{const b=e.target.closest('[data-reverse-op]');if(b)beginReversal(b.dataset.reverseOp);});
 $('reverseForm').onsubmit=saveReversal;
 $('reverseClose').onclick=$('reverseCancel').onclick=()=>{$('reverseDialog').close();reverseOperationId=null;};
 $('reverseDialog').addEventListener('close',()=>{reverseOperationId=null;});
 updateCapitalFields();
 $('capitalRows').addEventListener('click',e=>{
  const a=e.target.closest('[data-edit-capital]'),b=e.target.closest('[data-delete-capital]');
  if(a){editCapital(a.dataset.editCapital);return;}
  if(b&&confirm('Eliminare questo elemento dal patrimonio?'))mutate(async()=>{
    await api('/capital/items/'+encodeURIComponent(b.dataset.deleteCapital),'DELETE');
    if(capitalEditId===b.dataset.deleteCapital)resetCapitalEdit();
  });
 });
 $('openQuickButton').onclick=()=>openQuick();$('mobileQuick').onclick=()=>openQuick();
 $('closeQuick').onclick=()=>$('quickDialog').close();
 $('quickForm').onsubmit=e=>{e.preventDefault();saveQuick(false);};
 $('quickSaveMore').onclick=()=>{if($('quickForm').reportValidity())saveQuick(true);};
 $('quickDetails').onclick=quickToFull;
 $('quickRepeat').onchange=()=>{if($('quickRepeat').checked)showQuickAdvanced(true);$('quickRepeatFields').classList.toggle('hidden',!$('quickRepeat').checked);};
 $('quickDescription').addEventListener('input',suggestQuickCategory);
 $('quickCategory').addEventListener('change',()=>{quickManualCategory=true;$('quickCategoryHint').textContent='Categoria impostata manualmente.';});
 $('quickSharedCheck').onchange=()=>{if($('quickSharedCheck').checked){$('quickRepeat').checked=false;$('quickRepeatFields').classList.add('hidden');}$('quickShareDetails').classList.toggle('hidden',!$('quickSharedCheck').checked);updateQuickPersonalPreview();};
 $('quickAddShare').onclick=()=>{addQuickShareRow();updateQuickPersonalPreview();};
 $('quickShareRows').addEventListener('click',e=>{if(e.target.closest('[data-remove-share]')){e.target.closest('.quick-share-person').remove();updateQuickPersonalPreview();}});
 $('quickForm').addEventListener('input',updateQuickPersonalPreview);
 $('quickSaveRule').onclick=async()=>{if(busy)return;
  const keyword=$('quickRuleKeyword').value.trim(),type=document.querySelector('input[name="quickType"]:checked')?.value,category=$('quickCategory').value;
  if(!keyword||!['income','expense'].includes(type)){$('quickStatus').textContent='Indica la parola da memorizzare.';return;}
  busy=true;try{const rule=await api('/category-rules','POST',{id:'cr-'+crypto.randomUUID(),keyword,type,category});
   state.categoryRules.push(rule);renderQuickRules();$('quickRuleKeyword').value='';$('quickStatus').textContent='Regola personale salvata.';
  }catch(e){$('quickStatus').textContent=e.message;}finally{busy=false;}};
 $('quickRulesList').onclick=async e=>{const btn=e.target.closest('[data-remove-cat-rule]');if(!btn||busy)return;
  busy=true;try{await api('/category-rules/'+encodeURIComponent(btn.dataset.removeCatRule),'DELETE');
   state.categoryRules=state.categoryRules.filter(r=>r.id!==btn.dataset.removeCatRule);renderQuickRules();
  }catch(err){$('quickStatus').textContent=err.message;}finally{busy=false;}};
 $('homeAdvancesOpen').onclick=()=>{navigate('accounts');$('advanceDetailsPanel').scrollIntoView({behavior:'smooth',block:'center'});};

 document.querySelectorAll('input[name="quickType"]').forEach(r=>r.onchange=()=>{quickManualCategory=false;updateQuickCategories();});
 $('favoriteChips').onclick=e=>{const f=e.target.closest('[data-use-fav]'),del=e.target.closest('[data-delete-fav]');
  if(f){const record=favorites.find(x=>x.id===f.dataset.useFav);if(record)openQuick(record);}
  if(del&&confirm('Rimuovere il preferito?')){const id=del.dataset.deleteFav;mutateFavorite(()=>api('/favorites/'+encodeURIComponent(id),'DELETE'),{deletedId:id});}
 };
 $('addPlannedButton').onclick=()=>openPlanned();
 $('calendarPrev').onclick=()=>{calendarMonth=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()-1,1);calendarDate='';renderCalendar();};
 $('calendarNext').onclick=()=>{calendarMonth=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()+1,1);calendarDate='';renderCalendar();};
 $('calendarGrid').onclick=handleCalendarClick;$('calendarList').onclick=handleCalendarClick;$('homeUpcoming').onclick=handleCalendarClick;
 $('closePlanned').onclick=$('cancelPlanned').onclick=()=>$('plannedDialog').close();
 $('planType').onchange=()=>{categories($('planType').value,'planCategory');fillPaymentAccounts('planAccount',$('planAccount').value,$('planType').value);};
 $('plannedForm').onsubmit=e=>{e.preventDefault();const payload=planPayload();mutatePlanned(async()=>{const result=await api(editPlanId?'/planned/'+encodeURIComponent(editPlanId):'/planned',editPlanId?'PUT':'POST',payload);$('plannedDialog').close();return result;});};
 $('closeComplete').onclick=$('cancelComplete').onclick=()=>$('completeDialog').close();
 $('completeForm').onsubmit=e=>{e.preventDefault();const id=completePlanId;mutate(async()=>{await api('/planned/'+encodeURIComponent(id)+'/complete','POST',{paidDate:$('completeDate').value});$('completeDialog').close();});};
 document.querySelectorAll('[data-mobile-view]').forEach(el=>el.onclick=()=>navigate(el.dataset.mobileView));
 bindUserAdmin();$('mobileMore').onclick=()=>$('mobileMoreMenu').classList.toggle('hidden');$('mobileLogout').onclick=logout;
 document.querySelectorAll('[data-view]').forEach(el=>el.onclick=()=>navigate(el.dataset.view));document.querySelectorAll('[data-go]').forEach(el=>el.onclick=()=>navigate(el.dataset.go));$('loginButton').onclick=()=>login().catch(e=>$('loginMessage').textContent=e.message);$('logoutButton').onclick=logout;$('refreshButton').onclick=reload;$('addButton').onclick=$('addMovementButton').onclick=()=>editTransaction();$('addRecurringButton').onclick=()=>{openQuick();$('quickRepeat').checked=true;$('quickRepeatFields').classList.remove('hidden');showQuickAdvanced(true);};$('loadCostsButton').onclick=loadCosts;$('workspaceToggle').onclick=()=>{const menu=$('workspaceMenu');menu.classList.toggle('hidden');$('workspaceToggle').setAttribute('aria-expanded',String(!menu.classList.contains('hidden')));};
 $('workspaceOptions').onclick=e=>{const b=e.target.closest('[data-pick-space]');if(b)selectWorkspace(b.dataset.pickSpace);};
 $('manageSpacesShortcut').onclick=()=>{closeWorkspaceMenu();navigate('spaces');};
 document.addEventListener('click',e=>{if(!e.target.closest('#workspacePicker'))closeWorkspaceMenu();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')closeWorkspaceMenu();});bindMovementFilters();bindExpenseReports();$('prevMonth').onclick=()=>{month=new Date(month.getFullYear(),month.getMonth()-1,1);renderMovements();};$('nextMonth').onclick=()=>{month=new Date(month.getFullYear(),month.getMonth()+1,1);renderMovements();};$('txRepeat').onchange=()=>{$('txRepeatFields').classList.toggle('hidden',!$('txRepeat').checked);};$('txType').onchange=()=>{updateTxKind();categories($('txType').value==='loan'?'expense':$('txType').value,'txCategory');fillPaymentAccounts('txAccount',$('txAccount').value,$('txType').value==='loan'?'income':$('txType').value);};$('recType').onchange=()=>{categories($('recType').value,'recCategory');fillPaymentAccounts('recAccount',$('recAccount').value,$('recType').value);};$('cancelTx').onclick=$('cancelTxBottom').onclick=()=>$('txDialog').close();$('cancelRec').onclick=$('cancelRecBottom').onclick=()=>$('recDialog').close();
 $('txForm').onsubmit=e=>{e.preventDefault();if($('txType').value==='loan'){
  const data={id:'loan-'+crypto.randomUUID(),person:$('txPerson').value.trim(),accountId:$('txAccount').value,
   amount:Number($('txAmount').value),date:$('txDate').value,note:$('txNote').value.trim()};
  if(!data.person||!Number.isFinite(data.amount)||data.amount<=0)return;
  mutate(async()=>{await api('/loans','POST',data);$('txDialog').close();});return;
 }const t={id:editId||'tx-'+crypto.randomUUID(),type:$('txType').value,description:$('txDescription').value.trim(),amount:Number($('txAmount').value),date:$('txDate').value,category:$('txCategory').value,note:$('txNote').value.trim()};if(activeSpace)t.paymentSource=$('txFunding').value;else t.accountId=$('txAccount').value;if(!Number.isFinite(t.amount)||t.amount<=0)return;if(!editId&&$('txRepeat').checked){
  mutateRecurring(async()=>{
   const interval=Number($('txInterval').value),endDate=$('txEnd').value||null;
   if(!Number.isInteger(interval)||interval<1||interval>12)throw Error('Intervallo non valido');
   if(endDate&&endDate<t.date)throw Error('La fine non può precedere l’inizio');
   const result=await api('/recurring','POST',{...t,id:'r-'+crypto.randomUUID(),startDate:t.date,frequency:$('txFrequency').value,interval,endDate,active:true,recordFirstOccurrence:true});
   $('txDialog').close();return result;
  },{firstOccurrence:true});
 }else{
  const previous=state.transactions.find(row=>row.id===editId)||null;
  mutateTransaction(async()=>{const result=await api(editId?'/transactions/'+encodeURIComponent(editId):'/transactions',editId?'PUT':'POST',t);$('txDialog').close();return result;},{previous});
 }};
 $('recForm').onsubmit=e=>{e.preventDefault();const r={id:editRecId||'r-'+crypto.randomUUID(),type:$('recType').value,description:$('recDescription').value.trim(),amount:Number($('recAmount').value),startDate:$('recStart').value,category:$('recCategory').value,frequency:$('recFrequency').value,interval:Number($('recInterval').value),endDate:$('recEnd').value||null,note:$('recNote').value.trim(),active:$('recActive').checked};if(activeSpace)r.paymentSource=$('recFunding').value;else r.accountId=$('recAccount').value;if(!Number.isFinite(r.amount)||r.amount<=0)return;mutateRecurring(async()=>{const saved=await api(editRecId?'/recurring/'+encodeURIComponent(editRecId):'/recurring',editRecId?'PUT':'POST',r);$('recDialog').close();return saved;});};
 $('transactionRows').addEventListener('click',e=>{const a=e.target.closest('[data-edit]'),b=e.target.closest('[data-delete]'),f=e.target.closest('[data-fav-tx]');if(f){const tx=state.transactions.find(t=>t.id===f.dataset.favTx);if(tx)storeFavorite(tx);return;}if(a)editTransaction(a.dataset.edit);if(b&&confirm('Eliminare definitivamente questo movimento?')){const id=b.dataset.delete;mutateTransaction(()=>api('/transactions/'+encodeURIComponent(id),'DELETE'),{previous:state.transactions.find(t=>t.id===id),deletedId:id});}});
 $('recurringRows').addEventListener('click',e=>{const a=e.target.closest('[data-rec-edit]'),b=e.target.closest('[data-rec-delete]');if(a)editRecurring(a.dataset.recEdit);if(b&&confirm('Eliminare la ricorrenza? I movimenti già creati resteranno.')){const id=b.dataset.recDelete;mutateRecurring(()=>api('/recurring/'+encodeURIComponent(id),'DELETE'),{deletedId:id});}});
 $('budgetRows').addEventListener('change',e=>{const el=e.target.closest('[data-budget]');if(!el)return;const amount=Number(el.value);if(!Number.isFinite(amount)||amount<0||amount>1000000){error('Budget non valido');render();return;}mutateBudget(el.dataset.budget,amount);});
 $('spaceCreateForm').onsubmit=e=>{e.preventDefault();mutate(async()=>{await api('/spaces','POST',{name:$('newSpaceName').value.trim()});$('newSpaceName').value='';await refreshMe();});};
 $('spaceInviteForm').onsubmit=e=>{e.preventDefault();mutate(async()=>{await api('/spaces/'+encodeURIComponent(activeSpace)+'/invites','POST',{email:$('inviteEmail').value.trim(),role:$('inviteRole').value});$('inviteEmail').value='';await refreshMe();});};
 $('spaceList').addEventListener('click',e=>{const b=e.target.closest('[data-space]');if(b){selectWorkspace(b.dataset.space);navigate('home');}});
 $('inviteList').addEventListener('click',e=>{const b=e.target.closest('[data-accept],[data-decline]');if(!b)return;const id=b.dataset.accept||b.dataset.decline;mutate(async()=>{await api('/invites/'+encodeURIComponent(id)+'/'+(b.dataset.accept?'accept':'decline'),'POST');await refreshMe();});});
 $('membersList').addEventListener('click',e=>{const b=e.target.closest('[data-remove]');if(!b||!confirm('Rimuovere questo membro dal bilancio?'))return;mutate(async()=>{await api('/spaces/'+encodeURIComponent(activeSpace)+'/members/'+encodeURIComponent(b.dataset.remove),'DELETE');await refreshMe();});});
 $('exportJson').onclick=()=>download('moneta-backup.json',JSON.stringify({...state,exportedAt:new Date().toISOString(),version:3},null,2),'application/json');$('exportCsv').onclick=exportCsv;
}

// Guida introduttiva: preferenza per singolo account e dispositivo, nessun dato finanziario salvato.
const TOUR_STEPS=[
 {icon:'✦',title:'Benvenuto in Moneta',description:'Ti mostriamo le funzioni principali direttamente nell’app. La guida è dimostrativa: non crea movimenti e puoi saltarla.',target:'home',selector:'.hero'},
 {icon:'◫',title:'La tua panoramica',description:'Questo è il saldo calcolato sui movimenti. Per iniziare, puoi registrare anche il tuo saldo iniziale.',target:'home',selector:'.hero'},
 {icon:'↔',title:'Registra ogni movimento',description:'Da questo comando aggiungi entrate e spese. Il tutorial non aprirà il modulo e non salverà dati.',target:'movements',selector:'#addMovementButton'},
 {icon:'▣',title:'I tuoi conti',description:'Tieni separati banca, contanti e carte di credito. Puoi anche registrare un prelievo senza creare una spesa.',target:'accounts',selector:'#accountsSummary'},
 {icon:'▦',title:'Non perdere le scadenze',description:'Nel calendario puoi programmare pagamenti futuri. Il saldo cambia solo quando registri il pagamento.',target:'calendar',selector:'#calendarGrid'},
 {icon:'♧',title:'Condividi un fondo',description:'Qui puoi creare un bilancio condiviso e invitare altri membri. I fondi sono opzionali.',target:'spaces',selector:'#view-spaces .page-title-row'},
 {icon:'◈',title:'Scopri Moneta Insights',description:'Qui trovi analisi delle spese, liquidità e simulazioni basate sui tuoi dati.',target:'insights',selector:'#view-insights .metric-grid'}
];
let tourStep=0,tourFrame=0;
function tourStorageKey(){
 try{const claims=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));return 'moneta-tour-v1:'+String(claims.sub||'anonymous');}catch{return null;}
}
function tourSeen(){try{const k=tourStorageKey();return !k||localStorage.getItem(k)==='done';}catch{return true;}}
function markTourSeen(){try{const k=tourStorageKey();if(k)localStorage.setItem(k,'done');}catch{}}
function layoutTourSpotlight(){
 const spot=$('tourSpotlight'),dialog=$('tutorialDialog');
 if(!dialog.open)return;
 const item=TOUR_STEPS[tourStep];
 let el=document.querySelector(item.selector);
 if(!el||el.closest('.hidden'))el=document.querySelector('[data-view="'+item.target+'"]');
 if(!el){spot.classList.add('hidden');return;}
 const r=el.getBoundingClientRect();
 if(r.width<1||r.height<1){spot.classList.add('hidden');return;}
 const pad=8,left=Math.max(6,r.left-pad),top=Math.max(6,r.top-pad);
 spot.style.left=left+'px';spot.style.top=top+'px';
 spot.style.width=Math.min(innerWidth-left-6,r.width+pad*2)+'px';
 spot.style.height=Math.min(innerHeight-top-6,r.height+pad*2)+'px';
 spot.classList.remove('hidden');
 const mobile=innerWidth<700;
 // Su smartphone la scheda resta lontana dal punto illuminato quando possibile.
 dialog.classList.toggle('tour-at-top',mobile&&r.top>innerHeight*.52);
}
function scheduleTourLayout(){cancelAnimationFrame(tourFrame);tourFrame=requestAnimationFrame(layoutTourSpotlight);}
function showTourStep(){
 const item=TOUR_STEPS[tourStep];
 navigate(item.target);
 $('tutorialVisual').textContent=item.icon;
 $('tutorialCounter').textContent='PASSAGGIO '+(tourStep+1)+' DI '+TOUR_STEPS.length;
 $('tutorialTitle').textContent=item.title;$('tutorialDescription').textContent=item.description;
 $('tutorialBack').disabled=tourStep===0;
 $('tutorialNext').textContent=tourStep===TOUR_STEPS.length-1?'Inizia a usare Moneta ✓':'Continua →';
 $('tutorialProgress').innerHTML=TOUR_STEPS.map((_,i)=>'<span class="'+(i<=tourStep?'current':'')+'"></span>').join('');
 scheduleTourLayout();
}
function startTour(){
 if($('tutorialDialog').open)return;
 tourStep=0;
 $('tourShield').classList.remove('hidden');
 $('tutorialDialog').show();
 document.body.classList.add('tour-running');
 showTourStep();
 $('tutorialNext').focus();
}
function finishTour(){
 markTourSeen();
 $('tutorialDialog').close();
 $('tourShield').classList.add('hidden');$('tourSpotlight').classList.add('hidden');
 document.body.classList.remove('tour-running');
 cancelAnimationFrame(tourFrame);
 navigate('home');
}
function bindTour(){
 $('tutorialSkip').onclick=finishTour;
 $('tutorialBack').onclick=()=>{tourStep=Math.max(0,tourStep-1);showTourStep();};
 $('tutorialNext').onclick=()=>{if(tourStep===TOUR_STEPS.length-1)finishTour();else{tourStep++;showTourStep();}};
 $('replayTutorial').onclick=startTour;
 $('tutorialDialog').addEventListener('cancel',e=>{e.preventDefault();finishTour();});
 document.addEventListener('keydown',e=>{if(!$('tutorialDialog').open)return;if(e.key==='Escape'){e.preventDefault();finishTour();}else if(e.key==='ArrowRight'){e.preventDefault();$('tutorialNext').click();}else if(e.key==='ArrowLeft'){e.preventDefault();$('tutorialBack').click();}});
 window.addEventListener('resize',scheduleTourLayout);
 window.addEventListener('scroll',scheduleTourLayout,{passive:true});
}

async function start(){bind();bindAccounts();bindBalancePrivacy();bindTour();initPwa();try{const r=await fetch('/config.json',{cache:'no-store'});if(!r.ok)throw Error('config.json mancante: esegui deploy.sh.');config=await r.json();if(!config.apiUrl||!config.clientId||!config.cognitoUrl)throw Error('Configurazione AWS incompleta.');await handleCallback();token=token||sessionStorage.getItem('moneta-token');if(!token||jwtExpired(token)){sessionStorage.removeItem('moneta-token');return;}$('authView').classList.add('hidden');$('appView').classList.remove('hidden');await refreshMe();await reload();if(!tourSeen())startTour();}catch(e){$('loginMessage').textContent=e.message;}}
start();
})();
