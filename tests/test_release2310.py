"""Moneta 2.3.10: safe edits of received advances, cash position, and allocations."""
from pathlib import Path
from datetime import timedelta
import unittest
from test_accounts23 import Accounts23Base
from test_multiuser import mod, body, ALICE, MARIO

ROOT=Path(__file__).resolve().parents[1]
TODAY=mod.today_rome().isoformat()
YESTERDAY=(mod.today_rome()-timedelta(days=1)).isoformat()


class AdvanceEditingTests(Accounts23Base,unittest.TestCase):
    def advance(self,**changes):
        item={'id':'my-advance','person':'Zia','purpose':'Bolletta luce',
              'accountId':'cash','date':YESTERDAY,'amount':60}
        return item|changes

    def edit(self,**changes):
        item=self.advance(revision=self.summary()['advances'][0]['revision'])
        return self.req('PUT /advances/{id}',params={'id':'my-advance'},data=item|changes)

    def create(self):
        res=self.req('POST /advances',data=self.advance())
        self.assertEqual(res['statusCode'],201,res)

    def test_edit_unspent_all_fields_updates_linked_movement_and_balances(self):
        self.create()
        x=self.edit(person='Mamma',purpose='Condominio',amount=95,accountId='bank',date=TODAY)
        self.assertEqual(x['statusCode'],200,x)
        self.assertEqual(body(x)['revision'],1)
        summary=self.summary()
        self.assertEqual((summary['bankBalance'],summary['cashBalance']),(95,0))
        self.assertEqual((summary['openAdvances'],summary['uncommittedLiquidity']),(95,0))
        advance=summary['advances'][0]
        self.assertEqual((advance['person'],advance['purpose'],advance['accountId'],advance['date']),('Mamma','Condominio','bank',TODAY))
        txs=body(self.req('GET /state'))['transactions']
        self.assertEqual(len(txs),1)
        self.assertEqual((txs[0]['description'],txs[0]['amount'],txs[0]['accountId'],txs[0]['date']),('Anticipo da Mamma · Condominio',95,'bank',TODAY))
        self.assertEqual(body(self.req('GET /insights'))['spending']['currentMonthExpenses'],0)
        self.assertEqual(body(self.req('GET /insights'))['netWorth'],0)

    def test_used_advance_cannot_be_reduced_below_allocated(self):
        self.create()
        bill={'id':'bill1','description':'Luce','category':'Bollette','amount':140,
              'accountId':'bank','date':YESTERDAY,'advances':[{'id':'my-advance','amount':40}],
              'receivables':[]}
        self.assertEqual(self.req('POST /shared-expenses',data=bill)['statusCode'],201)
        res=self.edit(amount=39)
        self.assertEqual(res['statusCode'],400,res)
        self.assertEqual(self.summary()['advances'][0]['remaining'],20)
        res=self.edit(amount=50,person='Nonna')
        self.assertEqual(res['statusCode'],200,res)
        summary=self.summary()
        self.assertEqual(summary['advances'][0]['remaining'],10)
        self.assertEqual(summary['sharedExpenses'][0]['advances'][0]['person'],'Nonna')
        self.assertEqual(summary['sharedExpenses'][0]['personalAmount'],100)
        self.assertEqual(body(self.req('GET /insights'))['spending']['currentMonthExpenses'],100)

    def test_used_advance_date_cannot_move_after_payment(self):
        self.create()
        self.assertEqual(self.req('POST /shared-expenses',data={
            'id':'bill1','description':'Luce','category':'Bollette','amount':80,
            'accountId':'bank','date':YESTERDAY,'advances':[{'id':'my-advance','amount':40}],'receivables':[]
        })['statusCode'],201)
        self.assertEqual(self.edit(date=TODAY)['statusCode'],400)
        self.assertEqual(self.summary()['advances'][0]['date'],YESTERDAY)

    def test_revision_and_security_and_invalid_changes(self):
        self.create()
        revision=self.summary()['advances'][0]['revision']
        self.assertEqual(self.edit(amount=65)['statusCode'],200)
        stale=self.edit(revision=revision,amount=70)
        self.assertEqual(stale['statusCode'],400,stale)
        self.assertEqual(self.summary()['cashBalance'],65)
        self.assertEqual(self.req('PUT /advances/{id}',sub=MARIO,params={'id':'my-advance'},data=self.advance(revision=0))['statusCode'],404)
        self.assertEqual(self.edit(accountId='deposit')['statusCode'],400)
        self.assertEqual(self.edit(date=(mod.today_rome()+timedelta(days=1)).isoformat())['statusCode'],400)
        # Do not let the generic editor overwrite special ledger entries.
        impostor={'id':'advance-my-advance','description':'Trucco','type':'income','category':'Rimborsi',
                  'amount':1,'date':TODAY,'accountId':'bank'}
        self.assertEqual(self.req('PUT /transactions/{id}',params={'id':'advance-my-advance'},data=impostor)['statusCode'],403)
        self.assertEqual(self.req('DELETE /transactions/{id}',params={'id':'advance-my-advance'})['statusCode'],403)
        self.assertEqual(self.summary()['cashBalance'],65)

    def test_atomic_conflict_does_not_change_any_record(self):
        self.create()
        saved=body(self.req('GET /state'))['transactions'][0]
        key=(f'USER#{ALICE}','ADVANCE#my-advance')
        original=self.db.items[key]['value']
        # Simulate another concurrent allocation after the edit read.
        original['revision']=5
        response=self.req('PUT /advances/{id}',params={'id':'my-advance'},data=self.advance(revision=0,amount=90))
        self.assertEqual(response['statusCode'],400) # stale revision rejected at validation boundary
        self.assertEqual(self.summary()['cashBalance'],60)
        self.assertEqual(body(self.req('GET /state'))['transactions'][0]['description'],saved['description'])
        # Race after the initial read, caught by DynamoDB condition in transaction.
        real_tx=mod.txn
        def race(actions):
            self.db.items[key]['value']['revision']+=1
            return real_tx(actions)
        mod.txn=race
        try:
            fresh_revision=self.summary()['advances'][0]['revision']
            response=self.req('PUT /advances/{id}',params={'id':'my-advance'},data=self.advance(revision=fresh_revision,amount=100))
            self.assertEqual(response['statusCode'],409,response)
        finally:
            mod.txn=real_tx
        self.assertEqual(self.summary()['cashBalance'],60)

    def test_route_ui_and_cache(self):
        template=(ROOT/'cloudformation/backend.yml').read_text()
        self.assertIn("RouteKey: 'PUT /advances/{id}'",template)
        js=(ROOT/'frontend/app.js').read_text()
        for fragment in ('function editAdvance(', "data-edit-advance", "quickAdvanceEditingId", "'/advances/'+encodeURIComponent"):
            self.assertIn(fragment,js)
        self.assertIn('moneta-static-v2.3.10',(ROOT/'frontend/sw.js').read_text())
