import unittest

from check_public_repository import scan


class BrowserEvidence(unittest.TestCase):
    def test_only_browser_version_is_excluded(self):
        path = "game/evidence/rpg-route.json"
        version = ".".join(["159", "0", "0", "0"])
        line = f'"agent": "Mozilla/5.0 (Macintosh) HeadlessChrome/{version} Safari/537.36"'
        self.assertEqual(scan(path, line.encode(), []), [])
        for text in (line + f', "origin": "{version}"',
                     line.replace("HeadlessChrome/", "https://"),
                     line.replace(" Safari/", ":8443 Safari/")):
            self.assertIn((1, "literal IP address"), scan(path, text.encode(), []))
        self.assertIn((1, "literal IP address"), scan("deploy/example.json", line.encode(), []))


if __name__ == "__main__":
    unittest.main()
