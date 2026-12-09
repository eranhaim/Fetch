"""
Fetch WhatsApp bot: one Fetch number, linked by QR code as a WhatsApp "linked device" (neonize / whatsmeow).

HTTP API (internal Docker network only, every call needs the X-Fetch-Secret header):
  GET  /health   -> {"ok": true}                       (no secret; for the Docker health check)
  GET  /status   -> {"state": "connected"|"qr"|"disconnected", "qr": "<svg data uri>", "phone": "9725..."}
                    ?watch=1 (the admin page is open): an expired QR code starts a new pairing.
  POST /send     {"to": "9725...", "text": "..."} -> {"id": "<message id>"}
  POST /logout   -> {"ok": true}   (unlinks the device; a new QR appears)
  POST /restart  -> {"ok": true}   (new connection, so a new QR code when not linked)

Incoming private text messages are posted to the Fetch API (API_EVENTS_URL) as
  {"type": "message", "from": "<phone>", "text": "...", "quotedId": "<id of the quoted message>"}.
Only messages are forwarded; the API stores only what belongs to supplier orders.
"""

import hashlib
import hmac
import json
import logging
import os
import threading
import time
import urllib.request
from urllib.parse import parse_qs, urlsplit
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import segno
from neonize.client import NewClient
from neonize.events import ConnectedEv, LoggedOutEv, MessageEv, PairStatusEv
from neonize.utils import build_jid
from neonize.utils.enum import VoteType

SECRET = os.environ.get("FETCH_SECRET", "")
EVENTS_URL = os.environ.get("API_EVENTS_URL", "http://app:4000/api/internal/whatsapp/events")
DB_PATH = os.environ.get("DB_PATH", "/data/fetch-bot.db")
PORT = int(os.environ.get("PORT", "8000"))

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("fetch-bot")

state = {"state": "disconnected", "qr": None, "phone": None}
# QR codes: WhatsApp gives about 6 (the first lasts 60 s, the next 20 s each), then stops the pairing, and
# neonize's connect() does not return. So an expired code means a restart (see restart_soon).
qr_info = {"at": 0.0, "count": 0, "paired_at": 0.0}
down_since = time.time()
restarting = threading.Event()

# Poll options the API can ask for. WhatsApp sends a vote as the SHA-256 of the option text.
POLL_OPTIONS = ["✅ מאשר", "⚠️ יש בעיה", "✅ קיבלתי"]
OPTION_BY_HASH = {hashlib.sha256(o.encode()).digest(): o for o in POLL_OPTIONS}
lock = threading.Lock()
client: NewClient | None = None


def set_state(**values):
    global down_since
    with lock:
        if values.get("state") != "connected" and state["state"] == "connected":
            down_since = time.time()
        if values.get("qr"):
            qr_info["at"] = time.time()
            qr_info["count"] += 1
        state.update(values)


def needs_new_connection() -> bool:
    """True when the QR code on the admin page has expired, or the bot has been down for a while."""
    with lock:
        current = state["state"]
    now = time.time()
    if current == "connected" or now - qr_info["paired_at"] < 60:
        return False  # Connected, or a phone just scanned the code: do not break the pairing.
    if current == "qr":
        valid = 62 if qr_info["count"] <= 1 else 22
        return now - qr_info["at"] > valid
    return now - down_since > 15


def restart_soon(reason: str) -> None:
    """Exits the process after the HTTP reply. Docker (restart: unless-stopped) starts it again in a few
    seconds with a new connection: with a linked session it reconnects, else new QR codes arrive."""
    if restarting.is_set():
        return
    restarting.set()
    log.info("restarting for a new connection: %s", reason)
    threading.Timer(0.5, lambda: os._exit(0)).start()


def post_event(payload: dict) -> None:
    """Sends an incoming message to the Fetch API (with retries)."""
    body = json.dumps(payload).encode()
    for attempt in range(3):
        try:
            request = urllib.request.Request(EVENTS_URL, data=body, method="POST", headers={"content-type": "application/json", "x-fetch-secret": SECRET})
            urllib.request.urlopen(request, timeout=15).read()
            return
        except Exception as error:  # noqa: BLE001 - log and retry
            log.warning("event post failed (%s): %s", attempt + 1, error)
            time.sleep(2 * (attempt + 1))


def make_client() -> NewClient:
    # neonize uses the name as a file name in the working folder: run inside the data folder.
    os.makedirs(os.path.dirname(DB_PATH) or ".", exist_ok=True)
    os.chdir(os.path.dirname(DB_PATH) or ".")
    bot = NewClient(os.path.basename(DB_PATH))

    def on_qr(_client: NewClient, data: bytes) -> None:
        set_state(state="qr", qr=segno.make_qr(data.decode()).svg_data_uri(scale=6, border=2), phone=None)
        log.info("new QR code is ready (scan it in /admin)")

    bot.event.qr(on_qr)

    @bot.event(ConnectedEv)
    def on_connected(c: NewClient, _event: ConnectedEv) -> None:
        phone = None
        try:
            phone = c.get_me().JID.User
        except Exception:  # noqa: BLE001
            pass
        set_state(state="connected", qr=None, phone=phone)
        log.info("connected as %s", phone)

    @bot.event(PairStatusEv)
    def on_paired(_c: NewClient, _event: PairStatusEv) -> None:
        qr_info["paired_at"] = time.time()
        log.info("QR code scanned, pairing")

    @bot.event(LoggedOutEv)
    def on_logged_out(_c: NewClient, _event: LoggedOutEv) -> None:
        set_state(state="disconnected", qr=None, phone=None)
        log.warning("logged out from the phone")

    @bot.event(MessageEv)
    def on_message(_c: NewClient, event: MessageEv) -> None:
        source = event.Info.MessageSource
        if source.IsFromMe or source.IsGroup:
            return
        message = event.Message
        # With WhatsApp's "LID" addressing, the phone number is in SenderAlt.
        sender = source.SenderAlt if source.Sender.Server == "lid" and source.SenderAlt.User else source.Sender
        if message.HasField("pollUpdateMessage"):
            # A tap on a poll option ("מאשר" / "קיבלתי" / "יש בעיה"): forward it as a reply to that poll.
            try:
                vote = _c.decrypt_poll_vote(event)
            except Exception as error:  # noqa: BLE001
                log.warning("poll vote decrypt failed: %s", error)
                return
            chosen = [OPTION_BY_HASH.get(h) for h in vote.selectedOptions]
            chosen = [c for c in chosen if c]
            if not chosen:
                return
            text = chosen[0].split(" ", 1)[1]
            quoted = message.pollUpdateMessage.pollCreationMessageKey.ID or None
        else:
            text = message.conversation or message.extendedTextMessage.text
            if not text:
                return
            quoted = message.extendedTextMessage.contextInfo.stanzaID or None
        payload = {"type": "message", "from": sender.User, "text": text}
        if quoted:
            payload["quotedId"] = quoted
        threading.Thread(target=post_event, args=(payload,), daemon=True).start()

    return bot


def run_client() -> None:
    """Keeps the WhatsApp connection alive; reconnects after errors and after logout (new QR)."""
    global client
    while True:
        try:
            client = make_client()
            client.connect()  # Blocks while connected.
        except Exception as error:  # noqa: BLE001
            log.error("client stopped: %s", error)
        set_state(state="disconnected", phone=None)
        time.sleep(5)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:  # noqa: A002 - quiet access log
        return

    def reply(self, code: int, payload: dict) -> None:
        body = json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def authorized(self) -> bool:
        given = self.headers.get("x-fetch-secret", "")
        if SECRET and hmac.compare_digest(given, SECRET):
            return True
        self.reply(401, {"error": "unauthorized"})
        return False

    def do_GET(self) -> None:  # noqa: N802
        if self.path == "/health":
            return self.reply(200, {"ok": True})
        if not self.authorized():
            return None
        url = urlsplit(self.path)
        if url.path == "/status":
            watched = parse_qs(url.query).get("watch") == ["1"]
            if watched and (restarting.is_set() or needs_new_connection()):
                restart_soon("the QR code expired while the admin page is open")
                return self.reply(200, {"state": "disconnected", "detail": "יוצר קוד QR חדש…"})
            with lock:
                return self.reply(200, dict(state))
        return self.reply(404, {"error": "not found"})

    def do_POST(self) -> None:  # noqa: N802
        if not self.authorized():
            return None
        length = int(self.headers.get("content-length", "0") or 0)
        data = json.loads(self.rfile.read(length) or b"{}") if length else {}
        if self.path == "/send":
            if state["state"] != "connected" or client is None:
                return self.reply(503, {"error": "WhatsApp is not connected"})
            to, text = str(data.get("to", "")), str(data.get("text", ""))
            poll = data.get("poll")  # {"name": "...", "options": ["✅ מאשר", ...]}
            if not to.isdigit() or not text:
                return self.reply(400, {"error": "bad request"})
            try:
                jid = build_jid(to)
                response = client.send_message(jid, text)
                result = {"id": response.ID}
                if poll and poll.get("options"):
                    options = [o for o in poll["options"] if o in POLL_OPTIONS]
                    if len(options) >= 2:
                        poll_message = client.build_poll_vote_creation(str(poll.get("name", ""))[:250], options, VoteType.SINGLE)
                        result["pollId"] = client.send_message(jid, poll_message).ID
                return self.reply(200, result)
            except Exception as error:  # noqa: BLE001
                log.warning("send to %s failed: %s", to, error)
                return self.reply(502, {"error": str(error)[:300]})
        if self.path == "/logout":
            try:
                if client is not None:
                    client.logout()
            except Exception as error:  # noqa: BLE001
                log.warning("logout failed: %s", error)
            set_state(state="disconnected", qr=None, phone=None)
            restart_soon("logout")
            return self.reply(200, {"ok": True})
        if self.path == "/restart":
            restart_soon("asked from the admin page")
            return self.reply(200, {"ok": True})
        return self.reply(404, {"error": "not found"})


if __name__ == "__main__":
    if not SECRET:
        raise SystemExit("FETCH_SECRET is required")
    threading.Thread(target=run_client, daemon=True).start()
    log.info("HTTP API on :%s", PORT)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
