import os, sys, tempfile
from pathlib import Path
R = "/workspace/slot-stability"
sys.path.insert(0, R + "/server"); os.chdir(R + "/server")
os.environ["CORS_ALLOWED_ORIGINS"] = "http://localhost:18471,https://localhost"
import app as a, ledger, db
ledger.DB_PATH = Path(tempfile.mkdtemp()) / "s.db"; ledger._local.conn = None; db.reset_local(); ledger.init_db()
a.app.run(port=5067, threaded=True)
