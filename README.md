# Calorie tracker

A personal dashboard for calories, macros, gym sessions and steps. Meals are logged to Notion by Claude; this app only reads them. It runs as one Cloudflare Worker behind a Cloudflare Access login.

- **Today** compares what was eaten with that day's target. Food values are estimates, and a hatched bar shows the likely range when portions were guessed.
- **Calendar** shows a month with three dots a day for breakfast, lunch and dinner, and one for a gym session.
- **Trends** shows calories and one macro at a time, each bar inside a grey one that reaches the target, with gym time and steps below. The averages switch between amounts and percent of target. 7 days and 4 weeks have a bar per day, 6 months a bar per week and 1 year a bar per month.

## Privacy

This repository is public and holds no real data. Targets, meals and settings live in Notion and Cloudflare.

- `.env` holds local settings and is ignored by git. `.env.example` lists the names only.
- The Notion token is a Cloudflare secret. It never reaches the browser.
- The Worker answers nothing until the Cloudflare Access login is switched on.
- Tests and the demo use made-up data.

## Notion databases

The app finds these by name, so keep the names and fields as they are.

| Database | Fields the app reads |
|---|---|
| Meals | Food, Date, Time (`HH:MM`), Meal, Amount, Amount was (Stated or Guessed), kcal, kcal low, kcal high, Protein, Carbs, Fat |
| Days | Date, Day type (Training or Rest), Steps |
| Gym sessions | Session, Date, Start (UTC), End (UTC), Minutes, Working sets, Details |
| Targets | From, Day type, kcal, Protein, Carbs, Fat |
| Body | From, Weight (kg), Height (cm), Birth year, Sex (Female or Male) |

A target applies from its From date until a later row of the same day type starts. Body works the same way.

## How the numbers work

- A day's range adds up every low value and every high value, so it assumes all guesses are off the same way. The real total should rarely fall outside it.
- Day type comes from Days. If it is empty, any gym session makes it a training day. Until a session is logged, today starts with the rest target and lets you switch; that choice stays on the device.
- In Trends, a day without food is a gap, not zero. Days without a day type count as rest days. Today shows as a paler bar and stays out of the averages until it's over.
- Long periods load four weeks at a time, which keeps each request inside the limits of Cloudflare's free plan and of Notion.
- Maintenance is an estimate of the calories that keep weight steady, and is separate from the target. It adds three parts:
  - Resting calories from the Mifflin-St Jeor equation, times 1.2 for digestion and everyday moving about.
  - Walking: 0.5 kcal per kg per km above resting, with a step length of 0.414 times height.
  - Gym: 4 kcal per kg per hour above resting, from the 5 MET that the 2024 Compendium of Physical Activities gives for squats and deadlifts.

  It is shown as "at least" when steps are missing or the day isn't over. The range is 10% either way.
- Gym times are shown in the device's current time zone.

## Colours

Every colour is in `client/palettes.css`. To add a palette, copy a block there, give it a new name and change the values; each line holds the light and dark colour. To use it, put its name in `data-palette` at the top of `client/index.html`.

## Run it locally

Needs Node 22 or later.

```sh
npm install
npm run demo        # writes dist/demo.html, a page with made-up data
npm run typecheck
npm test

cp .env.example .env   # then fill in .env to use real data
npm run dev
```

## Set it up on Cloudflare

1. In Notion's [developer portal](https://app.notion.com/developers/connections), create an internal connection with only the read content capability. Under Content access, give it only the page that holds the databases.
2. In Cloudflare, open Workers & Pages, choose Create application, then GitHub, and pick this repository. Keep the name `calorie-tracker`. Set the build command to `npm run typecheck && npm test` and the deploy command to `npx wrangler deploy`.
3. In the Worker's Settings, under Variables and Secrets, add `NOTION_TOKEN` with the type Secret.
4. In the Worker's Access tab, choose Protect this Worker behind Access, then All traffic, and allow only yourself.

Each push to `main` then deploys on its own.
