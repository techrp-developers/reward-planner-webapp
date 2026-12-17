import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// Login page presentation checks at 390, 820 and 1440 px. No API is reached: every backend call is
// aborted, and the testimonials file is served by the test where needed.
// Optional extra targets for the testimonial checks (skipped when not set):
//   LOGIN_UI_DEMO_ORIGIN   dev server started with VITE_LOGIN_DEMO_TESTIMONIALS=true
//   LOGIN_UI_NODEMO_ORIGIN dev server started with VITE_LOGIN_DEMO_TESTIMONIALS=false
//   LOGIN_UI_PROD_ORIGIN   `vite preview` of a production build
const origin = process.env.LOGIN_UI_TEST_ORIGIN || 'http://localhost:5173/employee-login';
const demoOrigin = process.env.LOGIN_UI_DEMO_ORIGIN;
const noDemoOrigin = process.env.LOGIN_UI_NODEMO_ORIGIN;
const prodOrigin = process.env.LOGIN_UI_PROD_ORIGIN;
const shots = process.env.LOGIN_UI_SCREENSHOT_DIR;
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});

async function openLogin({ width, height, reducedMotion = 'no-preference', testimonials, hasTouch = false, isMobile = false, at = origin, beforeLoad }) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion, hasTouch, isMobile });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://rewardplanners.com/**', (route) => route.abort());
  if (testimonials) await page.route('**/login-testimonials.json', (route) => route.fulfill({ json: { testimonials } }));
  if (beforeLoad) await beforeLoad(page);
  await page.goto(`${at}/login`, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: 'Welcome Back!' }).waitFor();
  return { context, page, errors };
}

try {
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    const { context, page, errors } = await openLogin({ width, height, testimonials: [] });
    await page.waitForTimeout(800); // entrance animation

    // No horizontal page scroll.
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);

    // One near-full-width glass container holding hero + sign-in; the inner block has no glass
    // surface of its own (the hero + sign-in block keeps only its soft
    // shared drop shadow).
    const layout = await page.evaluate(() => {
      const main = document.querySelector('.rpl-main');
      const box = main.getBoundingClientRect();
      const noGlass = (selector) => {
        const style = getComputedStyle(document.querySelector(selector));
        return style.backgroundImage === 'none' && style.backdropFilter === 'none';
      };
      return {
        left: box.left, right: innerWidth - box.right, width: box.width,
        glass: getComputedStyle(main).backgroundImage !== 'none' && getComputedStyle(main).boxShadow !== 'none',
        inside: document.querySelector('.rpl-panel').parentElement === main && main.children.length === 1,
        flat: noGlass('.rpl-panel'),
        hero: document.querySelector('.rpl-hero').getBoundingClientRect().height,
      };
    });
    const [minSide, maxSide] = width >= 1024 ? [24, 32] : [12, 20];
    assert.ok(layout.left >= minSide && layout.left <= maxSide && Math.abs(layout.left - layout.right) < 1, `${width}px side margins ${layout.left}/${layout.right}`);
    assert.ok(layout.width / width >= 0.9, `${width}px container uses ${Math.round((layout.width / width) * 100)}% of the width`);
    if (width >= 1024) assert.ok(layout.width / width >= 0.95, 'desktop container is at least 95% wide');
    assert.ok(layout.glass && layout.inside && layout.flat, 'one glass container with flat inner sections');
    assert.ok(layout.hero <= { 390: 284, 820: 316, 1440: 382 }[width], `${width}px hero is no taller than before (${layout.hero}px)`);

    // Hero and sign-in form are one seamless block: no gap, square inner corners, rounded outer
    // corners, a faint divider; the R logo keeps its size and place.
    const merge = await page.evaluate(() => {
      const hero = document.querySelector('.rpl-hero');
      const card = document.querySelector('.rpl-card');
      const h = hero.getBoundingClientRect();
      const c = card.getBoundingClientRect();
      const hs = getComputedStyle(hero);
      const cs = getComputedStyle(card);
      const divider = getComputedStyle(card, '::before');
      const logo = document.querySelector('.rpl-logo');
      const stage = document.querySelector('.rpl-stage').getBoundingClientRect();
      return {
        side: c.left - h.right, stacked: c.top - h.bottom, sideBySide: Math.abs(c.top - h.top) < 1,
        heroRadii: [hs.borderTopLeftRadius, hs.borderTopRightRadius, hs.borderBottomRightRadius, hs.borderBottomLeftRadius],
        cardRadii: [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius],
        divider: divider.content !== 'none' && (parseFloat(divider.width) === 1 || parseFloat(divider.height) === 1),
        gap: getComputedStyle(document.querySelector('.rpl-panel')).rowGap,
        logo: [logo.offsetWidth, logo.offsetHeight],
        stageOffset: [Math.round(stage.left - h.left - (h.width - stage.width) / 2), Math.round(stage.top - h.top)],
        float: [getComputedStyle(logo).animationName, getComputedStyle(logo).animationDuration, getComputedStyle(logo).animationTimingFunction],
        card: [Boolean(document.querySelector('.rpl-hero-card')), Boolean(document.querySelector('.rpl-hero-flipper')),
          document.querySelectorAll('.rpl-hero-back').length, document.querySelectorAll('.rpl-flip-btn').length],
      };
    });
    if (merge.sideBySide) {
      assert.equal(merge.side, 0, 'no gap between hero and form');
      assert.deepEqual(merge.heroRadii, ['22px', '0px', '0px', '22px']);
      assert.deepEqual(merge.cardRadii, ['0px', '22px', '22px', '0px']);
    } else {
      assert.equal(merge.stacked, 0, 'stacked with no gap');
      assert.deepEqual(merge.heroRadii, ['22px', '22px', '0px', '0px']);
      assert.deepEqual(merge.cardRadii, ['0px', '0px', '22px', '22px']);
    }
    assert.equal(merge.sideBySide, width >= 1024, 'side by side on desktop, stacked below');
    assert.equal(merge.gap, '0px');
    assert.ok(merge.divider, 'subtle divider present');
    const logoSize = { 390: 88, 820: 108, 1440: 132 }[width];
    assert.deepEqual(merge.logo, [logoSize, logoSize], 'R logo size unchanged');
    assert.deepEqual(merge.stageOffset, [0, { 390: 19, 820: 25, 1440: 35 }[width]], 'R logo position in the hero unchanged');
    assert.deepEqual(merge.float, ['rpl-float', '4.8s', 'ease-in-out'], 'R float 25% faster, same easing');
    assert.deepEqual(merge.card, [true, false, 0, 0], 'no reviews published: static welcome panel, no flip and no review button');

    // The original R logo is loaded, square, entirely on screen and not clipped by any container.
    const logo = page.getByRole('img', { name: 'Reward Planners logo' });
    const info = await logo.evaluate((img) => {
      const box = img.getBoundingClientRect();
      const clippedBy = [];
      for (let node = img.parentElement; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.overflow === 'visible' && style.overflowX === 'visible') continue;
        const outer = node.getBoundingClientRect();
        if (box.left < outer.left - 1 || box.right > outer.right + 1 || box.top < outer.top - 1 || box.bottom > outer.bottom + 1) clippedBy.push(node.className);
      }
      return { src: img.currentSrc, natural: [img.naturalWidth, img.naturalHeight], size: [box.width, box.height], left: box.left, right: box.right, top: box.top, clippedBy, fit: getComputedStyle(img).objectFit };
    });
    assert.match(info.src, /rp_logo_crisp/);
    assert.deepEqual(info.natural, [256, 256]);
    assert.equal(Math.round(info.size[0]), Math.round(info.size[1]), 'logo keeps its 1:1 aspect ratio');
    assert.equal(info.fit, 'contain');
    assert.ok(info.left >= 0 && info.right <= width && info.top >= 0, 'logo fully on screen');
    assert.deepEqual(info.clippedBy, [], 'no container crops the logo');

    // The sign-in form is visible in the first screen.
    for (const control of [page.getByPlaceholder('Registered Mobile Number or Email'), page.getByRole('button', { name: 'Send OTP' })]) {
      const box = await control.boundingBox();
      assert.ok(box && box.y + box.height <= height, `${width}px: sign-in control within the first screen`);
    }

    // The benefits section is gone; no approved testimonials are published, so that section is hidden.
    assert.equal(await page.getByRole('heading', { name: 'Your Corporate Benefits' }).count(), 0);
    assert.equal(await page.getByRole('heading', { name: 'What Our Community Says' }).count(), 0);
    assert.equal(await page.getByRole('alert').count(), 0);

    // The "Explore Our Brands" section is gone, and the panel sits evenly inside the container.
    assert.equal(await page.getByRole('heading', { name: 'Explore Our Brands' }).count(), 0, 'no brands heading');
    assert.equal(await page.getByText('Brands featured on Reward Planners').count(), 0, 'no brands subtitle');
    assert.equal(await page.locator('.rpl-brands, [data-testid="brand-viewport"]').count(), 0, 'no brand logos');
    const inset = await page.evaluate(() => {
      const main = document.querySelector('.rpl-main').getBoundingClientRect();
      const panel = document.querySelector('.rpl-panel').getBoundingClientRect();
      return { top: panel.top - main.top, bottom: main.bottom - panel.bottom };
    });
    assert.ok(Math.abs(inset.top - inset.bottom) < 1, `${width}px: no empty space below the panel (${inset.top}/${inset.bottom})`);
    assert.match(await page.locator('.rpl-footer').innerText(), /^© \d{4} Reward Planners$/, 'copyright footer kept');

    // Card and footer are centred together: the footer sits just below the card, and the space
    // above the card matches the space below the footer (no empty band at the bottom).
    const vertical = await page.evaluate(() => {
      const main = document.querySelector('.rpl-main').getBoundingClientRect();
      const footer = document.querySelector('.rpl-footer').getBoundingClientRect();
      const page = document.querySelector('.rpl');
      const padTop = parseFloat(getComputedStyle(page).paddingTop);
      const padBottom = parseFloat(getComputedStyle(page).paddingBottom);
      return {
        gap: footer.top - main.bottom,
        above: main.top - padTop,
        below: page.getBoundingClientRect().bottom - footer.bottom - padBottom,
        pageHeight: page.scrollHeight,
      };
    });
    assert.ok(vertical.gap > 0 && vertical.gap <= 24, `${width}px: footer just below the card (${vertical.gap}px)`);
    assert.ok(Math.abs(vertical.above - vertical.below) <= 1, `${width}px: content vertically centred (${vertical.above}/${vertical.below})`);
    assert.ok(vertical.pageHeight <= height + 1, `${width}px: page no taller than needed (${vertical.pageHeight}px)`);

    if (shots) await page.screenshot({ path: `${shots}/login-${width}.png`, fullPage: true });
    assert.deepEqual(errors, [], `${width}px console errors`);
    await context.close();
    console.log(`PASS ${width}px: no horizontal scroll, full uncropped R logo, form in the first screen, hero + form merged seamlessly, R logo unchanged with 4.8s float, no brands section or leftover space, card + footer centred with footer just below, no console errors`);
  }

  // Wide desktop: the container still spans ~96%.
  {
    const { context, page } = await openLogin({ width: 1920, height: 1080, testimonials: [] });
    await page.waitForTimeout(800);
    const wide = await page.evaluate(() => {
      const box = document.querySelector('.rpl-main').getBoundingClientRect();
      return { left: box.left, width: box.width };
    });
    assert.ok(wide.left >= 24 && wide.left <= 32 && wide.width / 1920 >= 0.95, `1920px container ${wide.width}px, margin ${wide.left}px`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 1920);
    await context.close();
    console.log('PASS 1920px: container 96% wide with 28px margins');
  }

  // Reduced motion: the R logo stays still.
  {
    const { context, page } = await openLogin({ width: 390, height: 844, reducedMotion: 'reduce', hasTouch: true, isMobile: true, testimonials: [] });
    assert.equal(await page.locator('.rpl-logo').evaluate((el) => getComputedStyle(el).animationName), 'none', 'R logo does not float');
    await context.close();
    console.log('PASS reduced motion: R logo stays still');
  }

  // ── Testimonials: on the back of the whole welcome panel (no separate section) ─────
  const backFace = (page) => page.getByTestId('welcome-testimonial');
  const flipped = (page) => page.locator('.rpl-hero-flipper').evaluate((el) => el.classList.contains('is-flipped'));
  const backText = (page) => backFace(page).locator('blockquote').innerText();
  const mixedEntries = [
    { quote: 'Approved quote used for testing.', name: 'Approved Person', role: 'Role A', topic: 'Rewards', approved: true },
    { quote: 'Sample quote used for testing.', name: 'Sample Reviewer', topic: 'Shopping', demo: true },
    { quote: 'Sample marked approved too.', name: 'Sample Reviewer', topic: 'Services', demo: true, approved: true },
    { quote: 'Not yet approved.', name: 'Pending Person' },
  ];

  // Only genuine (approved) entries ever reach the panel; with none, it is the static welcome panel.
  async function expectOnlyGenuine(at, label) {
    const real = await openLogin({ width: 1440, height: 900, at });
    await real.page.waitForTimeout(700);
    assert.equal(await real.page.getByRole('heading', { name: 'What Our Community Says' }).count(), 0, `${label}: no testimonial section`);
    assert.equal(await backFace(real.page).count(), 0, `${label}: demo-only file -> static welcome panel, no back face`);
    assert.equal(await real.page.locator('.rpl-hero-flipper').count(), 0, `${label}: no flip card`);
    assert.equal(await real.page.locator('.rpl-flip-btn').count(), 0, `${label}: no review button`);
    assert.equal(await real.page.locator('.rpl-t-demo').count(), 0);
    assert.deepEqual(real.errors, []);
    await real.context.close();

    const mixed = await openLogin({ width: 1440, height: 900, at, testimonials: mixedEntries });
    await mixed.page.getByRole('button', { name: 'Show review 1 of 1' }).click();
    await mixed.page.waitForTimeout(1100);
    assert.equal(await backText(mixed.page), 'Approved quote used for testing.', `${label}: only the approved entry`);
    assert.equal(await mixed.page.locator('.rpl-t-demo').count(), 0);
    assert.equal(await mixed.page.getByText(/Sample quote|Sample marked|Not yet approved/).count(), 0);
    await mixed.context.close();
    console.log(`PASS ${label}: sample entries never shown (even one also marked approved); approved entries shown unbadged; no review -> static welcome panel`);
  }

  if (demoOrigin) {
    for (const [width, height] of [[1440, 900], [820, 1180], [390, 844]]) {
      const { context, page, errors } = await openLogin({ width, height, at: demoOrigin });
      await page.locator('.rpl-hero-card.has-reviews').waitFor();
      await page.mouse.move(1, 1);
      assert.equal(await page.getByRole('heading', { name: 'What Our Community Says' }).count(), 0, 'no separate testimonial section');
      await page.locator('.rpl-hero-card').hover(); // pause the cycle for these checks
      // The panel may already have turned to a review by itself; go back to the welcome side first.
      if (await flipped(page)) await page.getByRole('button', { name: 'Show welcome panel' }).click();
      await page.waitForTimeout(1100);
      const frontBox = await page.locator('.rpl-hero-flipper > section.rpl-hero').boundingBox();
      const formBox = await page.locator('.rpl-card').boundingBox();
      assert.equal(await page.getByRole('heading', { name: 'Hello, Welcome!' }).isVisible(), true, 'front: welcome panel');
      assert.equal(await backFace(page).getAttribute('aria-hidden'), 'true', 'back hidden from screen readers while on the front');
      await page.getByRole('button', { name: /^Show sample review \d of 5$/ }).click();
      await page.waitForTimeout(1100);
      assert.equal(await flipped(page), true);
      assert.equal(await backFace(page).getAttribute('aria-hidden'), null, 'back readable when shown');
      const backBox = await backFace(page).boundingBox();
      for (const key of ['x', 'y', 'width', 'height']) {
        assert.ok(Math.abs(backBox[key] - frontBox[key]) <= 1, `${width}px back face has the same ${key} as the welcome panel`);
        assert.ok(Math.abs((await page.locator('.rpl-card').boundingBox())[key] - formBox[key]) <= 1, `${width}px sign-in form unmoved (${key})`);
      }
      const topics = [];
      const images = [];
      for (let review = 0; review < 5; review += 1) {
        // Each sample review has its own configured image (public/login-testimonial-avatars/).
        await backFace(page).locator('.rpl-hero-back-avatar-img.is-loaded').waitFor();
        await page.waitForFunction(() => getComputedStyle(document.querySelector('.rpl-hero-back-avatar-img')).opacity === '1'); // 0.3 s fade-in
        const layout = await page.evaluate(() => {
          const back = document.querySelector('[data-testid="welcome-testimonial"]');
          const b = back.getBoundingClientRect();
          const hero = document.querySelector('.rpl-hero').getBoundingClientRect();
          const card = document.querySelector('.rpl-card').getBoundingClientRect();
          const avatar = back.querySelector('[data-testid="reviewer-avatar"]');
          const a = avatar?.getBoundingClientRect();
          const disc = avatar?.querySelector('.rpl-hero-back-avatar-disc');
          const word = back.querySelector('.rpl-wordmark').getBoundingClientRect();
          return { fits: back.scrollHeight <= back.clientHeight + 1, inHero: b.left >= hero.left - 1 && b.right <= hero.right + 1 && b.top >= hero.top - 1,
            clear: Math.abs(hero.top - card.top) < 1 ? b.right <= card.left + 1 : b.bottom <= card.top + 1,
            avatar: avatar ? { size: [Math.round(a.width), Math.round(a.height)], round: getComputedStyle(disc).borderRadius === '50%',
              inBack: a.left >= b.left && a.right <= b.right && a.top >= b.top, aboveText: a.bottom <= word.top + 0.5,
              photos: avatar.querySelectorAll('img').length, hidden: avatar.getAttribute('aria-hidden'),
              image: (() => {
                const img = avatar.querySelector('img');
                const r = img.getBoundingClientRect();
                const st = getComputedStyle(img);
                return { src: new URL(img.currentSrc).pathname, natural: img.naturalWidth > 0, fit: st.objectFit, round: st.borderRadius === '50%',
                  opaque: st.opacity === '1', insideDisc: r.left >= a.left && r.right <= a.right && r.top >= a.top && r.bottom <= a.bottom, alt: img.alt };
              })(),
              centered: Math.abs((a.left + a.right) / 2 - (b.left + b.right) / 2) < 1.5 } : null };
        });
        assert.ok(layout.fits, `${width}px review ${review + 1}: whole text visible (no clipping or scrolling)`);
        const avatarSize = { 390: 48, 820: 60, 1440: 76 }[width];
        const { image, ...frame } = layout.avatar;
        assert.deepEqual(frame, { size: [avatarSize, avatarSize], round: true, inBack: true, aboveText: true, photos: 1, hidden: 'true', centered: true },
          `${width}px review ${review + 1}: circular avatar on the back face, centred above the text`);
        assert.match(image.src, /\/employee-login\/login-testimonial-avatars\/sample-[a-z-]+\.(webp|png|jpg)$/);
        assert.deepEqual({ ...image, src: undefined }, { src: undefined, natural: true, fit: 'cover', round: true, opaque: true, insideDisc: true, alt: '' },
          `${width}px review ${review + 1}: configured image loaded, cropped to the circle (object-fit: cover), inside the glass frame`);
        images.push(image.src);
        assert.ok(layout.inHero && layout.clear, `${width}px review ${review + 1}: inside the hero, clear of the sign-in form`);
        assert.match(await backFace(page).locator('.rpl-t-demo').innerText(), /sample review/i, 'sample disclosure on every review');
        topics.push(await backFace(page).locator('.rpl-t-topic').innerText());
        await page.getByRole('button', { name: 'Next review' }).click();
      }
      assert.deepEqual([...topics].sort(), ['App experience', 'Rewards', 'Services', 'Shopping', 'Wellness'], 'all five existing reviews');
      assert.equal(new Set(images).size, 5, 'a different image for each of the five reviews');
      assert.deepEqual(new Set(images.map((src) => src.split('.').pop())), new Set(['webp', 'png', 'jpg']), 'WEBP, PNG and JPG all display');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      if (shots) await page.screenshot({ path: `${shots}/login-demo-${width}.png`, fullPage: true });
      assert.deepEqual(errors, [], `${width}px console errors`);
      await context.close();
      console.log(`PASS ${width}px welcome panel: welcome front; back face same box, form unmoved; all 5 reviews on the back, each with its own image in the glass avatar and "Sample Review", fully visible, clear of the form; no bottom section`);
    }

    {
      const { context, page } = await openLogin({ width: 1440, height: 900, at: demoOrigin });
      await page.locator('.rpl-hero-card.has-reviews').waitFor();
      await page.mouse.move(1, 1);
      assert.equal(await flipped(page), false, 'starts on the welcome panel');
      await page.waitForTimeout(6000);
      assert.equal(await flipped(page), true, 'flips to a review after the welcome pause');
      const first = await backText(page);
      await page.waitForTimeout(8500);
      assert.equal(await flipped(page), false, 'flips back to the welcome panel after the reading pause');
      await page.waitForTimeout(5600);
      assert.equal(await flipped(page), true);
      assert.notEqual(await backText(page), first, 'next cycle shows the next review');
      await page.locator('.rpl-hero-card').hover();
      const held = await flipped(page);
      await page.waitForTimeout(8500);
      assert.equal(await flipped(page), held, 'hover pauses the panel');
      await page.mouse.move(1, 1);
      await page.keyboard.press('Tab'); // first Tab lands on a panel button: keyboard focus also pauses
      const focusInPanel = await page.evaluate(() => document.querySelector('.rpl-hero-card').contains(document.activeElement));
      if (focusInPanel) {
        const heldFocus = await flipped(page);
        await page.waitForTimeout(8500);
        assert.equal(await flipped(page), heldFocus, 'keyboard focus pauses the panel');
      }
      await context.close();
      console.log(`PASS welcome panel cycle: welcome -> review -> welcome -> next review, pauses on hover${focusInPanel ? ' and keyboard focus' : ''}`);
    }

    {
      const { context, page } = await openLogin({ width: 820, height: 1180, at: demoOrigin, reducedMotion: 'reduce' });
      await page.locator('.rpl-hero-card.has-reviews').waitFor();
      await page.mouse.move(1, 1);
      assert.equal(await page.locator('.rpl-hero-flipper').evaluate((el) => getComputedStyle(el).transitionDuration), '0s', 'panel never animates a flip');
      await page.waitForTimeout(6000);
      assert.equal(await flipped(page), false, 'no automatic flip with reduced motion');
      await page.getByRole('button', { name: 'Show sample review 1 of 5' }).click();
      assert.equal(await flipped(page), true, 'button shows the review straight away');
      await page.getByRole('button', { name: 'Next review' }).click();
      assert.equal(await backFace(page).locator('.rpl-t-topic').innerText(), 'Rewards');
      await page.getByRole('button', { name: 'Show welcome panel' }).click();
      assert.equal(await flipped(page), false);
      await page.getByRole('button', { name: 'Show sample review 3 of 5' }).click();
      assert.equal(await backFace(page).locator('.rpl-t-topic').innerText(), 'Services', 'returning to the front queues the next review');
      await context.close();
      console.log('PASS reduced motion: panel does not flip by itself or animate; buttons switch review/welcome instantly');
    }

    {
      // Reviewer images: valid files show; missing, unreadable, unsafe or unconfigured -> the generic
      // avatar, never a broken-image icon. Image files here are served by the test.
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64'); // valid 1x1 PNG
      const cases = [
        ['valid file', 'login-testimonial-avatars/test-ok.png', 'image'],
        ['missing file (404)', 'login-testimonial-avatars/does-not-exist.webp', 'fallback'],
        ['missing file (server answers with its HTML page)', 'login-testimonial-avatars/not-in-folder.png', 'fallback'],
        ['unreadable file', 'login-testimonial-avatars/corrupt.jpg', 'fallback'],
        ['web address', 'https://example.com/face.png', 'ignored'],
        ['path outside the folder', 'login-testimonial-avatars/../rp_logo.jpeg', 'ignored'],
        ['other folder', 'favicon.png', 'ignored'],
        ['unsupported type', 'login-testimonial-avatars/face.gif', 'ignored'],
        ['not configured', undefined, 'ignored'],
      ];
      const entries = cases.map(([label, avatar]) => ({ quote: `Image case: ${label}.`, name: 'Sample Reviewer', topic: 'Rewards', demo: true, ...(avatar ? { avatar } : {}) }));
      const requested = [];
      const { context, page } = await openLogin({ width: 820, height: 1180, at: demoOrigin, testimonials: entries, reducedMotion: 'reduce',
        beforeLoad: async (page) => {
          page.on('request', (request) => requested.push(request.url()));
          await page.route('**/login-testimonial-avatars/test-ok.png', (route) => route.fulfill({ body: png, contentType: 'image/png' }));
          await page.route('**/login-testimonial-avatars/corrupt.jpg', (route) => route.fulfill({ body: 'not an image', contentType: 'image/jpeg' }));
          await page.route('**/login-testimonial-avatars/does-not-exist.webp', (route) => route.fulfill({ status: 404, body: '' }));
        } });
      await page.getByRole('button', { name: /Show sample review 1 of 9/ }).click();
      for (const [label, , expected] of cases) {
        assert.equal(await backText(page), `Image case: ${label}.`);
        await page.waitForTimeout(400);
        const state = await backFace(page).locator('[data-testid="reviewer-avatar"]').evaluate((avatar) => {
          const img = avatar.querySelector('img');
          const icon = avatar.querySelector('.rpl-hero-back-avatar-icon');
          return { img: img ? { loaded: img.classList.contains('is-loaded') && img.naturalWidth > 0, fit: getComputedStyle(img).objectFit, visible: getComputedStyle(img).opacity !== '0' } : null,
            icon: Boolean(icon) && getComputedStyle(icon).display !== 'none' };
        });
        assert.ok(state.icon, `${label}: generic avatar drawn underneath`);
        if (expected === 'image') assert.deepEqual(state.img, { loaded: true, fit: 'cover', visible: true }, `${label}: image shown, cropped to the circle`);
        else assert.equal(state.img, null, `${label}: no image element, so no broken-image icon (generic avatar only)`);
        await page.getByRole('button', { name: 'Next review' }).click();
      }
      assert.equal(requested.filter((url) => /example\.com|rp_logo\.jpeg|face\.gif/.test(url)).length, 0, 'unsafe or unsupported paths are never requested');
      await context.close();
      console.log('PASS reviewer images: valid image shown with object-fit cover; missing, unreadable, web-address, outside-folder, other-folder, unsupported and unconfigured -> generic avatar, never a broken image');
    }

    {
      // Replacing samples with approved entries needs only a JSON change.
      const { context, page } = await openLogin({ width: 1440, height: 900, at: demoOrigin, testimonials: mixedEntries });
      await page.getByRole('button', { name: /Show (sample )?review 1 of 3/ }).click();
      await page.waitForTimeout(1100);
      const seen = [];
      for (let review = 0; review < 3; review += 1) {
        seen.push([await backText(page), await backFace(page).locator('.rpl-t-demo').count()]);
        await page.getByRole('button', { name: 'Next review' }).click();
      }
      assert.deepEqual(seen.sort(), [['Approved quote used for testing.', 0], ['Sample marked approved too.', 1], ['Sample quote used for testing.', 1]].sort(),
        'approved unbadged; samples (even one also marked approved) labelled');
      assert.equal(await page.getByText('Not yet approved.').count(), 0, 'unapproved entry hidden');
      await context.close();
      console.log('PASS approved entries show on the panel without a label; samples stay labelled; unapproved hidden');
    }
  } else {
    console.log('SKIP demo testimonial checks (LOGIN_UI_DEMO_ORIGIN not set)');
  }

  if (noDemoOrigin) await expectOnlyGenuine(noDemoOrigin, 'dev server without the demo flag');
  else console.log('SKIP dev-without-flag checks (LOGIN_UI_NODEMO_ORIGIN not set)');
  if (prodOrigin) await expectOnlyGenuine(prodOrigin, 'production build');
  else console.log('SKIP production build checks (LOGIN_UI_PROD_ORIGIN not set)');
} finally {
  await browser.close();
}
