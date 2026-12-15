# Workout Coach

A phone-first app for logging and coaching strength workouts. See [BRIEF.md](BRIEF.md) for the full spec.

Live app: https://alexf18-sys.github.io/Workout-Coach-App/

## Install on an iPhone

1. Open the link above in Safari.
2. Tap Share, then **Add to Home Screen**.
3. Open it from the home screen. After the first load it works offline.

Data stays on the phone (IndexedDB). There is no account or server.

## Develop

```sh
npm install
npm run dev      # local dev server
npm test         # unit tests (Vitest)
npm run build    # production build into dist/
```

Every push to `main` runs the tests and deploys to GitHub Pages.
