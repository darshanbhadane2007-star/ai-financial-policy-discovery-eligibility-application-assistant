import { useState } from 'react';
import { ArrowRight, CheckCircle2, Clock, XCircle } from 'lucide-react';

type PersonaKey = 'farmer' | 'student' | 'entrepreneur';
type PreviewStatus = 'ELIGIBLE' | 'REVIEW' | 'NOT_ELIGIBLE';

interface PreviewRow {
  scheme: string;
  category: string;
  status: PreviewStatus;
  detail: string;
}

interface PersonaData {
  label: string;
  summary: string;
  chips: string[];
  rows: PreviewRow[];
}

const PERSONAS: Record<PersonaKey, PersonaData> = {
  farmer: {
    label: 'Farmer',
    summary: 'Rule evaluation preview for an agricultural household',
    chips: ['Age 42', 'Income ₹1.5L', 'Maharashtra', 'Rural'],
    rows: [
      {
        scheme: 'Krishak Utpadak Kshati Sahayata Yojana',
        category: 'Agriculture & Rural',
        status: 'ELIGIBLE',
        detail: 'Farmer status & income ceiling satisfied',
      },
      {
        scheme: 'PM-KISAN Samman Nidhi',
        category: 'Income Support',
        status: 'REVIEW',
        detail: 'Missing landholding record (7/12 extract)',
      },
      {
        scheme: 'PM SVANidhi (Street Vendors)',
        category: 'Urban Micro-finance',
        status: 'NOT_ELIGIBLE',
        detail: 'Designated for urban street vendors only',
      },
    ],
  },
  student: {
    label: 'Student',
    summary: 'Rule evaluation preview for a college applicant',
    chips: ['Age 20', 'Income ₹90K', 'OBC', 'UG Student'],
    rows: [
      {
        scheme: 'Freeship (UG students, income < ₹1L)',
        category: 'Education & Learning',
        status: 'ELIGIBLE',
        detail: 'Income ₹90,000 is within ₹1,00,000 ceiling',
      },
      {
        scheme: 'Post-Matric Scholarship',
        category: 'Scholarship',
        status: 'REVIEW',
        detail: 'Confirm institution code & caste certificate',
      },
      {
        scheme: 'Stand-Up India',
        category: 'Business Loan',
        status: 'NOT_ELIGIBLE',
        detail: 'Requires greenfield enterprise & SC/ST or woman',
      },
    ],
  },
  entrepreneur: {
    label: 'Entrepreneur',
    summary: 'Rule evaluation preview for a new micro-enterprise',
    chips: ['Age 28', 'SC Category', 'New Unit', 'Non-farm'],
    rows: [
      {
        scheme: 'Pradhan Mantri MUDRA Yojana (Shishu)',
        category: 'Micro-finance',
        status: 'ELIGIBLE',
        detail: 'Age 28 ≥ 18 · non-farm business activity',
      },
      {
        scheme: 'PMEGP',
        category: 'Capital Subsidy',
        status: 'ELIGIBLE',
        detail: 'Age 28 ≥ 18 · greenfield micro-enterprise',
      },
      {
        scheme: 'Stand-Up India',
        category: 'Composite Loan',
        status: 'REVIEW',
        detail: 'Requires category certificate for verification',
      },
    ],
  },
};

const STATUS_META: Record<
  PreviewStatus,
  { label: string; cls: string; Icon: typeof CheckCircle2 }
> = {
  ELIGIBLE: {
    label: 'ELIGIBLE',
    cls: 'bg-[#ecfdf5] text-[#065f46] border-[#059669]',
    Icon: CheckCircle2,
  },
  REVIEW: {
    label: 'NEEDS INFO',
    cls: 'bg-[#fbf1de] text-[#9a5b00] border-[#9a5b00]/40',
    Icon: Clock,
  },
  NOT_ELIGIBLE: {
    label: 'NOT ELIGIBLE',
    cls: 'bg-[#fbeae8] text-[#b42318] border-[#b42318]/40',
    Icon: XCircle,
  },
};

export function EligibilityPreviewCard({ onStart }: { onStart: () => void }) {
  const [active, setActive] = useState<PersonaKey>('entrepreneur');
  const persona = PERSONAS[active];

  return (
    <div className="border border-[#059669] bg-white shadow-[0_6px_24px_rgba(0,0,0,0.06)]">
      {/* Header bar */}
      <div className="flex items-center justify-between border-b border-[#059669]/30 bg-[#f7f7f7] px-5 py-3">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#047857]">
            Eligibility Preview
          </p>
          <p className="text-xs text-[#595959]">{persona.summary}</p>
        </div>
        <span className="shrink-0 border border-[#059669] bg-[#ecfdf5] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#065f46]">
          Rule-verified
        </span>
      </div>

      {/* Persona switcher */}
      <div
        role="tablist"
        aria-label="Sample citizen profiles"
        className="grid grid-cols-3 border-b border-[#ededed] bg-white"
      >
        {(Object.keys(PERSONAS) as PersonaKey[]).map((key) => {
          const isSelected = key === active;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActive(key)}
              className={`border-b-2 px-3 py-2.5 text-xs font-semibold transition ${
                isSelected
                  ? 'border-[#047857] bg-[#ecfdf5]/60 text-[#065f46]'
                  : 'border-transparent text-[#595959] hover:bg-[#f7f7f7] hover:text-black'
              }`}
            >
              {PERSONAS[key].label}
            </button>
          );
        })}
      </div>

      {/* Profile attribute chips */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#ededed] px-5 py-3">
        {persona.chips.map((chip) => (
          <span
            key={chip}
            className="border border-[#d1d5db] bg-[#f7f7f7] px-2 py-0.5 font-mono text-[11px] font-medium text-[#1f2937]"
          >
            {chip}
          </span>
        ))}
      </div>

      {/* Evaluation rows */}
      <ul className="divide-y divide-[#ededed]">
        {persona.rows.map((row) => {
          const meta = STATUS_META[row.status];
          const StatusIcon = meta.Icon;
          return (
            <li key={row.scheme} className="px-5 py-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-black">{row.scheme}</p>
                  <p className="mt-0.5 text-xs text-[#595959]">{row.detail}</p>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 border px-2 py-0.5 font-mono text-[10px] font-semibold ${meta.cls}`}
                >
                  <StatusIcon className="h-3 w-3" aria-hidden="true" />
                  {meta.label}
                </span>
              </div>
            </li>
          );
        })}
      </ul>

      {/* Footer action */}
      <div className="flex items-center justify-between gap-3 border-t border-[#059669]/25 bg-[#f7f7f7] px-5 py-3">
        <p className="text-[11px] text-[#595959]">Illustrative sample — never an approval guarantee.</p>
        <button
          type="button"
          onClick={onStart}
          className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#047857] hover:underline"
        >
          Check yours <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
