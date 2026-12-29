import { PeakChart, type PeakChartDataPoint } from '@/components/ui/peak-chart';

const SAMPLE_DATA: PeakChartDataPoint[] = Array.from({ length: 20 }, (_, i) => ({
  x: 50 + i * 36,
  y: 300 - Math.sin(i * 0.6) * 80 - Math.random() * 40,
  label: `W${i + 1}`,
}));

export function PeakChartDemo() {
  return (
    <div className="flex min-h-[80vh] flex-col items-center justify-center gap-8 p-8">
      <h1 className="font-display text-2xl font-bold text-ink">Peak Chart</h1>
      <div className="rounded-2xl bg-[#121212] p-8">
        <PeakChart data={SAMPLE_DATA} width={760} height={400} color="#0b8043" />
      </div>
    </div>
  );
}

export default PeakChartDemo;

