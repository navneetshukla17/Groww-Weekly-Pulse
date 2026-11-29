"""One-time Google OAuth2 setup script for Gmail Draft + Google Docs MCP integration.

Usage:
    python scripts/google_oauth_setup.py
"""

from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import urllib.parse
import webbrowser
import httpx

BASE_DIR = Path(__file__).resolve().parent.parent
ENV_PATH = BASE_DIR / ".env"

REDIRECT_HOST = "localhost"
REDIRECT_PORT = 8080
REDIRECT_URI = f"http://{REDIRECT_HOST}:{REDIRECT_PORT}"
AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
SCOPES = [
    "https://www.googleapis.com/auth/gmail.compose",
    "https://www.googleapis.com/auth/documents",
]


def _read_env_dict(path: Path) -> dict[str, str]:
    """Read key=value pairs from a .env file."""
    values: dict[str, str] = {}
    if not path.exists():
        return values
    for line in path.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        key, val = stripped.split("=", 1)
        values[key.strip()] = val.strip().strip('"').strip("'")
    return values


def _upsert_env_value(path: Path, key: str, value: str) -> None:
    """Update or append a key=value entry in the .env file."""
    lines = path.read_text(encoding="utf-8").splitlines() if path.exists() else []
    updated = False
    new_lines: list[str] = []
    for line in lines:
        stripped = line.strip()
        if stripped and not stripped.startswith("#") and "=" in stripped:
            existing_key = stripped.split("=", 1)[0].strip()
            if existing_key == key:
                new_lines.append(f"{key}={value}")
                updated = True
                continue
        new_lines.append(line)

    if not updated:
        new_lines.append(f"{key}={value}")

    path.write_text("\n".join(new_lines) + "\n", encoding="utf-8")


class _ReusableHTTPServer(HTTPServer):
    allow_reuse_address = True


def _wait_for_auth_code() -> str:
    """Start a temporary local HTTP server to capture the Google OAuth callback code."""
    captured: dict[str, str] = {}

    class CallbackHandler(BaseHTTPRequestHandler):
        def do_GET(self):
            parsed = urllib.parse.urlparse(self.path)
            params = urllib.parse.parse_qs(parsed.query)
            if "code" in params:
                captured["code"] = params["code"][0]
                body = (
                    "<html><body style='font-family:sans-serif;padding:2rem;'>"
                    "<h2>Google OAuth Connected</h2>"
                    "<p>Authorization code received. You can close this tab and return to your terminal.</p>"
                    "</body></html>"
                )
                self.send_response(200)
            else:
                captured["error"] = params.get("error", ["unknown_error"])[0]
                body = (
                    "<html><body style='font-family:sans-serif;padding:2rem;'>"
                    "<h2>Google OAuth Failed</h2>"
                    f"<p>Error: {captured['error']}</p>"
                    "</body></html>"
                )
                self.send_response(400)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(body.encode("utf-8"))

        def log_message(self, format, *args):
            return

    server = _ReusableHTTPServer((REDIRECT_HOST, REDIRECT_PORT), CallbackHandler)
    try:
        server.handle_request()
    finally:
        server.server_close()

    if "error" in captured:
        raise RuntimeError(f"Google OAuth returned an error: {captured['error']}")
    if "code" not in captured:
        raise RuntimeError("No authorization code was received from Google OAuth callback.")
    return captured["code"]


def main() -> None:
    """Run interactive Google OAuth2 setup and save GOOGLE_REFRESH_TOKEN to .env."""
    env_vars = _read_env_dict(ENV_PATH)
    client_id = env_vars.get("GOOGLE_CLIENT_ID") or input("Enter GOOGLE_CLIENT_ID: ").strip()
    client_secret = env_vars.get("GOOGLE_CLIENT_SECRET") or input("Enter GOOGLE_CLIENT_SECRET: ").strip()

    if not client_id or not client_secret:
        raise SystemExit("Both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required.")

    _upsert_env_value(ENV_PATH, "GOOGLE_CLIENT_ID", client_id)
    _upsert_env_value(ENV_PATH, "GOOGLE_CLIENT_SECRET", client_secret)

    query = urllib.parse.urlencode(
        {
            "client_id": client_id,
            "redirect_uri": REDIRECT_URI,
            "response_type": "code",
            "scope": " ".join(SCOPES),
            "access_type": "offline",
            "prompt": "select_account consent",
        }
    )
    consent_url = f"{AUTH_URL}?{query}"

    print(f"\nOpening Google OAuth consent screen in your browser...\nIf it does not open, visit:\n{consent_url}\n")
    webbrowser.open(consent_url)

    code = _wait_for_auth_code()

    with httpx.Client(timeout=20.0) as client:
        resp = client.post(
            TOKEN_URL,
            data={
                "code": code,
                "client_id": client_id,
                "client_secret": client_secret,
                "redirect_uri": REDIRECT_URI,
                "grant_type": "authorization_code",
            },
        )
        resp.raise_for_status()
        tokens = resp.json()

    refresh_token = tokens.get("refresh_token", "").strip()
    if not refresh_token:
        raise SystemExit(
            "Google did not return a refresh_token. "
            "Try revoking previous app access in your Google Account and running this script again."
        )

    _upsert_env_value(ENV_PATH, "GOOGLE_REFRESH_TOKEN", refresh_token)
    print("\nSuccess! GOOGLE_REFRESH_TOKEN has been saved to .env.")
    print(f"GOOGLE_REFRESH_TOKEN={refresh_token}")


if __name__ == "__main__":
    main()
