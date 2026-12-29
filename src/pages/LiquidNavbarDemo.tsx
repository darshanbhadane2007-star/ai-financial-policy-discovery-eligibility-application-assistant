import { LiquidNavbar, NimbusIcons, type LiquidNavItem } from '@/components/ui/liquid-glass-navbar';

const items: LiquidNavItem[] = [
  { label: 'Home', icon: NimbusIcons.home, fx: 'glow' },
  { label: 'Explore', icon: NimbusIcons.globe, fx: 'spin' },
  { label: 'Travel', icon: NimbusIcons.plane, fx: 'plane' },
  { label: 'Profile', icon: NimbusIcons.user, fx: 'wave' },
];

export function LiquidNavbarDemo() {
  return (
    <div className="flex min-h-[80vh] flex-col items-center justify-center gap-16 p-8">
      <h1 className="font-display text-2xl font-bold text-ink">Liquid Glass Navbar</h1>

      <div className="rounded-2xl bg-[#121212] p-12">
        <LiquidNavbar items={items} tone="dark" />
      </div>

      <div className="rounded-2xl bg-white p-12 shadow-lg">
        <LiquidNavbar items={items} tone="light" />
      </div>
    </div>
  );
}

export default LiquidNavbarDemo;

