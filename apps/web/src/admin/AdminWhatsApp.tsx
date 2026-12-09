import { formatDateTime, formatPhone } from "@fetch/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { toast } from "sonner";
import { SmartphoneIcon, SuccessIcon, WarningIcon, WhatsAppIcon } from "../components/icons.tsx";
import { Button } from "../components/ui/Button.tsx";
import { Badge, Skeleton } from "../components/ui/Feedback.tsx";
import { api, errorMessage } from "../lib/api.ts";

interface WhatsAppAdmin {
  status: { state: "connected" | "qr" | "disconnected" | "unavailable"; qr?: string; phone?: string; detail?: string };
  queue: { pending: number; failed: number; sentToday: number };
  recentFailures: { id: string; to: string; kind: string; error: string; at: string }[];
  configured: boolean;
  provider: "green" | "python" | "none";
}

/** Link the one Fetch bot number by QR code, and watch the send queue. */
export function AdminWhatsAppPage() {
  const queryClient = useQueryClient();
  const { data, isPending } = useQuery({
    queryKey: ["admin", "whatsapp"],
    queryFn: () => api<WhatsAppAdmin>("/admin/whatsapp"),
    refetchInterval: (q) => (q.state.data?.status.state === "connected" ? 15_000 : 3_000),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin", "whatsapp"] });
  const logout = useMutation({ mutationFn: () => api("/admin/whatsapp/logout", { method: "POST" }), onSuccess: refresh });
  const newQr = useMutation({
    mutationFn: () => api("/admin/whatsapp/new-qr", { method: "POST" }),
    onSuccess: () => {
      toast.success("מבקש קוד חדש…");
      setTimeout(refresh, 2_500);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const retry = useMutation({ mutationFn: () => api<{ retried: number }>("/admin/whatsapp/retry-failed", { method: "POST" }), onSuccess: refresh });

  if (isPending || !data) return <Skeleton className="h-96 rounded-3xl" />;
  const { status, queue } = data;

  return (
    <div className="max-w-4xl space-y-4">
      <h1 className="text-2xl font-extrabold md:text-3xl">בוט הוואטסאפ</h1>
      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <div className="rounded-3xl bg-white p-6 shadow-card">
          <div className="flex items-center gap-3">
            <span className="grid size-12 place-items-center rounded-2xl bg-whatsapp/15 text-whatsapp-dark">
              <WhatsAppIcon className="size-7" />
            </span>
            <div className="flex-1">
              <div className="font-bold">מספר הבוט של Fetch</div>
              <div className="text-sm text-muted">
                שולח את ההזמנות של כל העסקים{data.provider === "green" ? " · דרך Green API" : ""}
              </div>
            </div>
            {status.state === "connected" ? <Badge tone="success">מחובר</Badge> : status.state === "qr" ? <Badge tone="warning">ממתין לסריקה</Badge> : <Badge tone="danger">לא מחובר</Badge>}
          </div>

          {status.state === "connected" && (
            <div className="mt-6 space-y-4">
              <p className="flex items-center gap-2 text-lg">
                <SuccessIcon className="size-6 text-brand-500" /> מחובר כ-<b dir="ltr">{status.phone ? formatPhone(status.phone) : "—"}</b>
              </p>
              <Button variant="danger" size="sm" loading={logout.isPending} onClick={() => confirm("לנתק את מספר הבוט? הזמנות יחכו עד חיבור מחדש.") && logout.mutate()}>
                ניתוק המספר
              </Button>
            </div>
          )}
          {status.state === "qr" && status.qr && (
            <div className="mt-6 flex flex-col items-center gap-4 text-center">
              <motion.img key={status.qr} initial={{ opacity: 0.4 }} animate={{ opacity: 1 }} src={status.qr} alt="קוד QR לחיבור הבוט" className="size-64 rounded-2xl border border-line bg-white p-2" />
              <ol className="space-y-1 text-start text-sm text-ink/80">
                <li>1. בטלפון של הבוט: וואטסאפ ← הגדרות ← מכשירים מקושרים.</li>
                <li>2. "קישור מכשיר", וסרקו את הקוד.</li>
                <li>3. הקוד מתחלף לבד כל 20 שניות. אם הסריקה לא עובדת, לחצו "קוד חדש".</li>
              </ol>
              <Button variant="outline" size="sm" loading={newQr.isPending} onClick={() => newQr.mutate()}>
                קוד חדש
              </Button>
            </div>
          )}
          {(status.state === "disconnected" || status.state === "unavailable") && (
            <div className="mt-6 flex items-start gap-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
              <WarningIcon className="mt-0.5 size-5 shrink-0" />
              <span>
                {status.detail ??
                  (data.provider === "green"
                    ? "מתחבר ל-Green API… אם זה נמשך, בדקו את GREEN_API_URL, GREEN_API_ID_INSTANCE ו-GREEN_API_TOKEN בשרת."
                    : data.configured
                      ? "שירות הבוט מתחבר… אם זה נמשך, בדקו את ה-container של הבוט בשרת."
                      : "הבוט לא מוגדר בשרת (GREEN_API_ID_INSTANCE ו-GREEN_API_TOKEN).")}{" "}
                עד החיבור, ההזמנות נשמרות בתור ויישלחו אוטומטית.
                {data.configured && (
                  <Button variant="outline" size="sm" className="mt-3 block" loading={newQr.isPending} onClick={() => newQr.mutate()}>
                    קוד QR חדש
                  </Button>
                )}
              </span>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <Stat label="בתור" value={queue.pending} />
            <Stat label="נכשלו" value={queue.failed} warn={queue.failed > 0} />
            <Stat label="נשלחו היום" value={queue.sentToday} />
          </div>
          {queue.failed > 0 && (
            <Button
              variant="outline"
              className="w-full"
              loading={retry.isPending}
              onClick={() => retry.mutate(undefined, { onSuccess: (r) => toast.success(`${r.retried} הודעות חזרו לתור`), onError: (e) => toast.error(errorMessage(e)) })}
            >
              שליחה חוזרת של כל ההודעות שנכשלו
            </Button>
          )}
          <div className="rounded-3xl bg-white p-5 shadow-card">
            <h2 className="mb-3 flex items-center gap-2 font-bold">
              <SmartphoneIcon className="size-5" /> תקלות אחרונות
            </h2>
            {data.recentFailures.length === 0 ? (
              <p className="text-sm text-muted">אין תקלות.</p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {data.recentFailures.map((f) => (
                  <li key={f.id} className="py-2">
                    <div className="flex justify-between gap-2">
                      <span dir="ltr">{formatPhone(f.to)}</span>
                      <span className="text-muted">{formatDateTime(f.at)}</span>
                    </div>
                    <div className="truncate text-red-600">{f.error}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className="rounded-3xl bg-white p-4 shadow-card">
      <div className="text-sm text-muted">{label}</div>
      <div className={warn ? "mt-1 text-2xl font-extrabold text-amber-600 tabular" : "mt-1 text-2xl font-extrabold tabular"}>{value}</div>
    </div>
  );
}
