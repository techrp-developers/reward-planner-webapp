// Presentation content for the login page. Only verified, existing material belongs here.
import brandStrip1 from '../../../assets/brand-strip-1.svg';
import brandStrip2 from '../../../assets/brand-strip-2.svg';

export type BrandStrip = { src: string; width: number; height: number; names: string[] };

// The brand logo strips already used on the home page ("Trusted by Clients & Brand Partners").
// The names are the logos visible in each strip, in order, used as their text alternative.
export const BRAND_STRIPS: BrandStrip[] = [
  {
    src: brandStrip1, width: 1326, height: 100,
    names: ['Wildcraft', 'Junto', 'Kroslo', 'Skyline', 'Hamleys', 'Que Universe', 'Bla Bli Blu', 'GAS', 'Hammer'],
  },
  {
    src: brandStrip2, width: 1326, height: 100,
    names: ['Victorinox', 'Wenger', 'Woodland', 'Supasac', 'Phab', 'Kimirica', 'Airlüxe'],
  },
];

export type Testimonial = { quote: string; name: string; role?: string; company?: string; topic?: string; avatar?: string; demo: boolean };

// Testimonials live in public/login-testimonials.json (no code change or rebuild of this module
// needed to update them). Two kinds of entry:
//   - genuine: "approved": true. Only add quotes the person and the business approved for publication.
//   - sample:  "demo": true. For UI testing only. Always labelled "Sample Review" on screen, and
//     never shown unless running the local dev server with VITE_LOGIN_DEMO_TESTIMONIALS=true
//     (e.g. in the untracked .env.development.local). In a production build DEMO_ALLOWED is the
//     constant false, so sample entries cannot be displayed there whatever the JSON contains.
// The section is hidden while no entry qualifies.
const TESTIMONIALS_URL = `${import.meta.env.BASE_URL}login-testimonials.json`;
export const DEMO_ALLOWED = import.meta.env.DEV && import.meta.env.VITE_LOGIN_DEMO_TESTIMONIALS === 'true';

const text = (value: unknown, max: number) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined;

// Optional reviewer image: "avatar": "login-testimonial-avatars/<file>.png|.jpg|.jpeg|.webp", a file in
// public/login-testimonial-avatars/. Anything else (another folder, a web address, "..", other file
// types) is ignored and the generic avatar is shown instead. Only use a real person's photo when
// they approved it for this testimonial.
const AVATAR_PATH = /^login-testimonial-avatars\/[A-Za-z0-9][A-Za-z0-9._-]{0,99}\.(?:png|jpe?g|webp)$/i;

const avatarUrl = (value: unknown) => {
  const path = typeof value === 'string' ? value.trim().replace(/^\/+/, '') : '';
  return AVATAR_PATH.test(path) && !path.includes('..') ? `${import.meta.env.BASE_URL}${path}` : undefined;
};

export async function loadApprovedTestimonials(signal?: AbortSignal): Promise<Testimonial[]> {
  try {
    const response = await fetch(TESTIMONIALS_URL, { signal, cache: 'no-cache', headers: { Accept: 'application/json' } });
    if (!response.ok || !(response.headers.get('content-type') ?? '').includes('json')) return [];
    const body = await response.json();
    const list: unknown[] = Array.isArray(body?.testimonials) ? body.testimonials : [];
    return list.flatMap((entry) => {
      const item = entry as Record<string, unknown>;
      const quote = text(item?.quote, 400);
      const name = text(item?.name, 80);
      if (!quote || !name) return [];
      // Anything marked demo is treated as a sample, even if it also says approved.
      const demo = item?.demo === true;
      if (demo ? !DEMO_ALLOWED : item?.approved !== true) return [];
      return [{ quote, name, role: text(item.role, 80), company: text(item.company, 80), topic: text(item.topic, 40), avatar: avatarUrl(item.avatar), demo }];
    });
  } catch {
    return [];
  }
}
