import functools
import os
import unittest
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SAVE_KEY = 'fitquest-public-demo-v02'


class LocalHandler(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *_args):
        pass


class ProductionGuide(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.url = os.environ.get('FITQUEST_PRODUCTION_URL')
        if not cls.url:
            handler = functools.partial(LocalHandler, directory=ROOT.parent)
            ThreadingHTTPServer.request_queue_size = 64
            server = ThreadingHTTPServer(('127.0.0.1', 0), handler)
            Thread(target=server.serve_forever, daemon=True).start()
            cls.addClassCleanup(server.server_close)
            cls.addClassCleanup(server.shutdown)
            cls.url = f'http://127.0.0.1:{server.server_port}/{ROOT.name}/'
        pw = sync_playwright().start()
        cls.addClassCleanup(pw.stop)
        cls.browser = getattr(pw, os.environ.get('FITQUEST_BROWSER', 'chromium')).launch(
            executable_path=os.environ.get('FITQUEST_BROWSER_EXECUTABLE'))
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.context = self.browser.new_context(viewport={'width': 390, 'height': 844})
        self.addCleanup(self.context.close)
        self.page = self.context.new_page()
        self.errors = []
        self.page.on('pageerror', lambda error: self.errors.append(error))
        self.page.goto(self.url)

    def tearDown(self):
        self.assertEqual(self.errors, [])

    def open_workout(self):
        self.page.locator('nav button').filter(has_text='筋トレ').click()
        expect(self.page.locator('.training-choice')).to_be_visible()

    def assert_tabs(self):
        dialog = self.page.locator('#training-form')
        expected = {'フォーム': ('start', 'end'), '器具調整': ('adjustment', 'grip'), '筋肉': ('muscles',), '注意点': ()}
        expect(dialog.locator('img')).to_have_count(5)
        for tab, names in expected.items():
            dialog.get_by_role('tab', name=tab).click()
            active = dialog.get_by_role('tabpanel', name=tab)
            images = active.locator('img')
            expect(images).to_have_count(len(names))
            for image, role in zip(images.all(), names, strict=True):
                expect(image).to_have_attribute('src', f'./content/forms/guide-chest-press-{role}.png')
                self.assertEqual(image.evaluate("async el => { el.loading='eager'; await el.decode(); return el.naturalWidth; }"), 1448)
                box = image.bounding_box()
                self.assertAlmostEqual(box['width'] / box['height'], 4/3, delta=.02)
        expect(dialog).to_contain_text('VSL001BP')
        expect(dialog).not_to_contain_text('DSL0404')
        expect(dialog).not_to_contain_text('主人公イラストあり')
        dialog.get_by_role('tab', name='筋肉').click()
        dialog.get_by_role('button', name='対象筋肉の図解を拡大').click()
        enlarged = self.page.locator('.form-image-dialog')
        expect(enlarged).to_be_visible()
        enlarged.get_by_role('button', name='閉じる').click()
        dialog.get_by_role('button', name='戻る', exact=False).first.click()
        expect(dialog).to_be_hidden()

    def test_published_chest_press_and_offline(self):
        self.open_workout()
        self.page.get_by_role('button', name='詳細・フォーム').click()
        self.assert_tabs()
        self.page.wait_for_function('navigator.serviceWorker.controller !== null', timeout=45_000)
        self.context.set_offline(True)
        self.page.reload()
        self.open_workout()
        self.page.get_by_role('button', name='詳細・フォーム').click()
        self.assert_tabs()
        self.assertIsNone(self.page.evaluate('key => localStorage.getItem(key)', SAVE_KEY))

    def test_keeps_legacy_data_and_explicit_tempo(self):
        data = self.page.evaluate("""() => ({
          ...fresh(), mult:1.4, memos:{0:'座面：テスト A\\n背もたれ：テスト B'}, last:{0:[{i:0,w:24,r:8}]},
          weights:{0:24}, history:[{date:'2026/11/05',program:'上半身',note:'確認用',sets:1,details:[{i:0,w:24,r:8}]}],
          tempo:{0:[2.5,1,3,0],1:[3,1,4,0]}, otherSetting:'kept',
          session:{program:'上半身',ids:[0,1],sets:[{i:0,w:24,r:8}],note:'確認用'}
        })""")
        self.page.evaluate('([key,data]) => localStorage.setItem(key,JSON.stringify(data))', [SAVE_KEY, data])
        self.page.reload()
        self.page.locator('nav button').filter(has_text='筋トレ').click()
        expect(self.page.get_by_text('前回：24kg×8', exact=True)).to_be_visible()
        self.page.locator('#w0').fill('25.5')
        self.page.locator('#r0').fill('9')
        self.page.get_by_role('button', name='詳細・フォーム').click()
        self.assert_tabs()
        expect(self.page.locator('#w0')).to_have_value('25.5')
        expect(self.page.locator('#r0')).to_have_value('9')
        self.assertEqual(self.page.evaluate('key => JSON.parse(localStorage.getItem(key))', SAVE_KEY), data)
        self.page.locator('.training-tempo summary').click()
        expect(self.page.get_by_label('押す（秒）', exact=True)).to_have_value('2.5')
        self.page.get_by_label('押す（秒）', exact=True).fill('2.75')
        self.page.get_by_role('button', name='テンポを保存').click()
        data['tempo']['0'][0] = 2.75
        self.page.reload()
        self.assertEqual(self.page.evaluate('key => JSON.parse(localStorage.getItem(key))', SAVE_KEY), data)

    def test_guide_skips_preparation_and_keeps_draft(self):
        self.open_workout()
        self.page.get_by_role('button', name='上半身', exact=True).click()
        self.page.locator('#w0').fill('30')
        self.page.locator('#r0').fill('1')
        before = self.page.evaluate('key => localStorage.getItem(key)', SAVE_KEY)
        self.page.get_by_role('button', name='音声ガイド開始').click()
        ring = self.page.locator('#workout-guide')
        expect(ring).to_be_visible()
        expect(ring.get_by_text('30 kg')).to_be_visible()
        ring.get_by_role('button', name='準備説明をスキップ').click()
        expect(self.page.locator('#guide-instruction')).to_have_text('押して', timeout=6_000)
        expect(self.page.locator('#guide-instruction')).to_have_text('戻して', timeout=4_000)
        ring.get_by_role('button', name='停止', exact=True).click()
        expect(ring).to_be_hidden()
        expect(self.page.locator('#w0')).to_have_value('30')
        self.assertEqual(self.page.evaluate('key => localStorage.getItem(key)', SAVE_KEY), before)


if __name__ == '__main__':
    unittest.main()
