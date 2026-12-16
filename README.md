# Workout Coach

A phone-first app for logging and coaching strength workouts. See [BRIEF.md](BRIEF.md) for the full spec.

Live app: https://alexf18-sys.github.io/Workout-Coach-App/

## Install on an iPhone

1. Open the link above in Safari.
2. Tap Share, then **Add to Home Screen**.
3. Open it from the home screen. After the first load it works offline.

Data stays on the phone (IndexedDB). There is no account or server.

## Apple Health

A web app can't read Apple Health, so two Shortcuts carry the numbers across. They take about ten minutes to set up once, in the **Shortcuts** app. Name them exactly as below, because the app opens them by name.

### Health to the app: "Workout Coach Health"

Tap **+** to make a new shortcut, name it `Workout Coach Health`, and add these actions in order. Allow Health access when asked.

1. **Find Health Samples**: Type **Weight**, Sort by **Start Date**, Order **Latest First**, Limit **1**.
2. **Find Health Samples**: Type **Steps**, Start Date **is today**, Group By **Day**.
3. **Find Health Samples**: Type **Resting Heart Rate**, Sort by **Start Date**, Order **Latest First**, Limit **1**.
4. **Find Health Samples**: Type **Active Energy**, Start Date **is today**, Group By **Day**.
5. **Text**, holding this line. Each `[ ]` is the output of the step above with that number: tap where it goes, choose that step's Health Samples, then tap the inserted variable and pick **Value**.

   `weight=[1]&unit=lb&steps=[2]&rhr=[3]&active=[4]`

   Write `unit=kg` instead if Health shows your weight in kg.
6. **Copy to Clipboard**.

To use it, open **Body** in the app, tap **1. Get Health data**, wait for the shortcut to finish, tap **‹ Workout Coach** at the top left to come back, then tap **2. Paste Health data** and **Paste** when iOS asks. Values you typed in yourself are kept. Running it again later in the day updates the numbers.

Notes:
- If steps come out higher than Health shows, an iPhone and a Watch are both counted: in step 2, add the filter **Source is** your iPhone.
- The app also reads `bodyfat=`, `sleep=` (hours, or minutes if over 24), `calories=`, `protein=` and `date=YYYY-MM-DD`. Sleep is left out above because Health stores it as separate stages; the Apple Health export import on the Body tab brings it in.
- A shortcut running on a schedule can't put data straight into the app, because iOS keeps a home-screen app's storage apart from Safari and Shortcuts. That's why the app asks for the Paste tap. If you use the app in Safari rather than from the home screen, you can replace step 6 with **Open URLs**: `https://alexf18-sys.github.io/Workout-Coach-App/#health?` followed by the text from step 5. The app then saves it as it opens.

### Workouts to Health: "Workout Coach Log Workout"

Make a second shortcut named `Workout Coach Log Workout`:

1. Tap the shortcut's **ⓘ** and leave it as is (it receives text from the app).
2. **Get Dictionary from Input** (Input: **Shortcut Input**).
3. **Get Dictionary Value**: Value for key `start`.
4. **Get Dictionary Value**: Value for key `minutes` (from the dictionary in step 2).
5. **Log Workout**: Type **Traditional Strength Training**, Start Date: step 3's value, Duration: step 4's value in **minutes**.

In the app, open a finished session under **History** and tap **Log to Apple Health**. The app sends the start time (`YYYY-MM-DD HH:MM`), the length in minutes and the workout's name.

## Develop

```sh
npm install
npm run dev      # local dev server
npm test         # unit tests (Vitest)
npm run build    # production build into dist/
```

Every push to `main` runs the tests and deploys to GitHub Pages.
