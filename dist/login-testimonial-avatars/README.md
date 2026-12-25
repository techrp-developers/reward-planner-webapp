# Reviewer images for the login page testimonials

The back of the login page's welcome panel shows each testimonial with a round reviewer image. The images live in this folder. Which image belongs to which review is set in `public/login-testimonials.json`, so no code change is needed.

## Add or replace an image

1. Put the image file in this folder (`public/login-testimonial-avatars/`).
   - Formats: `.png`, `.jpg`, `.jpeg` or `.webp`.
   - Use a square image of at least 160 × 160 px (320 × 320 px looks sharp on every screen). Other shapes still work: the image is cropped to the circle from its centre.
   - File names: letters, digits, `-`, `_` and `.` only, with no spaces (for example `priya-sharma.webp`).
2. In `public/login-testimonials.json`, set that review's `avatar` field to the path:

   ```json
   {
     "approved": true,
     "name": "…",
     "avatar": "login-testimonial-avatars/priya-sharma.webp",
     "quote": "…"
   }
   ```

3. Reload the login page. If an old image still shows, hard-reload with Ctrl+F5.

To replace an image without editing the JSON, overwrite the file and keep the same name.

To remove a review's image, delete its `avatar` line. The generic avatar then shows.

## Rules

- Only use a real person's photo when that person has approved it for their testimonial. Never use stock photos presented as customers.
- The five `sample-*` images are illustrations for the five SAMPLE testimonials, not real people. Like those testimonials, they appear only on the local dev server with the demo setting enabled. Replace or delete them together with the sample entries before going live.
- If a file is missing, unreadable, in another folder, a web address or another file type, the page quietly shows the generic avatar. It never shows a broken image.
