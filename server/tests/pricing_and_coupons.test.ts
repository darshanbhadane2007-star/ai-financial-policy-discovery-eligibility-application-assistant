import { describe, it, expect } from 'vitest';
import {
  computeServicePricing,
  validateCoupon,
  type PaymentCoupon,
  type PaymentSettings,
  type ServiceCatalogEntry,
} from '../src/payments/pricing';

const BASE_SETTINGS: PaymentSettings = {
  freeMode: false,
  paidServicesEnabled: true,
  razorpayEnabled: true,
  gstRatePct: 18,
  currency: 'INR',
  legalDisclaimer: 'Assistance fee only.',
  refundPolicy: 'Pro-rata refund policy.',
};

const BASE_SERVICE: ServiceCatalogEntry = {
  serviceId: 'application_assistance_standard',
  category: 'Application Assistance',
  title: 'Full Application Preparation',
  description: 'Doc verification & filing help',
  basePricePaise: 79800,
  discountPaise: 0,
  taxable: true,
  taxRatePct: null,
  isActive: true,
  isFeeWaived: false,
  activationRule: 'ON_PAYMENT_VERIFIED',
};

describe('Configurable Pricing & Coupon Engine (integer paise)', () => {
  it('computes standard base + 18% GST accurately in integer paise', () => {
    const p = computeServicePricing(BASE_SETTINGS, BASE_SERVICE);
    expect(p.basePricePaise).toBe(79800);
    expect(p.totalDiscountPaise).toBe(0);
    expect(p.taxPaise).toBe(14364);
    expect(p.totalPaise).toBe(94164);
    expect(p.freeReason).toBeNull();
    expect(p.entitlementSource).toBe('RAZORPAY_VERIFIED');
  });

  it('activates FREE MODE cleanly regardless of service price', () => {
    const p = computeServicePricing({ ...BASE_SETTINGS, freeMode: true }, BASE_SERVICE);
    expect(p.totalPaise).toBe(0);
    expect(p.taxPaise).toBe(0);
    expect(p.freeReason).toBe('FREE_MODE');
    expect(p.entitlementSource).toBe('FREE_MODE');

    const p2 = computeServicePricing({ ...BASE_SETTINGS, paidServicesEnabled: false }, BASE_SERVICE);
    expect(p2.totalPaise).toBe(0);
    expect(p2.freeReason).toBe('FREE_MODE');
  });

  it('supports service-level fee waivers and tax-exempt services', () => {
    const waived = computeServicePricing(BASE_SETTINGS, { ...BASE_SERVICE, isFeeWaived: true });
    expect(waived.totalPaise).toBe(0);
    expect(waived.freeReason).toBe('FEE_WAIVED');

    const nonTax = computeServicePricing(BASE_SETTINGS, { ...BASE_SERVICE, taxable: false, discountPaise: 9800 });
    expect(nonTax.taxableAmountPaise).toBe(70000);
    expect(nonTax.taxPaise).toBe(0);
    expect(nonTax.totalPaise).toBe(70000);
  });

  it('applies percentage coupon with max cap and computes tax on discounted amount', () => {
    const coupon: PaymentCoupon = {
      code: 'SAVE25',
      description: '25% off up to ₹100',
      discountType: 'PERCENT',
      discountValue: 25,
      maxDiscountPaise: 10000,
      minOrderPaise: 20000,
      maxRedemptions: 100,
      redemptionsCount: 10,
      serviceId: null,
      isActive: true,
      expiresAt: null,
    };
    const p = computeServicePricing(BASE_SETTINGS, BASE_SERVICE, coupon);
    expect(p.couponDiscountPaise).toBe(10000); // capped at ₹100 instead of ₹199.50
    expect(p.taxableAmountPaise).toBe(69800);
    expect(p.taxPaise).toBe(12564);
    expect(p.totalPaise).toBe(82364);
  });

  it('unlocks service with COUPON_100 when valid 100% coupon zeroes total', () => {
    const freeCoupon: PaymentCoupon = {
      code: 'WAIVE100',
      description: 'Full waiver',
      discountType: 'PERCENT',
      discountValue: 100,
      maxDiscountPaise: null,
      minOrderPaise: 0,
      maxRedemptions: 5,
      redemptionsCount: 0,
      serviceId: BASE_SERVICE.serviceId,
      isActive: true,
      expiresAt: null,
    };
    const p = computeServicePricing(BASE_SETTINGS, BASE_SERVICE, freeCoupon);
    expect(p.totalPaise).toBe(0);
    expect(p.freeReason).toBe('COUPON_100');
    expect(p.entitlementSource).toBe('COUPON_100');
  });

  it('rejects inactive, expired, exhausted, wrong-service, and below-minimum coupons', () => {
    const base: PaymentCoupon = {
      code: 'TEST',
      description: '',
      discountType: 'FLAT_PAISE',
      discountValue: 5000,
      maxDiscountPaise: null,
      minOrderPaise: 0,
      maxRedemptions: null,
      redemptionsCount: 0,
      serviceId: null,
      isActive: true,
      expiresAt: null,
    };
    expect(validateCoupon({ ...base, isActive: false }, BASE_SERVICE.serviceId, 50000)).toMatchObject({ valid: false, code: 'COUPON_INACTIVE' });
    expect(validateCoupon({ ...base, expiresAt: '2020-01-01T00:00:00Z' }, BASE_SERVICE.serviceId, 50000)).toMatchObject({ valid: false, code: 'COUPON_EXPIRED' });
    expect(validateCoupon({ ...base, maxRedemptions: 3, redemptionsCount: 3 }, BASE_SERVICE.serviceId, 50000)).toMatchObject({ valid: false, code: 'COUPON_EXHAUSTED' });
    expect(validateCoupon({ ...base, serviceId: 'other_service' }, BASE_SERVICE.serviceId, 50000)).toMatchObject({ valid: false, code: 'COUPON_SERVICE_MISMATCH' });
    expect(validateCoupon({ ...base, minOrderPaise: 100000 }, BASE_SERVICE.serviceId, 50000)).toMatchObject({ valid: false, code: 'COUPON_MIN_ORDER_NOT_MET' });
  });

  it('prevents flat coupon from exceeding order total (no negative charges)', () => {
    const huge: PaymentCoupon = {
      code: 'FLAT9999',
      description: '',
      discountType: 'FLAT_PAISE',
      discountValue: 999900,
      maxDiscountPaise: null,
      minOrderPaise: 0,
      maxRedemptions: null,
      redemptionsCount: 0,
      serviceId: null,
      isActive: true,
      expiresAt: null,
    };
    const p = computeServicePricing(BASE_SETTINGS, BASE_SERVICE, huge);
    expect(p.couponDiscountPaise).toBe(79800);
    expect(p.totalPaise).toBe(0);
    expect(p.entitlementSource).toBe('COUPON_100');
  });
});
