# Build-time assets

Not served. Nothing here reaches `dist/`.

## `og-title.ttf`

Lora pinned at weight 600 and subset to the 21 characters the Open Graph title
needs — 5 KB. `scripts/make-og-image.mjs` uses it with ffmpeg's `drawtext`,
which needs a TTF and cannot read the `woff2` faces the site ships.

Committing it is what makes `npm run og` reproducible on any machine. Lora is
SIL OFL; the licence text is at `public/fonts/OFL-Lora.txt`.

Regenerate it by pinning the variable font's `wght` axis to 600 and subsetting
to the characters in the title string.
