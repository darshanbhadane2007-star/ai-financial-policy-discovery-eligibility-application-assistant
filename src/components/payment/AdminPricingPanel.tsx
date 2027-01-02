import { useEffect, useState } from 'react';
import {
  createAdminCoupon,
  createAdminService,
  formatPaiseToInr,
  getAdminPricingConfig,
  updateAdminCoupon,
  updateAdminPaymentSettings,
  updateAdminService,
  type PaymentCouponDTO,
  type PaymentSettingsDTO,
  type PricingAuditLogDTO,
  type ServiceCatalogDTO,
} from '../../lib/paymentApi';
import { Badge, Button, Card, Skeleton, useToast } from '../ui';

const INPUT_CLS =
  'w-full rounded-[6px] border border-line bg-canvas px-3 py-1.5 text-xs text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20';

export function AdminPricingPanel() {
  const pushToast = useToast();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<PaymentSettingsDTO | null>(null);
  const [services, setServices] = useState<ServiceCatalogDTO[]>([]);
  const [coupons, setCoupons] = useState<PaymentCouponDTO[]>([]);
  const [auditLogs, setAuditLogs] = useState<PricingAuditLogDTO[]>([]);
  const [savingSettings, setSavingSettings] = useState(false);

  const [newSvc, setNewSvc] = useState({
    serviceId: '',
    category: 'Application Assistance',
    title: '',
    description: '',
    priceRupees: '199',
  });
  const [newCoupon, setNewCoupon] = useState({
    code: '',
    description: '',
    discountType: 'PERCENT' as 'PERCENT' | 'FLAT_PAISE',
    discountValue: '10',
    minOrderRupees: '0',
    serviceId: '',
    expiresAt: '',
  });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAdminPricingConfig();
      setSettings(res.settings);
      setServices(res.services);
      setCoupons(res.coupons);
      setAuditLogs(res.auditLogs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load pricing configuration.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const saveSettings = async (patch: Partial<PaymentSettingsDTO>) => {
    if (!settings) return;
    setSavingSettings(true);
    try {
      const res = await updateAdminPaymentSettings(patch);
      setSettings(res.settings);
      pushToast({ msg: 'Payment settings saved and audited.', tone: 'success' });
      load();
    } catch (err) {
      pushToast({ msg: err instanceof Error ? err.message : 'Failed to update settings.', tone: 'error' });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleToggleService = async (svc: ServiceCatalogDTO, patch: Partial<ServiceCatalogDTO>) => {
    try {
      await updateAdminService(svc.serviceId, patch);
      pushToast({ msg: `Updated ${svc.title}.`, tone: 'success' });
      load();
    } catch (err) {
      pushToast({ msg: err instanceof Error ? err.message : 'Failed to update service.', tone: 'error' });
    }
  };

  const handleCreateService = async (e: React.FormEvent) => {
    e.preventDefault();
    const basePricePaise = Math.round(Number(newSvc.priceRupees) * 100);
    if (!Number.isInteger(basePricePaise) || basePricePaise < 0) {
      pushToast({ msg: 'Enter a valid non-negative price in INR.', tone: 'error' });
      return;
    }
    try {
      await createAdminService({
        serviceId: newSvc.serviceId.trim().toLowerCase(),
        category: newSvc.category.trim(),
        title: newSvc.title.trim(),
        description: newSvc.description.trim(),
        basePricePaise,
        discountPaise: 0,
        taxable: true,
        taxRatePct: null,
        isActive: true,
        isFeeWaived: false,
        activationRule: 'ON_PAYMENT_VERIFIED',
      });
      pushToast({ msg: 'Service created.', tone: 'success' });
      setNewSvc({ serviceId: '', category: 'Application Assistance', title: '', description: '', priceRupees: '199' });
      load();
    } catch (err) {
      pushToast({ msg: err instanceof Error ? err.message : 'Could not create service.', tone: 'error' });
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawVal = Number(newCoupon.discountValue);
    const discountValue = newCoupon.discountType === 'FLAT_PAISE' ? Math.round(rawVal * 100) : Math.round(rawVal);
    const minOrderPaise = Math.round((Number(newCoupon.minOrderRupees) || 0) * 100);
    try {
      await createAdminCoupon({
        code: newCoupon.code.trim().toUpperCase(),
        description: newCoupon.description.trim(),
        discountType: newCoupon.discountType,
        discountValue,
        minOrderPaise,
        serviceId: newCoupon.serviceId || null,
        expiresAt: newCoupon.expiresAt || null,
        isActive: true,
      });
      pushToast({ msg: 'Coupon created.', tone: 'success' });
      setNewCoupon({ code: '', description: '', discountType: 'PERCENT', discountValue: '10', minOrderRupees: '0', serviceId: '', expiresAt: '' });
      load();
    } catch (err) {
      pushToast({ msg: err instanceof Error ? err.message : 'Could not create coupon.', tone: 'error' });
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (error || !settings) {
    return (
      <Card className="border-fail/30 bg-fail-050 p-5 text-sm text-fail" role="alert">
        {error || 'Unable to load pricing configuration.'}
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Global Payment Mode & Tax Settings */}
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-ink">Global Monetization &amp; Free Mode</h2>
            <p className="text-xs text-muted">
              Scheme discovery, eligibility info, and official portal access are always free. Toggle optional assistance charges below.
            </p>
          </div>
          <Badge tone={settings.freeMode ? 'pass' : settings.razorpayEnabled ? 'neutral' : 'review'}>
            {settings.freeMode ? 'FREE MODE ACTIVE' : settings.paidServicesEnabled ? 'PAID ASSISTANCE ENABLED' : 'PAID DISABLED'}
          </Badge>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex items-center justify-between rounded-lg border border-line bg-canvas p-3 text-xs">
            <span className="font-medium text-ink">Platform Free Mode</span>
            <input
              type="checkbox"
              checked={settings.freeMode}
              disabled={savingSettings}
              onChange={(e) => saveSettings({ freeMode: e.target.checked })}
              className="h-4 w-4 accent-brand"
            />
          </label>
          <label className="flex items-center justify-between rounded-lg border border-line bg-canvas p-3 text-xs">
            <span className="font-medium text-ink">Paid Services Enabled</span>
            <input
              type="checkbox"
              checked={settings.paidServicesEnabled}
              disabled={savingSettings}
              onChange={(e) => saveSettings({ paidServicesEnabled: e.target.checked })}
              className="h-4 w-4 accent-brand"
            />
          </label>
          <label className="flex items-center justify-between rounded-lg border border-line bg-canvas p-3 text-xs">
            <span className="font-medium text-ink">Razorpay Checkout</span>
            <input
              type="checkbox"
              checked={settings.razorpayEnabled}
              disabled={savingSettings}
              onChange={(e) => saveSettings({ razorpayEnabled: e.target.checked })}
              className="h-4 w-4 accent-brand"
            />
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="gst-rate-pct" className="mb-1 block text-xs font-medium text-ink-700">Default GST Rate (%)</label>
            <div className="flex gap-2">
              <input
                id="gst-rate-pct"
                type="number"
                min="0"
                max="28"
                step="0.5"
                value={settings.gstRatePct}
                onChange={(e) => setSettings({ ...settings, gstRatePct: Number(e.target.value) })}
                className={INPUT_CLS}
              />
              <Button size="sm" variant="secondary" disabled={savingSettings} onClick={() => saveSettings({ gstRatePct: settings.gstRatePct })}>
                Save
              </Button>
            </div>
          </div>
          <div>
            <label htmlFor="refund-policy-input" className="mb-1 block text-xs font-medium text-ink-700">Cancellation &amp; Refund Policy</label>
            <div className="flex gap-2">
              <input
                id="refund-policy-input"
                type="text"
                value={settings.refundPolicy}
                onChange={(e) => setSettings({ ...settings, refundPolicy: e.target.value })}
                className={INPUT_CLS}
              />
              <Button size="sm" variant="secondary" disabled={savingSettings} onClick={() => saveSettings({ refundPolicy: settings.refundPolicy })}>
                Save
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Service Catalog */}
      <Card className="space-y-4 p-5">
        <h2 className="text-base font-semibold text-ink">Service Catalog (Integer Paise Server Pricing)</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="border-b border-line text-[11px] uppercase tracking-wider text-muted">
              <tr>
                <th className="py-2 pr-3">Service</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Base Price</th>
                <th className="py-2 pr-3">Discount</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {services.map((svc) => (
                <tr key={svc.serviceId}>
                  <td className="py-3 pr-3">
                    <p className="font-semibold text-ink">{svc.title}</p>
                    <p className="font-mono text-[10px] text-muted">{svc.serviceId}</p>
                  </td>
                  <td className="py-3 pr-3 text-muted">{svc.category}</td>
                  <td className="py-3 pr-3 font-mono text-ink">{formatPaiseToInr(svc.basePricePaise)}</td>
                  <td className="py-3 pr-3 font-mono text-muted">{formatPaiseToInr(svc.discountPaise)}</td>
                  <td className="py-3 pr-3">
                    <div className="flex flex-wrap gap-1">
                      <Badge tone={svc.isActive ? 'pass' : 'fail'}>{svc.isActive ? 'Active' : 'Hidden'}</Badge>
                      {svc.isFeeWaived && <Badge tone="review">Waived</Badge>}
                    </div>
                  </td>
                  <td className="py-3 text-right">
                    <div className="inline-flex gap-1.5">
                      <Button size="sm" variant="secondary" onClick={() => handleToggleService(svc, { isFeeWaived: !svc.isFeeWaived })}>
                        {svc.isFeeWaived ? 'Restore Fee' : 'Waive Fee'}
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => handleToggleService(svc, { isActive: !svc.isActive })}>
                        {svc.isActive ? 'Disable' : 'Enable'}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <form onSubmit={handleCreateService} className="grid gap-2 border-t border-line pt-4 sm:grid-cols-5">
          <input required placeholder="service_id_slug" value={newSvc.serviceId} onChange={(e) => setNewSvc({ ...newSvc, serviceId: e.target.value })} className={INPUT_CLS} aria-label="New service ID" />
          <input required placeholder="Service Title" value={newSvc.title} onChange={(e) => setNewSvc({ ...newSvc, title: e.target.value })} className={INPUT_CLS} aria-label="New service title" />
          <input required placeholder="Category" value={newSvc.category} onChange={(e) => setNewSvc({ ...newSvc, category: e.target.value })} className={INPUT_CLS} aria-label="New service category" />
          <input required type="number" min="0" step="1" placeholder="Price (INR)" value={newSvc.priceRupees} onChange={(e) => setNewSvc({ ...newSvc, priceRupees: e.target.value })} className={INPUT_CLS} aria-label="New service price in INR" />
          <Button type="submit" size="sm">Add Service</Button>
        </form>
      </Card>

      {/* Promotional Coupons */}
      <Card className="space-y-4 p-5">
        <h2 className="text-base font-semibold text-ink">Promotional Coupons</h2>
        {coupons.length === 0 ? (
          <p className="text-xs text-muted">No coupons created yet.</p>
        ) : (
          <div className="divide-y divide-line text-xs">
            {coupons.map((c) => (
              <div key={c.code} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <span className="font-mono font-semibold text-ink">{c.code}</span>
                  <span className="ml-2 text-muted">
                    {c.discountType === 'PERCENT' ? `${c.discountValue}% off` : `${formatPaiseToInr(c.discountValue)} off`}
                    {c.serviceId ? ` · ${c.serviceId}` : ' · All services'}
                    {` · ${c.redemptionsCount} used`}
                  </span>
                </div>
                <Button size="sm" variant="secondary" onClick={async () => { await updateAdminCoupon(c.code, { isActive: !c.isActive }); load(); }}>
                  {c.isActive ? 'Deactivate' : 'Activate'}
                </Button>
              </div>
            ))}
          </div>
        )}
        <form onSubmit={handleCreateCoupon} className="grid gap-2 border-t border-line pt-4 sm:grid-cols-6">
          <input required placeholder="CODE2027" value={newCoupon.code} onChange={(e) => setNewCoupon({ ...newCoupon, code: e.target.value.toUpperCase() })} className={INPUT_CLS} aria-label="Coupon code" />
          <select value={newCoupon.discountType} onChange={(e) => setNewCoupon({ ...newCoupon, discountType: e.target.value as 'PERCENT' | 'FLAT_PAISE' })} className={INPUT_CLS} aria-label="Coupon discount type">
            <option value="PERCENT">Percent (%)</option>
            <option value="FLAT_PAISE">Flat (INR)</option>
          </select>
          <input required type="number" min="1" placeholder="Value" value={newCoupon.discountValue} onChange={(e) => setNewCoupon({ ...newCoupon, discountValue: e.target.value })} className={INPUT_CLS} aria-label="Coupon value" />
          <input placeholder="Min INR" type="number" min="0" value={newCoupon.minOrderRupees} onChange={(e) => setNewCoupon({ ...newCoupon, minOrderRupees: e.target.value })} className={INPUT_CLS} aria-label="Minimum order INR" />
          <input type="date" value={newCoupon.expiresAt} onChange={(e) => setNewCoupon({ ...newCoupon, expiresAt: e.target.value })} className={INPUT_CLS} aria-label="Coupon expiry date" />
          <Button type="submit" size="sm">Create Coupon</Button>
        </form>
      </Card>

      {/* Immutable Audit Trail */}
      <Card className="space-y-3 p-5">
        <h2 className="text-base font-semibold text-ink">Pricing Audit Log</h2>
        {auditLogs.length === 0 ? (
          <p className="text-xs text-muted">No pricing changes recorded yet.</p>
        ) : (
          <ul className="divide-y divide-line text-xs">
            {auditLogs.slice(0, 20).map((log) => (
              <li key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <span className="font-mono font-semibold text-ink">{log.action}</span>
                  <span className="ml-2 text-muted">{log.entity_type}:{log.entity_id} by {log.actor_email || log.actor_id}</span>
                </span>
                <span className="font-mono text-[11px] text-faint">{new Date(log.created_at).toLocaleString('en-IN')}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
