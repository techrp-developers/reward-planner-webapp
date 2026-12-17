REWARD PLANNERS — REFERENCE-MATCHED FITNESS ASSET PACK
==================================================
Put the folder contents under src/assets/fitness/.

IMPORTANT:
- references/*.png are screenshots to visually COMPARE, NEVER insert as page/image backgrounds.
- heroes/*.svg = full illustrated runner banner, not transparent artwork. They are SVG containers EMBEDDING WEBP raster artwork, NOT genuine editable vector drawings. The matching *.webp provides optional lightweight fallback.
- backgrounds/*.svg, icons/*.svg, illustrations/*.svg = actual SVG graphics, including vector gradients, symbols and selected decorative illustrations.
- DO NOT duplicate the hero baked-in slogan badge with a second HTML badge. The page title/subtext/tabs must remain live DOM outside the image.
- No left sidebar. Keep existing MPS Global global header.
- Do NOT delete or override unrelated assets. Make a backup of old fitness directory before replacement and ensure there are no currently referenced files from it.
- All API values must remain dynamic; sample counts/values in screenshots are NOT authoritative.

HERO MAP
Step Counter: heroes/step-counter-hero-background.svg
Measurements: heroes/measurements-hero-background.svg
My Plan: heroes/my-plan-hero-background.svg
Use CSS background-size:cover or an absolute positioned image with object-fit:cover; carefully align hero, runner, and existing title so artwork does not cover heading. Approx background 3:1; adapt across widths.

BACKGROUND MAP
page-wellness.svg = main page
card-metric-orange.svg = steps/calories
card-metric-violet.svg = goal/streak
card-metric-blue.svg = distance
card-metric-amber.svg = active minutes
card-progress.svg = daily goal progress
card-chart.svg = weekly/hourly chart
card-calendar.svg = live calendar
card-streak.svg = fitness streak
card-achievements.svg = achievements
card-wallet.svg = purple wallet balance
card-expiring.svg = expiring coins
card-transactions.svg = transaction list
card-measurements.svg = height/weight/BMI
card-saved-goal.svg = saved daily goal
card-onboarding.svg = onboarding
card-schedule.svg = four week plan
Use background backgrounds as subtle overlays; don't place entire panels over charts if reducing contrast.

ICON MAP
icons/footsteps.svg today's steps; goal-target.svg goal; distance-pin.svg distance; flame.svg calories; clock.svg minutes; calendar.svg current streak/calendar; bar-chart.svg weekly/hourly; achievement.svg milestones; coin.svg & gift.svg rewards; clipboard-pencil.svg record measurements; height-ruler.svg height; bmi-heart.svg BMI; weight.svg if available; rocket.svg onboarding; edit.svg measurements tab; refresh.svg refresh; chevron-right.svg arrows.

ILLUSTRATION MAP
illustrations/walking-shoe.svg progress; body-scale.svg measurement input; record-measurements.svg record card; goal-bullseye.svg saved goal; fitness-onboarding.svg onboarding; coin-stacks.svg wallet; bmi-gauge.svg BMI; fitness-schedule.svg four-week schedule; milestone-*.svg achievements. Icon states/achieved count must be computed from API data, NEVER inferred from color of graphic.

MISSING-DATA SAFETY
Do not draw fake measurement trend history because read API does not expose it. Can show BMI classification gauge from REAL BMI. Keep Hourly Activity widget even if not shown in screenshot. View All transactions MUST be functional and show complete real history or navigate to a real supported page; no dead click.
