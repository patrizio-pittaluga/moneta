"""2.3.8: verifiche file e integrazione report senza nuove risorse AWS."""
import unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]

class Reports238Tests(unittest.TestCase):
 def test_reports_are_in_navigation_and_mobile(self):
  page=(ROOT/'frontend/index.html').read_text()
  self.assertIn('id="view-reports"',page)
  self.assertIn('data-view="reports"',page)
  self.assertIn('data-mobile-view="reports"',page)
  self.assertIn('id="reportFromMovements"',page)
  self.assertIn('id="reportCustomDates"',page)
 def test_reports_are_local_without_new_api_paths(self):
  app=(ROOT/'frontend/app.js').read_text()
  self.assertIn('MonetaReports.build(',app)
  self.assertIn('function runExpenseReport()',app)
  reports=(ROOT/'frontend/reporting.js').read_text()
  self.assertNotIn('fetch(',reports)
  self.assertNotIn('localStorage',reports)
  self.assertNotIn('sessionStorage',reports)
 def test_pwa_bumps_cache_and_loads_report_asset(self):
  page=(ROOT/'frontend/index.html').read_text()
  sw=(ROOT/'frontend/sw.js').read_text()
  self.assertIn('moneta-static-v2.3.10',sw)
  self.assertIn("'/reporting.js'",sw)
  self.assertLess(page.index('src="reporting.js"'),page.index('src="app.js"'))
  self.assertEqual(sw.count('self.addEventListener(\'fetch\''),1)
 def test_print_and_exports_do_not_use_backend(self):
  app=(ROOT/'frontend/app.js').read_text()
  self.assertIn('MonetaReports.printable',app)
  self.assertIn('function reportCsv()',app)
  self.assertIn('function reportHtml()',app)
  self.assertIn('function printExpenseReport()',app)
  self.assertIn("movementFilters.period==='month'?'custom'",app)
