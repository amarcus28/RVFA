# RVFA

RVFA is a lightweight Fantasy Premier League data fetcher and static site for a two-division league setup:

- Premier League
- Championship
- Consolidated RVFA league
- Cup matchups for RVFA and each division, when the FPL cup endpoints return them

The site is built to be hosted from GitHub Pages with the `docs/` folder as the publishing source.

The landing page links to:

- `overall.html` for the combined RVFA table and all cup matchups
- `premier-league.html` for Premier League standings and cup
- `championship.html` for Championship standings and cup
- `history.html` for past league and cup winners by season
- `charter.html` for Rules & Prizes and the charter PDF

## Setup

Copy the example config and replace the placeholder league IDs with your FPL classic league IDs:

```sh
cp rvfa.config.example.json rvfa.config.json
```

```json
{
  "currentSeason": "2026-27",
  "seasons": [
    {
      "key": "2026-27",
      "name": "2026/27",
      "leagues": {
        "rvfa": {
          "key": "rvfa",
          "name": "RVFA",
          "leagueId": 345678,
          "includeCup": true
        },
        "divisions": [
          {
            "key": "premier-league",
            "name": "Premier League",
            "leagueId": 123456,
            "includeCup": true
          },
          {
            "key": "championship",
            "name": "Championship",
            "leagueId": 234567,
            "includeCup": true
          }
        ]
      }
    }
  ]
}
```

## Fetch Data

```sh
npm run fetch:data
```

The fetch script defaults to `currentSeason`. It writes **only** `docs/data/seasons/<season>.json` and merges that season into `docs/data/manifest.json`. It never deletes other season files, and it refuses to overwrite an archived (non-current) season unless you pass `--force`. The static site reads the manifest and season files; league, overall, and manager pages include a season dropdown that defaults to `currentSeason`.

After every fetch it also writes **`data/roster.json`** for local copy/paste (gitignored; not part of GitHub Pages). See `data/roster.example.json` for the shape.

You can fetch an explicitly configured season with:

```sh
npm run fetch:data -- 2026-27
```

Replacing an archived season file requires an explicit override:

```sh
npm run fetch:data -- 2025-26 --force
```

The current season data file includes:

- consolidated RVFA standings
- division standings from each configured FPL classic league
- combined RVFA standings
- cup matchups from RVFA and each division with `includeCup: true`, if available from FPL
- manager gameweek histories
- active chip usage by gameweek
- transfer hits by gameweek
- picks and automatic substitutions for each started gameweek
- player names, clubs, and live gameweek points for squad display

Past seasons stay in `docs/data/seasons/` and remain listed in `docs/data/manifest.json`. When a new FPL season starts, add a new season entry, set `currentSeason` to the new key, and leave the previous season file untouched. Fetch will not run until that new season has positive FPL classic league IDs in `rvfa.config.json`.

Managers are joined across seasons in `docs/data/managers.json`. Each person has a stable `id` and a per-season FPL `entryId`. Last season is already filled in; set `seasons.2026-27.entryId` when someone uses a new team. If the FPL manager name still matches uniquely, the site can link them before that ID is filled in.

## Preview The Site

```sh
npm run serve
```

Then open <http://localhost:8000>.

## GitHub Pages

In the repository settings on GitHub, set Pages to deploy from the `docs/` folder on your default branch.
