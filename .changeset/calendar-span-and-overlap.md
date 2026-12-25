---
'@fluxgantt/core': patch
---

Two working-calendar fixes.

- A far-off date (year 9999 or 100000) in a time zone with daylight saving no longer freezes the page. Measuring more than 20,000 weeks (about 380 years) across offset changes now throws the calendar's "max iteration guard" error; zones without offset changes are unaffected. The `task:resized` payload reports `Infinity` when the previous span cannot be measured.
- Overlapping `workingHours` windows (for example 09:00-13:00 and 12:00-17:00) now count the shared time once in durations, slack and the grid, matching how dates are added.
