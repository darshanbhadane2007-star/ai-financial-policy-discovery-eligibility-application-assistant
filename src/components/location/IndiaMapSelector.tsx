import { useMemo, useState } from 'react';
import indiaMap from '@svg-maps/india';
import { MapPin, Search, CheckCircle2, Info } from 'lucide-react';
import type { LgdDistrict, LgdState } from '../../lib/locationApi';
import { cx } from '../ui';

interface SvgLocation {
  id: string;
  name: string;
  path: string;
}

interface IndiaMapSelectorProps {
  states: LgdState[];
  selectedState: LgdState | null;
  districts: LgdDistrict[];
  selectedDistrict: LgdDistrict | null;
  loadingDistricts: boolean;
  onSelectState: (state: LgdState) => void;
  onSelectDistrict: (district: LgdDistrict | null) => void;
}

// @svg-maps/india v2.0.0 uses pre-2019 merged boundary IDs:
// 'dd' and 'dn' both belong to LGD 38 (Dadra & Nagar Haveli and Daman & Diu)
function svgIdToLgdState(svgId: string, states: LgdState[]): LgdState | undefined {
  if (svgId === 'dd') return states.find((s) => s.lgd_code === 38);
  return states.find((s) => s.svg_id === svgId);
}

export function IndiaMapSelector({
  states,
  selectedState,
  districts,
  selectedDistrict,
  loadingDistricts,
  onSelectState,
  onSelectDistrict,
}: IndiaMapSelectorProps) {
  const [hoveredState, setHoveredState] = useState<LgdState | null>(null);
  const [stateSearch, setStateSearch] = useState('');
  const [districtSearch, setDistrictSearch] = useState('');

  const svgLocations = (indiaMap as unknown as { viewBox: string; locations: SvgLocation[] }).locations;
  const viewBox = (indiaMap as unknown as { viewBox: string }).viewBox;

  const filteredStates = useMemo(() => {
    const q = stateSearch.trim().toLowerCase();
    if (!q) return states;
    return states.filter(
      (s) => s.name.toLowerCase().includes(q) || String(s.lgd_code).includes(q)
    );
  }, [states, stateSearch]);

  const filteredDistricts = useMemo(() => {
    const q = districtSearch.trim().toLowerCase();
    if (!q) return districts;
    return districts.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.former_name && d.former_name.toLowerCase().includes(q)) ||
        (d.local_name && d.local_name.includes(districtSearch.trim()))
    );
  }, [districts, districtSearch]);

  const activeTooltip = hoveredState || selectedState;

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Interactive Vector India Map */}
      <div className="lg:col-span-7">
        <div className="relative rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-950">Interactive Map of India</h2>
              <p className="text-xs text-zinc-600">
                Click or use Tab + Enter to choose any State or Union Territory.
              </p>
            </div>
            {activeTooltip && (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white px-3 py-1 text-xs font-medium text-emerald-800 shadow-xs">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{activeTooltip.name}</span>
                <span className="font-mono text-[10px] text-zinc-500">LGD {activeTooltip.lgd_code}</span>
              </div>
            )}
          </div>

          <div className="mx-auto max-w-[470px]">
            <svg
              viewBox={viewBox}
              role="group"
              aria-label="Interactive map of Indian states and union territories"
              className="h-auto w-full select-none"
            >
              {svgLocations.map((loc) => {
                const st = svgIdToLgdState(loc.id, states);
                const isSelected =
                  Boolean(st && selectedState && st.lgd_code === selectedState.lgd_code);
                const isHovered =
                  Boolean(st && hoveredState && st.lgd_code === hoveredState.lgd_code);

                return (
                  <path
                    key={loc.id}
                    d={loc.path}
                    tabIndex={0}
                    role="button"
                    aria-label={st ? `${st.name} (${st.entity_type}, LGD ${st.lgd_code})` : loc.name}
                    aria-pressed={isSelected}
                    onClick={() => st && onSelectState(st)}
                    onKeyDown={(e) => {
                      if ((e.key === 'Enter' || e.key === ' ') && st) {
                        e.preventDefault();
                        onSelectState(st);
                      }
                    }}
                    onMouseEnter={() => st && setHoveredState(st)}
                    onMouseLeave={() => setHoveredState(null)}
                    onFocus={() => st && setHoveredState(st)}
                    onBlur={() => setHoveredState(null)}
                    className={cx(
                      'cursor-pointer stroke-[0.75] outline-none transition-colors duration-150',
                      isSelected
                        ? 'fill-emerald-700 stroke-emerald-950'
                        : isHovered
                        ? 'fill-emerald-200 stroke-emerald-700'
                        : 'fill-zinc-100 stroke-zinc-400/80 hover:fill-emerald-100 focus:fill-emerald-200'
                    )}
                  >
                    <title>{st ? `${st.name} (LGD ${st.lgd_code})` : loc.name}</title>
                  </path>
                );
              })}
            </svg>
          </div>

          <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-zinc-500">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              State boundaries: <span className="font-medium">@svg-maps/india</span> (CC-BY-4.0). Codes: official Government of India Local Government Directory (lgdirectory.gov.in). Ladakh is selectable from the state list alongside Jammu &amp; Kashmir.
            </span>
          </p>
        </div>
      </div>

      {/* Right Column: Searchable State + District Picker */}
      <div className="space-y-4 lg:col-span-5">
        {/* State Search & Select */}
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-[var(--shadow-card)]">
          <label htmlFor="state-search" className="block text-xs font-semibold uppercase tracking-wider text-zinc-500">
            1. State / Union Territory ({states.length})
          </label>
          <div className="relative mt-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" aria-hidden="true" />
            <input
              id="state-search"
              type="search"
              value={stateSearch}
              onChange={(e) => setStateSearch(e.target.value)}
              placeholder="Search state or UT (e.g. Maharashtra)…"
              className="h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50/70 pl-9 pr-3 text-sm text-zinc-900 focus:border-emerald-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="mt-2.5 max-h-44 space-y-1 overflow-y-auto pr-1" role="listbox" aria-label="Indian states and union territories">
            {filteredStates.map((st) => {
              const active = selectedState?.lgd_code === st.lgd_code;
              return (
                <button
                  key={st.lgd_code}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => onSelectState(st)}
                  className={cx(
                    'flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors',
                    active
                      ? 'bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200'
                      : 'text-zinc-700 hover:bg-zinc-100'
                  )}
                >
                  <span className="truncate">{st.name}</span>
                  <span className="ml-2 shrink-0 font-mono text-[10px] text-zinc-500">
                    {st.entity_type === 'Union Territory' ? 'UT' : ''} #{st.lgd_code}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* District Search & Select */}
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between">
            <label htmlFor="district-search" className="block text-xs font-semibold uppercase tracking-wider text-zinc-500">
              2. District {selectedState ? `— ${selectedState.name}` : ''}
            </label>
            {districts.length > 0 && (
              <span className="tabular-nums rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                {districts.length} official LGD
              </span>
            )}
          </div>

          {!selectedState ? (
            <p className="mt-3 text-xs text-zinc-500">
              Select a state from the map or list above to view its districts.
            </p>
          ) : loadingDistricts ? (
            <p className="mt-3 text-xs text-zinc-500">Loading districts for {selectedState.name}…</p>
          ) : districts.length === 0 ? (
            <div className="mt-3 space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-600">
              <p>
                Official district-level LGD records for <strong>{selectedState.name}</strong> are not imported yet. You can continue with state-level discovery and all Central + {selectedState.name} schemes.
              </p>
              <p className="text-[11px] text-zinc-500">
                Source: lgdirectory.gov.in (no fabricated district boundaries shown).
              </p>
            </div>
          ) : (
            <>
              <div className="relative mt-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" aria-hidden="true" />
                <input
                  id="district-search"
                  type="search"
                  value={districtSearch}
                  onChange={(e) => setDistrictSearch(e.target.value)}
                  placeholder="Search district (e.g. Pune, Ahilyanagar, Ahmednagar)…"
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50/70 pl-9 pr-3 text-sm text-zinc-900 focus:border-emerald-600 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="mt-2.5 max-h-52 space-y-1 overflow-y-auto pr-1" role="listbox" aria-label="Districts">
                {filteredDistricts.map((d) => {
                  const active = selectedDistrict?.lgd_code === d.lgd_code;
                  return (
                    <button
                      key={d.lgd_code}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => onSelectDistrict(d)}
                      className={cx(
                        'flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors',
                        active
                          ? 'bg-emerald-50 font-semibold text-emerald-900 ring-1 ring-emerald-200'
                          : 'text-zinc-700 hover:bg-zinc-100'
                      )}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        {active && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />}
                        <span className="truncate">{d.name}</span>
                        {d.former_name && (
                          <span className="truncate text-[10px] font-normal text-zinc-400">
                            (fka {d.former_name})
                          </span>
                        )}
                      </span>
                      <span className="ml-2 shrink-0 font-mono text-[10px] text-zinc-500">
                        #{d.lgd_code}
                      </span>
                    </button>
                  );
                })}
                {filteredDistricts.length === 0 && (
                  <p className="py-3 text-center text-xs text-zinc-500">No district matches “{districtSearch}”.</p>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
