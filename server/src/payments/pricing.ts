/**
 * Server-authoritative configurable pricing & coupon engine (integer paise only).
 * Mirrors supabase/functions/schemeguide-api/payments.ts pricing logic.
 */

export interface PaymentSettings {
  freeMode: boolean;
  paidServicesEnabled: boolean;
  razorpayEnabled: boolean;
  gstRatePct: number;
  currency: 'INR';
  legalDisclaimer: string;
  refundPolicy: string;
}

export interface ServiceCatalogEntry {
  serviceId: string;
  category: string;
  title: string;
  description: string;
  basePricePaise: number;
  discountPaise: number;
  taxable: boolean;
  taxRatePct: number | null;
  isActive: boolean;
  isFeeWaived: boolean;
  activationRule: 'ON_PAYMENT_VERIFIED' | 'FREE_IMMEDIATE' | 'ADMIN_APPROVAL';
}

export interface PaymentCoupon {
  code: string;
  description: string;
  discountType: 'PERCENT' | 'FLAT_PAISE';
  discountValue: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  maxRedemptions: number | null;
  redemptionsCount: number;
  serviceId: string | null;
  isActive: boolean;
  expiresAt: string | null;
}

export interface ComputedPricing {
  serviceId: string;
  title: string;
  category: string;
  basePricePaise: number;
  serviceDiscountPaise: number;
  couponCode: string | null;
  couponDiscountPaise: number;
  totalDiscountPaise: number;
  taxableAmountPaise: number;
  taxRatePct: number;
  taxPaise: number;
  totalPaise: number;
  currency: 'INR';
  freeReason: 'FREE_MODE' | 'FEE_WAIVED' | 'COUPON_100' | null;
  entitlementSource: 'RAZORPAY_VERIFIED' | 'FREE_MODE' | 'FEE_WAIVED' | 'COUPON_100';
}

export function validateCoupon(
  coupon: PaymentCoupon | null | undefined,
  serviceId: string,
  orderAmountAfterServiceDiscountPaise: number,
  nowMs = Date.now(),
): { valid: true; discountPaise: number } | { valid: false; reason: string; code: string } {
  if (!coupon) return { valid: false, reason: 'Coupon code not found', code: 'COUPON_NOT_FOUND' };
  if (!coupon.isActive) return { valid: false, reason: 'Coupon code is inactive', code: 'COUPON_INACTIVE' };
  if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() < nowMs) {
    return { valid: false, reason: 'Coupon code has expired', code: 'COUPON_EXPIRED' };
  }
  if (coupon.serviceId && coupon.serviceId !== serviceId) {
    return { valid: false, reason: 'Coupon does not apply to this service', code: 'COUPON_SERVICE_MISMATCH' };
  }
  if (coupon.maxRedemptions !== null && coupon.redemptionsCount >= coupon.maxRedemptions) {
    return { valid: false, reason: 'Coupon redemption limit reached', code: 'COUPON_EXHAUSTED' };
  }
  if (orderAmountAfterServiceDiscountPaise < coupon.minOrderPaise) {
    return {
      valid: false,
      reason: `Minimum order value of ₹${(coupon.minOrderPaise / 100).toFixed(2)} required`,
      code: 'COUPON_MIN_ORDER_NOT_MET',
    };
  }

  let discountPaise =
    coupon.discountType === 'PERCENT'
      ? Math.round((orderAmountAfterServiceDiscountPaise * coupon.discountValue) / 100)
      : coupon.discountValue;

  if (coupon.maxDiscountPaise !== null) {
    discountPaise = Math.min(discountPaise, coupon.maxDiscountPaise);
  }
  discountPaise = Math.max(0, Math.min(orderAmountAfterServiceDiscountPaise, discountPaise));
  return { valid: true, discountPaise };
}

export function computeServicePricing(
  settings: PaymentSettings,
  service: ServiceCatalogEntry,
  coupon?: PaymentCoupon | null,
  nowMs = Date.now(),
): ComputedPricing {
  const basePricePaise = Math.max(0, Math.trunc(service.basePricePaise));
  const taxRatePct = service.taxable ? (service.taxRatePct ?? settings.gstRatePct) : 0;

  if (settings.freeMode || !settings.paidServicesEnabled) {
    return {
      serviceId: service.serviceId,
      title: service.title,
      category: service.category,
      basePricePaise,
      serviceDiscountPaise: basePricePaise,
      couponCode: null,
      couponDiscountPaise: 0,
      totalDiscountPaise: basePricePaise,
      taxableAmountPaise: 0,
      taxRatePct: 0,
      taxPaise: 0,
      totalPaise: 0,
      currency: 'INR',
      freeReason: 'FREE_MODE',
      entitlementSource: 'FREE_MODE',
    };
  }

  if (service.isFeeWaived || service.activationRule === 'FREE_IMMEDIATE' || basePricePaise === 0) {
    return {
      serviceId: service.serviceId,
      title: service.title,
      category: service.category,
      basePricePaise,
      serviceDiscountPaise: basePricePaise,
      couponCode: null,
      couponDiscountPaise: 0,
      totalDiscountPaise: basePricePaise,
      taxableAmountPaise: 0,
      taxRatePct: 0,
      taxPaise: 0,
      totalPaise: 0,
      currency: 'INR',
      freeReason: 'FEE_WAIVED',
      entitlementSource: 'FEE_WAIVED',
    };
  }

  const serviceDiscountPaise = Math.max(0, Math.min(basePricePaise, Math.trunc(service.discountPaise)));
  const afterServiceDiscount = basePricePaise - serviceDiscountPaise;

  let couponCode: string | null = null;
  let couponDiscountPaise = 0;
  if (coupon) {
    const check = validateCoupon(coupon, service.serviceId, afterServiceDiscount, nowMs);
    if (!check.valid) {
      throw Object.assign(new Error(check.reason), { status: 400, code: check.code });
    }
    couponCode = coupon.code;
    couponDiscountPaise = check.discountPaise;
  }

  const totalDiscountPaise = serviceDiscountPaise + couponDiscountPaise;
  const taxableAmountPaise = Math.max(0, basePricePaise - totalDiscountPaise);
  const taxPaise = Math.round((taxableAmountPaise * taxRatePct) / 100);
  const totalPaise = taxableAmountPaise + taxPaise;

  if (totalPaise === 0) {
    return {
      serviceId: service.serviceId,
      title: service.title,
      category: service.category,
      basePricePaise,
      serviceDiscountPaise,
      couponCode,
      couponDiscountPaise,
      totalDiscountPaise,
      taxableAmountPaise: 0,
      taxRatePct,
      taxPaise: 0,
      totalPaise: 0,
      currency: 'INR',
      freeReason: couponCode ? 'COUPON_100' : 'FEE_WAIVED',
      entitlementSource: couponCode ? 'COUPON_100' : 'FEE_WAIVED',
    };
  }

  return {
    serviceId: service.serviceId,
    title: service.title,
    category: service.category,
    basePricePaise,
    serviceDiscountPaise,
    couponCode,
    couponDiscountPaise,
    totalDiscountPaise,
    taxableAmountPaise,
    taxRatePct,
    taxPaise,
    totalPaise,
    currency: 'INR',
    freeReason: null,
    entitlementSource: 'RAZORPAY_VERIFIED',
  };
}
