"""Moneta 2.3.7: prestiti atomici, giroconti pianificati e Insights senza falsi consumi."""
import datetime as dt
from pathlib import Path
import unittest

from test_accounts23 import Accounts23Base
from test_multiuser import mod, body, MARIO

ROOT = Path(__file__).resolve().parents[1]

class Release237Tests(Accounts23Base, unittest.TestCase):
    def setUp(self):
        super().setUp()
        r=self.req('PUT /accounts/{id}',params={'id':'bank'},data={
            'name':'Conto corrente','openingBalance':500})
        self.assertEqual(r['statusCode'],200,r)

    def loan(self,**updates):
        return {'id':'loan-237','person':'Marco','accountId':'bank',
                'amount':200,'date':'2026-11-17','note':'Prestito senza interessi'}|updates

    def test_loan_is_receivable_not_expense_or_income(self):
        r=self.req('POST /loans',data=self.loan())
        self.assertEqual(r['statusCode'],201,r)
        state=body(self.req('GET /state'))['transactions']
        self.assertEqual(len(state),1)
        self.assertEqual((state[0]['amount'],state[0]['category']),(200,'Prestiti'))
        self.assertTrue(state[0]['isTransfer'])
        self.assertEqual(self.summary()['bankBalance'],300)
        self.assertEqual(self.summary()['outstandingLoans'],200)
        insight=body(self.req('GET /insights'))
        self.assertEqual(insight['spending']['currentMonthExpenses'],0)
        self.assertEqual(insight['netWorth'],500)
        self.assertEqual(insight['loanReceivables'],200)
        self.assertEqual(self.req('PUT /transactions/{id}',params={'id':'loan-loan-237'},data=self.expense('loan-loan-237'))['statusCode'],403)
        self.assertEqual(self.req('DELETE /transactions/{id}',params={'id':'loan-loan-237'})['statusCode'],403)

    def test_partial_repayments_are_neither_new_income_nor_duplicated(self):
        self.req('POST /loans',data=self.loan())
        payload={'id':'p1','amount':50,'date':'2026-11-18','accountId':'cash'}
        result=self.req('POST /loans/{id}/repay',params={'id':'loan-237'},data=payload)
        self.assertEqual(result['statusCode'],201,result)
        summary=self.summary()
        self.assertEqual((summary['bankBalance'],summary['cashBalance'],summary['outstandingLoans']),(300,50,150))
        self.assertEqual(body(self.req('GET /insights'))['netWorth'],500)
        r=self.req('POST /loans/{id}/repay',params={'id':'loan-237'},data=payload)
        self.assertEqual(r['statusCode'],409,r)
        r=self.req('POST /loans/{id}/repay',params={'id':'loan-237'},data=payload|{'id':'p2','amount':151})
        self.assertEqual(r['statusCode'],400,r)
        self.assertEqual(self.summary()['outstandingLoans'],150)
        self.assertEqual(body(self.req('GET /insights'))['spending']['currentMonthExpenses'],0)

    def test_writeoff_counts_as_loss_without_second_cash_debit(self):
        self.req('POST /loans',data=self.loan())
        r=self.req('POST /loans/{id}/writeoff',params={'id':'loan-237'},
                   data={'id':'loss1','amount':200,'date':mod.today_rome().isoformat()})
        self.assertEqual(r['statusCode'],201,r)
        self.assertEqual(self.summary()['bankBalance'],300)
        self.assertEqual(self.summary()['outstandingLoans'],0)
        self.assertEqual(body(self.req('GET /insights'))['spending']['currentMonthExpenses'],200)
        self.assertEqual(body(self.req('GET /insights'))['netWorth'],300)
        self.assertEqual(self.req('DELETE /transactions/{id}',params={'id':'loss-loss1'})['statusCode'],403)

    def test_loan_no_future_date_deposit_or_shared_fund(self):
        self.assertEqual(self.req('POST /loans',data=self.loan(date='2099-01-01'))['statusCode'],400)
        self.assertEqual(self.req('POST /loans',data=self.loan(accountId='deposit'))['statusCode'],400)
        self.assertEqual(self.req('POST /loans',sub=MARIO,data=self.loan())['statusCode'],201)
        self.assertEqual(self.summary()['outstandingLoans'],0)
        self.assertEqual(self.req('POST /loans',space='invalid',data=self.loan(id='abc'))['statusCode'],400)

    def test_category_savings_and_investments_excluded_only_from_consumer_spending(self):
        for i,category in enumerate(('Risparmio','Investimenti','Alimentari')):
            payload=self.expense('cat-'+str(i),20,date=mod.today_rome().isoformat())|{'category':category}
            self.assertEqual(self.req('POST /transactions',data=payload)['statusCode'],201)
        report=body(self.req('GET /insights'))['spending']
        self.assertEqual(report['currentMonthExpenses'],20)
        self.assertEqual(self.summary()['bankBalance'],440)

    def test_transfers_tagged_savings_net_across_deposit_in_out(self):
        payload={'id':'save1','fromAccountId':'bank','toAccountId':'deposit','amount':200,
                 'date':mod.today_rome().isoformat(),'note':'Risparmio mensile'}
        self.assertEqual(self.req('POST /transfers',data=payload)['statusCode'],201)
        self.assertEqual(self.summary()['transfers'][0]['category'],'Risparmio')
        self.assertEqual(self.summary()['depositBalance'],200)
        self.assertEqual(body(self.req('GET /insights'))['monthlyDepositNet'],200)
        self.req('POST /transfers',data=payload|{'id':'save2','fromAccountId':'deposit','toAccountId':'bank','amount':50})
        self.assertEqual(body(self.req('GET /insights'))['monthlyDepositNet'],150)
        self.assertEqual(body(self.req('GET /insights'))['spending']['currentMonthExpenses'],0)
        self.assertEqual(self.summary()['bankBalance'],350)

    def test_transfer_rule_manual_confirmation_idempotent(self):
        rule={'id':'rule1','fromAccountId':'bank','toAccountId':'deposit','amount':75,
              'startDate':'2026-11-12','frequency':'once','interval':1,'mode':'confirm','note':'Fondo emergenze'}
        self.assertEqual(self.req('POST /transfer-rules',data=rule)['statusCode'],201)
        self.assertEqual(len(body(self.req('GET /state'))['transferRules']),1)
        self.assertEqual(self.summary()['bankBalance'],500)  # schedule must NOT debit early
        r=self.req('POST /transfer-rules/{id}/complete',params={'id':'rule1'},data={'dueDate':'2026-11-12','paidDate':'2026-11-13'})
        self.assertEqual(r['statusCode'],201,r)
        self.assertEqual(self.summary()['bankBalance'],425)
        self.assertEqual(self.summary()['depositBalance'],75)
        self.assertEqual(self.req('POST /transfer-rules/{id}/complete',params={'id':'rule1'},
                              data={'dueDate':'2026-11-12','paidDate':'2026-11-13'})['statusCode'],409)
        self.assertEqual(self.summary()['bankBalance'],425)

    def test_scheduled_auto_is_only_registered_once(self):
        rule={'id':'auto1','fromAccountId':'bank','toAccountId':'deposit','amount':25,
              'startDate':'2026-11-10','frequency':'monthly','interval':1,'mode':'automatic','note':''}
        self.assertEqual(self.req('POST /transfer-rules',data=rule)['statusCode'],201)
        result=mod.run_recurring(today=dt.date(2026,11,26))
        self.assertEqual(result['created'],1,result)
        self.assertEqual(self.summary()['bankBalance'],475)
        self.assertEqual(mod.run_recurring(today=dt.date(2026,11,26))['created'],0)
        self.assertEqual(self.summary()['bankBalance'],475)
        self.assertEqual(self.req('DELETE /transfer-rules/{id}',params={'id':'auto1'})['statusCode'],204)
        self.assertEqual(self.summary()['bankBalance'],475)
        self.assertEqual(body(self.req('GET /state'))['transferRules'],[])

    def test_new_routes_all_have_jwt_and_mobile_controls_exist(self):
        import yaml
        y=(ROOT/'cloudformation/backend.yml').read_text()
        for route in ('POST /loans','POST /loans/{id}/repay','POST /loans/{id}/writeoff',
                      'POST /transfer-rules','DELETE /transfer-rules/{id}','POST /transfer-rules/{id}/complete'):
            self.assertIn("RouteKey: '"+route+"'",y)
        markup=(ROOT/'frontend/index.html').read_text()
        for ident in ('loanRows','loanActionForm','txLoanPersonWrap','transferRuleRows','transferSchedule',
                      'insightLoan','insightDepositNet'):
            self.assertIn('id="'+ident+'"',markup)
        self.assertIn('moneta-static-v2.3.10',(ROOT/'frontend/sw.js').read_text())

if __name__=='__main__':
    unittest.main()
