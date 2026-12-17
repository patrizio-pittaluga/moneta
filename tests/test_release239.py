"""Moneta 2.3.9: personal split, advance liabilities, filtered insights and cross-account loans."""
from pathlib import Path
import unittest
from test_accounts23 import Accounts23Base
from test_multiuser import mod, body, ALICE, MARIO

ROOT=Path(__file__).resolve().parents[1]
# Use the actual local day: test data must never predate current-month Insights.
DATE=mod.today_rome().isoformat()

class Shared239Tests(Accounts23Base,unittest.TestCase):
    def setUp(self):
        super().setUp()
        self.assertEqual(self.req('PUT /accounts/{id}',params={'id':'bank'},data={'name':'Conto corrente','openingBalance':500})['statusCode'],200)

    def advance(self,ident='a1',person='Zia',amount=60):
        return {'id':ident,'person':person,'purpose':'Bolletta luce','accountId':'cash','date':DATE,'amount':amount}

    def split(self,ident='bill',advances=None,receivables=None,amount=180):
        return {'id':ident,'description':'Bolletta luce dicembre','category':'Bollette',
                'amount':amount,'accountId':'bank','date':DATE,
                'note':'', 'advances':advances or [],'receivables':receivables or []}

    def test_advance_is_liquidity_not_income_or_net_worth(self):
        self.assertEqual(self.req('POST /advances',data=self.advance())['statusCode'],201)
        state=body(self.req('GET /state'))['transactions'];self.assertEqual(len(state),1)
        self.assertTrue(state[0]['isTransfer']);self.assertTrue(state[0]['isAdvance'])
        self.assertEqual(self.summary()['cashBalance'],60)
        self.assertEqual(self.summary()['openAdvances'],60)
        self.assertEqual(self.summary()['uncommittedLiquidity'],500)
        ins=body(self.req('GET /insights'))
        self.assertEqual(ins['netWorth'],500)
        self.assertEqual(ins['spending']['currentMonthExpenses'],0)
        self.assertEqual(self.req('DELETE /transactions/{id}',params={'id':'advance-a1'})['statusCode'],403)

    def test_shared_payment_only_own_share_counts_and_advance_consumed_once(self):
        self.req('POST /advances',data=self.advance())
        receipt={'id':'part1','person':'Altro familiare','amount':60}
        p=self.split(advances=[{'id':'a1','amount':60}],receivables=[receipt])
        res=self.req('POST /shared-expenses',data=p)
        self.assertEqual(res['statusCode'],201,res)
        self.assertEqual(body(res)['personalAmount'],60)
        summary=self.summary()
        self.assertEqual((summary['bankBalance'],summary['cashBalance']),(320,60))
        self.assertEqual((summary['openAdvances'],summary['outstandingShares']),(0,60))
        self.assertEqual(summary['sharedExpenses'][0]['receivables'][0]['remaining'],60)
        self.assertEqual(body(self.req('GET /insights'))['spending']['currentMonthExpenses'],60)
        self.assertEqual(body(self.req('GET /insights'))['netWorth'],440)
        # A previous advance is now exhausted, no second allocation may be made.
        duplicate=self.req('POST /shared-expenses',data=self.split('bill2',[{'id':'a1','amount':10}],[],10))
        self.assertEqual(duplicate['statusCode'],400,duplicate)
        self.assertEqual(self.req('PUT /transactions/{id}',params={'id':'bill'},data=self.expense('bill'))['statusCode'],403)
        self.assertEqual(self.req('DELETE /transactions/{id}',params={'id':'bill'})['statusCode'],403)

    def test_receipt_not_income_and_can_arrive_in_cash_or_bank(self):
        self.req('POST /advances',data=self.advance())
        self.req('POST /shared-expenses',data=self.split(advances=[{'id':'a1','amount':60}],receivables=[{'id':'part1','person':'Amico','amount':60}]))
        p={'id':'recv1','shareId':'part1','amount':25,'accountId':'cash','date':DATE}
        r=self.req('POST /shared-expenses/{id}/collect',params={'id':'bill'},data=p)
        self.assertEqual(r['statusCode'],201,r)
        self.assertEqual(self.summary()['cashBalance'],85)
        self.assertEqual(self.summary()['outstandingShares'],35)
        self.assertEqual(body(self.req('GET /insights'))['netWorth'],440)
        self.assertEqual(self.req('POST /shared-expenses/{id}/collect',params={'id':'bill'},data=p)['statusCode'],409)
        self.assertEqual(self.req('POST /shared-expenses/{id}/collect',params={'id':'bill'},data=p|{'id':'recv2','amount':36})['statusCode'],400)
        result=self.req('POST /shared-expenses/{id}/collect',params={'id':'bill'},data=p|{'id':'recv3','amount':35,'accountId':'bank'})
        self.assertEqual(result['statusCode'],201,result)
        self.assertEqual((self.summary()['outstandingShares'],self.summary()['bankBalance']),(0,355))
        self.assertEqual(body(self.req('GET /insights'))['spending']['currentMonthExpenses'],60)
        self.assertEqual(body(self.req('GET /insights'))['netWorth'],440)

    def test_share_validation_and_isolation(self):
        self.req('POST /advances',data=self.advance())
        self.assertEqual(self.req('POST /shared-expenses',data=self.split(advances=[{'id':'a1','amount':100}]))['statusCode'],400)
        self.assertEqual(self.req('POST /shared-expenses',data=self.split(advances=[{'id':'a1','amount':60},{'id':'a1','amount':5}]))['statusCode'],400)
        self.assertEqual(self.req('POST /shared-expenses',data=self.split(receivables=[{'id':'p','person':'Zia','amount':190}]))['statusCode'],400)
        self.assertEqual(self.req('POST /shared-expenses',sub=MARIO,data=self.split(advances=[{'id':'a1','amount':10}]))['statusCode'],400)
        self.assertEqual(self.summary()['bankBalance'],500)
        self.assertEqual(self.summary()['openAdvances'],60)
        self.assertEqual(self.req('POST /category-rules',data={'id':'c1','keyword':'REGALO','type':'expense','category':'Regali'})['statusCode'],201)
        self.assertEqual(len(body(self.req('GET /state'))['categoryRules']),1)
        self.assertEqual(body(self.req('GET /state',sub=MARIO))['categoryRules'],[])
        self.assertEqual(self.req('DELETE /category-rules/{id}',params={'id':'c1'})['statusCode'],204)

    def test_loan_return_account_is_independent(self):
        loan={'id':'l239','person':'Mamma','amount':50,'accountId':'bank','date':DATE}
        self.assertEqual(self.req('POST /loans',data=loan)['statusCode'],201)
        self.assertEqual(self.req('POST /loans/{id}/repay',params={'id':'l239'},
            data={'id':'pay239','amount':50,'accountId':'cash','date':DATE})['statusCode'],201)
        self.assertEqual((self.summary()['bankBalance'],self.summary()['cashBalance']),(450,50))
        self.assertEqual(self.summary()['outstandingLoans'],0)

    def test_route_security_and_ui(self):
        back=(ROOT/'cloudformation/backend.yml').read_text()
        for path in ('POST /advances','POST /shared-expenses','POST /shared-expenses/{id}/collect',
                     'POST /category-rules','DELETE /category-rules/{id}'):
            self.assertIn("RouteKey: '"+path+"'",back)
        front=(ROOT/'frontend/index.html').read_text()
        for ident in ('quickSharedBox','quickAdvanceList','quickShareRows','quickRuleKeyword','homeAdvances','shareCollectDialog'):
            self.assertIn('id="'+ident+'"',front)
        self.assertIn('moneta-static-v2.3.10',(ROOT/'frontend/sw.js').read_text())
