"""Tes integrasi antarmuka dan modul hasil di Chromium tanpa jaringan."""
import csv
import io
import os
from pathlib import Path
import unittest

from playwright.sync_api import expect, sync_playwright

PAGE = (Path(__file__).resolve().parents[1] / "index.html").as_uri()
DATA = "id,x,y\na,0,0\nb,2,0\nc,10,10\nd,12,10\n"


class BrowserFlow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = sync_playwright().start()
        cls.addClassCleanup(engine.stop)
        cls.browser = engine.chromium.launch(
            executable_path=os.environ.get("RUPAKLASTER_CHROMIUM") or None, args=["--no-sandbox"],
        )
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        context = self.browser.new_context(
            offline=True, viewport={"width": 1366, "height": 768}, accept_downloads=True
        )
        self.addCleanup(context.close)
        self.page = context.new_page()
        self.page.set_default_timeout(5000)
        self.errors, self.external = [], []
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.page.on("request", lambda r: self.external.append(r.url)
                     if r.url.startswith(("http:", "https:")) else None)
        self.page.goto(PAGE)
        expect(self.page.get_by_role("heading", name="Eksplorasi klaster")).to_be_visible()

    def tearDown(self):
        self.assertEqual(self.errors, [])
        self.assertEqual(self.external, [])

    def button(self, label):
        return self.page.get_by_role("button", name=label, exact=True)

    def capture(self, name):
        folder = os.environ.get("RUPAKLASTER_SHOTS")
        if folder:
            Path(folder).mkdir(parents=True, exist_ok=True)
            self.page.screenshot(path=Path(folder) / name, quality=82, full_page=True)

    def upload(self, content, name="uji.csv"):
        self.page.locator("#file").set_input_files({
            "name": name, "mimeType": "text/csv", "buffer": content,
        })

    def export(self):
        with self.page.expect_download() as d:
            self.button("Unduh semua CSV").click()
        return d.value.path().read_bytes()

    def test_demo_filter_export_and_restore_last_valid(self):
        expect(self.page.locator("#empty")).to_be_visible()
        expect(self.button("Unduh semua CSV")).to_be_disabled()
        self.capture("awal.jpg")
        self.button("Muat contoh").focus()
        self.page.keyboard.press("Enter")
        expect(self.page.locator("#total")).to_have_text("18")
        expect(self.page.locator("#summary")).to_contain_text("Konvergen")
        expect(self.page.locator("#centers tr")).to_have_count(3)
        expect(self.page.locator("#legend .legend-item")).to_have_count(3)
        counts = self.page.locator("#centers tr td:nth-child(2)").all_text_contents()
        self.assertEqual(sorted(map(int, counts)), [6, 6, 6])
        self.page.locator("details").nth(0).locator("summary").click()
        expect(self.page.locator("#history tr").last.locator("td").nth(2)).to_have_text("0")
        self.capture("hasil.jpg")
        canvas = self.page.locator("#canvas")
        before = canvas.evaluate("(c) => c.toDataURL()")
        self.page.get_by_label("Sorot", exact=True).select_option("1")
        self.assertNotEqual(canvas.evaluate("(c) => c.toDataURL()"), before)
        self.page.locator("details").nth(1).locator("summary").click()
        expect(self.page.locator("#assignments tr")).to_have_count(6)
        first = self.export()
        rows = list(csv.DictReader(io.StringIO(first.decode("utf-8-sig"))))
        self.assertEqual(len(rows), 18)
        self.assertEqual([r["id"] for r in rows], sorted(r["id"] for r in rows))
        self.assertTrue(all(r["skala"] == "z-score" and r["status"] == "konvergen" for r in rows))
        data = self.page.locator("#csv").input_value().splitlines()
        self.page.locator("#csv").fill("\n".join([data[0], *reversed(data[1:])]))
        expect(self.button("Unduh semua CSV")).to_be_disabled()
        self.button("Jalankan K-means").click()
        self.assertEqual(self.export(), first)
        self.page.get_by_label("Jumlah klaster (k)").fill("9")
        self.button("Jalankan K-means").click()
        expect(self.page.get_by_role("status")).to_contain_text("Pilih k")
        expect(self.page.locator("#results")).to_be_hidden()
        expect(self.button("Unduh semua CSV")).to_be_disabled()
        self.capture("gagal.jpg")
        self.page.reload()
        expect(self.page.get_by_label("Jumlah klaster (k)")).to_have_value("3")
        expect(self.page.locator("#total")).to_have_text("18")
        self.assertEqual(self.export(), first)

    def test_import_valid_file_and_keep_previous_result_on_bad_import(self):
        self.upload(DATA.encode())
        expect(self.page.get_by_role("status")).to_contain_text("4 baris CSV")
        self.page.get_by_label("Jumlah klaster (k)").fill("2")
        self.page.get_by_label("Skala fitur").select_option("raw")
        self.button("Jalankan K-means").click()
        expect(self.page.locator("#total")).to_have_text("4")
        expect(self.page.locator("#inertia")).to_have_text("4")
        snapshot = self.export()
        self.upload(b"id,x,y\na,0,0\na,2,2\n", "ganda.csv")
        expect(self.page.get_by_role("status")).to_contain_text("ID ganda")
        expect(self.page.locator("#csv")).to_have_value(DATA)
        self.assertEqual(self.export(), snapshot)
        self.upload(b"id,x,y\n\xff,1,2\n", "invalid.csv")
        expect(self.page.get_by_role("status")).to_contain_text("UTF-8")
        self.assertEqual(self.export(), snapshot)
        self.page.locator("#csv").fill("id,x,y\na,0,0\nb,0,0")
        self.button("Jalankan K-means").click()
        expect(self.page.get_by_role("status")).to_contain_text("titik berbeda")
        expect(self.button("Unduh semua CSV")).to_be_disabled()
        self.page.reload()
        expect(self.page.locator("#csv")).to_have_value(DATA)
        expect(self.page.locator("#inertia")).to_have_text("4")
        self.assertEqual(self.export(), snapshot)

    def test_mobile_filter_and_layout(self):
        self.page.set_viewport_size({"width": 390, "height": 844})
        self.button("Muat contoh").click()
        self.page.get_by_label("Sorot", exact=True).select_option("2")
        self.page.locator("details").nth(1).locator("summary").click()
        expect(self.page.locator("#assignments tr")).to_have_count(6)
        self.capture("ponsel.jpg")
        for width in (390, 320):
            self.page.set_viewport_size({"width": width, "height": 844})
            self.assertLessEqual(self.page.evaluate("document.documentElement.scrollWidth"), width)
            expect(self.page.locator("#results")).to_be_visible()
            self.page.get_by_label("Sorot", exact=True).select_option("0")
            expect(self.page.locator("#assignments tr")).to_have_count(18)
        self.page.get_by_label("Jumlah klaster (k)").fill("2")
        self.button("Jalankan K-means").click()
        expect(self.page.locator("#centers tr")).to_have_count(2)

    def test_unavailable_local_storage_does_not_break_calculation(self):
        self.page.add_init_script("Storage.prototype.setItem = () => { throw new Error('blocked'); };")
        self.page.reload()
        self.button("Muat contoh").click()
        expect(self.page.get_by_role("status")).to_contain_text("Penyimpanan lokal tidak tersedia")
        expect(self.page.locator("#total")).to_have_text("18")
        self.assertTrue(self.export().startswith(b"\xef\xbb\xbf"))

    def test_plot_uses_axis_offset_for_large_close_values(self):
        self.page.locator("#csv").fill("id,x,y\na,999999999.99,0\nb,999999999.98,1\nc,999999999.97,2")
        self.page.get_by_label("Jumlah klaster (k)").fill("2")
        self.button("Jalankan K-means").click()
        expect(self.page.locator("#axis-note")).to_contain_text("x: tambah 999999999.97")
        rows = list(csv.DictReader(io.StringIO(self.export().decode("utf-8-sig"))))
        self.assertEqual(rows[0]["x"], "999999999.99")
        self.assertEqual(len({r["x"] for r in rows}), 3)


if __name__ == "__main__":
    unittest.main(verbosity=2)
