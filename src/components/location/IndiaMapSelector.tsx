import { useEffect, useMemo, useState } from 'react';
import indiaMap from '@svg-maps/india';
import { MapPin, Search, CheckCircle2, Info, Loader2 } from 'lucide-react';
import {
  fetchLgdVillages,
  type LgdDistrict,
  type LgdState,
  type LgdSubdistrict,
  type LgdVillage,
} from '../../lib/locationApi';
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
  subdistricts: LgdSubdistrict[];
  selectedSubdistrict: LgdSubdistrict | null;
  selectedVillage: LgdVillage | null;
  residenceType: 'rural' | 'urban';
  urbanLocalBody: string;
  loadingDistricts: boolean;
  loadingSubdistricts: boolean;
  onSelectState: (state: LgdState) => void;
  onSelectDistrict: (district: LgdDistrict | null) => void;
  onSelectSubdistrict: (subdistrict: LgdSubdistrict | null) => void;
  onSelectVillage: (village: LgdVillage | null) => void;
  onChangeResidenceType: (type: 'rural' | 'urban') => void;
  onChangeUrbanLocalBody: (value: string) => void;
}

const VILLAGE_PAGE_SIZE = 50;

// @svg-maps/india v2.0.0 uses pre-2019 merged boundary IDs:
// 'dd' and 'dn' both belong to Dadra & Nagar Haveli and Daman & Diu (LGD 38)
function svgIdToLgdState(svgId: string, states: LgdState[]): LgdState | undefined {
  if (svgId === 'dd') return states.find((s) => s.lgd_code === 38);
  return states.find((s) => s.svg_id === svgId);
}

export function IndiaMapSelector({
  states,
  selectedState,
  districts,
  selectedDistrict,
  subdistricts,
  selectedSubdistrict,
  selectedVillage,
  residenceType,
  urbanLocalBody,
  loadingDistricts,
  loadingSubdistricts,
  onSelectState,
  onSelectDistrict,
  onSelectSubdistrict,
  onSelectVillage,
  onChangeResidenceType,
  onChangeUrbanLocalBody,
}: IndiaMapSelectorProps) {
  const [hoveredState, setHoveredState] = useState<LgdState | null>(null);
  const [stateSearch, setStateSearch] = useState('');
  const [districtSearch, setDistrictSearch] = useState('');
  const [subdistrictSearch, setSubdistrictSearch] = useState('');
  const [villageSearch, setVillageSearch] = useState('');

  const [villages, setVillages] = useState<LgdVillage[]>([]);
  const [villageTotal, setVillageTotal] = useState(0);
  const [villageDataStatus, setVillageDataStatus] = useState<
    'verified_official_lgd' | 'pending_lgd_import'
  >('pending_lgd_import');
  const [loadingVillages, setLoadingVillages] = useState(false);
  const [loadingMoreVillages, setLoadingMoreVillages] = useState(false);

  const svgLocations = (indiaMap as unknown as { viewBox: string; locations: SvgLocation[] }).locations;
  const viewBox = (indiaMap as unknown as { viewBox: string }).viewBox;

  const subdistrictTerm =
    selectedState?.subdistrict_term ||
    selectedSubdistrict?.term ||
    (selectedState?.lgd_code === 27 ? 'Taluka' : 'Taluka / Tehsil');

  useEffect(() => {
    setDistrictSearch('');
    setSubdistrictSearch('');
    setVillageSearch('');
  }, [selectedState?.lgd_code]);

  useEffect(() => {
    setSubdistrictSearch('');
    setVillageSearch('');
  }, [selectedDistrict?.lgd_code]);

  useEffect(() => {
    setVillageSearch('');
  }, [selectedSubdistrict?.lgd_code]);

  // Debounced village search scoped strictly to the selected taluka/sub-district
  useEffect(() => {
    if (!selectedSubdistrict) {
      setVillages([]);
      setVillageTotal(0);
      setLoadingVillages(false);
      return;
    }

    let active = true;
    setLoadingVillages(true);
    const timer = window.setTimeout(() => {
      fetchLgdVillages({
        subdistrictLgdCode: selectedSubdistrict.lgd_code,
        districtLgdCode: selectedDistrict?.lgd_code,
        stateLgdCode: selectedState?.lgd_code,
        q: villageSearch,
        limit: VILLAGE_PAGE_SIZE,
        offset: 0,
      })
        .then((res) => {
          if (!active) return;
          setVillages(res.items);
          setVillageTotal(res.total);
          setVillageDataStatus(res.dataStatus);
        })
        .catch(() => {
          if (!active) return;
          setVillages([]);
          setVillageTotal(0);
          setVillageDataStatus('pending_lgd_import');
        })
        .finally(() => {
          if (active) setLoadingVillages(false);
        });
    }, 200);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [selectedSubdistrict?.lgd_code, villageSearch]);

  const handleLoadMoreVillages = async () => {
    if (!selectedSubdistrict || loadingMoreVillages || villages.length >= villageTotal) return;
    setLoadingMoreVillages(true);
    try {
      const res = await fetchLgdVillages({
        subdistrictLgdCode: selectedSubdistrict.lgd_code,
        districtLgdCode: selectedDistrict?.lgd_code,
        stateLgdCode: selectedState?.lgd_code,
        q: villageSearch,
        limit: VILLAGE_PAGE_SIZE,
        offset: villages.length,
      });
      setVillages((prev) => {
        const seen = new Set(prev.map((v) => v.lgd_code));
        return [...prev, ...res.items.filter((v) => !seen.has(v.lgd_code))];
      });
      setVillageTotal(res.total);
    } catch {
      setVillageDataStatus('pending_lgd_import');
    } finally {
      setLoadingMoreVillages(false);
    }
  };

  const filteredStates = useMemo(() => {
    const q = stateSearch.trim().toLowerCase();
    if (!q) return states;
    return states.filter((s) => s.name.toLowerCase().includes(q));
  }, [states, stateSearch]);

  const filteredDistricts = useMemo(() => {
    const raw = districtSearch.trim();
    const q = raw.toLowerCase();
    if (!q) return districts;
    return districts.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.former_name && d.former_name.toLowerCase().includes(q)) ||
        (d.local_name && d.local_name.includes(raw))
    );
  }, [districts, districtSearch]);

  const filteredSubdistricts = useMemo(() => {
    const raw = subdistrictSearch.trim();
    const q = raw.toLowerCase();
    if (!q) return subdistricts;
    return subdistricts.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.former_name && s.former_name.toLowerCase().includes(q)) ||
        (s.local_name && s.local_name.includes(raw))
    );
  }, [subdistricts, subdistrictSearch]);

  const activeTooltip = hoveredState || selectedState;

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Interactive Vector India Map */}
      <div className="min-w-0 lg:col-span-6">
        <div className="relative min-w-0 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 sm:p-5 lg:sticky lg:top-6">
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
                    aria-label={st ? `${st.name} (${st.entity_type})` : loc.name}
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
                    <title>{st ? st.name : loc.name}</title>
                  </path>
                );
              })}
            </svg>
          </div>

          <p className="mt-3 flex items-start gap-1.5 break-words text-[11px] leading-relaxed text-zinc-500">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">
              State boundaries: <span className="font-medium">@svg-maps/india</span> (CC-BY-4.0). Administrative directory: Government of India Local Government Directory (lgdirectory.gov.in) &amp; Maharashtra Village Directory (mahavillages.mahabhumi.gov.in). Ladakh is selectable from the state list alongside Jammu &amp; Kashmir.
            </span>
          </p>
        </div>
      </div>

      {/* Right Column: Complete Vertical Location Hierarchy */}
      <div className="min-w-0 space-y-4 lg:col-span-6">
        {/* 1. State / Union Territory */}
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="state-search" className="block text-xs font-semibold uppercase tracking-wider text-zinc-500">
              1. State / Union Territory
            </label>
            <span className="tabular-nums text-[11px] text-zinc-500">{states.length} available</span>
          </div>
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

          <div className="mt-2.5 max-h-40 space-y-1 overflow-y-auto pr-1" role="listbox" aria-label="Indian states and union territories">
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
                  <span className="flex items-center gap-1.5 truncate">
                    {active && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />}
                    <span className="truncate">{st.name}</span>
                  </span>
                  {st.entity_type === 'Union Territory' && (
                    <span className="ml-2 shrink-0 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600">
                      Union Territory
                    </span>
                  )}
                </button>
              );
            })}
            {filteredStates.length === 0 && (
              <p className="py-3 text-center text-xs text-zinc-500">No state matches “{stateSearch}”.</p>
            )}
          </div>
        </div>

        {/* 2. District */}
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="district-search" className="block text-xs font-semibold uppercase tracking-wider text-zinc-500">
              2. District {selectedState ? `— ${selectedState.name}` : ''}
            </label>
            {districts.length > 0 && (
              <span className="tabular-nums rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                {districts.length} districts
              </span>
            )}
          </div>

          {!selectedState ? (
            <p className="mt-3 text-xs text-zinc-500">
              Select a state from the map or list above to view its districts.
            </p>
          ) : loadingDistricts ? (
            <p className="mt-3 flex items-center gap-2 text-xs text-zinc-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              Loading districts for {selectedState.name}…
            </p>
          ) : districts.length === 0 ? (
            <div className="mt-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-600">
              Official district records for <strong>{selectedState.name}</strong> are not available yet. You can continue with state-level scheme discovery.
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
                  placeholder={`Search district in ${selectedState.name}…`}
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50/70 pl-9 pr-3 text-sm text-zinc-900 focus:border-emerald-600 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="mt-2.5 max-h-44 space-y-1 overflow-y-auto pr-1" role="listbox" aria-label="Districts">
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
                            (formerly {d.former_name})
                          </span>
                        )}
                      </span>
                      {d.local_name && (
                        <span className="ml-2 shrink-0 text-[11px] text-zinc-500">{d.local_name}</span>
                      )}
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

        {/* 3. Taluka / Tehsil / Mandal / Sub-district (dynamic official term) */}
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="subdistrict-search" className="block text-xs font-semibold uppercase tracking-wider text-zinc-500">
              3. {subdistrictTerm} {selectedDistrict ? `— ${selectedDistrict.name}` : ''}
            </label>
            {subdistricts.length > 0 && (
              <span className="tabular-nums rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                {subdistricts.length} {subdistrictTerm.toLowerCase()}s
              </span>
            )}
          </div>

          {!selectedDistrict ? (
            <p className="mt-3 text-xs text-zinc-500">
              Select a district above to view its official {subdistrictTerm.toLowerCase()} list.
            </p>
          ) : loadingSubdistricts ? (
            <p className="mt-3 flex items-center gap-2 text-xs text-zinc-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              Loading {subdistrictTerm.toLowerCase()}s for {selectedDistrict.name}…
            </p>
          ) : subdistricts.length === 0 ? (
            <div className="mt-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-600">
              Official {subdistrictTerm.toLowerCase()} records for <strong>{selectedDistrict.name}</strong> are pending directory import. You can continue with district-level discovery.
            </div>
          ) : (
            <>
              <div className="relative mt-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" aria-hidden="true" />
                <input
                  id="subdistrict-search"
                  type="search"
                  value={subdistrictSearch}
                  onChange={(e) => setSubdistrictSearch(e.target.value)}
                  placeholder={`Search ${subdistrictTerm.toLowerCase()} in ${selectedDistrict.name}…`}
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50/70 pl-9 pr-3 text-sm text-zinc-900 focus:border-emerald-600 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="mt-2.5 max-h-44 space-y-1 overflow-y-auto pr-1" role="listbox" aria-label={subdistrictTerm}>
                {filteredSubdistricts.map((sub) => {
                  const active = selectedSubdistrict?.lgd_code === sub.lgd_code;
                  return (
                    <button
                      key={sub.lgd_code}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => onSelectSubdistrict(sub)}
                      className={cx(
                        'flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors',
                        active
                          ? 'bg-emerald-50 font-semibold text-emerald-900 ring-1 ring-emerald-200'
                          : 'text-zinc-700 hover:bg-zinc-100'
                      )}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        {active && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />}
                        <span className="truncate">{sub.name}</span>
                        {sub.former_name && (
                          <span className="truncate text-[10px] font-normal text-zinc-400">
                            (formerly {sub.former_name})
                          </span>
                        )}
                      </span>
                      {sub.local_name && (
                        <span className="ml-2 shrink-0 text-[11px] text-zinc-500">{sub.local_name}</span>
                      )}
                    </button>
                  );
                })}
                {filteredSubdistricts.length === 0 && (
                  <p className="py-3 text-center text-xs text-zinc-500">
                    No {subdistrictTerm.toLowerCase()} matches “{subdistrictSearch}”.
                  </p>
                )}
              </div>
            </>
          )}
        </div>

        {/* 4. Residence Type & Village (Optional for Urban) */}
        <div
          className={cx(
            'rounded-xl border border-zinc-200 bg-white p-4 shadow-[var(--shadow-card)]',
            !selectedSubdistrict && 'opacity-70'
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="village-search" className="block text-xs font-semibold uppercase tracking-wider text-zinc-500">
              4. {residenceType === 'urban' ? 'City / Local Body (Optional)' : 'Village'}
              {selectedSubdistrict ? ` — ${selectedSubdistrict.name}` : ''}
            </label>
            <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 text-[11px] font-medium" role="radiogroup" aria-label="Residence area type">
              <button
                type="button"
                role="radio"
                aria-checked={residenceType === 'rural'}
                onClick={() => onChangeResidenceType('rural')}
                className={cx(
                  'rounded-md px-2.5 py-1 transition-colors',
                  residenceType === 'rural'
                    ? 'bg-white text-emerald-900 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                )}
              >
                Rural
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={residenceType === 'urban'}
                onClick={() => onChangeResidenceType('urban')}
                className={cx(
                  'rounded-md px-2.5 py-1 transition-colors',
                  residenceType === 'urban'
                    ? 'bg-white text-emerald-900 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                )}
              >
                Urban
              </button>
            </div>
          </div>

          {residenceType === 'urban' ? (
            <div className="mt-3 space-y-2">
              <input
                id="urban-local-body"
                type="text"
                value={urbanLocalBody}
                onChange={(e) => onChangeUrbanLocalBody(e.target.value)}
                disabled={!selectedDistrict}
                maxLength={120}
                placeholder="City / Municipal Corporation / Municipality / Ward (optional)"
                className="h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 text-sm text-zinc-900 focus:border-emerald-600 focus:bg-white focus:outline-none disabled:cursor-not-allowed"
              />
              <p className="text-[11px] text-zinc-500">
                Urban residents do not need to select a revenue village. Leave this blank or enter your city / ward name.
              </p>
            </div>
          ) : !selectedSubdistrict ? (
            <div className="mt-2 space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" aria-hidden="true" />
                <input
                  id="village-search"
                  type="search"
                  disabled
                  placeholder={`Select a ${subdistrictTerm.toLowerCase()} first to search villages…`}
                  className="h-9 w-full cursor-not-allowed rounded-lg border border-zinc-200 bg-zinc-100 pl-9 pr-3 text-sm text-zinc-500"
                />
              </div>
            </div>
          ) : (
            <div className="mt-2 space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" aria-hidden="true" />
                <input
                  id="village-search"
                  type="search"
                  value={villageSearch}
                  onChange={(e) => setVillageSearch(e.target.value)}
                  placeholder="Search village in English or local language…"
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50/70 pl-9 pr-3 text-sm text-zinc-900 focus:border-emerald-600 focus:bg-white focus:outline-none"
                />
              </div>

              {loadingVillages ? (
                <p className="flex items-center gap-2 py-2 text-xs text-zinc-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Loading villages for {selectedSubdistrict.name}…
                </p>
              ) : villageDataStatus === 'pending_lgd_import' ? (
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-600">
                  Official village records for <strong>{selectedSubdistrict.name}</strong> are pending directory import. You can continue with {subdistrictTerm.toLowerCase()}-level discovery.
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between text-[11px] text-zinc-500">
                    <span className="tabular-nums">
                      Showing {villages.length} of {villageTotal} official villages
                    </span>
                    {selectedVillage && (
                      <button
                        type="button"
                        onClick={() => onSelectVillage(null)}
                        className="font-medium text-emerald-700 hover:underline"
                      >
                        Clear village
                      </button>
                    )}
                  </div>
                  <div className="max-h-48 space-y-1 overflow-y-auto pr-1" role="listbox" aria-label="Villages">
                    {villages.map((v) => {
                      const active = selectedVillage?.lgd_code === v.lgd_code;
                      return (
                        <button
                          key={v.lgd_code}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => onSelectVillage(v)}
                          className={cx(
                            'flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors',
                            active
                              ? 'bg-emerald-50 font-semibold text-emerald-900 ring-1 ring-emerald-200'
                              : 'text-zinc-700 hover:bg-zinc-100'
                          )}
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            {active && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />}
                            <span className="truncate">{v.name}</span>
                          </span>
                          {v.local_name && (
                            <span className="ml-2 shrink-0 text-[11px] text-zinc-500">{v.local_name}</span>
                          )}
                        </button>
                      );
                    })}
                    {villages.length === 0 && (
                      <p className="py-3 text-center text-xs text-zinc-500">
                        No village matches “{villageSearch}”.
                      </p>
                    )}
                  </div>
                  {villages.length < villageTotal && (
                    <button
                      type="button"
                      onClick={handleLoadMoreVillages}
                      disabled={loadingMoreVillages}
                      className="mt-1 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-60"
                    >
                      {loadingMoreVillages && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                      Load more villages ({villageTotal - villages.length} remaining)
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
