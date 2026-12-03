---
version: 1
slug: "client-src-pages-home-jsx"
primary_target: "client/src/pages/Home.jsx"
related_targets: ["client/src/App.jsx","client/src/index.css"]
---

## Scope

The whole app shell (rail, page ground, shared components) plus a new หน้าแรก (home) with a landscape header and a calendar; the four working pages (การ์ดงาน, สต๊อก, ยอดขาย, ติดตาม) take the new world through tokens and shared components. Visitor mode: Operate. Replaces the passbook world (2026-12-03, user-pinned reference image).

## Audience and task

One back-office owner of a multi-branch phone retailer, at a desk, daily. Open the book, see today's date and the month, then go to the page for the job. Every existing function, label and state stays.

## Direction contract

THESIS: A garden notebook kept in a forest cabin: the work desk reads as a calm green place to come back to each morning, not an admin console of grey tiles and blue bars.

OWN-WORLD: Forest-green rail (#3f5d34 family) with cream ink; sage-cream page ground; cream leaves (#fbf8ee) with 16px corners, warm 1px seams and soft olive shadows; inner panels one step darker cream. Wood-plank sign as the logo. Honey (#e9b949) only for the thing in hand. Anuphan for UI and data, Noto Sans Thai Looped for headings. Each leaf heading carries a small green line icon. No game characters, leaf emblem or art from the reference.

STORY: The visitor arrives on หน้าแรก, is greeted for the time of day, sees date, season and clock at a glance and the month calendar, then moves to a working page that feels like the same place.

FIRST VIEWPORT: 248px forest rail: wood sign (สมุดงาน + version), nav with หน้าแรก first, active item a cream pill; a sage tip box at the rail foot holds the data-file note. Main: a full-width landscape band (authored SVG: hills, pines, meadow, lake) ~220px tall with greeting at left and a cream date/season/time card at right; below it one calendar leaf at desk width (max 920px, overlapping the meadow; Thai month, B.E. year, week from อา, large day cells with today in a green disc, month arrows, and กลับไปเดือนนี้ shown only when another month is in view). The landscape sky follows the hour: dawn, day, dusk, and a moon at night. Working pages keep their own headers, no band.

FORM: User-pinned direction, so no seed was rolled: the user asked "อัพเดทเว็บครั้งใหญ่ใช้โทนสีแบบหน้าเว็บในรูป และการจัดรูป ส่วน element ตรงกลาง เอาแค่ปฏิทินก่อน" (use the reference image's colour tone and layout; only the calendar in the middle for now). Translated to this product: the reference's palette, card language and layout; its characters, emblems and art excluded. Signature move: the landscape band, drawn in layers that settle in on load (parallax-free, motion-safe).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
