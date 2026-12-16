# Jarful groups: tests

Two checks for groups, run against the Firebase emulators on this computer (nothing touches the real project).

- `rules-test.mjs`: 56 checks of `firestore.rules` with real anonymous players: who can read a group, join with a
  code, write lines, catches and reactions, remove people, hand a group on, and the 20-person limit.
- `e2e.js`: a pretend family of three plays the real app in Chromium: start a group, join by link and by code, the
  weekly board, the feed, reactions, going top, the Sky tab strip, dusk, removing someone, a catch made offline, a
  new week, leaving, a 320 px phone, no signal, and Jarful with groups switched off. Screenshots go to `shots/`.

```
npm install            # firebase 13.5.1 (the version the app loads), firebase-tools, playwright, Inter fonts
npx playwright install chromium   # if Playwright has no browser yet
npm run emu            # copies ../../firestore.rules here and starts the emulators (needs Java)
npm run rules          # in a second terminal
npm run e2e
```

The app is opened with `?test=1&emu=1`, which points groups at the emulators. Weather, place names and fonts are
faked in `e2e.js`, so the tests run offline, always at 12:30 on a wet December day.
