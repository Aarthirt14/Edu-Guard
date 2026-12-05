"""Start an isolated synthetic demo for browser checks; never touch the app database."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import urllib.request

root = Path(__file__).resolve().parents[2]
with tempfile.TemporaryDirectory(prefix="eduguard-browser-") as temp:
    env = dict(os.environ, PYTHONPATH=str(root / 'backend'), DATABASE_URL=f'sqlite:///{temp}/demo.db', DEMO_MODE='true')
    with open(Path(temp) / 'server.log', 'w+') as log:
        backend = subprocess.Popen([sys.executable, '-m', 'uvicorn', 'app.main:app', '--port', '8001'], cwd=root, env=env, stdout=log, stderr=log)
        frontend = subprocess.Popen([sys.executable, '-m', 'http.server', '5501', '--bind', '127.0.0.1'], cwd=root / 'frontend', stdout=log, stderr=log)
        try:
            for _ in range(120):
                if backend.poll() is not None or frontend.poll() is not None:
                    raise RuntimeError('Review server exited unexpectedly')
                try:
                    urllib.request.urlopen('http://127.0.0.1:8001/docs',timeout=1)
                    urllib.request.urlopen('http://127.0.0.1:5501/dashboard.html',timeout=1)
                    break
                except OSError:
                    time.sleep(.5)
            else:
                raise RuntimeError('Review server did not become ready')
            subprocess.run(['node', str(root / 'frontend/tests/browser.cjs')], check=True)
        except Exception:
            log.flush();log.seek(0);print(log.read(), file=sys.stderr)
            raise
        finally:
            backend.terminate(); frontend.terminate()
            for process in (backend,frontend):
                try: process.wait(timeout=5)
                except subprocess.TimeoutExpired: process.kill(); process.wait()
