# Remaining tasks (Dec 20, 2026)

Delete this file once every item below is done.

Work still open. If you pick this up from another agent or after a usage limit stopped the last one, start here, tick items off, and keep this list current. Build, test and mutate in your own copy, never in the shared folder.

1. **Mutation testing on the rest of the packages.** Progress at Dec 20, 2026, 03:41 UTC: 13 of 24 packages done (incl. Mask Dance), Momo Shop and Teahouse Trail running, about 9 left. New tests added in 10 games, room input checks for 15, fixed random numbers for 9. Work in progress lives in the Stryker session's own copy until it's copied back; if that session stopped, rerun the packages not listed in `docs/mutation-testing.md`. Run each (`pnpm --filter @khelghar/<game> mutate`), add tests where survivors show real gaps (never change game rules), then check tests and typecheck and update `docs/mutation-testing.md`.
2. **Screenshot check of the new art.** Progress at Dec 20, 2026, 03:41 UTC: 26 of 29 games shot (phone and desktop, Temple Stone and Night), no pink edges or stretched sprites so far; pottery, Chiya Pasal and Yatra left. Everest: start and partway-up shots taken; no summit shot (the test climb turned back on day 15). Save shots in `docs/screenshots`. Look for pink sprite edges, missing or stretched sprites, and freezes. Report problems; don't fix them in the same pass.
3. ~~**Repo-wide Biome reformat.**~~ Done Dec 20 (440 files formatted, `pnpm check:ci` passes, typecheck, tests and build green). Anything items 1 and 2 copy back later gets formatted by the pre-commit hook; before the push, run `pnpm check` once more in the fresh copy.
4. **Drop the Pin map terms.** Check the Survey Department (dos.gov.np) terms for the 2020 map; waits on the owner allowing that site.
5. **Push to GitHub (`ruchirajkarki/khelghar`, main).** Only after the owner says to push. Last push: `97efca8` (Dec 20, 2026, 03:27 UTC): art for all 29 games, Gemini sprites, redesign and full-screen button, Khukuri Kingdoms rename, screen fixes, Biome and Husky, Stryker setup and the tests written so far. Not pushed yet: whatever items 1 to 3 copy back after that (more mutation tests, screenshot fixes, the Biome reformat) and this line. Push from a fresh copy in your own workspace that is green (frozen install, tests, typecheck, build); never install or build in the shared folder.

Kept as drawn art on purpose (the Gemini sheet didn't match the game's view): rafting, Lukamari's hiding spots, the carrom board and the chariot.
