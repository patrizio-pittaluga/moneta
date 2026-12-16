#!/usr/bin/env python3
"""Moneta 2.3.9 - test browser, dati sintetici, nessuna chiamata API AWS."""
from pathlib import Path
import re
from shutil import which
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]/'frontend'
markup=(root/'index.html').read_text()
markup=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]+>\s*','',markup)
markup=markup.replace('<link rel="stylesheet" href="styles.css">','<style>'+(root/'styles.css').read_text()+'</style>')
markup=markup.replace('<script src="reporting.js" defer></script>','').replace('<script src="app.js" defer></script>','')
js=(root/'app.js').read_text()
assert 'start();\n})();' in js
js=js.replace('start();\n})();', '''window.__r239={
 init(){
  me={spaces:[],isAdmin:false,userId:'fake-user'};
  activeSpace='';
  state={transactions:[],budgets:{},recurring:[],planned:[],transferRules:[],categoryRules:[{id:'p1',type:'expense',keyword:'pizza da mario',category:'Ristoranti'}]};
  accountsData={accounts:[{id:'bank',name:'Conto corrente',kind:'bank',openingBalance:500,balance:500},
   {id:'cash',name:'Contanti',kind:'cash',openingBalance:0,balance:60},
   {id:'deposit',name:'Conto deposito',kind:'deposit',openingBalance:0,balance:0}],
   transfers:[],loans:[],sharedExpenses:[],cycles:[],
   advances:[{id:'a1',person:'Zia',purpose:'Luce dicembre',amount:60,remaining:60,accountId:'cash',date:'2026-12-01'}],
   openAdvances:60,outstandingLoans:0,outstandingShares:0,
   bankBalance:500,cashBalance:60,depositBalance:0,spendable:560,uncommittedLiquidity:500,creditDebt:0,netLiquidity:560};
  document.querySelector('#authView').classList.add('hidden');document.querySelector('#appView').classList.remove('hidden');
  bind();bindAccounts();render();
 },
 open(){openQuick();},
 kind(t){document.querySelector('input[name="quickType"][value="'+t+'"]').checked=true;quickManualCategory=false;updateQuickCategories();},
 preview(){return document.querySelector('#quickPersonalPreview').textContent;},
 setRules(rules){state.categoryRules=rules;},
 consume(){return sum([{type:'expense',category:'Bollette',amount:180,personalAmount:60,isSharedExpense:true,accountId:'bank',date:'2026-12-10'}],'expense')},
 report(){return MonetaReports.build([{id:'b',date:'2026-12-10',type:'expense',category:'Bollette',amount:180,personalAmount:60,isSharedExpense:true,accountId:'bank',description:'Luce'}],
  {period:'custom',from:'2026-12-01',to:'2026-12-15'},
  {today:'2026-12-16',isConsumption:t=>isConsumption(t),accountLabel:paymentAccountLabel}).total;}
};
})();''')
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,executable_path=which('chromium'))
    for width in (320,360,390,430,768,1024):
        page=browser.new_page(viewport={'width':width,'height':850},is_mobile=width<701,has_touch=width<701)
        page.set_default_timeout(4000)
        print('Checking',width,flush=True)
        errors=[]
        page.on('pageerror',lambda exc:errors.append(str(exc)))
        page.set_content(markup)
        page.add_script_tag(content=(root/'reporting.js').read_text())
        page.add_script_tag(content=js)
        page.evaluate('window.__r239.init()')
        assert page.evaluate('window.__r239.consume()')==60,(width,'net expense')
        assert page.evaluate('window.__r239.report()')==6000,(width,'report expense')
        assert page.locator('#homeAdvances').is_visible(),(width,'advance card')
        page.evaluate('window.__r239.open()')
        assert page.locator('#quickDialog').is_visible(),(width,'unified form home')
        page.locator('#quickDescription').fill('regalo natale mamma')
        assert page.locator('#quickCategory').input_value()=='Regali',(width,'autocategory')
        page.locator('#quickCategory').select_option('Shopping')
        page.locator('#quickDescription').fill('regalo natale mamma per casa')
        assert page.locator('#quickCategory').input_value()=='Shopping',(width,'manual override')
        page.locator('#quickDescription').fill('Bolletta luce dicembre')
        page.locator('#quickAmount').fill('180')
        page.locator('#quickCategory').select_option('Bollette')
        page.locator('#quickSharedCheck').check()
        assert page.locator('#quickShareDetails').is_visible(),(width,'shared fields')
        page.locator('[data-advance-amount="a1"]').fill('60')
        page.locator('#quickAddShare').click()
        page.locator('[data-share-person]').fill('Altro familiare')
        page.locator('[data-share-amount]').fill('60')
        assert '60,00' in page.evaluate('window.__r239.preview()'),(width,'personal share')
        page.locator('#closeQuick').click()
        page.evaluate("window.__r239.kind('loan');window.__r239.open();window.__r239.kind('loan')")
        assert page.locator('#quickPerson').is_visible(),(width,'loan person')
        assert not page.locator('#quickDescription').is_visible(),(width,'loan description should be hidden')
        page.locator('#closeQuick').click()
        page.evaluate("window.__r239.open();window.__r239.kind('advance')")
        assert page.locator('#quickPerson').is_visible(),(width,'advance person')
        assert not page.locator('#quickCategory').is_visible(),(width,'advance category hidden')
        page.locator('#closeQuick').click()
        page.evaluate("window.__r239.open()")
        assert page.locator('#quickDialog').is_visible(),(width,'unified form movements')
        page.locator('#closeQuick').click()
        assert not errors,(width,errors)
        assert page.evaluate('document.documentElement.scrollWidth')<=width+1,(width,'horizontal overflow',page.evaluate('document.documentElement.scrollWidth'))
        if width==390:
            page.evaluate('window.__r239.open()')
            page.screenshot(path='/mnt/data/moneta-239-mobile-preview.png')
        print(f'{width}px: form, categorie, anticipi, quote e report OK')
        page.close()
    browser.close()
