"""One-time helper to authorize Chrome Web Store API and set GitHub Actions secrets."""

import getpass
import http.server
import json
import subprocess
import urllib.parse
import urllib.request
import webbrowser

REPO = "rudnam/amazon-jp-price-compare"
SCOPE = "https://www.googleapis.com/auth/chromewebstore"


class CallbackHandler(http.server.BaseHTTPRequestHandler):
    auth_code = None
    error = None

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        params = urllib.parse.parse_qs(parsed.query)
        if "code" in params:
            CallbackHandler.auth_code = params["code"][0]
            body = b"<h1>Authorization successful</h1><p>You can close this tab and return to your terminal.</p>"
            self.send_response(200)
        else:
            CallbackHandler.error = params.get("error", ["unknown_error"])[0]
            body = b"<h1>Authorization failed</h1><p>Please check the terminal output.</p>"
            self.send_response(400)

        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):
        pass


def set_github_secret(name: str, value: str) -> None:
    subprocess.run(
        ["gh", "secret", "set", name, "--repo", REPO],
        input=value.encode("utf-8"),
        check=True,
    )


def main() -> None:
    print("Chrome Web Store CI/CD Secret Setup")
    print("=" * 36)
    client_id = input("Google Cloud Desktop OAuth Client ID: ").strip()
    client_secret = getpass.getpass("Google Cloud Desktop OAuth Client Secret: ").strip()

    if not client_id or not client_secret:
        raise SystemExit("Client ID and Client Secret are required.")

    server = http.server.HTTPServer(("127.0.0.1", 0), CallbackHandler)
    port = server.server_address[1]
    redirect_uri = f"http://127.0.0.1:{port}"

    auth_url = "https://accounts.google.com/o/oauth2/v2/auth?" + urllib.parse.urlencode(
        {
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": SCOPE,
            "access_type": "offline",
            "prompt": "consent",
        }
    )

    print(f"\nOpening browser for Google authorization...\nIf it does not open, visit:\n{auth_url}\n")
    webbrowser.open(auth_url)

    while CallbackHandler.auth_code is None and CallbackHandler.error is None:
        server.handle_request()
    server.server_close()

    if CallbackHandler.error:
        raise SystemExit(f"OAuth authorization failed: {CallbackHandler.error}")

    token_data = urllib.parse.urlencode(
        {
            "code": CallbackHandler.auth_code,
            "client_id": client_id,
            "client_secret": client_secret,
            "redirect_uri": redirect_uri,
            "grant_type": "authorization_code",
        }
    ).encode("utf-8")

    req = urllib.request.Request(
        "https://oauth2.googleapis.com/token",
        data=token_data,
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        tokens = json.loads(resp.read().decode("utf-8"))

    refresh_token = tokens.get("refresh_token")
    if not refresh_token:
        raise SystemExit(
            "No refresh_token returned. Make sure you created a Desktop OAuth client and approved consent."
        )

    set_github_secret("CWS_CLIENT_ID", client_id)
    set_github_secret("CWS_CLIENT_SECRET", client_secret)
    set_github_secret("CWS_REFRESH_TOKEN", refresh_token)

    print("\nAll GitHub Actions secrets are now configured!")
    print("Push a version tag (e.g. git tag v1.0.10 && git push origin v1.0.10) to auto-publish.")


if __name__ == "__main__":
    main()
