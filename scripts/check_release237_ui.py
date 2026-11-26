#!/usr/bin/env python3
"""Moneta 2.3.7: controllo browser dei prestiti, giroconti e schede mobile.

Usa dati sintetici in una pagina isolata; non contatta AWS né usa dati personali.
"""
from pathlib import Path
import re
from shutil import which
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]/'frontend'
markup=(root/'index.html').read_text()
markup=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]+>\s*','',markup)
markup=markup.replace('<link rel="stylesheet" href="styles.css">','<style>'+(root/'styles.css').read_text()+'</style>')
markup=markup.replace('<script src="app.js" defer></script>','')
js=(root/'app.js').read_text()
assert 'start();\n})();' in js
js=js.replace('start();\n})();', '''window.__release237={
 init(){
  state.transactions=[
   {id:'expense-test',date:'2026-11-03',description:'Spesa alimentare',category:'Alimentari',type:'expense',amount:37,accountId:'bank'},
   {id:'loan-loan-test',date:'2026-11-12',description:'Prestito a Marco',category:'Prestiti',type:'expense',amount:200,accountId:'bank',loanId:'loan-test',isLoan:true,isTransfer:true},
   {id:'repay-repay-test',date:'2026-11-13',description:'Restituzione da Marco',category:'Prestiti',type:'income',amount:50,accountId:'cash',isLoan:true,isTransfer:true}
  ];
  state.transferRules=[{id:'rule-test',fromAccountId:'bank',toAccountId:'deposit',amount:75,startDate:'2026-11-10',frequency:'monthly',mode:'confirm',active:true,category:'Risparmio'}];
  accountsData={accounts:[{id:'bank',name:'Conto corrente',kind:'bank',openingBalance:500,balance:263},
  {id:'cash',name:'Contanti',kind:'cash',balance:50},{id:'deposit',name:'Conto deposito',kind:'deposit',balance:200}],
  cycles:[],transfers:[{id:'tr1',date:'2026-11-14',amount:200,amountCents:20000,fromAccountId:'bank',toAccountId:'deposit',category:'Risparmio',note:'Accantonamento'}],
  loans:[{id:'loan-test',date:'2026-11-12',amount:200,repaid:50,writtenOff:0,outstanding:150,person:'Marco',note:'Test',accountId:'bank'}],
  bankBalance:263,cashBalance:50,depositBalance:200,spendable:313,creditDebt:0,netLiquidity:513,outstandingLoans:150};
  bindMovementFilters();renderMovements();renderAccounts();bindAccounts();
 },
 openLoan(){editTransaction();$('txType').value='loan';updateTxKind();},
 catOptions(){return [...$('txFilterCategory').options].slice(1).map(x=>x.value)}
};
})();''')
chromium=which('chromium')
if not chromium:
    raise SystemExit('Chromium non installato')
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,executable_path=chromium)
    for width in (320,360,390,430,768,1024):
        page=browser.new_page(viewport={'width':width,'height':860},is_mobile=width<701,has_touch=width<701)
        errors=[]
        page.on('pageerror',lambda err:errors.append(str(err)))
        page.set_content(markup)
        page.add_script_tag(content=js)
        page.evaluate('''()=>{
           document.getElementById('authView').classList.add('hidden');
           document.getElementById('appView').classList.remove('hidden');
           document.querySelectorAll('.view').forEach(x=>x.classList.toggle('hidden',x.id!=='view-movements'));
           window.__release237.init();
        }''')
        page.locator('#txFilterPeriod').select_option('all')
        assert page.locator('#transactionRows tbody tr').count()==4,(width,'all movements')
        page.locator('#txFilterType').select_option('transfer')
        assert page.locator('#transactionRows tbody tr').count()==1,(width,'transfer type')
        page.locator('#txFilterCategory').select_option('Risparmio')
        assert page.locator('#transactionRows tbody tr').count()==1,(width,'savings category')
        page.locator('#txFilterAdvanced summary').click()
        page.locator('#txFilterAccount').select_option('deposit')
        assert page.locator('#transactionRows tbody tr').count()==1,(width,'deposit')
        page.locator('#txFilterAccount').select_option('cash')
        assert page.locator('#transactionRows tbody tr').count()==0,(width,'cash excludes transfer')
        page.locator('#txFilterReset').click()
        page.locator('#txFilterPeriod').select_option('custom')
        page.locator('#txFilterFrom').fill('2026-11-14')
        page.locator('#txFilterTo').fill('2026-11-14')
        assert page.locator('#transactionRows tbody tr').count()==1,(width,'date')
        page.locator('#txFilterReset').click()
        page.locator('#txFilterPeriod').select_option('all')
        assert page.locator('#txFilterCategory').evaluate("el=>[...el.options].slice(1).map(x=>x.value).every((x,i,a)=>i===0||x.localeCompare(a[i-1],'it')>=0)"),(width,'categories sorted')
        if width<=700:
            assert page.locator('.movement-mobile').is_visible(),(width,'mobile cards visible')
            assert not page.locator('.movement-desktop').is_visible(),(width,'desktop table hidden')
        else:
            assert page.locator('.movement-desktop').is_visible(),(width,'desktop table visible')
        assert 'Marco' in page.locator('#loanRows').inner_text()
        assert '75' in page.locator('#transferRuleRows').inner_text()
        assert page.evaluate('document.documentElement.scrollWidth')<=width+1,(width,'overflow',page.evaluate('document.documentElement.scrollWidth'))
        page.evaluate('window.__release237.openLoan()')
        assert page.locator('#txLoanPersonWrap').is_visible(),(width,'loan name visible',page.evaluate("()=>({type:document.getElementById('txType').value,cls:document.getElementById('txLoanPersonWrap').className,dialog:document.getElementById('txDialog').open})"))
        assert not page.locator('#txDescriptionWrap').is_visible(),(width,'description hidden')
        assert not page.locator('#txDescription').evaluate('(el)=>el.required'),(width,'description is not required')
        assert page.locator('#txPerson').evaluate('(el)=>el.required'),(width,'person required')
        assert page.locator('#txType option[value="loan"]').count()==1
        assert page.locator('#planType option[value="loan"]').count()==0
        assert not errors,(width,errors)
        print(f'{width}px: prestiti, giroconti, filtri, categorie A–Z, schede e form OK')
        page.close()
    browser.close()
