import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import ArrowLeft from '@mui/icons-material/ArrowBack';
import ArrowRight from '@mui/icons-material/ArrowForward';
import Check from '@mui/icons-material/Check';
import CircleAlert from '@mui/icons-material/ErrorOutlineOutlined';
import LoaderCircle from '@mui/icons-material/Autorenew';
import ShieldCheck from '@mui/icons-material/VerifiedUserOutlined';
import { fetchUserInfo } from '../../../api/authApi';
import { saveStep, startInsurance } from './api/InsuranceCrmApi';
import { submitInsuranceQuote } from './api/insuranceFlow';
import InsuranceQuoteResults from './components/InsuranceQuoteResults';
import { BasicDetailsStep, MemberAgeStep, MemberSelectionStep, PersonalAccidentDetailsStep } from './components/InsuranceFormSteps';
import { SUPER_TOPUP_DEDUCTIBLE } from './constant/InsuranceConstants';
import { mapBasicDetails, mapMembersAges, mapMembersConfig } from './insurancePayloadMappers';
import type { InsuranceFormData, InsurancePageType, QuoteResponse } from './types/insurance.types';
import { getAgeMembers, getCoverOptions, getInsuranceError, validateContact, validateFinal, validateMemberAges, validateMembers, type FieldErrors } from './utils/insuranceValidation';
import { getAgeFromDateOfBirth, getZoneFromCity, normalizeDateOfBirth } from './utils/insuranceUtils';

import { INSURANCE_PRODUCTS as PRODUCTS } from './insuranceProducts';

const createInitialForm = (type: InsurancePageType): InsuranceFormData => ({
  gender: '', members: type === 'personal_accident' ? ['self'] : [], memberCounts: {}, ages: {},
  details: { zone: '3', deductible: String(SUPER_TOPUP_DEDUCTIBLE) },
});


const getPrefillUser = (response: unknown): Record<string, unknown> => {
  const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const root = record(response);
  const data = record(root.data);
  return record(root.user || data.user || root.data || response);
};

export default function InsuranceQuotePageFlow({ insuranceType }: { insuranceType: InsurancePageType }) {
  return <InsuranceFlow key={insuranceType} insuranceType={insuranceType} />;
}

function InsuranceFlow({ insuranceType }: { insuranceType: InsurancePageType }) {
  const product = PRODUCTS[insuranceType];
  const isPA = insuranceType === 'personal_accident';
  const [form, setForm] = useState<InsuranceFormData>(() => createInitialForm(insuranceType));
  const [step, setStep] = useState(0);
  const [quotes, setQuotes] = useState<QuoteResponse[] | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const stepLock = useRef(false);
  const submitLock = useRef(false);
  const quoteRequest = useRef<AbortController | null>(null);
  const formVersion = useRef(0);
  useEffect(() => {
    formVersion.current += 1;
    quoteRequest.current?.abort();
    setQuotes(null);
  }, [form]);
  useEffect(() => () => quoteRequest.current?.abort(), []);
  const ageMembers = useMemo(() => getAgeMembers(form), [form.members, form.memberCounts]);

  useEffect(() => {
    let mounted = true;
    const loadProfile = async () => {
      if (!sessionStorage.getItem('rp_access_token') && !localStorage.getItem('rp_access_token')) return;
      try {
        let response: unknown;
        try { response = await fetchUserInfo(); } catch { const cached = sessionStorage.getItem('rp_user_profile'); response = cached ? JSON.parse(cached) : {}; }
        if (!mounted) return;
        const profile = getPrefillUser(response);
        const city = String(profile?.city || '');
        const dob = String(profile?.date_of_birth || profile?.dob || profile?.birth_date || '');
        setForm((current) => ({
          ...current,
          details: {
            ...current.details,
            firstName: current.details.firstName || String(profile?.first_name || ''),
            lastName: current.details.lastName || String(profile?.last_name || ''),
            mobileNumber: current.details.mobileNumber || String(profile?.phone || profile?.mobile || '').replace(/\D/g, '').slice(-10),
            city: current.details.city || city,
            pincode: current.details.pincode || String(profile?.pincode || '').replace(/\D/g, '').slice(0, 6),
            zone: current.details.city ? current.details.zone : getZoneFromCity(city),
            dob: current.details.dob || normalizeDateOfBirth(dob),
          },
        }));
      } catch (prefillError) {
        console.warn('Insurance profile prefill failed:', prefillError);
      }
    };
    void loadProfile();
    return () => { mounted = false; };
  }, []);

  const updateDetails = (field: keyof InsuranceFormData['details'], value: string | boolean) => {
    setForm((current) => ({
      ...current,
      details: {
        ...current.details,
        [field]: value,
        ...(field === 'city' && typeof value === 'string' ? { zone: getZoneFromCity(value) } : {}),
      },
    }));
  };
  const updateAge = (memberId: string, age: string) => setForm((current) => ({ ...current, ages: { ...current.ages, [memberId]: age } }));
  const toggleMember = (member: string) => setForm((current) => {
    const selected = current.members.includes(member);
    const counts = { ...current.memberCounts };
    if (!selected && (member === 'son' || member === 'daughter') && !counts[member]) counts[member] = 1;
    return { ...current, members: selected ? current.members.filter((item) => item !== member) : [...current.members, member], memberCounts: counts };
  });
  const updateMemberCount = (member: 'son' | 'daughter', amount: number) => setForm((current) => {
    const previousCount = Math.max(1, current.memberCounts[member] || 1);
    const nextCount = Math.min(4, Math.max(1, previousCount + amount));
    const ages = { ...current.ages };
    if (previousCount === 1 && nextCount > 1) {
      ages[`${member}_1`] = ages[member] ?? '';
      delete ages[member];
    } else if (previousCount > 1 && nextCount === 1) {
      ages[member] = ages[`${member}_1`] ?? '';
      delete ages[`${member}_1`];
    }
    return { ...current, ages, memberCounts: { ...current.memberCounts, [member]: nextCount } };
  });

  const ensureEnquiryId = async () => {
    const existing = Number(form.details.enquiryId);
    if (Number.isInteger(existing) && existing > 0) return existing;
    setBusy('Preparing your insurance application...');
    const crmType = insuranceType === 'supertopup' ? 'super_topup' : insuranceType;
    const response = await startInsurance(crmType);
    const enquiryId = Number(response?.enquiry_id ?? response?.enquiryId ?? response?.id);
    if (!Number.isInteger(enquiryId) || enquiryId <= 0) throw new Error('The insurance service did not return a valid enquiry ID. Please try again.');
    setForm((current) => ({ ...current, details: { ...current.details, enquiryId } }));
    return enquiryId;
  };

  const showErrors = (errors: FieldErrors) => {
    setFieldErrors(errors);
    setError(Object.values(errors)[0] || '');
    return Object.keys(errors).length > 0;
  };

  const handleNext = async () => {
    if (stepLock.current) return;
    stepLock.current = true;
    setError('');
    setFieldErrors({});
    try {
      if (step === 0) {
        if (showErrors(validateMembers(form))) return;
        const enquiryId = await ensureEnquiryId();
        setBusy('Saving selected members...');
        const memberForm = isPA ? { ...form, members: ['self'], memberCounts: {} } : form;
        await saveStep(enquiryId, 1, 'members_config', mapMembersConfig(memberForm));
        setForm((current) => ({ ...current, members: memberForm.members, memberCounts: memberForm.memberCounts, details: { ...current.details, enquiryId } }));
        setStep(1);
        return;
      }
      if (step === 1 && isPA) {
        if (showErrors(validateContact(form, insuranceType))) return;
        const age = getAgeFromDateOfBirth(form.details.dob || '')!;
        const updated = { ...form, members: ['self'], ages: { ...form.ages, self: age } };
        const enquiryId = await ensureEnquiryId();
        setBusy('Saving personal details...');
        await saveStep(enquiryId, 2, 'members', mapMembersAges(updated));
        await saveStep(enquiryId, 3, 'basic', mapBasicDetails(updated));
        setForm(updated);
        setStep(2);
        return;
      }
      if (step === 1) {
        if (showErrors(validateMemberAges(form))) return;
        const enquiryId = Number(form.details.enquiryId);
        if (!Number.isInteger(enquiryId) || enquiryId <= 0) throw new Error('Your enquiry has expired. Go back and restart this quote.');
        setBusy('Saving member ages...');
        await saveStep(enquiryId, 2, 'members', mapMembersAges(form));
        setStep(2);
      }
    } catch (stepError: unknown) {
      setError(getInsuranceError(stepError));
    } finally {
      stepLock.current = false;
      setBusy('');
    }
  };

  const handleSubmit = async () => {
    if (submitLock.current || busy) return;
    const validationErrors = validateFinal(form, insuranceType);
    if (showErrors(validationErrors)) {
      if (isPA && Object.keys(validateContact(form, insuranceType)).length) setStep(1);
      return;
    }
    const enquiryId = Number(form.details.enquiryId);
    if (!Number.isInteger(enquiryId) || enquiryId <= 0) { setError('Your enquiry is missing or expired. Start again from the first step.'); setStep(0); return; }
    const coverOptions = getCoverOptions(insuranceType);
    const coverAmount = coverOptions.find((item) => item.label === form.details.coverAmount)?.value;
    if (!coverAmount) { setError('Select a valid cover amount.'); return; }

    submitLock.current = true;
    const controller = new AbortController();
    quoteRequest.current?.abort();
    quoteRequest.current = controller;
    const version = formVersion.current;
    setError('');
    setNotice('');
    try {
      const result = await submitInsuranceQuote(form, insuranceType, coverAmount, message => { if (!controller.signal.aborted) setBusy(message); }, controller.signal);
      if (controller.signal.aborted || formVersion.current !== version) return;
      setNotice(result.notice);
      setQuotes(result.quotes);
    } catch (submitError: unknown) {
      if (!controller.signal.aborted) setError(getInsuranceError(submitError));
    } finally {
      submitLock.current = false;
      setBusy('');
    }
  };

  const editDetails = () => { setQuotes(null); setNotice(''); setError(''); setStep(2); };
  const resultCover = getCoverOptions(insuranceType).find((item) => item.label === form.details.coverAmount)?.value || 0;
  if (quotes) return <InsuranceQuoteResults quotes={quotes} insuranceType={insuranceType} enquiryId={form.details.enquiryId} coverAmount={resultCover} onEdit={editDetails} notice={notice} />;

  const steps = isPA ? ['Select Self', 'Basic Details', 'Additional Details'] : ['Select Member', 'Select Age of Members', 'Basic Details'];
  return <div className="min-h-[calc(100svh-5rem)] bg-[#faf9fd] bg-[radial-gradient(ellipse_65%_32rem_at_85%_8%,rgba(154,112,223,0.09),transparent_75%),linear-gradient(125deg,#f6f4fc_0%,#ffffff_39%,#faf9fe_70%,#f5f3fb_100%)] px-3 pt-2 pb-28 sm:px-6 sm:pt-4 lg:px-8 lg:pb-14 text-[#251935] motion-reduce:[&_*]:transition-none motion-reduce:[&_*]:animate-none [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-offset-2 [&_button:focus-visible]:outline-[#6930b4] [&_button:enabled]:cursor-pointer">
    <div className="mx-auto w-full max-w-6xl">
      <Link to="/services" className="mb-2 inline-flex min-h-10 items-center gap-2 rounded-lg text-[13px] font-semibold text-[#594b6e] transition-colors hover:text-[#53249b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6930b4]">
        <ArrowLeft sx={{ fontSize: 16 }} />Back to Services
      </Link>
      <header className="mb-5 flex flex-col gap-3 sm:mb-6 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <h1 className="text-[27px] font-extrabold leading-tight tracking-[-0.035em] text-[#201733] sm:text-[34px] lg:text-[38px]">{product.title}</h1>
          <p className="mt-1.5 text-sm leading-6 text-[#5e596d] sm:text-[15px]">{product.subtitle}</p>
        </div>
        <div className="flex max-w-full flex-col items-start md:shrink-0 md:items-end">
          <p className="mb-1.5 inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.11em] text-[#7146a4]"><ShieldCheck sx={{ fontSize: 15 }} /> RewardPlanners Insurance</p>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#e8e2f1] bg-white/85 px-3 py-2 text-[11px] font-semibold text-[#544967] sm:text-xs"><Check sx={{ fontSize: 15 }} className="text-emerald-600" />Compare plans from leading insurers</div>
        </div>
      </header>
      <nav aria-label="Insurance type" className="mb-4 grid grid-cols-3 gap-1 rounded-2xl border border-[#e5dfee] bg-[#f1edf7] p-1 sm:mb-6 sm:p-1.5">{(Object.entries(PRODUCTS) as Array<[InsurancePageType, typeof product]>).map(([type, item]) => <Link key={type} to={item.href} aria-current={type === insuranceType ? 'page' : undefined} className={`flex min-h-12 items-center justify-center rounded-xl px-1 text-center text-[11px] font-bold leading-snug transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6930b4] min-[390px]:text-xs sm:min-h-11 sm:px-3 sm:text-sm ${type === insuranceType ? 'bg-[#6630ac] text-white shadow-[0_2px_5px_#37126624]' : 'text-[#605572] hover:bg-white/85 hover:text-[#542091]'}`}>{item.title}</Link>)}</nav>

      <div className="grid overflow-hidden rounded-[20px] border border-[#e5deee] bg-white shadow-[0_4px_8px_#31184e04,0_18px_40px_-24px_#33125638] sm:rounded-[24px] lg:grid-cols-[minmax(260px,0.72fr)_minmax(0,1.8fr)]">
        <aside className="relative isolate hidden flex-col justify-between gap-12 overflow-hidden bg-[#291943] bg-[radial-gradient(ellipse_at_top_left,#4a2979,transparent_80%)] p-7 text-white lg:flex xl:p-9 after:absolute after:top-14 after:-right-56 after:-z-10 after:size-80 after:rounded-full after:border after:border-white/10 after:shadow-[0_0_0_20px_#ffffff06,0_0_0_42px_#ffffff05,0_0_0_66px_#ffffff04]"><div><div className="mb-7 grid size-14 place-items-center rounded-2xl border border-white/20 bg-white/10 shadow-[inset_0_1px_0_#ffffff12]"><ShieldCheck sx={{ fontSize: 31 }} className="text-[#eadbff]" /></div><p className="text-[11px] font-bold uppercase tracking-[0.13em] text-[#d8baff]">Your cover, your call</p><h2 className="mt-3 text-2xl font-extrabold leading-[1.22] tracking-[-0.03em] text-balance xl:text-[28px]">A clearer way to compare insurance.</h2><p className="mt-4 text-sm leading-6 text-[#e0d5ef]">Share a few details. We’ll check available insurer plans and show you the quotes.</p></div><div className="space-y-3 border-t border-white/15 pt-6 text-[13px] leading-5 text-[#ece4fa] [&_svg]:shrink-0"><p className="flex items-center gap-2"><Check sx={{ fontSize: 15 }} className="text-[#d0b1ff]" /> No commitment to buy</p><p className="flex items-center gap-2"><Check sx={{ fontSize: 15 }} className="text-[#d0b1ff]" /> Your enquiry stays connected to your quote</p></div></aside>

        <section className="min-w-0 px-4 py-5 sm:p-7 lg:p-8 xl:px-10" aria-label={steps[step]}>
          <ol className="mb-6 grid grid-cols-3 border-b border-[#eeeaf4] pb-5 sm:mb-7 sm:pb-6" aria-label={`Step ${step + 1} of 3`}>{steps.map((name, index) => <li key={name} aria-current={index === step ? 'step' : undefined} className="relative flex min-w-0 flex-col items-center gap-2 text-center text-[11px] sm:text-xs">{index < 2 && <span aria-hidden="true" className={`absolute left-[calc(50%+1.5rem)] top-4 h-0.5 w-[calc(100%-3rem)] rounded-full ${index < step ? 'bg-[#9160ca]' : 'bg-[#ebe6f1]'}`} />}<span className={`relative grid size-8 shrink-0 place-items-center rounded-full border text-xs font-extrabold ${index < step ? 'border-[#e6d7fb] bg-[#f1eaff] text-[#6728b1]' : index === step ? 'border-[#6630ac] bg-[#6630ac] text-white ring-4 ring-[#f2ebfb]' : 'border-[#e3deea] bg-[#faf9fc] text-[#756a84]'}`}>{index < step ? <Check sx={{ fontSize: 14 }} /> : index + 1}</span><span className={`px-0.5 font-bold leading-snug text-balance sm:text-[13px] ${index === step ? 'text-[#6127a1]' : 'text-[#72677e]'}`}>{name}</span></li>)}</ol>
          <form noValidate onSubmit={(event) => { event.preventDefault(); if (step < 2) void handleNext(); else void handleSubmit(); }}>
            <fieldset disabled={Boolean(busy)} className="min-w-0 border-0 p-0">
            {step === 0 && <MemberSelectionStep form={form} errors={fieldErrors} insuranceType={insuranceType} onGenderChange={(gender) => setForm((current) => ({ ...current, gender, members: isPA ? ['self'] : current.members }))} onMemberToggle={toggleMember} onMemberCountChange={updateMemberCount} />}
            {step === 1 && (isPA ? <BasicDetailsStep form={form} errors={fieldErrors} insuranceType={insuranceType} onDetailsChange={updateDetails} /> : <MemberAgeStep form={form} errors={fieldErrors} ageMembers={ageMembers} onAgeChange={updateAge} />)}
            {step === 2 && (isPA ? <PersonalAccidentDetailsStep form={form} errors={fieldErrors} onDetailsChange={updateDetails} /> : <BasicDetailsStep form={form} errors={fieldErrors} insuranceType={insuranceType} onDetailsChange={updateDetails} />)}
            </fieldset>
            {error && <div role="alert" className="mt-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"><CircleAlert sx={{ fontSize: 17 }} className="mt-0.5 shrink-0" /><span>{error}</span></div>}
            {busy && <p role="status" aria-live="polite" className="mt-4 flex items-center gap-2 text-sm font-semibold text-brand-dark"><LoaderCircle sx={{ fontSize: 17 }} className="animate-spin" />{busy}</p>}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-[#eeeaf4] pt-5 sm:mt-7">{step > 0 ? <button type="button" disabled={Boolean(busy)} onClick={() => { setError(''); setStep((current) => Math.max(0, current - 1)); }} className="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-[#ded6eb] bg-white px-3 text-[13px] font-bold text-[#54406e] hover:bg-[#f8f5fc] transition-colors sm:px-5 sm:text-sm disabled:opacity-60"><ArrowLeft sx={{ fontSize: 17 }} />Back</button> : <span className="text-xs text-slate-500">Step {step + 1} of 3</span>}<button type="submit" disabled={Boolean(busy)} className="ml-auto inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#6630ac] px-3 text-[13px] font-bold text-white shadow-[0_4px_10px_-4px_#5e29a04d] transition-colors enabled:hover:bg-[#51238e] enabled:active:bg-[#421b78] sm:min-w-40 sm:px-6 sm:text-sm disabled:cursor-wait disabled:opacity-70">{busy ? <><LoaderCircle sx={{ fontSize: 16 }} className="animate-spin" />{step === 2 ? 'Processing...' : 'Saving...'}</> : <>{step < 2 ? 'Continue' : 'Compare quotes'}<ArrowRight sx={{ fontSize: 17 }} /></>}</button></div>
            <p className="mt-4 flex items-center justify-center gap-2 text-xs leading-5 text-[#6a6178] [&_svg]:shrink-0 sm:text-center"><ShieldCheck sx={{ fontSize: 14 }} className="text-brand-purple" />Your details are used to prepare and manage your insurance enquiry.</p>
          </form>
        </section>
      </div>
    </div>
  </div>;
}
