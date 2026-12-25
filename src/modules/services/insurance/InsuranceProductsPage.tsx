import { Link } from 'react-router-dom';
import ArrowLeft from '@mui/icons-material/ArrowBack';
import ArrowRight from '@mui/icons-material/ArrowForward';
import HeartPulse from '@mui/icons-material/MonitorHeartOutlined';
import ShieldCheck from '@mui/icons-material/VerifiedUserOutlined';
import ShieldPlus from '@mui/icons-material/HealthAndSafetyOutlined';
import { INSURANCE_PRODUCTS } from './insuranceProducts';
import type { InsurancePageType } from './types/insurance.types';

const ICONS = { health: HeartPulse, supertopup: ShieldPlus, personal_accident: ShieldCheck };
const DETAILS = {
  health: 'Choose who needs cover, add each member’s age, and compare available health plans.',
  supertopup: 'Select your family, cover amount and deductible to compare additional health protection.',
  personal_accident: 'Add your personal and work details to compare accident protection for yourself.',
};

export default function InsuranceProductsPage() {
  return <div className="min-h-[calc(100svh-5rem)] bg-[#faf9fd] bg-[radial-gradient(ellipse_65%_32rem_at_85%_8%,rgba(154,112,223,0.09),transparent_75%),linear-gradient(125deg,#f6f4fc_0%,#ffffff_39%,#faf9fe_70%,#f5f3fb_100%)] px-4 pt-3 pb-28 sm:px-6 sm:pt-5 lg:px-10 lg:pt-6 lg:pb-12">
    <div className="relative mx-auto max-w-6xl">
      <Link to="/services" className="-ml-2 inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-[13px] font-semibold text-[#594b6e] hover:bg-[#eeeaf7] hover:text-[#53249b] motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6930b4]"><ArrowLeft sx={{ fontSize: 16 }} />All Services</Link>
      <header className="mt-2 mb-6 sm:mt-4 sm:mb-8">
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.11em] text-[#7146a4] sm:absolute sm:top-0 sm:right-0 sm:h-10 sm:text-[11px]"><ShieldCheck sx={{ fontSize: 16 }} />RewardPlanners Insurance</p>
        <h1 className="mt-2 text-[32px] font-extrabold leading-[1.15] tracking-[-0.04em] text-[#201733] sm:mt-0 sm:text-[38px] lg:text-[42px]">Insurance</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#5e596d] sm:text-[15px] sm:leading-7">Choose your insurance product to start an enquiry and compare available plans.</p>
      </header>
      <section aria-label="Insurance products" className="grid auto-rows-fr gap-5 md:grid-cols-3 md:gap-4 lg:gap-6">
        {(Object.keys(INSURANCE_PRODUCTS) as InsurancePageType[]).map((type) => {
          const product = INSURANCE_PRODUCTS[type];
          const Icon = ICONS[type];
          return <article key={type} className="group flex min-w-0 flex-col rounded-[20px] border border-[#e4e2ed] bg-white p-5 shadow-[0_2px_3px_#24134604,0_10px_24px_-14px_#2d185324] [--tint:#efe9ff] [--accent:#7343b7] even:[--tint:#e9edff] even:[--accent:#504bb3] last:[--tint:#f7eafa] last:[--accent:#913e9d] hover:border-[#c6b3e0] focus-within:border-[#ae8bd3] motion-safe:transition-colors md:p-4 lg:p-6 xl:p-7">
            <span className="relative isolate -mx-5 -mt-5 mb-5 flex h-24 shrink-0 items-center overflow-hidden rounded-t-[19px] bg-[var(--tint)] px-5 text-[var(--accent)] md:-mx-4 md:-mt-4 md:px-4 lg:-mx-6 lg:-mt-6 lg:mb-6 lg:h-28 lg:px-6 xl:-mx-7 xl:-mt-7 xl:px-7 before:absolute before:-right-8 before:-bottom-32 before:-z-10 before:size-56 before:rounded-full before:border before:border-current before:opacity-[0.14] before:shadow-[0_0_0_14px_var(--tint),0_0_0_15px_currentColor,0_0_0_29px_var(--tint),0_0_0_30px_currentColor,0_0_0_44px_var(--tint),0_0_0_45px_currentColor] [&>svg]:box-content [&>svg]:rounded-2xl [&>svg]:bg-white [&>svg]:p-3.5 [&>svg]:shadow-[0_3px_8px_#3420560d] lg:[&>svg]:p-4"><Icon sx={{ fontSize: 26 }} /></span>
            <h2 className="text-xl font-extrabold leading-snug tracking-[-0.025em] text-[#241b37] md:text-[17px] lg:text-[21px] xl:text-[22px]">{product.title}</h2>
            <p className="mt-2 pb-6 text-sm leading-6 text-[#575367] lg:pb-7 lg:text-[15px] lg:leading-[1.65]">{DETAILS[type]}</p>
            <Link to={product.href} aria-label={`Compare ${product.title} quotes`} className="mt-auto inline-flex min-h-12 items-center justify-between gap-2 rounded-xl bg-[#6630ac] px-5 py-3 text-sm font-bold text-white hover:bg-[#51238e] active:bg-[#421b78] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#6731a8] motion-safe:transition-colors motion-safe:[&>svg]:transition-transform motion-safe:hover:[&>svg]:translate-x-1 md:px-4 lg:px-5">Compare quotes<ArrowRight sx={{ fontSize: 16 }} /></Link>
          </article>;
        })}
      </section>
    </div>
  </div>;
}
