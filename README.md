# Board Game Picker 🎲

An offline-capable, zero-framework, zero-build-step web app for picking a board game on game night. Pass a single phone around the table so everyone answers privately, then reveal the group's best match with anonymous group-level reasoning.

## Features

- **Real BoardGameGeek catalog**: Built from the 21,925-game BoardGameGeek dataset in `data/` (`157` mechanics mapped into 7 play styles, luck, interaction, and 10 theme groups).
- **Import your BoardGameGeek collection** (CSV export), search & add from the local database, load the 26-game sample collection showcase (`data/sample-collection.csv`), or manually describe games with multiple-choice traits. Saved in `localStorage`.
- **Pass-the-phone privacy**: Anonymous players (`Player 1 🦊`, `Player 2 🐙`, …) with a privacy curtain between handoffs. Session answers never leave memory.
- **Fast adaptive questionnaire**:
  - Multi-select **Play Style** chips (plus `"Any style"`), time, complexity, luck vs. skill, player interaction, willingness to learn new games, themes, `"Most want to play"` anchor, and an optional **Secret Veto**.
  - **Quick Group Mode** (automatically enabled for 4+ players, toggleable on Game Night Setup) condenses the questionnaire to **4 concise screens per player** while keeping the optional **Secret Veto**.
- **Deterministic likeness scoring (no AI)**:
  - Per-player score `U(p, g)` combines asymmetric complexity (25%) and play-time fit with a `1.25×` hard time cliff (25%), soft positive play-style matching (18%), interaction (12%), luck vs. skill (10%), theme tiebreaker (5%), and BGG rating (5%).
  - Per-player modifiers apply `"No new rules"` (`× 0.45` for unplayed games or `weight > 2.2`, checking weight only when play count is unknown) and `"Most want to play"` (`+0.15` anchor boost clamped at `1.0`).
  - Group aggregation (`0.7 * avg + 0.3 * min - 0.15 * miseryPenalty`), hard player-count box-range filtering + Secret Veto removal, and BGG player-count fit multipliers (`1.00` Best, `0.94` Recommended, `0.70` Box-supported).
- **Anonymous results**: Animated card-flip reveal, top 10 (with secret vetoes quietly removed), group happiness meter, anonymous "why" bullets & warnings, and a near-tie re-roll button.

## Running Locally (100% Offline)

Because the app uses native ES modules (`<script type="module">`) and fetches `data/games.json`, serve it over the included zero-dependency Node static HTTP server:

```bash
npm run serve
# Optional custom port:
# node scripts/serve.mjs --port=8080
```

Then open the shown `http://127.0.0.1:3000` URL in your browser. Click **Load sample collection** on the Collection screen to try it immediately with the 26-game showcase collection (`data/sample-collection.csv`).

## Rebuilding the BoardGameGeek Database

`data/games.json` is built directly from the 4 BoardGameGeek CSV files in `data/` (`user_ratings.csv` is **not** used):

- `data/games.csv`
- `data/mechanics.csv`
- `data/themes.csv`
- `data/subcategories.csv`

To rebuild `data/games.json`:

```bash
npm run build-db
# Optional flags:
# node scripts/build-db.mjs data --min-ratings=30 --images --out=data/games.json
```

(External `ImagePath` URLs are omitted by default to keep `data/games.json` compact for offline loading; pass `--images` to include them.)

## Exporting Your BGG Collection

1. Sign in to [BoardGameGeek](https://boardgamegeek.com/) and open your **Collection**.
2. Click the download icon (top-right of the collection table) → **Download board games: all (.csv)** (or owned only).
3. Drag and drop the CSV onto the **My Collection** screen in Board Game Picker.
   - By default, only games with `own = 1` are imported and expansions are skipped.
   - Personal `rating` columns are ignored; overall BGG ratings come from `data/games.json` (with export-field fallbacks for newer games not yet in the Kaggle snapshot).

## Running Tests

```bash
npm test
```

## Data Attribution & License

- **Source code**: Licensed under the [MIT License](LICENSE).
- **Game data (`data/games.json`)**: Derived from the Kaggle dataset *"Board Game Database from BoardGameGeek"* by `threnjen` (data sourced from BoardGameGeek), distributed under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). See [data/LICENSE.md](data/LICENSE.md) for details.
