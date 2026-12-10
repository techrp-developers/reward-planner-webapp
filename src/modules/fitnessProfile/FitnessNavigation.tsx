import { NavLink } from 'react-router-dom';
import { ENABLE_MY_PLAN } from './fitnessProfileData';
import stepCounterTabSvg from '../../assets/fitness/icons/step-counter-tab.svg';
import measurementsTabSvg from '../../assets/fitness/icons/measurements-tab.svg';
import myPlanTabSvg from '../../assets/fitness/icons/my-plan-tab.svg';

const allPages = [
  { path: '/step-counter', label: 'Step Counter', iconSvg: stepCounterTabSvg },
  { path: '/measurements', label: 'Measurements', iconSvg: measurementsTabSvg },
  { path: '/my-plan', label: 'My Plan', iconSvg: myPlanTabSvg, enabled: ENABLE_MY_PLAN },
];

const pages = allPages.filter((page) => page.enabled !== false);

export default function FitnessNavigation() {
  return (
    <nav
      aria-label="Fitness Navigation"
      className="inline-flex flex-wrap items-center gap-1 rounded-full border border-violet-100/90 bg-white/95 p-1 shadow-[0_2px_12px_rgba(99,102,241,0.06)] backdrop-blur-sm sm:w-fit"
    >
      {pages.map(({ path, label, iconSvg }) => (
        <NavLink
          key={path}
          to={path}
          end
          className={({ isActive }) =>
            `inline-flex min-w-0 flex-1 items-center justify-center gap-2 rounded-full px-5 py-2 text-center text-xs font-bold transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6C5CE7] sm:flex-none sm:text-sm ${
              isActive
                ? 'bg-gradient-to-r from-[#8B4BF7] to-[#6015D9] text-white shadow-md shadow-[#6C5CE7]/30'
                : 'text-slate-600 hover:bg-violet-50/70 hover:text-[#6C5CE7]'
            }`
          }
        >
          {({ isActive }) => (
            <>
              <img
                src={iconSvg}
                alt=""
                aria-hidden="true"
                className={`h-4 w-4 shrink-0 object-contain transition-all ${
                  isActive ? 'brightness-0 invert' : 'opacity-70'
                }`}
              />
              <span>{label}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
