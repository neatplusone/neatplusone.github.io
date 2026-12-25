# neatplusone.github.io

The index of every public repository in the [neatplusone](https://github.com/neatplusone) organisation, served by GitHub Pages at <https://neatplusone.github.io>.

It is a static site: plain HTML, CSS and JavaScript. There is no build step, no package manager, no CDN, no web font and no tracker. It also works when opened straight from disk.

## Files

| File | What it is |
| --- | --- |
| `projects.json` | The catalogue. The only file to edit when a project is added or changed. |
| `index.html` | The page. Holds a copy of the full list so that it reads without JavaScript. |
| `app.js` | Tabs, search, the own/forks filter, sorting and the URL hash. |
| `styles.css` | All styling, light and dark (follows the system setting). |
| `tools/build.py` | Copies the catalogue from `projects.json` into `index.html`. Python 3, standard library only. |
| `assets/` | Screenshots for the featured cards. |
| `404.html`, `favicon.svg` | The not-found page and the icon. |
| `.nojekyll` | Tells GitHub Pages to serve the files as they are. |

## Add or change a project

1. Open `projects.json` and add an object to `"projects"`, or edit one:

   ```json
   {
     "name": "repo-name",
     "category": "browser",
     "description": "One or two plain sentences about what it does.",
     "language": "JavaScript",
     "license": "MIT",
     "updated": "2026-12-25",
     "tags": ["Firefox", "Chrome"]
   }
   ```

2. Run `python3 tools/build.py`.
3. Commit `projects.json` and `index.html`.

Step 2 refreshes the copy of the list inside `index.html`, which is what people without JavaScript and search engines see. If you skip it, the page is still right for everyone else, because `app.js` draws the list from `projects.json`. `python3 tools/build.py --check` reports whether `index.html` is behind and changes nothing.

`projects.json` must be valid JSON: double quotes, no trailing commas, no comments. `build.py` stops with a message that names the project if a field is wrong.

### Fields

| Field | Required | Meaning |
| --- | --- | --- |
| `name` | yes | The repository name, exactly as on GitHub. The link is made from it. |
| `category` | yes | One of the ids in `"categories"`. |
| `description` | yes | Shown on the entry and searched. |
| `language` | no | Main language. |
| `license` | no | SPDX id such as `MIT`, or `Other`. |
| `updated` | no | Date of the last push, `YYYY-MM-DD`. Shown as month and year, and used for sorting. |
| `stars` | no | Shown when above zero. It is a number typed in by hand, not live. |
| `tags` | no | Short words, shown as chips and searched. |
| `fork` | no | `true` for a fork. The entry gets a Fork label and goes in the Forks group. Needs `upstream`. |
| `upstream` | for forks | `owner/repo` of the original. Shown as "Fork of ...". On a project that is not a fork it is shown as "Based on ...". |
| `archived` | no | `true` adds an Archived label. |
| `featured` | no | Puts a large card at the top. See below. |

A fork is listed only when it has commits of our own on top of the original. A fork that is only a copy stays off the page.

The order of entries in the file does not matter. The page sorts them.

### Featured cards

```json
"featured": {
  "title": "Display name",
  "summary": "Text for the card.",
  "image": "assets/name-walkthrough.jpg",
  "imageAlt": "What the screenshot shows.",
  "video": "https://vidd.la/v/...",
  "links": [{ "label": "Downloads", "url": "https://github.com/neatplusone/name/releases" }]
}
```

The image should be 16:9 (the current ones are 1920×1080). The card links to the video; nothing is embedded. A "Source" link to the repository is added automatically.

### Categories

`"categories"` in `projects.json` lists the tabs in order. To add one, add `{ "id": "...", "label": "..." }` there and, for the coloured dot, a `--cat-<id>` colour (light and dark) and a `.cat-<id>::before` rule in `styles.css`.

## Links to a filtered view

The page keeps its state in the URL hash, so any view can be linked:

- `#cat=browser` shows one category (`browser`, `desktop`, `selfhosted`, `cli`, `android`, `library`)
- `#q=wayback` searches
- `#show=own` or `#show=forks`
- `#sort=updated` or `#sort=name`

They combine with `&`, for example `https://neatplusone.github.io/#cat=cli&q=bash`. The same keys are also read from a query string (`?cat=cli`).

Keyboard: `/` moves to the search box, `Esc` clears it, and the arrow keys, `Home` and `End` move between tabs.

## Preview

Open `index.html` in a browser. Nothing else is needed.
