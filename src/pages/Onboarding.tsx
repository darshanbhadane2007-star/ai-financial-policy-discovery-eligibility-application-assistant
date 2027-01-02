import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  MapPin,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useNavigate } from '../lib/router';
import { useAuth } from '../lib/context/AuthContext';
import {
  emptyCitizenProfile,
  fetchCitizenProfile,
  fetchLgdDistricts,
  fetchLgdStates,
  fetchLgdSubdistricts,
  fetchUserLocation,
  saveCitizenProfile,
  saveUserLocation,
  type CitizenProfileRecord,
  type LgdDistrict,
  type LgdState,
  type LgdSubdistrict,
  type LgdVillage,
} from '../lib/locationApi';
import { IndiaMapSelector } from '../components/location/IndiaMapSelector';
import { Button, Card, cx, useToast } from '../components/ui';

const PROFILE_STEPS = [
  'Personal & Domicile',
  'Financial & Category',
  'Education & Occupation',
  'Specific Criteria',
];

const INPUT_CLS =
  'mt-1 h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-900 focus:border-emerald-600 focus:outline-none';

export function Onboarding() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const pushToast = useToast();

  const [phase, setPhase] = useState<'location' | 'profile'>('location');
  const [profileStep, setProfileStep] = useState(0);
  const [states, setStates] = useState<LgdState[]>([]);
  const [districts, setDistricts] = useState<LgdDistrict[]>([]);
  const [subdistricts, setSubdistricts] = useState<LgdSubdistrict[]>([]);
  const [loadingDistricts, setLoadingDistricts] = useState(false);
  const [loadingSubdistricts, setLoadingSubdistricts] = useState(false);

  const [selectedState, setSelectedState] = useState<LgdState | null>(null);
  const [selectedDistrict, setSelectedDistrict] = useState<LgdDistrict | null>(null);
  const [selectedSubdistrict, setSelectedSubdistrict] = useState<LgdSubdistrict | null>(null);
  const [selectedVillage, setSelectedVillage] = useState<LgdVillage | null>(null);
  const [residenceType, setResidenceType] = useState<'rural' | 'urban'>('rural');
  const [urbanLocalBody, setUrbanLocalBody] = useState('');
  const [profile, setProfile] = useState<CitizenProfileRecord>(() =>
    emptyCitizenProfile(user?.id || 'local')
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchLgdStates(),
      fetchUserLocation(user),
      fetchCitizenProfile(user),
    ]).then(async ([stList, savedLoc, savedProf]) => {
      if (!active) return;
      setStates(stList);
      if (savedProf) {
        setProfile(savedProf);
      } else if (user) {
        setProfile(emptyCitizenProfile(user.id));
      }
      if (savedLoc?.residence_type === 'urban' || savedLoc?.residence_type === 'rural') {
        setResidenceType(savedLoc.residence_type);
      } else if (savedProf?.rural_or_urban) {
        setResidenceType(savedProf.rural_or_urban);
      }
      if (savedLoc?.urban_local_body) {
        setUrbanLocalBody(savedLoc.urban_local_body);
      }
      if (savedLoc?.state_lgd_code) {
        const matched = stList.find((s) => s.lgd_code === savedLoc.state_lgd_code) ?? null;
        if (matched) {
          setSelectedState(matched);
          setLoadingDistricts(true);
          const dList = await fetchLgdDistricts(matched.lgd_code);
          if (!active) return;
          setDistricts(dList);
          setLoadingDistricts(false);
          if (savedLoc.district_lgd_code) {
            const matchedDist = dList.find((d) => d.lgd_code === savedLoc.district_lgd_code) ?? null;
            setSelectedDistrict(matchedDist);
            if (matchedDist) {
              setLoadingSubdistricts(true);
              const subList = await fetchLgdSubdistricts(matchedDist.lgd_code);
              if (!active) return;
              setSubdistricts(subList);
              setLoadingSubdistricts(false);
              if (savedLoc.subdistrict_lgd_code) {
                const matchedSub =
                  subList.find((s) => s.lgd_code === savedLoc.subdistrict_lgd_code) ?? null;
                setSelectedSubdistrict(matchedSub);
                if (matchedSub && savedLoc.village_lgd_code && savedLoc.village_name) {
                  setSelectedVillage({
                    lgd_code: savedLoc.village_lgd_code,
                    subdistrict_lgd_code: matchedSub.lgd_code,
                    district_lgd_code: matchedDist.lgd_code,
                    state_lgd_code: matched.lgd_code,
                    name: savedLoc.village_name,
                    local_name: null,
                    category: null,
                    status: null,
                  });
                }
              }
            }
          }
        }
      }
    });
    return () => {
      active = false;
    };
  }, [user]);

  const stateReqSeq = useRef(0);
  const districtReqSeq = useRef(0);

  const handleSelectState = async (st: LgdState) => {
    const seq = ++stateReqSeq.current;
    ++districtReqSeq.current;
    setSelectedState(st);
    setSelectedDistrict(null);
    setSelectedSubdistrict(null);
    setSelectedVillage(null);
    setSubdistricts([]);
    setUrbanLocalBody('');
    setLoadingDistricts(true);
    try {
      const dList = await fetchLgdDistricts(st.lgd_code);
      if (seq === stateReqSeq.current) setDistricts(dList);
    } finally {
      if (seq === stateReqSeq.current) setLoadingDistricts(false);
    }
  };

  const handleSelectDistrict = async (d: LgdDistrict | null) => {
    const seq = ++districtReqSeq.current;
    setSelectedDistrict(d);
    setSelectedSubdistrict(null);
    setSelectedVillage(null);
    setSubdistricts([]);
    setUrbanLocalBody('');
    if (!d) return;
    setLoadingSubdistricts(true);
    try {
      const subList = await fetchLgdSubdistricts(d.lgd_code);
      if (seq === districtReqSeq.current) setSubdistricts(subList);
    } finally {
      if (seq === districtReqSeq.current) setLoadingSubdistricts(false);
    }
  };

  const handleSelectSubdistrict = (sub: LgdSubdistrict | null) => {
    setSelectedSubdistrict(sub);
    setSelectedVillage(null);
  };

  const handleChangeResidenceType = (type: 'rural' | 'urban') => {
    setResidenceType(type);
    if (type === 'urban') {
      setSelectedVillage(null);
    } else {
      setUrbanLocalBody('');
    }
  };

  const buildLocationPayload = (onboarding_completed: boolean) => ({
    country: 'India',
    state_lgd_code: selectedState?.lgd_code ?? null,
    district_lgd_code: selectedDistrict?.lgd_code ?? null,
    state_name: selectedState?.name ?? null,
    district_name: selectedDistrict?.name ?? null,
    subdistrict_lgd_code: selectedSubdistrict?.lgd_code ?? null,
    subdistrict_name: selectedSubdistrict?.name ?? null,
    village_lgd_code: residenceType === 'rural' ? selectedVillage?.lgd_code ?? null : null,
    village_name: residenceType === 'rural' ? selectedVillage?.name ?? null : null,
    residence_type: residenceType,
    urban_local_body: residenceType === 'urban' ? urbanLocalBody.trim() || null : null,
    onboarding_completed,
  });

  const subdistrictTerm =
    selectedState?.subdistrict_term ||
    (selectedState?.lgd_code === 27 ? 'Taluka' : 'Taluka / Tehsil');

  const handleConfirmLocation = async () => {
    if (!user || !selectedState) return;
    setSaving(true);
    try {
      await saveUserLocation(user, buildLocationPayload(false));
      setProfile((p) => ({
        ...p,
        domicile_state_lgd: p.domicile_state_lgd ?? selectedState.lgd_code,
        rural_or_urban: residenceType,
      }));
      setPhase('profile');
    } catch (err) {
      pushToast({
        msg: (err as Error).message || 'Could not save location.',
        tone: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleFinish = async (markComplete: boolean) => {
    if (!user || !selectedState) return;
    setSaving(true);
    try {
      await saveUserLocation(user, buildLocationPayload(true));
      const { user_id: _u, updated_at: _t, ...profileData } = profile;
      await saveCitizenProfile(user, {
        ...profileData,
        rural_or_urban: profileData.rural_or_urban ?? residenceType,
        profile_completed: markComplete,
      });
      const summaryParts = [
        residenceType === 'rural' ? selectedVillage?.name : urbanLocalBody.trim() || null,
        selectedSubdistrict?.name,
        selectedDistrict?.name,
        selectedState.name,
      ].filter(Boolean);
      pushToast({
        msg: `Location saved: ${summaryParts.join(', ')}.`,
        tone: 'success',
      });
      navigate(
        selectedState.lgd_code === 27 && profile.occupation === 'student'
          ? '/portals/mahadbt'
          : '/dashboard'
      );
    } catch (err) {
      pushToast({
        msg: (err as Error).message || 'Could not save profile.',
        tone: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const updateBool = (val: string): boolean | null =>
    val === 'yes' ? true : val === 'no' ? false : null;
  const boolVal = (val: boolean | null): string =>
    val === true ? 'yes' : val === false ? 'no' : '';

  return (
    <div className="min-h-screen bg-zinc-50/70 px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/logo.svg"
              alt="SchemeGuide"
              className="h-9 w-9 rounded-lg border border-zinc-200 bg-white p-1"
            />
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-zinc-950 sm:text-2xl">
                {phase === 'location'
                  ? 'Select Your Location in India'
                  : 'Complete Your Citizen Profile'}
              </h1>
              <p className="text-xs text-zinc-600 sm:text-sm">
                {phase === 'location'
                  ? 'Find Central, State, and district-applicable government schemes accurately.'
                  : 'Optional details unlock personalized eligibility checks — skip anything you prefer not to share.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-medium">
            <span
              className={cx(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1',
                phase === 'location'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : 'border-zinc-200 bg-white text-zinc-600'
              )}
            >
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" /> 1. Location
            </span>
            <span
              className={cx(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1',
                phase === 'profile'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : 'border-zinc-200 bg-white text-zinc-600'
              )}
            >
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" /> 2. Profile
            </span>
          </div>
        </div>

        {phase === 'location' ? (
          <div className="space-y-5">
            <IndiaMapSelector
              states={states}
              selectedState={selectedState}
              districts={districts}
              selectedDistrict={selectedDistrict}
              subdistricts={subdistricts}
              selectedSubdistrict={selectedSubdistrict}
              selectedVillage={selectedVillage}
              residenceType={residenceType}
              urbanLocalBody={urbanLocalBody}
              loadingDistricts={loadingDistricts}
              loadingSubdistricts={loadingSubdistricts}
              onSelectState={handleSelectState}
              onSelectDistrict={handleSelectDistrict}
              onSelectSubdistrict={handleSelectSubdistrict}
              onSelectVillage={setSelectedVillage}
              onChangeResidenceType={handleChangeResidenceType}
              onChangeUrbanLocalBody={setUrbanLocalBody}
            />

            {/* Location Confirmation Card (human-readable names only, no numeric codes) */}
            <Card className="flex flex-wrap items-center justify-between gap-4 border-zinc-200 bg-white p-5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  Your Selected Location
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
                  <span className="text-zinc-600">
                    Country: <strong className="text-zinc-950">India</strong>
                  </span>
                  <span className="text-zinc-600">
                    State:{' '}
                    <strong className="text-zinc-950">
                      {selectedState ? selectedState.name : 'Not selected'}
                    </strong>
                  </span>
                  <span className="text-zinc-600">
                    District:{' '}
                    <strong className="text-zinc-950">
                      {selectedDistrict
                        ? selectedDistrict.name
                        : districts.length > 0
                        ? 'Select a district'
                        : 'State-level'}
                    </strong>
                  </span>
                  {selectedDistrict && (
                    <span className="text-zinc-600">
                      {subdistrictTerm}:{' '}
                      <strong className="text-zinc-950">
                        {selectedSubdistrict
                          ? selectedSubdistrict.name
                          : subdistricts.length > 0
                          ? `Select ${subdistrictTerm.toLowerCase()}`
                          : 'District-level'}
                      </strong>
                    </span>
                  )}
                  {residenceType === 'urban' ? (
                    <span className="text-zinc-600">
                      Area: <strong className="text-zinc-950">{urbanLocalBody.trim() || 'Urban'}</strong>
                    </span>
                  ) : (
                    selectedVillage && (
                      <span className="text-zinc-600">
                        Village: <strong className="text-zinc-950">{selectedVillage.name}</strong>
                      </span>
                    )
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                {selectedState && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setSelectedState(null);
                      setSelectedDistrict(null);
                      setSelectedSubdistrict(null);
                      setSelectedVillage(null);
                      setDistricts([]);
                      setSubdistricts([]);
                      setUrbanLocalBody('');
                    }}
                  >
                    Clear
                  </Button>
                )}
                <Button
                  loading={saving}
                  disabled={
                    !selectedState ||
                    (districts.length > 0 && !selectedDistrict) ||
                    (subdistricts.length > 0 && !selectedSubdistrict)
                  }
                  onClick={handleConfirmLocation}
                >
                  Continue to Profile
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </Card>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Compact Location Summary */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-xs">
              <div className="flex items-center gap-2 text-zinc-700">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <span>
                  {[
                    'India',
                    selectedState?.name,
                    selectedDistrict?.name,
                    selectedSubdistrict?.name,
                    residenceType === 'rural' ? selectedVillage?.name : urbanLocalBody.trim() || 'Urban',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPhase('location')}
                className="font-medium text-emerald-700 hover:underline"
              >
                Edit location
              </button>
            </div>

            {/* Progressive Profile Stepper */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {PROFILE_STEPS.map((label, idx) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setProfileStep(idx)}
                  className={cx(
                    'rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors',
                    profileStep === idx
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                      : idx < profileStep
                      ? 'border-emerald-200 bg-white text-emerald-800'
                      : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
                  )}
                >
                  <span className="block font-mono text-[10px] opacity-70">Step {idx + 1}</span>
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>

            <Card className="border-zinc-200 bg-white p-6">
              {profileStep === 0 && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="prof-age" className="text-xs font-medium text-zinc-700">
                      Age (years)
                    </label>
                    <input
                      id="prof-age"
                      type="number"
                      min={0}
                      max={120}
                      value={profile.age ?? ''}
                      onChange={(e) =>
                        setProfile((p) => ({
                          ...p,
                          age: e.target.value === '' ? null : Number(e.target.value),
                        }))
                      }
                      placeholder="e.g. 20"
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label htmlFor="prof-gender" className="text-xs font-medium text-zinc-700">
                      Gender (optional)
                    </label>
                    <select
                      id="prof-gender"
                      value={profile.gender ?? ''}
                      onChange={(e) => setProfile((p) => ({ ...p, gender: e.target.value || null }))}
                      className={INPUT_CLS}
                    >
                      <option value="">Prefer not to say</option>
                      <option value="female">Female</option>
                      <option value="male">Male</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="prof-area" className="text-xs font-medium text-zinc-700">
                      Residence Area
                    </label>
                    <select
                      id="prof-area"
                      value={profile.rural_or_urban ?? ''}
                      onChange={(e) =>
                        setProfile((p) => ({
                          ...p,
                          rural_or_urban: (e.target.value || null) as 'rural' | 'urban' | null,
                        }))
                      }
                      className={INPUT_CLS}
                    >
                      <option value="">Select area</option>
                      <option value="rural">Rural</option>
                      <option value="urban">Urban</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="prof-dob" className="text-xs font-medium text-zinc-700">
                      Date of Birth (optional)
                    </label>
                    <input
                      id="prof-dob"
                      type="date"
                      value={profile.date_of_birth ?? ''}
                      onChange={(e) =>
                        setProfile((p) => ({ ...p, date_of_birth: e.target.value || null }))
                      }
                      className={INPUT_CLS}
                    />
                  </div>
                </div>
              )}

              {profileStep === 1 && (
                <div className="space-y-4">
                  <div className="flex items-start gap-2.5 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-700">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                    <p>
                      <strong>Privacy Notice:</strong> Income and social category are optional and stored strictly under your private account (PostgreSQL Row Level Security). They are used only to match scholarships and income-capped welfare schemes accurately.
                    </p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="prof-income" className="text-xs font-medium text-zinc-700">
                        Annual Family Income (INR, optional)
                      </label>
                      <input
                        id="prof-income"
                        type="number"
                        min={0}
                        step={1000}
                        value={profile.annual_income ?? ''}
                        onChange={(e) =>
                          setProfile((p) => ({
                            ...p,
                            annual_income: e.target.value === '' ? null : Number(e.target.value),
                          }))
                        }
                        placeholder="e.g. 150000"
                        className={INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label htmlFor="prof-cat" className="text-xs font-medium text-zinc-700">
                        Social Category (optional)
                      </label>
                      <select
                        id="prof-cat"
                        value={profile.social_category ?? ''}
                        onChange={(e) =>
                          setProfile((p) => ({ ...p, social_category: e.target.value || null }))
                        }
                        className={INPUT_CLS}
                      >
                        <option value="">Skip / Prefer not to say</option>
                        <option value="General">General</option>
                        <option value="EWS">EWS</option>
                        <option value="OBC">OBC</option>
                        <option value="SC">SC</option>
                        <option value="ST">ST</option>
                        <option value="VJNT">VJNT</option>
                        <option value="SBC">SBC</option>
                        <option value="SEBC">SEBC</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="prof-bpl" className="text-xs font-medium text-zinc-700">
                        BPL Household Status (optional)
                      </label>
                      <select
                        id="prof-bpl"
                        value={boolVal(profile.bpl_status)}
                        onChange={(e) =>
                          setProfile((p) => ({ ...p, bpl_status: updateBool(e.target.value) }))
                        }
                        className={INPUT_CLS}
                      >
                        <option value="">Not specified</option>
                        <option value="yes">Yes</option>
                        <option value="no">No</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="prof-minority" className="text-xs font-medium text-zinc-700">
                        Minority Community (optional)
                      </label>
                      <select
                        id="prof-minority"
                        value={boolVal(profile.minority_status)}
                        onChange={(e) =>
                          setProfile((p) => ({ ...p, minority_status: updateBool(e.target.value) }))
                        }
                        className={INPUT_CLS}
                      >
                        <option value="">Not specified</option>
                        <option value="yes">Yes</option>
                        <option value="no">No</option>
                      </select>
                    </div>
                  </div>
                  <label className="flex items-start gap-2.5 text-xs text-zinc-700">
                    <input
                      type="checkbox"
                      checked={profile.consent_given}
                      onChange={(e) =>
                        setProfile((p) => ({ ...p, consent_given: e.target.checked }))
                      }
                      className="mt-0.5 rounded border-zinc-300"
                    />
                    <span>
                      I consent to SchemeGuide using these optional details strictly to evaluate scheme eligibility in my account.
                    </span>
                  </label>
                </div>
              )}

              {profileStep === 2 && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="prof-occ" className="text-xs font-medium text-zinc-700">
                      Primary Occupation
                    </label>
                    <select
                      id="prof-occ"
                      value={profile.occupation ?? ''}
                      onChange={(e) =>
                        setProfile((p) => ({ ...p, occupation: e.target.value || null }))
                      }
                      className={INPUT_CLS}
                    >
                      <option value="">Select occupation</option>
                      <option value="student">Student</option>
                      <option value="farmer">Farmer</option>
                      <option value="salaried">Salaried Employee</option>
                      <option value="self_employed">Self-Employed</option>
                      <option value="entrepreneur">Entrepreneur / MSME</option>
                      <option value="labourer">Labourer / Worker</option>
                      <option value="unemployed">Unemployed</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="prof-edu" className="text-xs font-medium text-zinc-700">
                      Education Level (optional)
                    </label>
                    <select
                      id="prof-edu"
                      value={profile.education_level ?? ''}
                      onChange={(e) =>
                        setProfile((p) => ({ ...p, education_level: e.target.value || null }))
                      }
                      className={INPUT_CLS}
                    >
                      <option value="">Select level</option>
                      <option value="school">School (1st–10th)</option>
                      <option value="hsc">Higher Secondary (11th–12th)</option>
                      <option value="diploma">Diploma / ITI</option>
                      <option value="ug">Undergraduate (UG)</option>
                      <option value="pg">Postgraduate (PG)</option>
                      <option value="phd">PhD / Research</option>
                    </select>
                  </div>
                  {profile.occupation === 'student' && (
                    <>
                      <div>
                        <label htmlFor="prof-course" className="text-xs font-medium text-zinc-700">
                          Current Course (optional)
                        </label>
                        <input
                          id="prof-course"
                          type="text"
                          value={profile.current_course ?? ''}
                          onChange={(e) =>
                            setProfile((p) => ({ ...p, current_course: e.target.value || null }))
                          }
                          placeholder="e.g. B.Tech, B.Sc, Diploma"
                          className={INPUT_CLS}
                        />
                      </div>
                      <div>
                        <label htmlFor="prof-hostel" className="text-xs font-medium text-zinc-700">
                          Hosteller or Day Scholar
                        </label>
                        <select
                          id="prof-hostel"
                          value={profile.hostel_status ?? ''}
                          onChange={(e) =>
                            setProfile((p) => ({ ...p, hostel_status: e.target.value || null }))
                          }
                          className={INPUT_CLS}
                        >
                          <option value="">Not specified</option>
                          <option value="hosteller">Hosteller</option>
                          <option value="day_scholar">Day Scholar</option>
                        </select>
                      </div>
                    </>
                  )}
                </div>
              )}

              {profileStep === 3 && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="prof-farmer" className="text-xs font-medium text-zinc-700">
                      Are you a farmer / cultivator?
                    </label>
                    <select
                      id="prof-farmer"
                      value={boolVal(profile.farmer_status)}
                      onChange={(e) =>
                        setProfile((p) => ({ ...p, farmer_status: updateBool(e.target.value) }))
                      }
                      className={INPUT_CLS}
                    >
                      <option value="">Not specified</option>
                      <option value="yes">Yes</option>
                      <option value="no">No</option>
                    </select>
                  </div>
                  {profile.farmer_status === true && (
                    <div>
                      <label htmlFor="prof-land" className="text-xs font-medium text-zinc-700">
                        Landholding (acres, optional)
                      </label>
                      <input
                        id="prof-land"
                        type="number"
                        min={0}
                        step={0.1}
                        value={profile.landholding_acres ?? ''}
                        onChange={(e) =>
                          setProfile((p) => ({
                            ...p,
                            landholding_acres: e.target.value === '' ? null : Number(e.target.value),
                          }))
                        }
                        className={INPUT_CLS}
                      />
                    </div>
                  )}
                  <div>
                    <label htmlFor="prof-disability" className="text-xs font-medium text-zinc-700">
                      Person with Disability (Divyang)?
                    </label>
                    <select
                      id="prof-disability"
                      value={boolVal(profile.disability_status)}
                      onChange={(e) =>
                        setProfile((p) => ({ ...p, disability_status: updateBool(e.target.value) }))
                      }
                      className={INPUT_CLS}
                    >
                      <option value="">Not specified</option>
                      <option value="yes">Yes</option>
                      <option value="no">No</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="prof-widow" className="text-xs font-medium text-zinc-700">
                      Widow Status (optional)
                    </label>
                    <select
                      id="prof-widow"
                      value={boolVal(profile.widow_status)}
                      onChange={(e) =>
                        setProfile((p) => ({ ...p, widow_status: updateBool(e.target.value) }))
                      }
                      className={INPUT_CLS}
                    >
                      <option value="">Not specified</option>
                      <option value="yes">Yes</option>
                      <option value="no">No</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-4">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    profileStep === 0 ? setPhase('location') : setProfileStep((s) => s - 1)
                  }
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Back
                </Button>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={saving}
                    onClick={() => handleFinish(false)}
                  >
                    Skip for now
                  </Button>
                  {profileStep < PROFILE_STEPS.length - 1 ? (
                    <Button size="sm" onClick={() => setProfileStep((s) => s + 1)}>
                      Next Step
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  ) : (
                    <Button loading={saving} size="sm" onClick={() => handleFinish(true)}>
                      Save &amp; Discover Schemes
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
