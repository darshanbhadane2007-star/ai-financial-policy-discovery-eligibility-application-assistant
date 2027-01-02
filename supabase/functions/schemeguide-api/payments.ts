import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";

export const DEFAULT_LEGAL_DISCLAIMER =
  "Service fee paid directly to SchemeGuide for optional application assistance, not a government fee. Final scheme eligibility and benefit approval are determined solely by the respective government department.";

export const DEFAULT_REFUND_POLICY =
  "Full refund available if cancelled before specialist review begins. Once document verification or filing assistance starts, refunds are evaluated pro-rata within 5-7 business days.";

const DEFAULT_SERVICE_ID = "application_assistance_standard";
const TERMINAL_REFUND_STATES = new Set(["REFUNDED", "PARTIALLY_REFUNDED", "REFUND_PENDING"]);
const RZP_API_BASE = "https://api.razorpay.com/v1";
const ID_SAFE_RE = /^[a-zA-Z0-9_-]{3,128}$/;
const SERVICE_ID_RE = /^[a-z0-9][a-z0-9_-]{2,63}$/;
const COUPON_RE = /^[A-Z0-9_-]{3,32}$/;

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

interface AuthUser {
  id: string;
  email?: string;
  role?: string;
  appRole?: string;
}

interface PaymentEnv {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  mode: "test" | "live";
  currency: "INR";
  adminUserIds: string[];
}

function getEnv(): PaymentEnv {
  const keyId = (Deno.env.get("RAZORPAY_KEY_ID") ?? "").trim();
  const keySecret = (Deno.env.get("RAZORPAY_KEY_SECRET") ?? "").trim();
  const webhookSecret = (Deno.env.get("RAZORPAY_WEBHOOK_SECRET") ?? "").trim();
  const modeRaw = (Deno.env.get("RAZORPAY_MODE") ?? "test").trim().toLowerCase();
  const mode: "test" | "live" = modeRaw === "live" ? "live" : "test";
  const adminUserIds = (Deno.env.get("ADMIN_USER_IDS") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return { keyId, keySecret, webhookSecret, mode, currency: "INR", adminUserIds };
}

function assertRazorpayReady(env: PaymentEnv) {
  if (!env.keyId || !env.keySecret) {
    throw new PayErr(
      "Razorpay API credentials are not configured on the backend yet. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Supabase Edge Function secrets, or enable FREE MODE in Admin Pricing.",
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
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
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

// ---------------------------------------------------------------------------
// Payment provider abstraction (keeps Razorpay cleanly replaceable & optional)
// ---------------------------------------------------------------------------
interface PaymentProvider {
  name: string;
  createOrder(input: { amountPaise: number; currency: "INR"; receipt: string; notes: Record<string, string> }): Promise<{ id: string; status: string }>;
  fetchPayment(paymentId: string): Promise<Record<string, unknown>>;
  fetchOrder(orderId: string): Promise<Record<string, unknown>>;
  initiateRefund(paymentId: string, input: { amountPaise: number; reason: string; notes: Record<string, string> }): Promise<{ id: string; status: string }>;
  verifyCheckoutSignature(orderId: string, paymentId: string, signature: string): Promise<boolean>;
  verifyWebhookSignature(rawBytes: Uint8Array, signature: string): Promise<boolean>;
}

function createRazorpayProvider(env: PaymentEnv): PaymentProvider {
  const rzpFetch = async (path: string, init?: RequestInit): Promise<Record<string, unknown>> => {
    assertRazorpayReady(env);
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
  };

  return {
    name: "RAZORPAY",
    async createOrder({ amountPaise, currency, receipt, notes }) {
      const r = await rzpFetch("/orders", {
        method: "POST",
        body: JSON.stringify({ amount: amountPaise, currency, receipt: receipt.slice(0, 40), notes }),
      });
      return { id: String(r.id || ""), status: String(r.status || "created") };
    },
    fetchPayment: (paymentId) => rzpFetch(`/payments/${encodeURIComponent(paymentId)}`),
    fetchOrder: (orderId) => rzpFetch(`/orders/${encodeURIComponent(orderId)}`),
    async initiateRefund(paymentId, { amountPaise, reason, notes }) {
      const r = await rzpFetch(`/payments/${encodeURIComponent(paymentId)}/refund`, {
        method: "POST",
        body: JSON.stringify({ amount: amountPaise, speed: "normal", notes: { ...notes, reason } }),
      });
      return { id: String(r.id || ""), status: String(r.status || "pending") };
    },
    async verifyCheckoutSignature(orderId, paymentId, signature) {
      assertRazorpayReady(env);
      const expected = await hmacSha256Hex(env.keySecret, `${orderId}|${paymentId}`);
      return timingSafeEqualStr(expected, signature);
    },
    async verifyWebhookSignature(rawBytes, signature) {
      if (!env.webhookSecret) throw new PayErr("Razorpay webhook secret is not configured", 503, "WEBHOOK_UNCONFIGURED");
      const expected = await hmacSha256Hex(env.webhookSecret, rawBytes);
      return timingSafeEqualStr(expected, signature);
    },
  };
}

function getServiceClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !serviceKey) throw new PayErr("Payment database credentials are not configured", 503, "DB_UNCONFIGURED");
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

async function requireUser(req: Request): Promise<AuthUser> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new PayErr("Authentication required", 401, "UNAUTHORIZED");
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const client = createClient(url, anon, { auth: { persistSession: false } });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) throw new PayErr("Invalid or expired session token", 401, "UNAUTHORIZED");
  const appMeta = (data.user.app_metadata ?? {}) as Record<string, unknown>;
  return {
    id: data.user.id,
    email: data.user.email,
    role: data.user.role,
    appRole: typeof appMeta.role === "string" ? appMeta.role : undefined,
  };
}

function isAdminUser(user: AuthUser, env: PaymentEnv): boolean {
  if (user.appRole === "admin" || user.role === "service_role") return true;
  return env.adminUserIds.includes(user.id);
}

function requireAdmin(user: AuthUser, env: PaymentEnv) {
  if (!isAdminUser(user, env)) {
    throw new PayErr("Forbidden: Administrator access required", 403, "ADMIN_REQUIRED");
  }
}

function safeDecodeId(raw: string, label: string): string {
  let id = "";
  try {
    id = decodeURIComponent(raw).trim();
  } catch {
    throw new PayErr(`Invalid ${label} encoding`, 400, "INVALID_ID");
  }
  if (!ID_SAFE_RE.test(id)) throw new PayErr(`Invalid ${label} format`, 400, "INVALID_ID");
  return id;
}

// ---------------------------------------------------------------------------
// Mappers
// ---------------------------------------------------------------------------
const mapSettings = (r: Record<string, any> | null) => ({
  freeMode: Boolean(r?.free_mode ?? false),
  paidServicesEnabled: r?.paid_services_enabled !== false,
  razorpayEnabled: r?.razorpay_enabled !== false,
  gstRatePct: Number(r?.gst_rate_pct ?? 18),
  currency: "INR" as const,
  legalDisclaimer: String(r?.legal_disclaimer || DEFAULT_LEGAL_DISCLAIMER),
  refundPolicy: String(r?.refund_policy || DEFAULT_REFUND_POLICY),
  updatedBy: r?.updated_by || undefined,
  updatedAt: r?.updated_at || undefined,
});

const mapService = (r: Record<string, any>) => ({
  serviceId: String(r.service_id),
  category: String(r.category),
  title: String(r.title),
  description: String(r.description),
  basePricePaise: Number(r.base_price_paise),
  discountPaise: Number(r.discount_paise ?? 0),
  taxable: Boolean(r.taxable ?? true),
  taxRatePct: r.tax_rate_pct === null || r.tax_rate_pct === undefined ? null : Number(r.tax_rate_pct),
  isActive: Boolean(r.is_active ?? true),
  isFeeWaived: Boolean(r.is_fee_waived ?? false),
  activationRule: String(r.activation_rule || "ON_PAYMENT_VERIFIED") as "ON_PAYMENT_VERIFIED" | "FREE_IMMEDIATE" | "ADMIN_APPROVAL",
  sortOrder: Number(r.sort_order ?? 100),
  updatedAt: r.updated_at || undefined,
});

const mapCoupon = (r: Record<string, any>) => ({
  code: String(r.code),
  description: String(r.description || ""),
  discountType: String(r.discount_type) as "PERCENT" | "FLAT_PAISE",
  discountValue: Number(r.discount_value),
  maxDiscountPaise: r.max_discount_paise === null || r.max_discount_paise === undefined ? null : Number(r.max_discount_paise),
  minOrderPaise: Number(r.min_order_paise ?? 0),
  maxRedemptions: r.max_redemptions === null || r.max_redemptions === undefined ? null : Number(r.max_redemptions),
  redemptionsCount: Number(r.redemptions_count ?? 0),
  serviceId: r.service_id ? String(r.service_id) : null,
  isActive: Boolean(r.is_active ?? true),
  expiresAt: r.expires_at ? String(r.expires_at) : null,
  updatedAt: r.updated_at || undefined,
});

const mapEntitlement = (r: Record<string, any>) => ({
  id: r.id,
  userId: r.user_id,
  schemeId: r.scheme_id,
  serviceId: r.service_id,
  applicationId: r.application_id || undefined,
  paymentId: r.payment_id || undefined,
  source: r.source,
  status: r.status,
  grantedAt: r.granted_at,
  revokedAt: r.revoked_at || undefined,
});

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
  serviceId: r.service_id || undefined,
  couponCode: r.coupon_code || undefined,
  items: Array.isArray(r.items) ? r.items : [],
  baseAmountPaise: r.base_amount_paise !== null && r.base_amount_paise !== undefined ? Number(r.base_amount_paise) : Number(r.subtotal_paise),
  discountPaise: Number(r.discount_paise ?? 0),
  subtotalPaise: Number(r.subtotal_paise),
  taxPaise: Number(r.tax_paise),
  totalPaise: Number(r.total_paise),
  currency: r.currency || "INR",
  status: r.status,
  pricingSnapshot: r.pricing_snapshot || undefined,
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
  couponCode: r.coupon_code || undefined,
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
  pricingSnapshot: r.pricing_snapshot || undefined,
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

// ---------------------------------------------------------------------------
// Server-authoritative DB pricing helpers
// ---------------------------------------------------------------------------
async function loadSettings(db: SupabaseClient) {
  const { data, error } = await db.from("payment_settings").select("*").eq("id", "default").maybeSingle();
  if (error) throw new PayErr("Unable to load payment settings", 503, "DB_ERROR");
  return mapSettings(data);
}

async function loadService(db: SupabaseClient, rawServiceId?: string, allowInactive = false) {
  const id = (rawServiceId ?? "").trim() || DEFAULT_SERVICE_ID;
  if (!SERVICE_ID_RE.test(id)) throw new PayErr(`Unknown serviceId: ${id}`, 400, "INVALID_SERVICE_ID");
  const { data, error } = await db.from("service_catalog").select("*").eq("service_id", id).maybeSingle();
  if (error) throw new PayErr("Unable to load service catalog", 503, "DB_ERROR");
  if (!data) throw new PayErr(`Unknown serviceId: ${id}`, 400, "INVALID_SERVICE_ID");
  const svc = mapService(data);
  if (!allowInactive && !svc.isActive) throw new PayErr("Selected service is currently unavailable", 400, "SERVICE_INACTIVE");
  return svc;
}

async function loadCoupon(db: SupabaseClient, rawCode?: string) {
  if (!rawCode || !rawCode.trim()) return null;
  const code = rawCode.trim().toUpperCase();
  if (!COUPON_RE.test(code)) throw new PayErr("Invalid coupon code format", 400, "INVALID_COUPON");
  const { data, error } = await db.from("payment_coupons").select("*").eq("code", code).maybeSingle();
  if (error) throw new PayErr("Unable to validate coupon", 503, "DB_ERROR");
  if (!data) throw new PayErr("Coupon code not found", 400, "COUPON_NOT_FOUND");
  return mapCoupon(data);
}

function computePricing(
  settings: ReturnType<typeof mapSettings>,
  service: ReturnType<typeof mapService>,
  coupon: ReturnType<typeof mapCoupon> | null,
) {
  const base = Math.max(0, Math.trunc(service.basePricePaise));
  if (settings.freeMode || !settings.paidServicesEnabled) {
    return {
      serviceId: service.serviceId,
      title: service.title,
      category: service.category,
      description: service.description,
      basePricePaise: base,
      serviceDiscountPaise: base,
      couponCode: null as string | null,
      couponDiscountPaise: 0,
      discountPaise: base,
      subtotalPaise: 0,
      taxRatePct: 0,
      taxPaise: 0,
      totalPaise: 0,
      currency: "INR" as const,
      freeReason: "FREE_MODE" as const,
      entitlementSource: "FREE_MODE" as const,
      items: [{ description: `${service.title} (Free Mode Active)`, amountPaise: 0, category: service.category }],
    };
  }
  if (service.isFeeWaived || service.activationRule === "FREE_IMMEDIATE" || base === 0) {
    return {
      serviceId: service.serviceId,
      title: service.title,
      category: service.category,
      description: service.description,
      basePricePaise: base,
      serviceDiscountPaise: base,
      couponCode: null as string | null,
      couponDiscountPaise: 0,
      discountPaise: base,
      subtotalPaise: 0,
      taxRatePct: 0,
      taxPaise: 0,
      totalPaise: 0,
      currency: "INR" as const,
      freeReason: "FEE_WAIVED" as const,
      entitlementSource: "FEE_WAIVED" as const,
      items: [{ description: `${service.title} (Fee Waived)`, amountPaise: 0, category: service.category }],
    };
  }

  const svcDiscount = Math.max(0, Math.min(base, Math.trunc(service.discountPaise)));
  const afterSvcDiscount = base - svcDiscount;
  let couponCode: string | null = null;
  let couponDiscount = 0;
  if (coupon) {
    if (!coupon.isActive) throw new PayErr("Coupon code is inactive", 400, "COUPON_INACTIVE");
    if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() < Date.now()) {
      throw new PayErr("Coupon code has expired", 400, "COUPON_EXPIRED");
    }
    if (coupon.serviceId && coupon.serviceId !== service.serviceId) {
      throw new PayErr("Coupon does not apply to this service", 400, "COUPON_SERVICE_MISMATCH");
    }
    if (coupon.maxRedemptions !== null && coupon.redemptionsCount >= coupon.maxRedemptions) {
      throw new PayErr("Coupon redemption limit reached", 400, "COUPON_EXHAUSTED");
    }
    if (afterSvcDiscount < coupon.minOrderPaise) {
      throw new PayErr(`Minimum order value of ${formatPaise(coupon.minOrderPaise)} required`, 400, "COUPON_MIN_ORDER_NOT_MET");
    }
    couponDiscount = coupon.discountType === "PERCENT"
      ? Math.round((afterSvcDiscount * coupon.discountValue) / 100)
      : coupon.discountValue;
    if (coupon.maxDiscountPaise !== null) couponDiscount = Math.min(couponDiscount, coupon.maxDiscountPaise);
    couponDiscount = Math.max(0, Math.min(afterSvcDiscount, couponDiscount));
    couponCode = coupon.code;
  }

  const discountPaise = svcDiscount + couponDiscount;
  const subtotalPaise = Math.max(0, base - discountPaise);
  const taxRatePct = service.taxable ? (service.taxRatePct ?? settings.gstRatePct) : 0;
  const taxPaise = Math.round((subtotalPaise * taxRatePct) / 100);
  const totalPaise = subtotalPaise + taxPaise;
  const items = [{ description: service.title, amountPaise: base, category: service.category }];
  if (svcDiscount > 0) items.push({ description: "Service discount", amountPaise: -svcDiscount, category: "DISCOUNT" });
  if (couponDiscount > 0 && couponCode) items.push({ description: `Coupon (${couponCode})`, amountPaise: -couponDiscount, category: "COUPON" });

  return {
    serviceId: service.serviceId,
    title: service.title,
    category: service.category,
    description: service.description,
    basePricePaise: base,
    serviceDiscountPaise: svcDiscount,
    couponCode,
    couponDiscountPaise: couponDiscount,
    discountPaise,
    subtotalPaise,
    taxRatePct,
    taxPaise,
    totalPaise,
    currency: "INR" as const,
    freeReason: totalPaise === 0 ? (couponCode ? "COUPON_100" as const : "FEE_WAIVED" as const) : null,
    entitlementSource: totalPaise === 0 ? (couponCode ? "COUPON_100" as const : "FEE_WAIVED" as const) : "RAZORPAY_VERIFIED" as const,
    items,
  };
}

function buildReceipt(
  p: ReturnType<typeof mapPayment>,
  q?: ReturnType<typeof mapQuote>,
  app?: ReturnType<typeof mapApp>,
  settings?: ReturnType<typeof mapSettings>,
) {
  const subtotalPaise = q?.subtotalPaise ?? p.amountPaise;
  const taxPaise = q?.taxPaise ?? 0;
  const totalPaise = q?.totalPaise ?? p.amountPaise;
  const discountPaise = q?.discountPaise ?? 0;
  return {
    receiptNumber: p.receiptNumber || p.id,
    paymentId: p.id,
    orderId: p.razorpayOrderId,
    internalOrderRef: p.internalOrderRef,
    applicationId: p.applicationId,
    applicationStatus: app?.applicationStatus || "PAID",
    quoteId: p.quoteId,
    schemeId: app?.schemeId || (p.metadata?.schemeId as string | undefined) || "",
    schemeName: (p.metadata?.serviceTitle as string | undefined) || undefined,
    gateway: p.gateway,
    razorpayOrderId: p.razorpayOrderId,
    razorpayPaymentId: p.razorpayPaymentId,
    paymentMethod: p.paymentMethod,
    mode: p.mode,
    paymentStatus: p.status,
    providerStatus: p.providerStatus,
    refundStatus: p.refundStatus,
    refundedAmountPaise: p.refundedAmountPaise,
    amountPaise: p.amountPaise,
    amountInr: formatPaise(p.amountPaise),
    currency: "INR",
    items: q?.items ?? [],
    discountPaise,
    discountInr: formatPaise(discountPaise),
    couponCode: p.couponCode || q?.couponCode,
    subtotalPaise,
    subtotalInr: formatPaise(subtotalPaise),
    taxPaise,
    taxInr: formatPaise(taxPaise),
    totalPaise,
    totalInr: formatPaise(totalPaise),
    paidAt: p.capturedAt || p.verifiedAt || p.updatedAt,
    verifiedAt: p.verifiedAt,
    capturedAt: p.capturedAt,
    legalDisclaimer: settings?.legalDisclaimer || DEFAULT_LEGAL_DISCLAIMER,
    refundPolicy: settings?.refundPolicy || DEFAULT_REFUND_POLICY,
  };
}

async function auditPayment(
  db: SupabaseClient,
  entry: { paymentId?: string; actorId: string; actorRole: string; action: string; details?: Record<string, unknown> },
) {
  await db.from("payment_audit_logs").insert({
    id: `aud_${crypto.randomUUID()}`,
    payment_id: entry.paymentId ?? null,
    actor_id: entry.actorId,
    actor_role: entry.actorRole,
    action: entry.action,
    details: entry.details ?? {},
  }).then(() => {}, () => {});
}

async function auditPricing(
  db: SupabaseClient,
  entry: { entityType: "settings" | "service" | "coupon"; entityId: string; action: string; actor: AuthUser; before?: unknown; after?: unknown },
) {
  const { error } = await db.from("pricing_audit_logs").insert({
    id: `paud_${crypto.randomUUID()}`,
    entity_type: entry.entityType,
    entity_id: entry.entityId,
    action: entry.action,
    actor_id: entry.actor.id,
    actor_email: entry.actor.email ?? null,
    before_state: entry.before ?? null,
    after_state: entry.after ?? null,
  });
  if (error) console.error("[pricing_audit] failed:", error.message);
}

async function grantEntitlement(
  db: SupabaseClient,
  input: {
    userId: string;
    schemeId: string;
    serviceId: string;
    applicationId?: string | null;
    paymentId?: string | null;
    source: "RAZORPAY_VERIFIED" | "FREE_MODE" | "FEE_WAIVED" | "COUPON_100";
  },
) {
  if (input.paymentId) {
    const { data: existing } = await db.from("service_entitlements").select("*").eq("payment_id", input.paymentId).maybeSingle();
    if (existing) return mapEntitlement(existing);
  }
  const row = {
    id: `ent_${crypto.randomUUID()}`,
    user_id: input.userId,
    scheme_id: input.schemeId,
    service_id: input.serviceId,
    application_id: input.applicationId ?? null,
    payment_id: input.paymentId ?? null,
    source: input.source,
    status: "ACTIVE",
    granted_at: new Date().toISOString(),
  };
  const { error } = await db.from("service_entitlements").insert(row);
  if (error && error.code !== "23505") throw new PayErr("Unable to activate service entitlement", 500, "ENTITLEMENT_ERROR");
  return mapEntitlement(row);
}

async function incrementCouponUsage(db: SupabaseClient, code?: string | null) {
  if (!code) return;
  const { data } = await db.from("payment_coupons").select("redemptions_count").eq("code", code).maybeSingle();
  if (!data) return;
  await db.from("payment_coupons").update({
    redemptions_count: Number(data.redemptions_count ?? 0) + 1,
    updated_at: new Date().toISOString(),
  }).eq("code", code);
}

// ---------------------------------------------------------------------------
// Main Route Dispatcher
// ---------------------------------------------------------------------------
export async function handlePaymentRoute(
  req: Request,
  path: string,
  reqId: string,
  json: JsonFn,
): Promise<Response | null> {
  const norm = path.replace(/^\/api\/v1(?=\/(?:payments|applications|quotes)\b)/, "");
  const isPaymentPath = norm.startsWith("/payments") || norm.startsWith("/applications") || norm.startsWith("/quotes");
  if (!isPaymentPath) return null;

  try {
    const env = getEnv();
    const provider = createRazorpayProvider(env);

    // 1. Public DB-driven catalog + settings
    if (req.method === "GET" && norm === "/payments/services") {
      const db = getServiceClient();
      const [settings, { data: rows, error }] = await Promise.all([
        loadSettings(db),
        db.from("service_catalog").select("*").eq("is_active", true).order("sort_order", { ascending: true }),
      ]);
      if (error) throw new PayErr("Unable to load services", 503, "DB_ERROR");
      const services = (rows ?? []).map((r) => {
        const svc = mapService(r);
        const p = computePricing(settings, svc, null);
        return {
          ...svc,
          ...p,
        };
      });
      return json({ settings, razorpayConfigured: Boolean(env.keyId && env.keySecret), services }, 200, reqId);
    }

    // 2. Public server-side quote & coupon preview (never leaks other coupons)
    if (req.method === "POST" && norm === "/payments/quote/preview") {
      const body = await req.json().catch(() => null) as Record<string, unknown> | null;
      const db = getServiceClient();
      const settings = await loadSettings(db);
      const service = await loadService(db, typeof body?.serviceId === "string" ? body.serviceId : undefined);
      const coupon = await loadCoupon(db, typeof body?.couponCode === "string" ? body.couponCode : undefined);
      const pricing = computePricing(settings, service, coupon);
      return json({ settings, pricing }, 200, reqId);
    }

    // 3. Razorpay webhook (raw body HMAC-SHA256 + atomic insert-first dedup)
    if (req.method === "POST" && norm === "/payments/razorpay/webhook") {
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

      if (!(await provider.verifyWebhookSignature(rawBytes, sig))) {
        throw new PayErr("Invalid Razorpay webhook signature", 400, "INVALID_WEBHOOK_SIGNATURE");
      }

      let event: Record<string, any>;
      try {
        event = JSON.parse(new TextDecoder().decode(rawBytes));
      } catch {
        throw new PayErr("Malformed webhook JSON body", 400, "MALFORMED_WEBHOOK_BODY");
      }

      const eventType = String(event.event ?? "unknown");
      const hashHex = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", rawBytes)), (b) => b.toString(16).padStart(2, "0")).join("");
      const eventId = String(req.headers.get("x-razorpay-event-id") || event.id || `rzp_sha256:${hashHex}`);
      const payEnt = event.payload?.payment?.entity;
      const ordEnt = event.payload?.order?.entity;
      const refEnt = event.payload?.refund?.entity;
      const rzpOrderId: string | undefined = payEnt?.order_id || ordEnt?.id || undefined;
      const rzpPaymentId: string | undefined = payEnt?.id || refEnt?.payment_id || undefined;

      const db = getServiceClient();
      const now = new Date().toISOString();
      // Atomic insert-first dedup prevents concurrent duplicate webhook execution
      const { error: claimErr } = await db.from("payment_webhook_events").insert({
        id: `whe_${crypto.randomUUID()}`,
        event_id: eventId,
        event_type: eventType,
        payment_order_id: rzpOrderId ?? null,
        razorpay_payment_id: rzpPaymentId ?? null,
        payload: event,
        processing_status: "RECEIVED",
        received_at: now,
      });
      if (claimErr?.code === "23505") {
        return json({ status: "ok", processed: false, eventId, eventType, reason: "Duplicate event already processed" }, 200, reqId);
      }
      if (claimErr) throw new PayErr("Failed to claim webhook event", 500, "DB_ERROR");

      const { data: payRow } = rzpOrderId
        ? await db.from("payments").select("*").eq("razorpay_order_id", rzpOrderId).maybeSingle()
        : rzpPaymentId
        ? await db.from("payments").select("*").eq("razorpay_payment_id", rzpPaymentId).maybeSingle()
        : { data: null };

      if (payRow && (eventType === "payment.captured" || eventType === "order.paid")) {
        const amt = Number(eventType === "order.paid" ? (ordEnt?.amount_paid ?? ordEnt?.amount ?? payEnt?.amount) : payEnt?.amount);
        const cur = eventType === "order.paid" ? (ordEnt?.currency ?? payEnt?.currency) : payEnt?.currency;
        if (!Number.isFinite(amt) || amt !== Number(payRow.amount_paise)) {
          await db.from("payment_webhook_events").update({ processing_status: "FAILED", error_message: "Amount mismatch" }).eq("event_id", eventId);
          throw new PayErr("Webhook amount mismatch", 400, "WEBHOOK_AMOUNT_MISMATCH");
        }
        if (cur !== undefined && cur !== "INR") {
          await db.from("payment_webhook_events").update({ processing_status: "FAILED", error_message: "Currency mismatch" }).eq("event_id", eventId);
          throw new PayErr("Webhook currency mismatch", 400, "WEBHOOK_CURRENCY_MISMATCH");
        }
        if (!TERMINAL_REFUND_STATES.has(String(payRow.status))) {
          const { error: upErr } = await db.from("payments").update({
            status: "CAPTURED",
            provider_status: String(payEnt?.status || (eventType === "order.paid" ? "paid" : "captured")),
            razorpay_payment_id: rzpPaymentId || payRow.razorpay_payment_id,
            payment_method: payEnt?.method ? String(payEnt.method) : payRow.payment_method,
            verified_at: payRow.verified_at || now,
            captured_at: payRow.captured_at || now,
            order_paid_at: eventType === "order.paid" ? now : (payRow.order_paid_at || now),
            updated_at: now,
          }).eq("id", payRow.id).not("status", "in", "(REFUND_PENDING,PARTIALLY_REFUNDED,REFUNDED)");
          if (upErr) throw new PayErr("Failed to update payment status", 500, "DB_ERROR");
          await db.from("service_quotes").update({ status: "PAID" }).eq("id", payRow.quote_id);
          await db.from("customer_applications").update({ application_status: "PAID", updated_at: now }).eq("id", payRow.application_id);
          await grantEntitlement(db, {
            userId: payRow.user_id,
            schemeId: String(payRow.metadata?.schemeId || ""),
            serviceId: String(payRow.service_id || DEFAULT_SERVICE_ID),
            applicationId: payRow.application_id,
            paymentId: payRow.id,
            source: "RAZORPAY_VERIFIED",
          });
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
      } else if (payRow && refEnt && (eventType === "refund.created" || eventType === "refund.processed" || eventType === "refund.failed")) {
        const rAmount = Number(refEnt.amount ?? 0);
        if (!Number.isFinite(rAmount) || !Number.isInteger(rAmount) || rAmount <= 0) {
          throw new PayErr("Invalid webhook refund amount", 400, "INVALID_WEBHOOK_REFUND_AMOUNT");
        }
        const refStatus = eventType === "refund.processed" ? "PROCESSED" : eventType === "refund.failed" ? "FAILED" : "PENDING";
        await db.from("payment_refunds").upsert({
          id: `ref_${crypto.randomUUID()}`,
          payment_id: payRow.id,
          razorpay_refund_id: String(refEnt.id),
          razorpay_payment_id: rzpPaymentId || payRow.razorpay_payment_id,
          amount_paise: rAmount,
          currency: "INR",
          status: refStatus,
          initiated_by: "webhook",
          provider_status: String(refEnt.status || refStatus.toLowerCase()),
          created_at: now,
          updated_at: now,
        }, { onConflict: "razorpay_refund_id" });
        if (eventType === "refund.processed") {
          const { data: refs } = await db.from("payment_refunds").select("amount_paise").eq("payment_id", payRow.id).eq("status", "PROCESSED");
          const totalRef = (refs ?? []).reduce((s, x) => s + Number(x.amount_paise || 0), 0);
          const nextStatus = totalRef >= Number(payRow.amount_paise) ? "REFUNDED" : "PARTIALLY_REFUNDED";
          await db.from("payments").update({
            refunded_amount_paise: Math.min(totalRef, Number(payRow.amount_paise)),
            refund_status: nextStatus,
            status: nextStatus,
            updated_at: now,
          }).eq("id", payRow.id);
          if (nextStatus === "REFUNDED") {
            await db.from("service_entitlements").update({ status: "REVOKED", revoked_at: now }).eq("payment_id", payRow.id);
          }
        }
      }

      await db.from("payment_webhook_events").update({ processing_status: "PROCESSED", processed_at: now }).eq("event_id", eventId);
      await auditPayment(db, { paymentId: payRow?.id, actorId: "razorpay-webhook", actorRole: "webhook", action: `WEBHOOK_${eventType.toUpperCase().replace(/\./g, "_")}`, details: { eventId, rzpOrderId, rzpPaymentId } });
      return json({ status: "ok", processed: true, eventId, eventType }, 200, reqId);
    }

    // All remaining routes require an authenticated Supabase user
    const user = await requireUser(req);
    const db = getServiceClient();

    // 4. Verified user entitlements
    if (req.method === "GET" && norm === "/payments/entitlements") {
      const { data, error } = await db
        .from("service_entitlements")
        .select("*")
        .eq("user_id", user.id)
        .eq("status", "ACTIVE")
        .order("granted_at", { ascending: false });
      if (error) throw new PayErr("Unable to load entitlements", 500, "DB_ERROR");
      return json({ entitlements: (data ?? []).map(mapEntitlement) }, 200, reqId);
    }

    // 5. Free claim (ONLY when server verifies free_mode, fee waiver, or 100% coupon)
    if (req.method === "POST" && norm === "/payments/free-claim") {
      const body = await req.json().catch(() => null) as Record<string, unknown> | null;
      const schemeId = typeof body?.schemeId === "string" ? body.schemeId.trim() : "";
      if (!schemeId || schemeId.length > 120) throw new PayErr("Valid schemeId string is required", 400, "INVALID_SCHEME_ID");
      const settings = await loadSettings(db);
      const service = await loadService(db, typeof body?.serviceId === "string" ? body.serviceId : undefined);
      const coupon = await loadCoupon(db, typeof body?.couponCode === "string" ? body.couponCode : undefined);
      const pricing = computePricing(settings, service, coupon);
      if (pricing.totalPaise > 0) {
        throw new PayErr("This service requires payment verification before activation", 402, "PAYMENT_REQUIRED");
      }
      const now = new Date().toISOString();
      const appId = `app_${crypto.randomUUID()}`;
      const { error: aErr } = await db.from("customer_applications").insert({
        id: appId,
        user_id: user.id,
        scheme_id: schemeId,
        application_status: "PAID",
        service_required: service.title,
        created_at: now,
        updated_at: now,
      });
      if (aErr) throw new PayErr("Unable to create application", 500, "DB_ERROR");
      const entitlement = await grantEntitlement(db, {
        userId: user.id,
        schemeId,
        serviceId: service.serviceId,
        applicationId: appId,
        source: pricing.entitlementSource === "RAZORPAY_VERIFIED" ? "FEE_WAIVED" : pricing.entitlementSource,
      });
      if (pricing.couponCode) await incrementCouponUsage(db, pricing.couponCode);
      await auditPayment(db, { actorId: user.id, actorRole: "user", action: "FREE_SERVICE_ACTIVATED", details: { schemeId, serviceId: service.serviceId, source: entitlement.source, couponCode: pricing.couponCode } });
      return json({ success: true, freeAccess: true, reason: pricing.freeReason, entitlement, applicationId: appId }, 201, reqId);
    }

    // 6. Create application + immutable DB-priced quote
    if (req.method === "POST" && norm === "/applications") {
      const body = await req.json().catch(() => null) as Record<string, unknown> | null;
      const schemeId = typeof body?.schemeId === "string" ? body.schemeId.trim() : "";
      if (!schemeId || schemeId.length > 120) throw new PayErr("Valid schemeId string is required", 400, "INVALID_SCHEME_ID");

      const settings = await loadSettings(db);
      const service = await loadService(db, typeof body?.serviceId === "string" ? body.serviceId : undefined);
      const coupon = await loadCoupon(db, typeof body?.couponCode === "string" ? body.couponCode : undefined);
      const pricing = computePricing(settings, service, coupon);

      const now = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const appId = `app_${crypto.randomUUID()}`;
      const quoteId = `quote_${crypto.randomUUID()}`;
      const appRow = {
        id: appId,
        user_id: user.id,
        scheme_id: schemeId,
        case_id: typeof body?.caseId === "string" ? body.caseId.trim() : null,
        application_status: pricing.totalPaise === 0 ? "APPROVED" : "QUOTED",
        service_required: typeof body?.serviceRequired === "string" ? body.serviceRequired.trim().slice(0, 200) : service.title,
        created_at: now,
        updated_at: now,
      };
      const quoteRow = {
        id: quoteId,
        application_id: appId,
        user_id: user.id,
        service_id: service.serviceId,
        coupon_code: pricing.couponCode,
        base_amount_paise: pricing.basePricePaise,
        discount_paise: pricing.discountPaise,
        items: pricing.items,
        subtotal_paise: pricing.subtotalPaise,
        tax_paise: pricing.taxPaise,
        total_paise: pricing.totalPaise,
        currency: "INR",
        status: "ISSUED",
        pricing_snapshot: { ...pricing, legalDisclaimer: settings.legalDisclaimer, refundPolicy: settings.refundPolicy, snapshottedAt: now },
        expires_at: expiresAt,
        created_at: now,
      };
      const { error: aErr } = await db.from("customer_applications").insert(appRow);
      if (aErr) throw new PayErr("Unable to create application", 500, "DB_ERROR");
      const { error: qErr } = await db.from("service_quotes").insert(quoteRow);
      if (qErr) throw new PayErr("Unable to create quote", 500, "DB_ERROR");
      return json({ application: mapApp(appRow), quote: mapQuote(quoteRow), settings, freeAccess: pricing.totalPaise === 0, freeReason: pricing.freeReason }, 201, reqId);
    }

    const getQuoteMatch = norm.match(/^\/applications\/([^/]+)\/quote$/);
    if (req.method === "GET" && getQuoteMatch) {
      const appId = safeDecodeId(getQuoteMatch[1], "application ID");
      const { data } = await db.from("service_quotes").select("*").eq("application_id", appId).eq("user_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!data) throw new PayErr("Service quote not found or access denied", 404, "QUOTE_NOT_FOUND");
      return json(mapQuote(data), 200, reqId);
    }

    const approveMatch = norm.match(/^\/quotes\/([^/]+)\/approve$/);
    if (req.method === "POST" && approveMatch) {
      const quoteId = safeDecodeId(approveMatch[1], "quote ID");
      const { data: q } = await db.from("service_quotes").select("*").eq("id", quoteId).eq("user_id", user.id).maybeSingle();
      if (!q) throw new PayErr("Quote not found or access denied", 404, "QUOTE_NOT_FOUND");
      if (new Date(String(q.expires_at)).getTime() < Date.now()) throw new PayErr("Quote has expired", 400, "QUOTE_EXPIRED");
      if (q.status === "PAID") throw new PayErr("Quote is already paid", 409, "QUOTE_ALREADY_PAID");
      if (q.status === "APPROVED") return json(mapQuote(q), 200, reqId);
      const now = new Date().toISOString();
      const { error: qErr } = await db.from("service_quotes").update({ status: "APPROVED", approved_at: now }).eq("id", quoteId).eq("user_id", user.id);
      if (qErr) throw new PayErr("Unable to approve quote", 500, "DB_ERROR");
      await db.from("customer_applications").update({ application_status: "PAYMENT_PENDING", updated_at: now }).eq("id", q.application_id).eq("user_id", user.id);
      return json(mapQuote({ ...q, status: "APPROVED", approved_at: now }), 200, reqId);
    }

    // 7. Create server-validated Razorpay order (reads immutable quote snapshot or live DB catalog)
    if (req.method === "POST" && norm === "/payments/razorpay/create-order") {
      const body = await req.json().catch(() => null) as Record<string, unknown> | null;
      const settings = await loadSettings(db);
      if (settings.freeMode || !settings.paidServicesEnabled) {
        throw new PayErr("Platform is currently in FREE MODE. Paid checkout is disabled; use free activation instead.", 409, "FREE_MODE_ACTIVE");
      }
      if (!settings.razorpayEnabled) {
        throw new PayErr("Razorpay checkout is currently disabled by administrator.", 503, "CHECKOUT_DISABLED");
      }
      assertRazorpayReady(env);

      let quoteRow: Record<string, any> | null = null;
      let schemeId = typeof body?.schemeId === "string" ? body.schemeId.trim() : "";
      let serviceTitle = "";
      let serviceId = typeof body?.serviceId === "string" ? body.serviceId.trim() : DEFAULT_SERVICE_ID;

      if (typeof body?.quoteId === "string" && body.quoteId.trim()) {
        const qId = safeDecodeId(body.quoteId, "quote ID");
        const { data } = await db.from("service_quotes").select("*").eq("id", qId).eq("user_id", user.id).maybeSingle();
        if (!data) throw new PayErr("Quote not found or access denied", 404, "QUOTE_NOT_FOUND");
        if (data.status === "PAID") throw new PayErr("Quote is already paid", 409, "QUOTE_ALREADY_PAID");
        if (data.status !== "APPROVED") throw new PayErr("Please approve the quote before payment", 400, "QUOTE_NOT_APPROVED");
        quoteRow = data;
        serviceId = String(data.service_id || serviceId);
        serviceTitle = String(data.pricing_snapshot?.title || data.items?.[0]?.description || serviceId);
        const { data: existingApp } = await db.from("customer_applications").select("scheme_id").eq("id", data.application_id).maybeSingle();
        if (existingApp?.scheme_id) schemeId = String(existingApp.scheme_id);
        // Prevent duplicate active orders on the same quote
        const { data: existingPay } = await db.from("payments").select("*").eq("quote_id", qId).in("status", ["CREATED", "PENDING", "AUTHORIZED"]).order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (existingPay) {
          return json({
            paymentId: existingPay.id,
            internalOrderRef: existingPay.internal_order_ref,
            razorpayOrderId: existingPay.razorpay_order_id,
            orderId: existingPay.razorpay_order_id,
            amount: Number(existingPay.amount_paise),
            amountPaise: Number(existingPay.amount_paise),
            currency: "INR",
            keyId: env.keyId,
            mode: env.mode,
            merchantName: "SchemeGuide",
            description: `${serviceTitle} (Service Fee)`,
            quoteId: quoteRow.id,
            applicationId: quoteRow.application_id,
            serviceId,
            quote: mapQuote(quoteRow),
            reused: true,
          }, 200, reqId);
        }
      } else {
        if (!schemeId || schemeId.length > 120) throw new PayErr("Valid quoteId or schemeId is required", 400, "MISSING_QUOTE_OR_SCHEME");
        const service = await loadService(db, serviceId);
        const coupon = await loadCoupon(db, typeof body?.couponCode === "string" ? body.couponCode : undefined);
        const pricing = computePricing(settings, service, coupon);
        if (pricing.totalPaise === 0) {
          throw new PayErr("Service total is ₹0.00. Activate it via /payments/free-claim.", 409, "FREE_ACTIVATION_AVAILABLE");
        }
        serviceId = service.serviceId;
        serviceTitle = service.title;
        const now = new Date().toISOString();
        const appId = `app_${crypto.randomUUID()}`;
        const qId = `quote_${crypto.randomUUID()}`;
        const { error: aErr } = await db.from("customer_applications").insert({
          id: appId, user_id: user.id, scheme_id: schemeId, application_status: "PAYMENT_PENDING", service_required: service.title, created_at: now, updated_at: now,
        });
        if (aErr) throw new PayErr("Unable to create application", 500, "DB_ERROR");
        quoteRow = {
          id: qId, application_id: appId, user_id: user.id, service_id: service.serviceId, coupon_code: pricing.couponCode,
          base_amount_paise: pricing.basePricePaise, discount_paise: pricing.discountPaise, items: pricing.items,
          subtotal_paise: pricing.subtotalPaise, tax_paise: pricing.taxPaise, total_paise: pricing.totalPaise,
          currency: "INR", status: "APPROVED", approved_at: now,
          pricing_snapshot: { ...pricing, legalDisclaimer: settings.legalDisclaimer, refundPolicy: settings.refundPolicy, snapshottedAt: now },
          expires_at: new Date(Date.now() + 7 * 86400_000).toISOString(), created_at: now,
        };
        const { error: qErr } = await db.from("service_quotes").insert(quoteRow);
        if (qErr) throw new PayErr("Unable to create quote", 500, "DB_ERROR");
      }

      const amountPaise = Number(quoteRow.total_paise);
      if (!Number.isInteger(amountPaise) || amountPaise < 100) throw new PayErr("Invalid order amount (minimum ₹1.00)", 400, "INVALID_AMOUNT");
      const internalOrderRef = `sg_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
      const receiptNumber = `SG-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

      const rzpOrder = await provider.createOrder({
        amountPaise,
        currency: "INR",
        receipt: internalOrderRef,
        notes: {
          internal_order_ref: internalOrderRef,
          quote_id: quoteRow.id,
          application_id: quoteRow.application_id,
          service_id: serviceId,
          user_id: user.id,
          mode: env.mode,
        },
      });
      const now = new Date().toISOString();
      const payRow = {
        id: `pay_${crypto.randomUUID()}`,
        application_id: quoteRow.application_id,
        quote_id: quoteRow.id,
        user_id: user.id,
        service_id: serviceId,
        coupon_code: quoteRow.coupon_code || null,
        internal_order_ref: internalOrderRef,
        gateway: "RAZORPAY",
        razorpay_order_id: rzpOrder.id,
        amount_paise: amountPaise,
        currency: "INR",
        provider_status: rzpOrder.status,
        status: "CREATED",
        refund_status: "NONE",
        refunded_amount_paise: 0,
        razorpay_signature_verified: false,
        mode: env.mode,
        receipt_number: receiptNumber,
        pricing_snapshot: quoteRow.pricing_snapshot || {},
        metadata: { schemeId, serviceTitle },
        created_at: now,
        updated_at: now,
      };
      const { error: pErr } = await db.from("payments").insert(payRow);
      if (pErr) throw new PayErr("Unable to persist payment order", 500, "DB_ERROR");
      await auditPayment(db, { paymentId: payRow.id, actorId: user.id, actorRole: "user", action: "ORDER_CREATED", details: { razorpayOrderId: rzpOrder.id, amountPaise, mode: env.mode, couponCode: quoteRow.coupon_code } });

      return json({
        paymentId: payRow.id,
        internalOrderRef,
        razorpayOrderId: rzpOrder.id,
        orderId: rzpOrder.id,
        amount: amountPaise,
        amountPaise,
        currency: "INR",
        keyId: env.keyId,
        mode: env.mode,
        merchantName: "SchemeGuide",
        description: `${serviceTitle} (Service Fee)`,
        quoteId: quoteRow.id,
        applicationId: quoteRow.application_id,
        serviceId,
        quote: mapQuote(quoteRow),
      }, 201, reqId);
    }

    // 8. Verify Razorpay payment signature + order/amount/currency + activate entitlement
    if (req.method === "POST" && norm === "/payments/razorpay/verify") {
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

      const settings = await loadSettings(db);
      if (payRow.status === "CAPTURED") {
        const [{ data: q }, { data: a }] = await Promise.all([
          db.from("service_quotes").select("*").eq("id", payRow.quote_id).maybeSingle(),
          db.from("customer_applications").select("*").eq("id", payRow.application_id).maybeSingle(),
        ]);
        return json({ success: true, receipt: buildReceipt(mapPayment(payRow), q ? mapQuote(q) : undefined, a ? mapApp(a) : undefined, settings) }, 200, reqId);
      }

      if (!(await provider.verifyCheckoutSignature(payRow.razorpay_order_id, rzpPaymentId, rzpSignature))) {
        const now = new Date().toISOString();
        await db.from("payments").update({ status: "FAILED", failure_reason: "Invalid Razorpay payment signature", updated_at: now }).eq("id", payRow.id);
        await auditPayment(db, { paymentId: payRow.id, actorId: user.id, actorRole: "user", action: "SIGNATURE_VERIFICATION_FAILED", details: { rzpOrderId: payRow.razorpay_order_id, rzpPaymentId } });
        throw new PayErr("Invalid payment signature", 400, "INVALID_SIGNATURE");
      }

      const [fetched, fetchedOrder] = await Promise.all([
        provider.fetchPayment(rzpPaymentId),
        provider.fetchOrder(payRow.razorpay_order_id),
      ]);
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
      if (String(fetchedOrder.status || "").toLowerCase() !== "paid") {
        throw new PayErr("Order is not marked paid at Razorpay yet", 202, "ORDER_NOT_PAID");
      }

      const { error: upErr } = await db.from("payments").update({
        status: "CAPTURED", razorpay_payment_id: rzpPaymentId, razorpay_signature_verified: true, provider_status: "captured",
        payment_method: method, verified_at: now, captured_at: now, order_paid_at: now, updated_at: now,
      }).eq("id", payRow.id).not("status", "in", "(REFUND_PENDING,PARTIALLY_REFUNDED,REFUNDED)");
      if (upErr) throw new PayErr("Unable to finalize payment", 500, "DB_ERROR");
      await db.from("service_quotes").update({ status: "PAID" }).eq("id", payRow.quote_id);
      await db.from("customer_applications").update({ application_status: "PAID", updated_at: now }).eq("id", payRow.application_id);
      if (payRow.coupon_code) await incrementCouponUsage(db, String(payRow.coupon_code));
      const entitlement = await grantEntitlement(db, {
        userId: user.id,
        schemeId: String(payRow.metadata?.schemeId || ""),
        serviceId: String(payRow.service_id || DEFAULT_SERVICE_ID),
        applicationId: payRow.application_id,
        paymentId: payRow.id,
        source: "RAZORPAY_VERIFIED",
      });
      await auditPayment(db, { paymentId: payRow.id, actorId: user.id, actorRole: "user", action: "PAYMENT_VERIFIED_AND_CAPTURED", details: { rzpOrderId: payRow.razorpay_order_id, rzpPaymentId, method } });

      const updated = { ...payRow, status: "CAPTURED", razorpay_payment_id: rzpPaymentId, razorpay_signature_verified: true, provider_status: "captured", payment_method: method, verified_at: now, captured_at: now, order_paid_at: now, updated_at: now };
      const [{ data: q }, { data: a }] = await Promise.all([
        db.from("service_quotes").select("*").eq("id", payRow.quote_id).maybeSingle(),
        db.from("customer_applications").select("*").eq("id", payRow.application_id).maybeSingle(),
      ]);
      return json({ success: true, entitlement, receipt: buildReceipt(mapPayment(updated), q ? mapQuote(q) : undefined, a ? mapApp(a) : undefined, settings) }, 200, reqId);
    }

    // 9. Customer payment history (owner-isolated)
    if (req.method === "GET" && norm === "/payments/history") {
      const [{ data: pays }, { data: apps }, { data: quotes }, { data: ents }] = await Promise.all([
        db.from("payments").select("*").eq("user_id", user.id).order("created_at", { ascending: false }),
        db.from("customer_applications").select("*").eq("user_id", user.id).order("created_at", { ascending: false }),
        db.from("service_quotes").select("*").eq("user_id", user.id).order("created_at", { ascending: false }),
        db.from("service_entitlements").select("*").eq("user_id", user.id).order("granted_at", { ascending: false }),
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
        entitlements: (ents ?? []).map(mapEntitlement),
      }, 200, reqId);
    }

    const statusMatch = norm.match(/^\/payments\/([^/]+)\/status$/);
    if (req.method === "GET" && statusMatch) {
      const id = safeDecodeId(statusMatch[1], "payment ID");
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
        const [{ data: q }, { data: a }, settings] = await Promise.all([
          db.from("service_quotes").select("*").eq("id", payRow.quote_id).maybeSingle(),
          db.from("customer_applications").select("*").eq("id", payRow.application_id).maybeSingle(),
          loadSettings(db),
        ]);
        receipt = buildReceipt(mapped, q ? mapQuote(q) : undefined, a ? mapApp(a) : undefined, settings);
      }
      return json({ payment: mapped, receipt, refunds: (refs ?? []).map(mapRefund) }, 200, reqId);
    }

    // -----------------------------------------------------------------------
    // 10. ADMIN ROUTES (strictly requireAdmin)
    // -----------------------------------------------------------------------
    if (req.method === "GET" && norm === "/payments/admin/overview") {
      requireAdmin(user, env);
      const url = new URL(req.url);
      const from = url.searchParams.get("from")?.trim() || "";
      const to = url.searchParams.get("to")?.trim() || "";
      let q = db.from("payments").select("*").order("created_at", { ascending: false });
      if (from && /^\d{4}-\d{2}-\d{2}/.test(from)) q = q.gte("created_at", from);
      if (to && /^\d{4}-\d{2}-\d{2}/.test(to)) q = q.lte("created_at", `${to.slice(0, 10)}T23:59:59.999Z`);
      const [{ data: pays, error: pErr }, { data: refs, error: rErr }] = await Promise.all([
        q,
        db.from("payment_refunds").select("*").order("created_at", { ascending: false }).limit(500),
      ]);
      if (pErr || rErr) throw new PayErr("Unable to load admin overview", 500, "DB_ERROR");
      const all = (pays ?? []).map(mapPayment);
      let capturedCount = 0, failedCount = 0, pendingCount = 0, refundedCount = 0, partiallyRefundedCount = 0;
      let grossCapturedPaise = 0, totalRefundedPaise = 0;
      const revByService = new Map<string, { serviceId: string; paidOrders: number; grossPaise: number; refundedPaise: number }>();

      for (const p of all) {
        if (p.status === "CAPTURED") {
          capturedCount++;
          grossCapturedPaise += p.amountPaise;
        } else if (p.status === "FAILED") failedCount++;
        else if (p.status === "REFUNDED") {
          refundedCount++;
          grossCapturedPaise += p.amountPaise;
        } else if (p.status === "PARTIALLY_REFUNDED") {
          partiallyRefundedCount++;
          grossCapturedPaise += p.amountPaise;
        } else {
          // CREATED / PENDING / AUTHORIZED / REFUND_PENDING are NOT revenue
          pendingCount++;
        }
        totalRefundedPaise += p.refundedAmountPaise;
        if (p.status === "CAPTURED" || p.status === "REFUNDED" || p.status === "PARTIALLY_REFUNDED") {
          const sid = p.serviceId || "unspecified";
          const cur = revByService.get(sid) || { serviceId: sid, paidOrders: 0, grossPaise: 0, refundedPaise: 0 };
          cur.paidOrders++;
          cur.grossPaise += p.amountPaise;
          cur.refundedPaise += p.refundedAmountPaise;
          revByService.set(sid, cur);
        }
      }
      return json({
        summary: {
          totalTransactions: all.length,
          capturedCount,
          failedCount,
          pendingCount,
          refundedCount,
          partiallyRefundedCount,
          grossCapturedPaise,
          totalRefundedPaise,
          netCollectedPaise: Math.max(0, grossCapturedPaise - totalRefundedPaise),
          revenueByService: Array.from(revByService.values()).sort((a, b) => b.grossPaise - a.grossPaise),
          currency: "INR",
        },
        payments: all.slice(0, 200),
        refunds: (refs ?? []).map(mapRefund),
      }, 200, reqId);
    }

    const refundMatch = norm.match(/^\/payments\/(?:admin\/)?([^/]+)\/refund$/);
    if (req.method === "POST" && refundMatch) {
      requireAdmin(user, env);
      const paymentId = safeDecodeId(refundMatch[1], "payment ID");
      const body = await req.json().catch(() => null) as Record<string, unknown> | null;
      const reason = (typeof body?.reason === "string" ? body.reason : "Requested by administrator").trim().slice(0, 240);
      const { data: payRow } = await db.from("payments").select("*").eq("id", paymentId).maybeSingle();
      if (!payRow) throw new PayErr("Payment not found", 404, "PAYMENT_NOT_FOUND");
      if (payRow.status === "REFUNDED") throw new PayErr("Payment already refunded", 409, "ALREADY_REFUNDED");
      if (payRow.status !== "CAPTURED" && payRow.status !== "PARTIALLY_REFUNDED") {
        throw new PayErr(`Only captured payments can be refunded (current: ${payRow.status})`, 400, "PAYMENT_NOT_REFUNDABLE");
      }
      if (!payRow.razorpay_payment_id) throw new PayErr("Missing Razorpay payment ID", 400, "MISSING_PROVIDER_PAYMENT_ID");
      const remaining = Number(payRow.amount_paise) - Number(payRow.refunded_amount_paise || 0);
      const rawAmt = body?.amountPaise !== undefined ? Number(body.amountPaise) : remaining;
      if (!Number.isFinite(rawAmt) || !Number.isInteger(rawAmt) || rawAmt <= 0 || rawAmt > remaining) {
        throw new PayErr(`Refund amount must be an integer between 1 and ${remaining} paise`, 400, "INVALID_REFUND_AMOUNT");
      }
      const rzpRef = await provider.initiateRefund(String(payRow.razorpay_payment_id), {
        amountPaise: rawAmt,
        reason,
        notes: { payment_id: payRow.id, initiated_by: user.id },
      });
      const now = new Date().toISOString();
      const refStatus = rzpRef.status === "processed" ? "PROCESSED" : "PENDING";
      const refRow = {
        id: `ref_${crypto.randomUUID()}`,
        payment_id: payRow.id,
        razorpay_refund_id: rzpRef.id,
        razorpay_payment_id: payRow.razorpay_payment_id,
        amount_paise: rawAmt,
        currency: "INR",
        status: refStatus,
        reason,
        idempotency_key: `rfnd_${payRow.id}_${payRow.refunded_amount_paise}_${rawAmt}`,
        initiated_by: user.id,
        provider_status: rzpRef.status,
        created_at: now,
        updated_at: now,
      };
      await db.from("payment_refunds").insert(refRow);
      const newRefunded = Number(payRow.refunded_amount_paise || 0) + (refStatus === "PROCESSED" ? rawAmt : 0);
      const nextStatus = refStatus === "PENDING" ? "REFUND_PENDING" : newRefunded >= Number(payRow.amount_paise) ? "REFUNDED" : "PARTIALLY_REFUNDED";
      await db.from("payments").update({
        refunded_amount_paise: Math.min(newRefunded, Number(payRow.amount_paise)),
        refund_status: nextStatus === "REFUND_PENDING" ? "PENDING" : nextStatus,
        status: nextStatus,
        updated_at: now,
      }).eq("id", payRow.id);
      if (nextStatus === "REFUNDED") {
        await db.from("service_entitlements").update({ status: "REVOKED", revoked_at: now }).eq("payment_id", payRow.id);
      }
      await auditPayment(db, { paymentId: payRow.id, actorId: user.id, actorRole: "admin", action: "REFUND_INITIATED", details: { amountPaise: rawAmt, razorpayRefundId: rzpRef.id, reason } });
      return json({ payment: mapPayment({ ...payRow, refunded_amount_paise: newRefunded, status: nextStatus }), refund: mapRefund(refRow) }, 201, reqId);
    }

    if (req.method === "GET" && norm === "/payments/admin/pricing") {
      requireAdmin(user, env);
      const [settings, { data: services }, { data: coupons }, { data: logs }] = await Promise.all([
        loadSettings(db),
        db.from("service_catalog").select("*").order("sort_order", { ascending: true }),
        db.from("payment_coupons").select("*").order("created_at", { ascending: false }),
        db.from("pricing_audit_logs").select("*").order("created_at", { ascending: false }).limit(100),
      ]);
      return json({
        settings,
        services: (services ?? []).map(mapService),
        coupons: (coupons ?? []).map(mapCoupon),
        auditLogs: logs ?? [],
      }, 200, reqId);
    }

    if (req.method === "PUT" && norm === "/payments/admin/settings") {
      requireAdmin(user, env);
      const body = await req.json().catch(() => null) as Record<string, unknown> | null;
      if (!body) throw new PayErr("Invalid settings payload", 400, "INVALID_PAYLOAD");
      const before = await loadSettings(db);
      const gst = body.gstRatePct !== undefined ? Number(body.gstRatePct) : before.gstRatePct;
      if (!Number.isFinite(gst) || gst < 0 || gst > 28) throw new PayErr("gstRatePct must be between 0 and 28", 400, "INVALID_GST");
      const next = {
        free_mode: typeof body.freeMode === "boolean" ? body.freeMode : before.freeMode,
        paid_services_enabled: typeof body.paidServicesEnabled === "boolean" ? body.paidServicesEnabled : before.paidServicesEnabled,
        razorpay_enabled: typeof body.razorpayEnabled === "boolean" ? body.razorpayEnabled : before.razorpayEnabled,
        gst_rate_pct: gst,
        legal_disclaimer: typeof body.legalDisclaimer === "string" && body.legalDisclaimer.trim() ? body.legalDisclaimer.trim().slice(0, 600) : before.legalDisclaimer,
        refund_policy: typeof body.refundPolicy === "string" && body.refundPolicy.trim() ? body.refundPolicy.trim().slice(0, 800) : before.refundPolicy,
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      };
      const { error } = await db.from("payment_settings").update(next).eq("id", "default");
      if (error) throw new PayErr("Failed to update settings", 500, "DB_ERROR");
      const after = mapSettings({ ...next, currency: "INR" });
      await auditPricing(db, { entityType: "settings", entityId: "default", action: "SETTINGS_UPDATED", actor: user, before, after });
      return json({ settings: after }, 200, reqId);
    }

    if (req.method === "POST" && norm === "/payments/admin/services") {
      requireAdmin(user, env);
      const body = await req.json().catch(() => null) as Record<string, unknown> | null;
      const serviceId = String(body?.serviceId || "").trim().toLowerCase();
      if (!SERVICE_ID_RE.test(serviceId)) throw new PayErr("Invalid serviceId format (lowercase letters, numbers, _, -)", 400, "INVALID_SERVICE_ID");
      const title = String(body?.title || "").trim().slice(0, 140);
      const category = String(body?.category || "").trim().slice(0, 80);
      const description = String(body?.description || "").trim().slice(0, 400);
      const basePricePaise = Number(body?.basePricePaise);
      const discountPaise = Number(body?.discountPaise ?? 0);
      if (!title || !category || !Number.isInteger(basePricePaise) || basePricePaise < 0) {
        throw new PayErr("title, category, and non-negative integer basePricePaise required", 400, "INVALID_SERVICE");
      }
      if (!Number.isInteger(discountPaise) || discountPaise < 0 || discountPaise > basePricePaise) {
        throw new PayErr("discountPaise must be between 0 and basePricePaise", 400, "INVALID_DISCOUNT");
      }
      const row = {
        service_id: serviceId,
        category,
        title,
        description,
        base_price_paise: basePricePaise,
        discount_paise: discountPaise,
        taxable: body?.taxable !== false,
        tax_rate_pct: body?.taxRatePct === null || body?.taxRatePct === undefined ? null : Number(body.taxRatePct),
        is_active: body?.isActive !== false,
        is_fee_waived: Boolean(body?.isFeeWaived ?? false),
        activation_rule: ["ON_PAYMENT_VERIFIED", "FREE_IMMEDIATE", "ADMIN_APPROVAL"].includes(String(body?.activationRule)) ? String(body?.activationRule) : "ON_PAYMENT_VERIFIED",
        sort_order: Number.isInteger(Number(body?.sortOrder)) ? Number(body?.sortOrder) : 100,
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      };
      const { error } = await db.from("service_catalog").insert(row);
      if (error?.code === "23505") throw new PayErr("Service ID already exists", 409, "DUPLICATE_SERVICE_ID");
      if (error) throw new PayErr("Failed to create service", 500, "DB_ERROR");
      await auditPricing(db, { entityType: "service", entityId: serviceId, action: "SERVICE_CREATED", actor: user, after: mapService(row) });
      return json({ service: mapService(row) }, 201, reqId);
    }

    const svcMatch = norm.match(/^\/payments\/admin\/services\/([^/]+)$/);
    if (req.method === "PUT" && svcMatch) {
      requireAdmin(user, env);
      const serviceId = safeDecodeId(svcMatch[1], "service ID").toLowerCase();
      const before = await loadService(db, serviceId, true);
      const body = await req.json().catch(() => null) as Record<string, unknown> | null;
      if (!body) throw new PayErr("Invalid service update payload", 400, "INVALID_PAYLOAD");
      const basePricePaise = body.basePricePaise !== undefined ? Number(body.basePricePaise) : before.basePricePaise;
      const discountPaise = body.discountPaise !== undefined ? Number(body.discountPaise) : before.discountPaise;
      if (!Number.isInteger(basePricePaise) || basePricePaise < 0) throw new PayErr("basePricePaise must be a non-negative integer", 400, "INVALID_PRICE");
      if (!Number.isInteger(discountPaise) || discountPaise < 0 || discountPaise > basePricePaise) throw new PayErr("discountPaise must be between 0 and basePricePaise", 400, "INVALID_DISCOUNT");
      const update = {
        category: typeof body.category === "string" && body.category.trim() ? body.category.trim().slice(0, 80) : before.category,
        title: typeof body.title === "string" && body.title.trim() ? body.title.trim().slice(0, 140) : before.title,
        description: typeof body.description === "string" ? body.description.trim().slice(0, 400) : before.description,
        base_price_paise: basePricePaise,
        discount_paise: discountPaise,
        taxable: typeof body.taxable === "boolean" ? body.taxable : before.taxable,
        is_active: typeof body.isActive === "boolean" ? body.isActive : before.isActive,
        is_fee_waived: typeof body.isFeeWaived === "boolean" ? body.isFeeWaived : before.isFeeWaived,
        activation_rule: typeof body.activationRule === "string" && ["ON_PAYMENT_VERIFIED", "FREE_IMMEDIATE", "ADMIN_APPROVAL"].includes(body.activationRule) ? body.activationRule : before.activationRule,
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      };
      const { error } = await db.from("service_catalog").update(update).eq("service_id", serviceId);
      if (error) throw new PayErr("Failed to update service", 500, "DB_ERROR");
      const after = mapService({ ...update, service_id: serviceId, sort_order: before.sortOrder, tax_rate_pct: before.taxRatePct });
      await auditPricing(db, { entityType: "service", entityId: serviceId, action: "SERVICE_UPDATED", actor: user, before, after });
      return json({ service: after }, 200, reqId);
    }

    if (req.method === "POST" && norm === "/payments/admin/coupons") {
      requireAdmin(user, env);
      const body = await req.json().catch(() => null) as Record<string, unknown> | null;
      const code = String(body?.code || "").trim().toUpperCase();
      if (!COUPON_RE.test(code)) throw new PayErr("Coupon code must be 3-32 chars (A-Z, 0-9, _, -)", 400, "INVALID_COUPON");
      const discountType = body?.discountType === "FLAT_PAISE" ? "FLAT_PAISE" : "PERCENT";
      const discountValue = Number(body?.discountValue);
      if (!Number.isInteger(discountValue) || discountValue <= 0) throw new PayErr("discountValue must be a positive integer", 400, "INVALID_COUPON");
      if (discountType === "PERCENT" && discountValue > 100) throw new PayErr("Percentage discount cannot exceed 100", 400, "INVALID_COUPON");
      const row = {
        code,
        description: String(body?.description || "").trim().slice(0, 240),
        discount_type: discountType,
        discount_value: discountValue,
        max_discount_paise: body?.maxDiscountPaise ? Number(body.maxDiscountPaise) : null,
        min_order_paise: body?.minOrderPaise ? Number(body.minOrderPaise) : 0,
        max_redemptions: body?.maxRedemptions ? Number(body.maxRedemptions) : null,
        service_id: typeof body?.serviceId === "string" && body.serviceId.trim() ? body.serviceId.trim().toLowerCase() : null,
        is_active: body?.isActive !== false,
        expires_at: typeof body?.expiresAt === "string" && body.expiresAt.trim() ? body.expiresAt.trim() : null,
        created_by: user.id,
        updated_at: new Date().toISOString(),
      };
      const { error } = await db.from("payment_coupons").insert(row);
      if (error?.code === "23505") throw new PayErr("Coupon code already exists", 409, "DUPLICATE_COUPON");
      if (error) throw new PayErr("Failed to create coupon", 500, "DB_ERROR");
      await auditPricing(db, { entityType: "coupon", entityId: code, action: "COUPON_CREATED", actor: user, after: mapCoupon({ ...row, redemptions_count: 0 }) });
      return json({ coupon: mapCoupon({ ...row, redemptions_count: 0 }) }, 201, reqId);
    }

    const couponMatch = norm.match(/^\/payments\/admin\/coupons\/([^/]+)$/);
    if (req.method === "PUT" && couponMatch) {
      requireAdmin(user, env);
      const code = safeDecodeId(couponMatch[1], "coupon code").toUpperCase();
      const { data: before } = await db.from("payment_coupons").select("*").eq("code", code).maybeSingle();
      if (!before) throw new PayErr("Coupon not found", 404, "COUPON_NOT_FOUND");
      const body = await req.json().catch(() => null) as Record<string, unknown> | null;
      const update = {
        is_active: typeof body?.isActive === "boolean" ? body.isActive : before.is_active,
        description: typeof body?.description === "string" ? body.description.trim().slice(0, 240) : before.description,
        expires_at: body?.expiresAt !== undefined ? (body.expiresAt ? String(body.expiresAt) : null) : before.expires_at,
        updated_at: new Date().toISOString(),
      };
      const { error } = await db.from("payment_coupons").update(update).eq("code", code);
      if (error) throw new PayErr("Failed to update coupon", 500, "DB_ERROR");
      const after = mapCoupon({ ...before, ...update });
      await auditPricing(db, { entityType: "coupon", entityId: code, action: "COUPON_UPDATED", actor: user, before: mapCoupon(before), after });
      return json({ coupon: after }, 200, reqId);
    }

    throw new PayErr("Payment endpoint not found", 404, "NOT_FOUND");
  } catch (err) {
    if (err instanceof PayErr) {
      return json({ success: false, error: err.message, code: err.code }, err.status, reqId);
    }
    console.error(`[payments] reqId=${reqId} unhandled:`, err instanceof Error ? err.message : String(err));
    return json({ success: false, error: "Payment service error" }, 500, reqId);
  }
}
