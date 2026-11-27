"""Spec tests for the Mac's local server (server.py), written from SECURITY-SETUP.md and the review fixes, not from the code.

Rules:
  - It listens on this Mac only (127.0.0.1) unless HOST is set.
  - Private files are never served: admin_users.json, active_price_alerts.json, .env files, Python source, databases,
    logs, spreadsheets, backups, and the data/ folder (except the two public snapshot files).
  - The old unauthenticated endpoints are switched off (410 Gone): admin login/signup/users, flight bookings,
    and the price-alert notification endpoints (which could message any phone or email).
  - The public website pages are still served.

The server is copied into a temporary folder with fake private files, so the real project is never touched.
Run:  python3 -m unittest tests/test_server_spec.py
"""
import json, os, shutil, socket, subprocess, sys, tempfile, time, unittest, urllib.error, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PRIVATE = {
    "admin_users.json": '[{"email":"a@b.c","password":"secret"}]',
    "active_price_alerts.json": "[]",
    ".env": "TRIPJACK_API_KEY=live_key",
    "functions_py/.env.local": "X=1",
    "server.py.bak": "x",
    "flight_ml_collector/live_quotes.sqlite": "db",
    "flight_ml_collector/tripjack_client.py": "print(1)",
    "flight_ml_collector/collector.log": "log",
    "visa-audit-2026-11-01.csv": "a,b",
    "data/flight_bookings.json": "[]",
    "data/payment_transactions.json": "[]",
    "backup_r73/admin_users.json": "[]",
    "scratch/notes.txt": "x",
}
PUBLIC = {"index.html": "<html>home</html>", "data/home-fare-snapshot.json": "{}", "data/regions.json": "{}"}


def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close(); return port


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1)); return s.getsockname()[0]
    except OSError:
        return None
    finally:
        s.close()


class ServerSpec(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = tempfile.mkdtemp(prefix="flyvo-server-spec-")
        shutil.copy(os.path.join(ROOT, "server.py"), cls.dir)
        for name, body in {**PRIVATE, **PUBLIC}.items():
            path = os.path.join(cls.dir, name)
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "w") as fh:
                fh.write(body)
        cls.port = free_port()
        env = {k: v for k, v in os.environ.items() if k != "HOST"}
        env["PORT"] = str(cls.port)
        cls.proc = subprocess.Popen([sys.executable, os.path.join(cls.dir, "server.py")], cwd=cls.dir, env=env,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", cls.port), timeout=0.2).close(); break
            except OSError:
                time.sleep(0.1)
        else:
            cls.tearDownClass(); raise RuntimeError("server.py did not start")

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()
        try:
            cls.proc.wait(5)
        except subprocess.TimeoutExpired:
            cls.proc.kill()
        shutil.rmtree(cls.dir, ignore_errors=True)

    def req(self, path, method="GET", body=None):
        data = json.dumps(body).encode() if body is not None else None
        r = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", data=data, method=method,
                                   headers={"Content-Type": "application/json"} if data else {})
        try:
            with urllib.request.urlopen(r, timeout=10) as resp:
                return resp.status, resp.read()
        except urllib.error.HTTPError as e:
            return e.code, e.read()

    def test_private_files_are_never_served(self):
        for name, body in PRIVATE.items():
            status, content = self.req("/" + name)
            self.assertNotEqual(status, 200, name)
            self.assertNotIn(body.encode(), content, name)

    def test_private_files_stay_private_with_tricky_paths(self):
        for path in ("/%61dmin_users.json", "/./admin_users.json", "/data/../admin_users.json", "/ADMIN_USERS.JSON", "/.env?x=1"):
            status, content = self.req(path)
            self.assertNotIn(b"secret", content, path)
            self.assertNotIn(b"live_key", content, path)

    def test_public_pages_are_served(self):
        for name, body in PUBLIC.items():
            status, content = self.req("/" + name)
            self.assertEqual((status, content), (200, body.encode()), name)

    def test_old_unauthenticated_endpoints_are_switched_off(self):
        for method, path, body in [("POST", "/api/admin/login", {"email": "a@b.c", "password": "secret"}),
                                   ("POST", "/api/admin/signup", {"email": "x@y.z", "password": "p", "name": "X", "role": "Super Admin"}),
                                   ("GET", "/api/admin/users", None),
                                   ("GET", "/api/flight-bookings", None),
                                   ("POST", "/api/flight-bookings", {"id": "B1"}),
                                   ("PATCH", "/api/flight-bookings/B1", {"status": "Booked"}),
                                   ("GET", "/api/test-notification?phone=9999999999&email=x@y.z", None),
                                   ("GET", "/api/run-cron-checks", None)]:
            status, _ = self.req(path, method, body)
            self.assertEqual(status, 410, f"{method} {path}")

    def test_listens_on_this_mac_only(self):
        ip = lan_ip()
        if not ip or ip.startswith("127."):
            self.skipTest("no network address to test against")
        with self.assertRaises(OSError):
            socket.create_connection((ip, self.port), timeout=1).close()


if __name__ == "__main__":
    unittest.main()
