import type { FastifyBaseLogger } from "fastify";
import { config } from "../config.ts";

/**
 * Green API (https://green-api.com/en/docs/api/): a hosted WhatsApp instance, linked by QR code like WhatsApp Web.
 * Incoming messages are read by polling (receiveNotification), so the server needs no public webhook.
 * Never put the token in a log or an error message: it is part of every URL.
 */

export const greenEnabled = () => Boolean(config.GREEN_API_ID_INSTANCE && config.GREEN_API_TOKEN);

class GreenError extends Error {
  status: number;
  constructor(method: string, status: number, body: string) {
    super(status === 466 ? "Green API: הגעתם למגבלת הצ'אטים של התוכנית (466). שדרגו את התוכנית ב-Green API." : `Green API ${method} ${status}: ${body.slice(0, 200)}`);
    this.status = status;
  }
}

async function green<T>(method: string, options: { body?: unknown; httpMethod?: string; suffix?: string; timeoutMs?: number } = {}): Promise<T> {
  const base = config.GREEN_API_URL.replace(/\/+$/, "");
  const url = `${base}/waInstance${config.GREEN_API_ID_INSTANCE}/${method}/${config.GREEN_API_TOKEN}${options.suffix ?? ""}`;
  const response = await fetch(url, {
    method: options.httpMethod ?? (options.body === undefined ? "GET" : "POST"),
    headers: { "content-type": "application/json" },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(options.timeoutMs ?? 20_000),
  });
  const text = await response.text();
  if (!response.ok) throw new GreenError(method, response.status, text);
  return (text ? JSON.parse(text) : null) as T;
}

const chatId = (phone: string) => `${phone.replace(/\D/g, "")}@c.us`;
const phoneOf = (id: string | undefined) => (id?.endsWith("@c.us") ? id.slice(0, -5) : "");

// ── Sending ───────────────────────────────────────────────────────────

/** Sends a text, and a poll under it when asked. Returns all message ids (the ids replies quote). */
export async function greenSend(to: string, text: string, poll?: { name: string; options: readonly string[] }): Promise<string[]> {
  const sent = await green<{ idMessage: string }>("sendMessage", { body: { chatId: chatId(to), message: text.slice(0, 20_000), linkPreview: false } });
  const ids = [sent.idMessage];
  if (poll) {
    const result = await green<{ idMessage: string }>("sendPoll", {
      body: { chatId: chatId(to), message: poll.name.slice(0, 255), options: poll.options.map((o) => ({ optionName: o })), multipleAnswers: false },
    });
    ids.push(result.idMessage);
  }
  return ids;
}

// ── State, QR code, logout ────────────────────────────────────────────

export interface GreenStatus {
  state: "connected" | "disconnected" | "qr";
  qr?: string;
  phone?: string;
  detail?: string;
}

const STATE_DETAIL: Record<string, string> = {
  sleepMode: "הטלפון של הבוט כבוי או בלי אינטרנט.",
  starting: "Green API מפעיל את המופע (עד 5 דקות).",
  blocked: "WhatsApp חסם את מספר הבוט.",
  yellowCard: "WhatsApp הגביל זמנית את מספר הבוט (חשד לספאם). המתינו ושלחו פחות.",
  suspended: "המופע ב-Green API מושהה. בדקו את התשלום בקונסולה.",
};

let phone = "";

export async function greenStatus(): Promise<GreenStatus> {
  const { stateInstance } = await green<{ stateInstance: string }>("getStateInstance");
  if (stateInstance === "authorized") {
    if (!phone) phone = phoneOf((await green<{ wid?: string }>("getSettings")).wid);
    return { state: "connected", phone };
  }
  phone = "";
  if (stateInstance === "notAuthorized") {
    const qr = await green<{ type: string; message: string }>("qr");
    if (qr.type === "qrCode") return { state: "qr", qr: `data:image/png;base64,${qr.message}` };
    if (qr.type === "alreadyLogged") return { state: "connected" };
    return { state: "disconnected", detail: "ממתין לקוד QR…" };
  }
  return { state: "disconnected", detail: STATE_DETAIL[stateInstance] ?? `מצב המופע: ${stateInstance}` };
}

export async function greenLogout(): Promise<void> {
  await green("logout");
  phone = "";
}

// ── Incoming notifications ────────────────────────────────────────────

export type GreenEvent =
  | { type: "text"; id: string; from: string; text: string; quotedId?: string }
  | { type: "file"; id: string; from: string; kind: "image" | "document" | "audio" | "video"; url: string; mime: string; fileName: string; caption: string }
  | { type: "status"; messageId: string; status: string };

interface Notification {
  typeWebhook?: string;
  idMessage?: string;
  status?: string;
  senderData?: { chatId?: string; sender?: string };
  messageData?: {
    typeMessage?: string;
    textMessageData?: { textMessage?: string };
    extendedTextMessageData?: { text?: string; stanzaId?: string };
    quotedMessage?: { stanzaId?: string };
    pollMessageData?: { stanzaId?: string; votes?: { optionName: string; optionVoters?: string[] }[] };
    fileMessageData?: { downloadUrl?: string; caption?: string; fileName?: string; mimeType?: string };
  };
}

const FILE_KINDS: Record<string, "image" | "document" | "audio" | "video"> = {
  imageMessage: "image",
  documentMessage: "document",
  audioMessage: "audio",
  videoMessage: "video",
};

/** Turns a Green API notification into a Fetch event. Groups and unknown types are skipped. */
export function parseNotification(body: Notification): GreenEvent | null {
  if (body.typeWebhook === "outgoingMessageStatus" && body.idMessage && body.status) {
    return { type: "status", messageId: body.idMessage, status: body.status };
  }
  if (body.typeWebhook !== "incomingMessageReceived" || !body.idMessage) return null;
  const chat = body.senderData?.chatId ?? "";
  const from = phoneOf(chat) || phoneOf(body.senderData?.sender);
  if (!from || chat.endsWith("@g.us")) return null;
  const data = body.messageData ?? {};
  const id = body.idMessage;
  const quotedId = data.extendedTextMessageData?.stanzaId || data.quotedMessage?.stanzaId || undefined;
  switch (data.typeMessage) {
    case "textMessage":
      return { type: "text", id, from, text: data.textMessageData?.textMessage ?? "" };
    case "extendedTextMessage":
    case "quotedMessage":
    case "reactionMessage": {
      // A reaction (for example 👍 on the order message) counts as a short reply to that message.
      const text = data.extendedTextMessageData?.text ?? "";
      return text ? { type: "text", id, from, text, quotedId } : null;
    }
    case "pollUpdateMessage": {
      // A tap on a poll option: the option is the answer, as a reply to the poll message.
      const vote = data.pollMessageData?.votes?.find((v) => v.optionVoters?.some((voter) => phoneOf(voter) === from));
      return vote ? { type: "text", id, from, text: vote.optionName, quotedId: data.pollMessageData?.stanzaId } : null;
    }
    default: {
      const kind = FILE_KINDS[data.typeMessage ?? ""];
      const file = data.fileMessageData;
      if (!kind || !file?.downloadUrl) return null;
      return { type: "file", id, from, kind, url: file.downloadUrl, mime: file.mimeType ?? "", fileName: file.fileName ?? "", caption: file.caption ?? "" };
    }
  }
}

/** Makes sure Green API keeps notifications for us (no webhook URL; incoming, poll and status events on). */
async function ensureSettings(log: FastifyBaseLogger): Promise<void> {
  const settings = await green<Record<string, string>>("getSettings");
  phone = phoneOf(settings.wid) || phone;
  const wanted = { webhookUrl: "", incomingWebhook: "yes", pollMessageWebhook: "yes", outgoingWebhook: "yes" };
  const wrong = Object.entries(wanted).filter(([key, value]) => (settings[key] ?? "") !== value);
  if (wrong.length === 0) return;
  // setSettings restarts the instance (up to 5 minutes), so it runs only when something is wrong.
  await green("setSettings", { body: wanted });
  log.info({ changed: wrong.map(([key]) => key) }, "Green API settings updated");
}

/** Reads notifications one by one until stopped. Each one is deleted after the handler runs. */
export function startGreenReceiver(log: FastifyBaseLogger, handle: (event: GreenEvent) => Promise<void>): () => void {
  let running = true;
  const seen: string[] = [];
  void (async () => {
    let backoff = 5_000;
    let settingsOk = false;
    while (running) {
      try {
        if (!settingsOk) {
          await ensureSettings(log);
          settingsOk = true;
        }
        const note = await green<{ receiptId: number; body: Notification } | null>("receiveNotification", { suffix: "?receiveTimeout=20", timeoutMs: 35_000 });
        backoff = 5_000;
        if (!note?.receiptId) continue;
        try {
          const event = parseNotification(note.body);
          const key = event?.type === "status" ? `${event.messageId}:${event.status}` : event?.id;
          if (event && key && !seen.includes(key)) {
            seen.push(key);
            if (seen.length > 500) seen.shift();
            await handle(event);
          }
        } catch (error) {
          log.error({ err: error, type: note.body?.typeWebhook }, "Green API event failed");
        }
        await green("deleteNotification", { httpMethod: "DELETE", suffix: `/${note.receiptId}` });
      } catch (error) {
        log.warn({ err: error instanceof Error ? error.message : String(error) }, "Green API receive failed");
        await new Promise((r) => setTimeout(r, backoff));
        backoff = Math.min(backoff * 2, 60_000);
      }
    }
  })();
  return () => {
    running = false;
  };
}
