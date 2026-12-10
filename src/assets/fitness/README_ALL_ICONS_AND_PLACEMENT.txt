REWARD PLANNERS FITNESS – COMPLETE SVG ASSET MAP (2026-11-26)

COPY THE ENTIRE fitness/ FOLDER to:
  C:\xampp\htdocs\reward-planner-webapp\src\assets\fitness\

IMPORTANT: This is a replacement / supplementary asset folder, not a screenshot and not runnable HTML.
Use images only as PRESENTATIONAL content; all text, labels, charts, numbers, save actions, time/date handling and API state remain React code.

TOP / HERO
Step Counter: heroes/step-counter-hero-background.svg
Measurements: heroes/measurements-hero-background.svg
My Plan: heroes/my-plan-hero-background.svg
Hero artwork includes slogans; DO NOT add duplicate slogan pill. Put real title/subtitle/tabs over the blank left side.

STEP COUNTER CARD ICONS (native SVG)
Today Steps: icons/steps-today.svg
Daily Goal: icons/daily-goal.svg
Distance: icons/distance-walked.svg
Calories Burned: icons/calories-burned.svg
Active Minutes: icons/active-minutes.svg
Current Streak: icons/current-streak.svg
Daily Goal Progress: icons/daily-goal-progress.svg
Weekly Steps: icons/weekly-steps.svg
Hourly Activity: icons/hourly-activity.svg
Monthly Activity: icons/monthly-activity.svg
Fitness Streak: icons/fitness-streak.svg
Step Achievements: icons/step-achievements.svg
Step Rewards: icons/step-rewards.svg
Recent Transactions: icons/recent-transactions.svg
Additional: icons/refresh-button.svg icons/view-all.svg icons/expiring-coins.svg icons/transaction-credit.svg
Decorations: illustrations/walking-shoe-detailed.svg illustrations/coin-stacks-detailed.svg
Badges: illustrations/milestone-10k.svg, milestone-50k.svg, milestone-100k.svg, milestone-250k.svg, milestone-500k.svg, milestone-1m.svg, milestone-2m.svg, milestone-5m.svg, milestone-10m.svg, milestone-25m.svg
Achievement status MUST come from API, do not assume 10k/50k achieved just because decorative art is purple.

MEASUREMENTS CARD ICONS
Latest measurements: icons/measurement.svg
Height: icons/height.svg
Weight: icons/weight.svg
BMI: icons/bmi.svg
Record measurements: icons/record-measurements.svg
Save measurements: icons/save-measurements.svg
BMI Overview: icons/bmi-overview.svg
RIGHT-SIDE 3D SCALE: illustrations/record-measurements.svg or record-measurements.png
BMI gauge decorative only: illustrations/bmi-gauge-decorative.svg. Actual marker/status dynamically computed.
NO fabricated measurement trend graph unless backend supplies genuine history.

MY PLAN CARD ICONS
Fitness recommendations: icons/fitness-recommendations.svg
Daily steps: icons/daily-steps.svg
Daily activity: icons/daily-activity.svg
BMI: icons/bmi.svg
Daily goal reward: icons/daily-goal-reward.svg
Saved daily goal: icons/saved-daily-goal.svg
Step target: icons/goal-target.svg
Activity target: icons/active-minutes.svg
Start date: icons/goal-date.svg
Save goal: icons/save.svg
Four-week step schedule: icons/four-week-step-schedule.svg
Fitness onboarding: icons/fitness-onboarding.svg
Completion: icons/onboarding-complete.svg
RIGHT-SIDE 3D TARGET: illustrations/goal-bullseye.svg or goal-bullseye.png
RIGHT-SIDE ONBOARDING CLIPBOARD: illustrations/fitness-onboarding-detailed.svg

TABS
Step Counter: icons/step-counter-tab.svg
Measurements: icons/measurements-tab.svg
My Plan: icons/my-plan-tab.svg
Active tab: create real CSS gradient #8B4BF7 to #6015D9, white icon and white label; do not bake labels into images.

BACKGROUND FILES
backgrounds/card-*.svg are PALE GRADIENTS ONLY and NEVER contain 3D illustrations.
To get the 3D visual, render the corresponding illustrations/*.svg separately on top of card.

SVG DISCLAIMER
Most small icons and detailed badge, progress, clipboard, coin, and shoe drawings are native vector SVG paths.
The scale, target and full hero artworks include embedded raster imagery within SVG, retaining fidelity at reasonable display sizes but not editable vector paths. PNG alternatives are provided for scale and target. These illustrations are new approximations of the screenshot concepts, not pixel-identical copies.

IMPORTANT IMPLEMENTATION NOTE
No left sidebar. Keep MPS Global top header unchanged. No API, business logic, state calculations, routes, save handlers or auth modifications.
Avoid stretching cards to equal heights and hiding any data/features. Preserve Hourly Activity, View All functionality, all milestone statuses, responsive rendering.
