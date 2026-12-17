#!/usr/bin/env python3
"""Browser test: editing advances through accounts and movements, 320-1024px."""
from pathlib import Path
from shutil import which
import re
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]/'frontend'
markup=(root/'index.html').read_text()
markup=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]+>\s*','',markup)
markup=markup.replace('<link rel="stylesheet" href="styles.css">','<style>'+(root/'styles.css').read_text()+'</style>')
markup=markup.replace('<script src="reporting.js" defer></script>','').replace('<script src="app.js" defer></script>','')
js=(root/'app.js').read_text()
assert 'start();\n})();' in js
js=js.replace('start();\n})();', '''window.__r240={
 init(){
  me={spaces:[],isAdmin:false,userId:'fake-user'};activeSpace='';
  state={transactions:[{id:'advance-a1',advanceId:'a1',type:'income',category:'Rimborsi',
   description:'Anticipo da Zia · Luce dicembre',amount:60,accountId:'cash',date:'2026-12-01',
   isAdvance:true,isTransfer:true}],budgets:{},recurring:[],planned:[],transferRules:[],categoryRules:[]};
  accountsData={accounts:[{id:'bank',name:'Conto corrente',kind:'bank',openingBalance:500,balance:500},
   {id:'cash',name:'Contanti',kind:'cash',openingBalance:0,balance:60},
   {id:'deposit',name:'Conto deposito',kind:'deposit',openingBalance:0,balance:0}],
   transfers:[],loans:[],sharedExpenses:[],cycles:[],
   advances:[{id:'a1',person:'Zia',purpose:'Luce dicembre',amount:60,allocated:20,remaining:40,
    revision:2,accountId:'cash',date:'2026-12-01'}],openAdvances:40,outstandingLoans:0,
   outstandingShares:0,bankBalance:500,cashBalance:60,depositBalance:0,
   spendable:560,uncommittedLiquidity:520,creditDebt:0,netLiquidity:560};
  document.querySelector('#authView').classList.add('hidden');
  document.querySelector('#appView').classList.remove('hidden');
  bind();bindAccounts();render();navigate('accounts');
 },
 payload(){return quickPayload()},
 editFromMovements(){editTransaction('advance-a1')},
 editFromAccounts(){editAdvance('a1')}
};
})();''')
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,executable_path=which('chromium'))
    for width in (320,360,390,430,768,1024):
        page=browser.new_page(viewport={'width':width,'height':860},is_mobile=width<701,has_touch=width<701)
        page.set_default_timeout(4000)
        errors=[]
        page.on('pageerror',lambda exc:errors.append(str(exc)))
        page.set_content(markup)
        page.add_script_tag(content=(root/'reporting.js').read_text())
        page.add_script_tag(content=js)
        page.evaluate('window.__r240.init()')
        assert page.locator('[data-edit-advance="a1"]').count()==1,(width,'advance button')
        page.evaluate('window.__r240.editFromAccounts()')
        assert page.locator('#quickDialog').is_visible(),(width,'dialog')
        assert page.locator('input[name="quickType"][value="advance"]').is_checked(),(width,'type')
        assert page.locator('input[name="quickType"][value="advance"]').is_visible(),(width,'type shown')
        assert not page.locator('input[name="quickType"][value="expense"]').is_visible(),(width,'other types hidden')
        assert page.locator('#quickPerson').input_value()=='Zia'
        assert page.locator('#quickAmount').input_value()=='60'
        assert page.locator('#quickDescription').input_value()=='Luce dicembre'
        assert page.locator('#quickAccount').input_value()=='cash'
        page.locator('#quickPerson').fill('Mamma')
        page.locator('#quickAmount').fill('70')
        page.locator('#quickAccount').select_option('bank')
        p=page.evaluate('window.__r240.payload()')
        assert p['id']=='a1' and p['revision']==2 and p['person']=='Mamma' and p['amount']==70 and p['accountId']=='bank',(width,p)
        assert 'Già utilizzati' in page.locator('#quickStatus').inner_text()
        page.locator('#closeQuick').click()
        page.evaluate('window.__r240.editFromMovements()')
        assert page.locator('#quickPerson').input_value()=='Zia'
        page.locator('#closeQuick').click()
        assert not errors,(width,errors)
        assert page.evaluate('document.documentElement.scrollWidth')<=width+1,(width,'horizontal overflow')
        print(f'{width}px: modifica anticipo, precompilazione, selezione conto e layout OK',flush=True)
        page.close()
    browser.close()
