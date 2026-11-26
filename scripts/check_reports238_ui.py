#!/usr/bin/env python3
"""Verifica UI reale dei report 2.3.8 in Chromium, dati esclusivamente sintetici."""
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
js=js.replace('start();\n})();', '''window.__reportTest={
 init(){
  me={spaces:[],isAdmin:false};
  state.transactions=[
   {id:'a',date:'2026-11-03',description:'Spesa Alimentari',category:'Alimentari',type:'expense',amount:60,accountId:'bank'},
   {id:'b',date:'2026-11-04',description:'Campo',category:'Calcetto',type:'expense',amount:25,accountId:'cash',recurringId:'r1'},
   {id:'c',date:'2026-11-05',description:'Accantonamento',category:'Risparmio',type:'expense',amount:180,accountId:'bank'},
   {id:'d',date:'2026-11-06',description:'Prestito a Marco',category:'Prestiti',type:'expense',amount:200,accountId:'bank',isLoan:true,isTransfer:true},
   {id:'e',date:'2026-11-08',description:'Perdita del prestito',category:'Prestiti',type:'expense',amount:15,accountId:'bank',isLoanLoss:true,affectsBalance:false},
   {id:'f',date:'2026-10-05',description:'Vecchia spesa',category:'Alimentari',type:'expense',amount:40,accountId:'bank'},
  ];
  accountsData={accounts:[{id:'bank',name:'Conto corrente',kind:'bank'},{id:'cash',name:'Contanti',kind:'cash'},{id:'deposit',name:'Conto deposito',kind:'deposit'}],
    transfers:[{id:'t1',date:'2026-11-05',amount:250,fromAccountId:'bank',toAccountId:'deposit',category:'Risparmio',note:'Accantonamento giroconto'}]};
  bindMovementFilters();bindExpenseReports();renderMovements();
  navigate('reports');
 },
 nav(target){navigate(target);},
 changeReport(){return reportSnapshot?.result?.total||0;}
};
})();''')
if not which('chromium'):raise SystemExit('Chromium non installato')
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,executable_path=which('chromium'))
    for width in (320,360,390,430,768,1024):
        page=browser.new_page(viewport={'width':width,'height':840},is_mobile=width<701,has_touch=width<701,accept_downloads=True)
        errors=[]
        page.on('pageerror',lambda exc:errors.append(str(exc)))
        page.set_content(markup)
        page.add_script_tag(content=(root/'reporting.js').read_text())
        page.add_script_tag(content=js)
        page.evaluate('''()=>{document.querySelector('#authView').classList.add('hidden');document.querySelector('#appView').classList.remove('hidden');window.__reportTest.init();}''')
        assert page.locator('#view-reports').is_visible(),(width,'Reports not visible')
        assert '140' in page.locator('#reportMetrics').inner_text(),(width,'90 days include 40 EUR from October')
        page.locator('#reportPeriod').select_option('custom')
        page.locator('#reportFrom').fill('2026-11-01')
        page.locator('#reportTo').fill('2026-11-30')
        page.locator('#reportGenerate').click()
        assert page.evaluate('window.__reportTest.changeReport()')==10000,(width,'total expenses')
        page.locator('#reportCategory').select_option('Calcetto')
        page.locator('#reportGenerate').click()
        assert page.evaluate('window.__reportTest.changeReport()')==2500,(width,'category filter')
        page.locator('#reportAccount').select_option('bank')
        page.locator('#reportGenerate').click()
        assert page.evaluate('window.__reportTest.changeReport()')==0,(width,'combined filters')
        page.locator('#reportReset').click()
        page.locator('#reportPeriod').select_option('custom')
        page.locator('#reportFrom').fill('2026-11-04')
        page.locator('#reportTo').fill('2026-11-01')
        page.locator('#reportGenerate').click()
        assert 'data iniziale' in page.locator('#reportStatus').inner_text()
        assert not page.locator('#reportResults').is_visible(),(width,'results on invalid dates')
        page.locator('#reportFrom').fill('2026-11-01')
        page.locator('#reportTo').fill('2026-11-30')
        page.locator('#reportGenerate').click()
        with page.expect_download() as dl:
            page.locator('#reportCsv').click()
        download=dl.value
        assert download.suggested_filename.startswith('moneta-report-') and download.suggested_filename.endswith('.csv')
        with page.expect_download() as dl:
            page.locator('#reportHtml').click()
        assert dl.value.suggested_filename.endswith('.html')
        # Pulsante nella lista Movimenti: conserva le date e la categoria selezionate.
        page.evaluate("window.__reportTest.nav('movements')")
        page.locator('#txFilterPeriod').select_option('custom')
        page.locator('#txFilterFrom').fill('2026-11-03')
        page.locator('#txFilterTo').fill('2026-11-04')
        page.locator('#txFilterCategory').select_option('Calcetto')
        page.locator('#reportFromMovements').click()
        assert page.locator('#view-reports').is_visible(),(width,'navigation from Movimenti')
        assert page.locator('#reportPeriod').input_value()=='custom'
        assert page.locator('#reportFrom').input_value()=='2026-11-03'
        assert page.locator('#reportTo').input_value()=='2026-11-04'
        assert page.locator('#reportCategory').input_value()=='Calcetto'
        assert page.evaluate('window.__reportTest.changeReport()')==2500,(width,'report from movements filter')
        assert page.evaluate('document.documentElement.scrollWidth')<=width+1,(width,'overflow',page.evaluate('document.documentElement.scrollWidth'))
        assert not errors,(width,errors)
        if width==390:page.screenshot(path='/mnt/data/moneta-238-report-mobile.png',full_page=True)
        if width==1024:page.screenshot(path='/mnt/data/moneta-238-report-desktop.png',full_page=True)
        print(f'{width}px: filtri, calcolo contabile, CSV, HTML e layout OK')
        page.close()
    browser.close()
