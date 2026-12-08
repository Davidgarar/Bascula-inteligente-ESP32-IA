"""Servidor local para la Web App de la Bascula Digital Inteligente.

Sirve los archivos estaticos de ./web en http://localhost:8080 (requerido por
Web Bluetooth en Chrome/Edge) y expone /api/gemini como proxy opcional si
existe GEMINI_API_KEY en el entorno o en un archivo .env.
"""

from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import urllib.error
import urllib.parse
import urllib.request

ROOT_DIR = Path(__file__).resolve().parent
WEB_DIR = ROOT_DIR / "web"
PORT = int(os.environ.get("PORT", "8080"))


def load_env_key() -> str:
    """Lee GEMINI_API_KEY del entorno o de un archivo .env local si existe."""
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if key:
        return key
    env_file = ROOT_DIR / ".env"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            if k.strip() == "GEMINI_API_KEY":
                return v.strip().strip('"').strip("'")
    return ""


class BasculaHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB_DIR), **kwargs)

    def _send_json(self, status_code: int, payload: dict) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if self.path == "/api/status":
            self._send_json(200, {"ok": True, "hasServerKey": bool(load_env_key())})
            return
        super().do_GET()

    def do_POST(self):
        if self.path != "/api/gemini":
            self._send_json(404, {"error": "Endpoint no encontrado"})
            return

        api_key = load_env_key()
        if not api_key:
            self._send_json(400, {"error": "GEMINI_API_KEY no configurada en el servidor"})
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
            body = json.loads(self.rfile.read(length).decode("utf-8"))
            model = body.get("model", "gemini-3.8-flash")
            prompt = body.get("prompt", "")
            if not prompt:
                self._send_json(400, {"error": "Prompt vacio"})
                return

            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{urllib.parse.quote(model)}:generateContent?key={urllib.parse.quote(api_key)}"
            )
            req_data = json.dumps({
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"temperature": 0.6, "maxOutputTokens": 600},
            }).encode("utf-8")

            req = urllib.request.Request(
                url,
                data=req_data,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=20) as resp:
                resp_json = json.loads(resp.read().decode("utf-8"))

            parts = resp_json.get("candidates", [{}])[0].get("content", {}).get("parts", [])
            text = "\n".join(p.get("text", "") for p in parts).strip()
            self._send_json(200, {"text": text})
        except urllib.error.HTTPError as err:
            err_body = err.read().decode("utf-8", errors="ignore")
            self._send_json(err.code, {"error": f"Gemini HTTP {err.code}: {err_body}"})
        except Exception as exc:
            self._send_json(500, {"error": str(exc)})


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), BasculaHandler)
    print(f"Web App lista en: http://localhost:{PORT}")
    print("Presiona Ctrl+C para detener el servidor.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServidor detenido.")
