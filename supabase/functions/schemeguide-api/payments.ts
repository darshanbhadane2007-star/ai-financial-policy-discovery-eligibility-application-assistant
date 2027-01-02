import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";

export const LEGAL_DISCLAIMER =
  "Service fee paid directly to SchemeGuide for application assistance, not a government fee. Final scheme eligibility and benefit approval are determined solely by the respective government department.";

interface QuoteItem {
  description: string;
  amountPaise: number;
  category: string;
}

interface ServicePackage {
  serviceId: string;
  title: string;
  description: string;
  items: QuoteItem[];
  gstRate: number;
}

const SERVICE_CATALOGUE: Record<string, ServicePackage> = {
  application_assistance_standard: {
    serviceId: "application_assistance_standard",
    title: "Full Application Preparation & Verification",
    description: "Document verification, eligibility audit, and official portal filing guidance.",
    items: [
      { description: "Document Verification & Eligibility Audit", amountPaise: 29900, category: "VERIFICATION" },
      { description: "Scheme Portal Form Filing & Submission Assistance", amountPaise: 49900, category: "FILING" },
    ],
    gstRate: 0.18,
  },
  document_verification_only: {
    serviceId: "document_verification_only",
    title: "Document Readiness & Eligibility Audit",
    description: "Detailed review of uploaded supporting documents against scheme rules.",
    items: [
      { description: "Document Verification & Eligibility Audit", amountPaise: 29900, category: "VERIFICATION" },
    ],
    gstRate: 0.18,
  },
};

const DEFAULT_SERVICE_ID = "application_assistance_standard";
const TERMINAL_REFUND_STATES = new Set(["REFUNDED", "PARTIALLY_REFUNDED", "REFUND_PENDING"]);
const RZP_API_BASE = "https://api.razorpay.com/v1";

type JsonFn = (data: unknown, status?: number, reqId?: string) => Response;

class PayErr extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 400, code = "PAYMENT_ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const formatPaise = (p: number) => `₹${(p / 100).toFixed(2)}`;

function resolvePkg(serviceId?: string): ServicePackage {
  if (serviceId === undefined || serviceId === "") {
    return SERVICE_CATALOGUE[DEFAULT_SERVICE_ID];
  }
  if (Object.prototype.hasOwnProperty.call(SERVICE_CATALOGUE, serviceId)) {
    return SERVICE_CATALOGUE[serviceId];
  }
  throw new PayErr(`Unknown serviceId: ${serviceId}`, 400, "INVALID_SERVICE_ID");
}

function calcTotals(pkg: ServicePackage) {
  const subtotalPaise = pkg.items.reduce((s, i) => s + i.amountPaise, 0);
  const taxPaise = Math.round(subtotalPaise * pkg.gstRate);
  return { subtotalPaise, taxPaise, totalPaise: subtotalPaise + taxPaise };
}

function getEnv() {
  const keyId = (Deno.env.get("RAZORPAY_KEY_ID") ?? "").trim();
  const keySecret = (Deno.env.get("RAZORPAY_KEY_SECRET") ?? "").trim();
  const webhookSecret = (Deno.env.get("RAZORPAY_WEBHOOK_SECRET") ?? "").trim();
  const modeRaw = (Deno.env.get("RAZORPAY_MODE") ?? "test").trim().toLowerCase();
  const mode: "test" | "live" = modeRaw === "live" ? "live" : "test";
  return { keyId, keySecret, webhookSecret, mode };
}

function assertRazorpayReady(env: ReturnType<typeof getEnv>) {
  if (!env.keyId || !env.keySecret) {
    throw new PayErr(
      "Razorpay API credentials are not configured on the backend yet. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Supabase Edge Function secrets.",
      503,
      "GATEWAY_UNCONFIGURED",
    );
  }
  if (env.mode === "test" && env.keyId.startsWith("rzp_live_")) {
    throw new PayErr("Refusing to use a live Razorpay key while RAZORPAY_MODE=test", 500, "KEY_MODE_MISMATCH");
  }
  if (env.mode === "live" && env.keyId.startsWith("rzp_test_")) {
    throw new PayErr("Refusing to use a test Razorpay key while RAZORPAY_MODE=live", 500, "KEY_MODE_MISMATCH");
  }
}

async function hmacSha256Hex(secret: string, data: Uint8Array | string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const bytes = typeof data === "string" ? enc.encode(data) : data;
  const sig = await crypto.subtle.sign("HMAC", key, bytes);
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const x = a.trim().toLowerCase();
  const y = b.trim().toLowerCase();
  if (!x || !y || x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

async function rzpFetch(path: string, env: ReturnType<typeof getEnv>, init?: RequestInit) {
  const auth = btoa(`${env.keyId}:${env.keySecret}`);
  const res = await fetch(`${RZP_API_BASE}${path}`, {
    ...init,
    signal: init?.signal ?? AbortSignal.timeout(10_000),
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const body = await res.json().catch(() => null) as Record<string, unknown> | null;
  if (!res.ok) {
    const errObj = body?.error as { description?: string } | undefined;
    throw new PayErr(
      errObj?.description || `Razorpay API request failed (HTTP ${res.status})`,
      res.status >= 400 && res.status < 500 ? 400 : 502,
      "RAZORPAY_API_ERROR",
    );
  }
  return body ?? {};
}

function getServiceClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !serviceKey) {
    throw new PayErr("Payment database credentials are not configured", 503, "DB_UNCONFIGURED");
  }
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

async function requireUser(req: Request): Promise<{ id: string; email?: string }> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new PayErr("Authentication required", 401, "UNAUTHORIZED");
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const client = createClient(url, anon, { auth: { persistSession: false } });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) throw new PayErr("Invalid or expired session token", 401, "UNAUTHORIZED");
  return { id: data.user.id, email: data.user.email };
}

const mapApp = (r: Record<string, any>) => ({
  id: r.id,
  userId: r.user_id,
  schemeId: r.scheme_id,
  caseId: r.case_id || undefined,
  applicationStatus: r.application_status,
  serviceRequired: r.service_required,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const mapQuote = (r: Record<string, any>) => ({
  id: r.id,
  applicationId: r.application_id,
  userId: r.user_id,
  items: Array.isArray(r.items) ? r.items : [],
  subtotalPaise: Number(r.subtotal_paise),
  taxPaise: Number(r.tax_paise),
  totalPaise: Number(r.total_paise),
  currency: r.currency || "INR",
  status: r.status,
  approvedAt: r.approved_at || undefined,
  expiresAt: r.expires_at,
  createdAt: r.created_at,
});

const mapPayment = (r: Record<string, any>) => ({
  id: r.id,
  applicationId: r.application_id,
  quoteId: r.quote_id,
  userId: r.user_id,
  serviceId: r.service_id || undefined,
  internalOrderRef: r.internal_order_ref || undefined,
  gateway: r.gateway || "RAZORPAY",
  razorpayOrderId: r.razorpay_order_id,
  razorpayPaymentId: r.razorpay_payment_id || undefined,
  amountPaise: Number(r.amount_paise),
  currency: r.currency || "INR",
  providerStatus: r.provider_status || undefined,
  status: r.status,
  refundStatus: r.refund_status || "NONE",
  refundedAmountPaise: Number(r.refunded_amount_paise || 0),
  razorpaySignatureVerified: Boolean(r.razorpay_signature_verified),
  mode: r.mode === "live" ? "live" : "test",
  receiptNumber: r.receipt_number || undefined,
  paymentMethod: r.payment_method || undefined,
  verifiedAt: r.verified_at || undefined,
  capturedAt: r.captured_at || undefined,
  orderPaidAt: r.order_paid_at || undefined,
  failureReason: r.failure_reason || undefined,
  metadata: r.metadata && typeof r.metadata === "object" ? r.metadata : undefined,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const mapRefund = (r: Record<string, any>) => ({
  id: r.id,
  paymentId: r.payment_id,
  razorpayRefundId: r.razorpay_refund_id || undefined,
  razorpayPaymentId: r.razorpay_payment_id || undefined,
  amountPaise: Number(r.amount_paise),
  currency: r.currency || "INR",
  status: r.status,
  reason: r.reason || undefined,
  idempotencyKey: r.idempotency_key || undefined,
  initiatedBy: r.initiated_by,
  providerStatus: r.provider_status || undefined,
  errorMessage: r.error_message || undefined,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

function buildReceipt(p: ReturnType<typeof mapPayment>, q?: ReturnType<typeof mapQuote>, app?: ReturnType<typeof mapApp>) {
  return {
    receiptNumber: p.receiptNumber || p.id,
    paymentId: p.id,
    internalOrderRef: p.internalOrderRef,
    applicationId: p.applicationId,
    quoteId: p.quoteId,
    schemeId: app?.schemeId || (p.metadata?.schemeId as string | undefined) || "",
    gateway: "RAZORPAY",
    razorpayOrderId: p.razorpayOrderId,
    razorpayPaymentId: p.razorpayPaymentId,
    paymentMethod: p.paymentMethod,
    mode: p.mode,
    paymentStatus: p.status,
    refundStatus: p.refundStatus,
    refundedAmountPaise: p.refundedAmountPaise,
    amountPaise: p.amountPaise,
    amountInr: formatPaise(p.amountPaise),
    currency: "INR",
    items: q?.items ?? [],
    subtotalPaise: q?.subtotalPaise ?? p.amountPaise,
    taxPaise: q?.taxPaise ?? 0,
    totalPaise: q?.totalPaise ?? p.amountPaise,
    verifiedAt: p.verifiedAt,
    capturedAt: p.capturedAt,
    legalDisclaimer: LEGAL_DISCLAIMER,
  };
}

async function audit(db: SupabaseClient, entry: { paymentId?: string; actorId: string; actorRole: string; action: string; details?: Record<string, unknown> }) {
  await db.from("payment_audit_logs").insert({
    id: `aud_${crypto.randomUUID()}`,
    payment_id: entry.paymentId ?? null,
    actor_id: entry.actorId,
    actor_role: entry.actorRole,
    action: entry.action,
    details: entry.details ?? {},
  }).then(() => {}, () => {});
}

export async function handlePaymentRoute(
  req: Request,
  path: string,
  reqId: string,
  json: JsonFn,
): Promise<Response | null> {
  const norm = path.replace(/^\/api\/v1(?=\/(?:payments|applications|quotes)\b)/, "");
  const isPaymentPath =
    norm.startsWith("/payments") || norm.startsWith("/applications") || norm.startsWith("/quotes");
  if (!isPaymentPath) return null;

  try {
    // Public catalog
    if (req.method === "GET" && norm === "/payments/services") {
      const services = Object.values(SERVICE_CATALOGUE).map((pkg) => ({
        serviceId: pkg.serviceId,
        title: pkg.title,
        description: pkg.description,
        items: pkg.items,
        ...calcTotals(pkg),
        currency: "INR",
      }));
      return json({ services }, 200, reqId);
    }

    // Razorpay webhook (raw body HMAC-SHA256 verification before JSON parsing)
    if (req.method === "POST" && norm === "/payments/razorpay/webhook") {
      const env = getEnv();
      if (!env.webhookSecret) {
        throw new PayErr("Razorpay webhook secret is not configured", 503, "WEBHOOK_UNCONFIGURED");
      }
      const sig = req.headers.get("x-razorpay-signature") ?? "";
      if (!sig) throw new PayErr("Missing X-Razorpay-Signature header", 400, "MISSING_WEBHOOK_SIGNATURE");

      const contentLen = Number(req.headers.get("content-length") ?? "0");
      if (Number.isFinite(contentLen) && contentLen > 1_048_576) {
        throw new PayErr("Webhook payload exceeds 1 MiB limit", 413, "PAYLOAD_TOO_LARGE");
      }
      const rawBytes = new Uint8Array(await req.arrayBuffer());
      if (rawBytes.byteLength > 1_048_576) {
        throw new PayErr("Webhook payload exceeds 1 MiB limit", 413, "PAYLOAD_TOO_LARGE");
      }
      const expected = await hmacSha256Hex(env.webhookSecret, rawBytes);
      if (!timingSafeEqualStr(expected, sig)) {
        throw new PayErr("Invalid Razorpay webhook signature", 400, "INVALID_WEBHOOK_SIGNATURE");
      }

      const rawText = new TextDecoder().decode(rawBytes);
      let event: Record<string, any>;
      try {
        event = JSON.parse(rawText);
      } catch {
        throw new PayErr("Malformed webhook JSON body", 400, "MALFORMED_WEBHOOK_BODY");
      }

      const eventType = String(event.event ?? "unknown");
      const hashHex = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", rawBytes)), (b) => b.toString(16).padStart(2, "0")).join("");
      const eventId = String(req.headers.get("x-razorpay-event-id") || event.id || `rzp_sha256:${hashHex}`);

      const db = getServiceClient();
      const { data: existingEvt } = await db.from("payment_webhook_events").select("id").eq("event_id", eventId).maybeSingle();
      if (existingEvt) {
        return json({ status: "ok", processed: false, eventId, eventType, reason: "Duplicate event already processed" }, 200, reqId);
      }

      const payEnt = event.payload?.payment?.entity;
      const ordEnt = event.payload?.order?.entity;
      const refEnt = event.payload?.refund?.entity;
      const rzpOrderId: string | undefined = payEnt?.order_id || ordEnt?.id || undefined;
      const rzpPaymentId: string | undefined = payEnt?.id || refEnt?.payment_id || undefined;

      const { data: payRow } = rzpOrderId
        ? await db.from("payments").select("*").eq("razorpay_order_id", rzpOrderId).maybeSingle()
        : rzpPaymentId
        ? await db.from("payments").select("*").eq("razorpay_payment_id", rzpPaymentId).maybeSingle()
        : { data: null };

      const now = new Date().toISOString();
      if (payRow && (eventType === "payment.captured" || eventType === "order.paid")) {
        const amt = Number(eventType === "order.paid" ? (ordEnt?.amount_paid ?? ordEnt?.amount ?? payEnt?.amount) : payEnt?.amount);
        const cur = eventType === "order.paid" ? (ordEnt?.currency ?? payEnt?.currency) : payEnt?.currency;
        if (!Number.isFinite(amt) || amt !== Number(payRow.amount_paise)) {
          throw new PayErr("Webhook amount mismatch", 400, "WEBHOOK_AMOUNT_MISMATCH");
        }
        if (cur !== undefined && cur !== "INR") {
          throw new PayErr("Webhook currency mismatch", 400, "WEBHOOK_CURRENCY_MISMATCH");
        }
        if (!TERMINAL_REFUND_STATES.has(String(payRow.status))) {
          await db.from("payments").update({
            status: "CAPTURED",
            provider_status: String(payEnt?.status || (eventType === "order.paid" ? "paid" : "captured")),
            razorpay_payment_id: rzpPaymentId || payRow.razorpay_payment_id,
            payment_method: payEnt?.method ? String(payEnt.method) : payRow.payment_method,
            verified_at: payRow.verified_at || now,
            captured_at: payRow.captured_at || now,
            order_paid_at: eventType === "order.paid" ? now : (payRow.order_paid_at || now),
            updated_at: now,
          }).eq("id", payRow.id);
          await db.from("service_quotes").update({ status: "PAID" }).eq("id", payRow.quote_id);
          await db.from("customer_applications").update({ application_status: "PAID", updated_at: now }).eq("id", payRow.application_id);
        }
      } else if (payRow && eventType === "payment.authorized" && payRow.status !== "CAPTURED" && !TERMINAL_REFUND_STATES.has(String(payRow.status))) {
        await db.from("payments").update({
          status: "AUTHORIZED",
          provider_status: "authorized",
          razorpay_payment_id: rzpPaymentId || payRow.razorpay_payment_id,
          payment_method: payEnt?.method ? String(payEnt.method) : payRow.payment_method,
          updated_at: now,
        }).eq("id", payRow.id);
      } else if (payRow && eventType === "payment.failed" && payRow.status !== "CAPTURED" && !TERMINAL_REFUND_STATES.has(String(payRow.status))) {
        await db.from("payments").update({
          status: "FAILED",
          provider_status: "failed",
          failure_reason: String(payEnt?.error_description || event.reason || "Payment failed at Razorpay"),
          updated_at: now,
        }).eq("id", payRow.id);
      } else if (payRow && refEnt && eventType === "refund.processed") {
        const rAmount = Number(refEnt.amount ?? 0);
        if (!Number.isFinite(rAmount) || !Number.isInteger(rAmount) || rAmount <= 0) {
          throw new PayErr("Invalid webhook refund amount", 400, "INVALID_WEBHOOK_REFUND_AMOUNT");
        }
        await db.from("payment_refunds").upsert({
          id: `ref_${crypto.randomUUID()}`,
          payment_id: payRow.id,
          razorpay_refund_id: String(refEnt.id),
          razorpay_payment_id: rzpPaymentId || payRow.razorpay_payment_id,
          amount_paise: rAmount,
          currency: "INR",
          status: "PROCESSED",
          initiated_by: "webhook",
          provider_status: "processed",
          created_at: now,
          updated_at: now,
        }, { onConflict: "razorpay_refund_id" });
        const { data: refs } = await db.from("payment_refunds").select("amount_paise").eq("payment_id", payRow.id).eq("status", "PROCESSED");
        const totalRef = (refs ?? []).reduce((s, x) => s + Number(x.amount_paise || 0), 0);
        const nextStatus = totalRef >= Number(payRow.amount_paise) ? "REFUNDED" : "PARTIALLY_REFUNDED";
        await db.from("payments").update({
          refunded_amount_paise: Math.min(totalRef, Number(payRow.amount_paise)),
          refund_status: nextStatus,
          status: nextStatus,
          updated_at: now,
        }).eq("id", payRow.id);
      }

      const { error: whErr } = await db.from("payment_webhook_events").insert({
        id: `whe_${crypto.randomUUID()}`,
        event_id: eventId,
        event_type: eventType,
        payment_order_id: rzpOrderId ?? null,
        razorpay_payment_id: rzpPaymentId ?? null,
        payload: event,
        processing_status: "PROCESSED",
        received_at: now,
        processed_at: now,
      });
      if (whErr && whErr.code !== "23505") throw new PayErr("Failed to record webhook event", 500, "DB_ERROR");
      await audit(db, { paymentId: payRow?.id, actorId: "razorpay-webhook", actorRole: "webhook", action: `WEBHOOK_${eventType.toUpperCase().replace(/\./g, "_")}`, details: { eventId, rzpOrderId, rzpPaymentId } });
      return json({ status: "ok", processed: true, eventId, eventType }, 200, reqId);
    }

    // All remaining payment/application/quote routes require an authenticated Supabase user
    const user = await requireUser(req);
    const db = getServiceClient();

    if (req.method === "POST" && norm === "/applications") {
      const body = await req.json().catch(() => null) as Record<string, unknown> | null;
      const schemeId = typeof body?.schemeId === "string" ? body.schemeId.trim() : "";
      if (!schemeId || schemeId.length > 120) throw new PayErr("Valid schemeId string is required", 400, "INVALID_SCHEME_ID");

      const pkg = resolvePkg(typeof body?.serviceId === "string" ? body.serviceId.trim() : undefined);
      const { subtotalPaise, taxPaise, totalPaise } = calcTotals(pkg);
      const now = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const appId = `app_${crypto.randomUUID()}`;
      const quoteId = `quote_${crypto.randomUUID()}`;
      const appRow = {
        id: appId,
        user_id: user.id,
        scheme_id: schemeId,
        case_id: typeof body?.caseId === "string" ? body.caseId.trim() : null,
        application_status: "QUOTED",
        service_required: typeof body?.serviceRequired === "string" ? body.serviceRequired.trim().slice(0, 200) : pkg.title,
        created_at: now,
        updated_at: now,
      };
      const quoteRow = {
        id: quoteId,
        application_id: appId,
        user_id: user.id,
        items: pkg.items,
        subtotal_paise: subtotalPaise,
        tax_paise: taxPaise,
        total_paise: totalPaise,
        currency: "INR",
        status: "ISSUED",
        expires_at: expiresAt,
        created_at: now,
      };
      const { error: aErr } = await db.from("customer_applications").insert(appRow);
      if (aErr) throw new PayErr("Unable to create application", 500, "DB_ERROR");
      const { error: qErr } = await db.from("service_quotes").insert(quoteRow);
      if (qErr) throw new PayErr("Unable to create quote", 500, "DB_ERROR");
      return json({ application: mapApp(appRow), quote: mapQuote(quoteRow) }, 201, reqId);
    }

    const getQuoteMatch = norm.match(/^\/applications\/([^/]+)\/quote$/);
    if (req.method === "GET" && getQuoteMatch) {
      let appId = "";
      try {
        appId = decodeURIComponent(getQuoteMatch[1]).trim();
      } catch {
        throw new PayErr("Invalid application ID encoding", 400, "INVALID_APPLICATION_ID");
      }
      if (!/^[a-zA-Z0-9_-]{4,128}$/.test(appId)) {
        throw new PayErr("Invalid application ID format", 400, "INVALID_APPLICATION_ID");
      }
      const { data } = await db.from("service_quotes").select("*").eq("application_id", appId).eq("user_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!data) throw new PayErr("Service quote not found or access denied", 404, "QUOTE_NOT_FOUND");
      return json(mapQuote(data), 200, reqId);
    }

    const approveMatch = norm.match(/^\/quotes\/([^/]+)\/approve$/);
    if (req.method === "POST" && approveMatch) {
      let quoteId = "";
      try {
        quoteId = decodeURIComponent(approveMatch[1]).trim();
      } catch {
        throw new PayErr("Invalid quote ID encoding", 400, "INVALID_QUOTE_ID");
      }
      if (!/^[a-zA-Z0-9_-]{4,128}$/.test(quoteId)) {
        throw new PayErr("Invalid quote ID format", 400, "INVALID_QUOTE_ID");
      }
      const { data: q } = await db.from("service_quotes").select("*").eq("id", quoteId).eq("user_id", user.id).maybeSingle();
      if (!q) throw new PayErr("Quote not found or access denied", 404, "QUOTE_NOT_FOUND");
      if (new Date(String(q.expires_at)).getTime() < Date.now()) throw new PayErr("Quote has expired", 400, "QUOTE_EXPIRED");
      if (q.status === "PAID") throw new PayErr("Quote is already paid", 409, "QUOTE_ALREADY_PAID");
      if (q.status === "APPROVED") return json(mapQuote(q), 200, reqId);
      const now = new Date().toISOString();
      await db.from("service_quotes").update({ status: "APPROVED", approved_at: now }).eq("id", quoteId).eq("user_id", user.id);
      await db.from("customer_applications").update({ application_status: "PAYMENT_PENDING", updated_at: now }).eq("id", q.application_id).eq("user_id", user.id);
      return json(mapQuote({ ...q, status: "APPROVED", approved_at: now }), 200, reqId);
    }

    if (req.method === "POST" && norm === "/payments/razorpay/create-order") {
      const env = getEnv();
      assertRazorpayReady(env);
      const body = await req.json().catch(() => null) as Record<string, unknown> | null;
      const pkg = resolvePkg(typeof body?.serviceId === "string" ? body.serviceId.trim() : undefined);
      let quoteRow: Record<string, any> | null = null;
      let schemeId = typeof body?.schemeId === "string" ? body.schemeId.trim() : "";

      if (typeof body?.quoteId === "string" && body.quoteId.trim()) {
        const { data } = await db.from("service_quotes").select("*").eq("id", body.quoteId.trim()).eq("user_id", user.id).maybeSingle();
        if (!data) throw new PayErr("Quote not found or access denied", 404, "QUOTE_NOT_FOUND");
        if (data.status !== "APPROVED") throw new PayErr("Please approve the quote before payment", 400, "QUOTE_NOT_APPROVED");
        quoteRow = data;
      } else {
        if (!schemeId || schemeId.length > 120) throw new PayErr("Valid quoteId or schemeId is required", 400, "MISSING_QUOTE_OR_SCHEME");
        const { subtotalPaise, taxPaise, totalPaise } = calcTotals(pkg);
        const now = new Date().toISOString();
        const appId = `app_${crypto.randomUUID()}`;
        const qId = `quote_${crypto.randomUUID()}`;
        await db.from("customer_applications").insert({ id: appId, user_id: user.id, scheme_id: schemeId, application_status: "PAYMENT_PENDING", service_required: pkg.title, created_at: now, updated_at: now });
        quoteRow = { id: qId, application_id: appId, user_id: user.id, items: pkg.items, subtotal_paise: subtotalPaise, tax_paise: taxPaise, total_paise: totalPaise, currency: "INR", status: "APPROVED", approved_at: now, expires_at: new Date(Date.now() + 7 * 86400_000).toISOString(), created_at: now };
        await db.from("service_quotes").insert(quoteRow);
      }

      const amountPaise = Number(quoteRow.total_paise);
      if (!Number.isInteger(amountPaise) || amountPaise < 100) throw new PayErr("Invalid order amount", 400, "INVALID_AMOUNT");
      const internalOrderRef = `sg_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
      const receiptNumber = `SG-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

      const rzpOrder = await rzpFetch("/orders", env, {
        method: "POST",
        body: JSON.stringify({
          amount: amountPaise,
          currency: "INR",
          receipt: internalOrderRef.slice(0, 40),
          notes: { internal_order_ref: internalOrderRef, quote_id: quoteRow.id, application_id: quoteRow.application_id, service_id: pkg.serviceId, user_id: user.id, mode: env.mode },
        }),
      });
      const razorpayOrderId = String(rzpOrder.id || "");
      const now = new Date().toISOString();
      const payRow = {
        id: `pay_${crypto.randomUUID()}`,
        application_id: quoteRow.application_id,
        quote_id: quoteRow.id,
        user_id: user.id,
        service_id: pkg.serviceId,
        internal_order_ref: internalOrderRef,
        gateway: "RAZORPAY",
        razorpay_order_id: razorpayOrderId,
        amount_paise: amountPaise,
        currency: "INR",
        provider_status: String(rzpOrder.status || "created"),
        status: "CREATED",
        refund_status: "NONE",
        refunded_amount_paise: 0,
        razorpay_signature_verified: false,
        mode: env.mode,
        receipt_number: receiptNumber,
        metadata: { schemeId, serviceTitle: pkg.title },
        created_at: now,
        updated_at: now,
      };
      const { error: pErr } = await db.from("payments").insert(payRow);
      if (pErr) throw new PayErr("Unable to persist payment order", 500, "DB_ERROR");
      await audit(db, { paymentId: payRow.id, actorId: user.id, actorRole: "user", action: "ORDER_CREATED", details: { razorpayOrderId, amountPaise, mode: env.mode } });

      return json({
        paymentId: payRow.id,
        internalOrderRef,
        razorpayOrderId,
        orderId: razorpayOrderId,
        amount: amountPaise,
        amountPaise,
        currency: "INR",
        keyId: env.keyId,
        mode: env.mode,
        merchantName: "SchemeGuide",
        description: `${pkg.title} (Service Fee)`,
        quoteId: quoteRow.id,
        applicationId: quoteRow.application_id,
        serviceId: pkg.serviceId,
        quote: mapQuote(quoteRow),
      }, 201, reqId);
    }

    if (req.method === "POST" && norm === "/payments/razorpay/verify") {
      const env = getEnv();
      assertRazorpayReady(env);
      const body = await req.json().catch(() => null) as Record<string, unknown> | null;
      const orderId = String(body?.orderId || body?.razorpay_order_id || "").trim();
      const rzpOrderId = body?.razorpay_order_id ? String(body.razorpay_order_id).trim() : undefined;
      const rzpPaymentId = String(body?.razorpay_payment_id || body?.paymentId || "").trim();
      const rzpSignature = String(body?.razorpay_signature || body?.signature || "").trim();
      if (!orderId || !rzpPaymentId || !rzpSignature) {
        throw new PayErr("orderId, razorpay_payment_id, and razorpay_signature are required", 400, "MISSING_VERIFICATION_FIELDS");
      }

      const { data: payRow } = await db.from("payments").select("*").eq("razorpay_order_id", orderId).eq("user_id", user.id).maybeSingle();
      if (!payRow) throw new PayErr("Payment order not found or access denied", 404, "PAYMENT_NOT_FOUND");
      if (rzpOrderId && rzpOrderId !== payRow.razorpay_order_id) throw new PayErr("Order ID mismatch", 400, "ORDER_MISMATCH");
      if (TERMINAL_REFUND_STATES.has(String(payRow.status))) throw new PayErr("Payment already refunded", 409, "PAYMENT_ALREADY_REFUNDED");

      if (payRow.status === "CAPTURED") {
        const [{ data: q }, { data: a }] = await Promise.all([
          db.from("service_quotes").select("*").eq("id", payRow.quote_id).maybeSingle(),
          db.from("customer_applications").select("*").eq("id", payRow.application_id).maybeSingle(),
        ]);
        return json({ success: true, receipt: buildReceipt(mapPayment(payRow), q ? mapQuote(q) : undefined, a ? mapApp(a) : undefined) }, 200, reqId);
      }

      const expected = await hmacSha256Hex(env.keySecret, `${payRow.razorpay_order_id}|${rzpPaymentId}`);
      if (!timingSafeEqualStr(expected, rzpSignature)) {
        const now = new Date().toISOString();
        await db.from("payments").update({ status: "FAILED", failure_reason: "Invalid Razorpay payment signature", updated_at: now }).eq("id", payRow.id);
        await audit(db, { paymentId: payRow.id, actorId: user.id, actorRole: "user", action: "SIGNATURE_VERIFICATION_FAILED", details: { rzpOrderId: payRow.razorpay_order_id, rzpPaymentId } });
        throw new PayErr("Invalid payment signature", 400, "INVALID_SIGNATURE");
      }

      const fetched = await rzpFetch(`/payments/${encodeURIComponent(rzpPaymentId)}`, env);
      if (String(fetched.order_id || "") !== payRow.razorpay_order_id) throw new PayErr("Payment does not belong to this order", 400, "ORDER_MISMATCH");
      if (Number(fetched.amount) !== Number(payRow.amount_paise)) throw new PayErr("Payment amount mismatch", 400, "AMOUNT_MISMATCH");
      if (String(fetched.currency || "") !== "INR") throw new PayErr("Payment currency must be INR", 400, "CURRENCY_MISMATCH");

      const now = new Date().toISOString();
      const providerStatus = String(fetched.status || "");
      const method = fetched.method ? String(fetched.method) : payRow.payment_method;
      if (providerStatus === "authorized") {
        await db.from("payments").update({ status: "AUTHORIZED", razorpay_payment_id: rzpPaymentId, razorpay_signature_verified: true, provider_status: "authorized", payment_method: method, verified_at: now, updated_at: now }).eq("id", payRow.id);
        throw new PayErr("Payment is authorized and awaiting capture confirmation from Razorpay", 202, "PAYMENT_AUTHORIZED_NOT_CAPTURED");
      }
      if (providerStatus !== "captured") throw new PayErr(`Payment is not captured yet (status: ${providerStatus})`, 400, "PAYMENT_NOT_CAPTURED");

      const updated = { ...payRow, status: "CAPTURED", razorpay_payment_id: rzpPaymentId, razorpay_signature_verified: true, provider_status: "captured", payment_method: method, verified_at: now, captured_at: now, order_paid_at: now, updated_at: now };
      await db.from("payments").update({ status: "CAPTURED", razorpay_payment_id: rzpPaymentId, razorpay_signature_verified: true, provider_status: "captured", payment_method: method, verified_at: now, captured_at: now, order_paid_at: now, updated_at: now }).eq("id", payRow.id);
      await db.from("service_quotes").update({ status: "PAID" }).eq("id", payRow.quote_id);
      await db.from("customer_applications").update({ application_status: "PAID", updated_at: now }).eq("id", payRow.application_id);
      await audit(db, { paymentId: payRow.id, actorId: user.id, actorRole: "user", action: "PAYMENT_VERIFIED_AND_CAPTURED", details: { rzpOrderId: payRow.razorpay_order_id, rzpPaymentId, method } });

      const [{ data: q }, { data: a }] = await Promise.all([
        db.from("service_quotes").select("*").eq("id", payRow.quote_id).maybeSingle(),
        db.from("customer_applications").select("*").eq("id", payRow.application_id).maybeSingle(),
      ]);
      return json({ success: true, receipt: buildReceipt(mapPayment(updated), q ? mapQuote(q) : undefined, a ? mapApp(a) : undefined) }, 200, reqId);
    }

    if (req.method === "GET" && norm === "/payments/history") {
      const [{ data: pays }, { data: apps }, { data: quotes }] = await Promise.all([
        db.from("payments").select("*").eq("user_id", user.id).order("created_at", { ascending: false }),
        db.from("customer_applications").select("*").eq("user_id", user.id).order("created_at", { ascending: false }),
        db.from("service_quotes").select("*").eq("user_id", user.id).order("created_at", { ascending: false }),
      ]);
      const pIds = (pays ?? []).map((p) => p.id);
      const { data: refs } = pIds.length > 0
        ? await db.from("payment_refunds").select("*").in("payment_id", pIds).order("created_at", { ascending: false })
        : { data: [] };
      return json({
        payments: (pays ?? []).map(mapPayment),
        applications: (apps ?? []).map(mapApp),
        quotes: (quotes ?? []).map(mapQuote),
        refunds: (refs ?? []).map(mapRefund),
      }, 200, reqId);
    }

    const statusMatch = norm.match(/^\/payments\/([^/]+)\/status$/);
    if (req.method === "GET" && statusMatch) {
      let id = "";
      try {
        id = decodeURIComponent(statusMatch[1]).trim();
      } catch {
        throw new PayErr("Invalid payment ID encoding", 400, "INVALID_PAYMENT_ID");
      }
      // Strictly validate before interpolating into PostgREST .or() filter
      if (!/^[a-zA-Z0-9_-]{4,128}$/.test(id)) {
        throw new PayErr("Invalid payment ID format", 400, "INVALID_PAYMENT_ID");
      }
      const { data: payRow } = await db
        .from("payments")
        .select("*")
        .eq("user_id", user.id)
        .or(`id.eq.${id},razorpay_order_id.eq.${id},razorpay_payment_id.eq.${id}`)
        .limit(1)
        .maybeSingle();
      if (!payRow) throw new PayErr("Payment not found or access denied", 404, "PAYMENT_NOT_FOUND");
      const { data: refs } = await db.from("payment_refunds").select("*").eq("payment_id", payRow.id).order("created_at", { ascending: false });
      const mapped = mapPayment(payRow);
      let receipt = undefined;
      if (mapped.status === "CAPTURED" || TERMINAL_REFUND_STATES.has(mapped.status)) {
        const [{ data: q }, { data: a }] = await Promise.all([
          db.from("service_quotes").select("*").eq("id", payRow.quote_id).maybeSingle(),
          db.from("customer_applications").select("*").eq("id", payRow.application_id).maybeSingle(),
        ]);
        receipt = buildReceipt(mapped, q ? mapQuote(q) : undefined, a ? mapApp(a) : undefined);
      }
      return json({ payment: mapped, receipt, refunds: (refs ?? []).map(mapRefund) }, 200, reqId);
    }

    throw new PayErr("Payment endpoint not found", 404, "NOT_FOUND");
  } catch (err) {
    if (err instanceof PayErr) {
      return json({ success: false, error: err.message, code: err.code }, err.status, reqId);
    }
    return json({ success: false, error: "Payment service error" }, 500, reqId);
  }
}
