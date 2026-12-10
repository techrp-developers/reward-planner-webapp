import { ArrowLeft, Check, ChevronRight, ClipboardCheck, ListChecks, ReceiptText, ShoppingBag } from 'lucide-react';
import { Link } from 'react-router-dom';

// Visual tone per category: icon tile, top accent strip, hover glow and corner tint.
const categories = [
  {
    name: 'Shopping Orders', description: 'Track your ecommerce product orders', path: '/orders/shopping',
    icon: ShoppingBag,
    tile: 'bg-[linear-gradient(145deg,#f3efff_0%,#e2d9ff_100%)] text-[#4b37ab] ring-[#d6cbff] shadow-[0_8px_18px_-8px_#4b37ab66]',
    accent: 'bg-[linear-gradient(90deg,#6a00ff,#8b5cf6)]',
    glow: 'hover:shadow-[0_18px_40px_-18px_#4b37ab59,0_2px_6px_#35144f0d]',
    tint: 'bg-[radial-gradient(circle_at_100%_0%,#ede7ff_0%,transparent_45%)]',
    arrow: 'group-hover:bg-[#4B0082]', // white arrow: 13.0:1 contrast
    arrowIcon: 'text-[#4b37ab]', // violet, matching the card icon
  },
  {
    name: 'Service Orders', description: 'View booked services and their progress', path: '/services/orders',
    icon: ClipboardCheck,
    tile: 'bg-[linear-gradient(145deg,#ecfdf6_0%,#cdf5e4_100%)] text-[#087654] ring-[#b7ecd6] shadow-[0_8px_18px_-8px_#08765466]',
    accent: 'bg-[linear-gradient(90deg,#10b981,#34d399)]',
    glow: 'hover:shadow-[0_18px_40px_-18px_#08765459,0_2px_6px_#35144f0d]',
    tint: 'bg-[radial-gradient(circle_at_100%_0%,#e3f9ef_0%,transparent_45%)]',
    arrow: 'group-hover:bg-[#087654]', // green theme; white arrow: 5.6:1 contrast
    arrowIcon: 'text-[#087654]', // green, matching the card icon
  },
  {
    name: 'BBPS Orders', description: 'Open your recharge and bill payment history', path: '/orders/bbps',
    icon: ReceiptText,
    tile: 'bg-[linear-gradient(145deg,#fff8ea_0%,#ffe6bd_100%)] text-[#a05209] ring-[#fbd9a3] shadow-[0_8px_18px_-8px_#a0520966]',
    accent: 'bg-[linear-gradient(90deg,#f59e0b,#fbbf24)]',
    glow: 'hover:shadow-[0_18px_40px_-18px_#a0520959,0_2px_6px_#35144f0d]',
    tint: 'bg-[radial-gradient(circle_at_100%_0%,#fff1d9_0%,transparent_45%)]',
    arrow: 'group-hover:bg-[#b45309]', // amber theme; white arrow: 5.0:1 contrast
    arrowIcon: 'text-[#a05209]', // amber, matching the card icon
  },
];

const management = [
  'Product orders, service bookings, and BBPS transactions',
  'Status, payment details, invoices, and recent updates where supported',
  'A quick route to each module’s dedicated order list',
];

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#6A00FF]';

// Decorative glass chips floating on the right of the hero (desktop only, hidden from assistive tech).
const heroChips = [
  { icon: ShoppingBag, position: 'top-9 right-[22%]', delay: '[animation-delay:0s]' },
  { icon: ClipboardCheck, position: 'top-[46%] right-[9%]', delay: '[animation-delay:1.2s]' },
  { icon: ReceiptText, position: 'bottom-9 right-[27%]', delay: '[animation-delay:2.4s]' },
];

export default function AllOrdersPage() {
  return (
    <div className="relative isolate bg-[#f8f6fc] text-[#151A3C]">
      {/* Kept with the page so the animation stays scoped to it (runs only without reduced motion: motion-safe). */}
      <style>{'@keyframes rp-orders-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}'}</style>
      {/* Soft lavender page lighting */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[560px] bg-[radial-gradient(60%_70%_at_15%_0%,#efe6ff_0%,transparent_70%),radial-gradient(45%_60%_at_95%_10%,#f6e8ff_0%,transparent_70%)]" />
      <div className="mx-auto w-full max-w-[1360px] px-4 pt-3 pb-24 sm:px-7 sm:pt-5 lg:px-10 lg:pb-14">
        <Link to="/profile" className={`group mb-4 inline-flex min-h-11 items-center gap-2.5 rounded-xl pr-2 text-sm font-bold text-[#4B0082] hover:underline ${focus}`}>
          <span className="grid size-8 place-items-center rounded-xl border border-[#e4d8f5] bg-white text-[#4B0082] shadow-[0_2px_8px_#4b008214] motion-safe:transition-transform group-hover:-translate-x-0.5">
            <ArrowLeft size={17} aria-hidden="true" />
          </span>
          Back to Profile
        </Link>

        {/* Hero */}
        <section aria-labelledby="all-orders-title" className="relative isolate overflow-hidden rounded-[28px] bg-[linear-gradient(118deg,#140f3d_0%,#2a1f8f_38%,#4c1fd6_70%,#7a1cff_100%)] px-6 py-8 text-white shadow-[0_24px_60px_-24px_#3b1d8a99,0_2px_8px_#1a0f4a1f] ring-1 ring-white/10 sm:px-10 sm:py-10 lg:px-14 lg:py-12">
          {/* Lighting: top-left sheen, magenta glow and a soft highlight edge */}
          <div aria-hidden="true" className="pointer-events-none absolute -top-24 -left-20 -z-10 size-[380px] rounded-full bg-[#8f7bff] opacity-25 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -right-16 -bottom-28 -z-10 size-[420px] rounded-full bg-[#d946ef] opacity-25 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(180deg,#ffffff1f_0%,transparent_38%)]" />
          {/* Fine dot texture, fading out towards the text */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(#ffffff2e_1px,transparent_1.2px)] [background-size:18px_18px] [mask-image:linear-gradient(90deg,transparent_35%,#000_100%)] opacity-70" />
          {/* Concentric rings */}
          <div aria-hidden="true" className="pointer-events-none absolute -top-32 -right-30 -z-10 size-[390px] rounded-full border border-white/15 bg-[radial-gradient(circle,#ffffff14_0%,transparent_70%)] opacity-60 sm:-top-44 sm:-right-16 sm:size-[500px] sm:opacity-100">
            <div className="absolute inset-10 rounded-full border border-white/12 sm:inset-16" />
            <div className="absolute inset-20 rounded-full border border-dashed border-white/10 sm:inset-30" />
          </div>
          {/* Floating glass chips */}
          {heroChips.map(({ icon: Icon, position, delay }) => (
            <span key={position} aria-hidden="true" className={`pointer-events-none absolute hidden size-14 place-items-center rounded-2xl border border-white/25 bg-white/12 text-white shadow-[0_10px_30px_-10px_#0b0630cc,inset_0_1px_0_#ffffff40] backdrop-blur-md lg:grid motion-safe:animate-[rp-orders-float_6s_ease-in-out_infinite] ${position} ${delay}`}>
              <Icon size={24} />
            </span>
          ))}
          {/* Small sparkles */}
          <span aria-hidden="true" className="pointer-events-none absolute top-10 right-[40%] hidden size-1.5 rounded-full bg-white/70 shadow-[0_0_12px_4px_#ffffff59] lg:block" />
          <span aria-hidden="true" className="pointer-events-none absolute right-[16%] bottom-14 hidden size-1 rounded-full bg-white/60 shadow-[0_0_10px_3px_#f0abfc66] lg:block" />

          <span className="mb-5 grid size-14 place-items-center rounded-2xl border border-white/30 bg-[linear-gradient(145deg,#ffffff33,#ffffff12)] text-white shadow-[0_10px_24px_-10px_#0b0630cc,inset_0_1px_0_#ffffff59] backdrop-blur-sm sm:mb-6 sm:size-16">
            <ListChecks size={29} aria-hidden="true" />
          </span>
          <h1 id="all-orders-title" className="max-w-xl text-[30px] leading-tight font-bold tracking-tight text-balance drop-shadow-[0_2px_12px_#0b063066] sm:text-[42px] lg:text-5xl">
            One place for every order
          </h1>
          <p className="mt-3 max-w-[36rem] text-sm leading-relaxed text-[#ece4ff] sm:mt-4 sm:text-base">
            View product purchases, service bookings, bill payments, and future order types from one place.
          </p>
        </section>

        {/* Categories */}
        <section aria-labelledby="order-categories-title" className="mt-8 sm:mt-10">
          <h2 id="order-categories-title" className="mb-4 flex items-center gap-2.5 px-1 text-xs font-bold tracking-[0.14em] text-[#58466f] sm:mb-5">
            <span aria-hidden="true" className="h-3.5 w-1 rounded-full bg-[linear-gradient(180deg,#6a00ff,#c084fc)]" />
            ORDER CATEGORIES
          </h2>
          <nav aria-label="Order categories" className="grid gap-3.5 md:grid-cols-3 md:gap-5">
            {categories.map(({ name, description, path, icon: Icon, tile, accent, glow, tint, arrow, arrowIcon }) => (
              <Link key={path} to={path} className={`group relative isolate grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 overflow-hidden rounded-[22px] border border-[#ebe3f5] bg-white/95 p-4 shadow-[0_6px_20px_-12px_#35144f33,0_1px_2px_#35144f0a] hover:border-[#d7c4ee] motion-safe:transition-[border-color,box-shadow,transform] motion-safe:duration-300 motion-safe:hover:-translate-y-1 md:grid-cols-[minmax(0,1fr)_auto] md:gap-y-5 md:p-5 lg:p-6 ${glow} ${focus}`}>
                <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-1 opacity-80 group-hover:opacity-100 ${accent}`} />
                <span aria-hidden="true" className={`pointer-events-none absolute inset-0 -z-10 opacity-70 motion-safe:transition-opacity group-hover:opacity-100 ${tint}`} />
                <span className={`grid size-12 place-items-center rounded-2xl ring-1 md:row-start-1 md:size-14 ${tile}`}>
                  <Icon size={24} aria-hidden="true" />
                </span>
                <span className="min-w-0 md:col-span-2 md:row-start-2">
                  <span className="block text-base leading-snug font-bold tracking-tight lg:text-lg">{name}</span>
                  <span className="mt-1 block text-sm leading-relaxed text-[#5e586e]">{description}</span>
                </span>
                <span className={`grid size-9 place-items-center rounded-full border border-[#ece4f6] bg-[#faf7fe] ${arrowIcon} motion-safe:transition-[background-color,color,transform,border-color] group-hover:border-transparent ${arrow} group-hover:text-white motion-safe:group-hover:translate-x-0.5 md:col-start-2 md:row-start-1`}>
                  <ChevronRight size={20} strokeWidth={2.5} aria-hidden="true" />
                </span>
              </Link>
            ))}
          </nav>
        </section>

        {/* What you can manage here */}
        <section aria-labelledby="order-management-title" className="relative isolate mt-6 overflow-hidden rounded-[22px] border border-[#e6dcf4] bg-[linear-gradient(135deg,#ffffff_0%,#f7f2fe_55%,#f1e9fd_100%)] p-5 shadow-[0_10px_30px_-18px_#4b008240] sm:mt-8 sm:p-7 lg:grid lg:grid-cols-[auto_minmax(0,1fr)] lg:items-center lg:gap-8">
          <div aria-hidden="true" className="pointer-events-none absolute -top-20 -right-16 -z-10 size-64 rounded-full bg-[#e9d8ff] opacity-50 blur-3xl" />
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[linear-gradient(145deg,#6a00ff,#9b5cff)] text-white shadow-[0_10px_20px_-10px_#6a00ffaa,inset_0_1px_0_#ffffff4d]">
              <ListChecks size={21} />
            </span>
            <h2 id="order-management-title" className="text-base font-bold tracking-tight md:text-lg lg:whitespace-nowrap">What you can manage here</h2>
          </div>
          <ul className="mt-4 grid gap-2.5 sm:gap-3 md:grid-cols-3 lg:mt-0">
            {management.map((item) => (
              <li key={item} className="flex items-start gap-3 rounded-2xl border border-white bg-white/75 p-3.5 text-sm leading-relaxed text-[#514a61] shadow-[0_4px_14px_-8px_#4b008226] backdrop-blur-sm">
                <span className="mt-px grid size-6 shrink-0 place-items-center rounded-full bg-[linear-gradient(145deg,#efe6fa,#e2d2f7)] text-[#4B0082] ring-1 ring-[#dccaf3]"><Check size={14} aria-hidden="true" /></span>
                {item}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
