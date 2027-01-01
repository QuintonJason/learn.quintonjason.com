# CLAUDE.md

Astro site for Quinton's ART 3020 web design course, live at learn.quintonjason.com. The readers are design students who are new to code, so pages should model the habits they teach: semantic HTML, keyboard support and readable contrast.

## Commands

Needs Node 22.23.4 or newer. The default on Quinton's PC is Node 20, so run `nvm use 24.13.1` first and `nvm use 20.20.0` afterward (the switch affects every terminal).

```sh
npm run dev              # http://localhost:4321
npm run qa               # type check, then build
npm run check:links      # links and CSS variables; needs a build first
npm run check:contrast   # needs a build first
npm run check:a11y       # axe and sideways scrolling on every page; needs a build first
```

There are no unit tests. Before opening a pull request, run `qa`, `check:links`, `check:contrast` and `check:a11y`; all four also run on GitHub. **Merging to `master` deploys the live site**, so work on a branch.

If the change touches styles, markup or Quebert tokens, also run the `design-review` skill once the checks pass, before opening the pull request and without being asked. Fix or report what it finds, and say in the summary that it ran. It's Quinton's personal skill, so if it isn't available (in a cloud session, for example), say it was skipped.

## Where content lives

Pages are generated from TypeScript data, so most content edits don't touch `.astro` files.

| To change | Edit |
|---|---|
| Lesson text | `src/data/lessons.ts` (10,000+ lines: search for the slug, don't read it all) |
| Lesson tags, role, checkpoint, demo guidance, teacher notes | `src/data/lessonMeta.ts`, keyed by slug |
| Class schedule | `src/data/modules.ts` |
| Project briefs | `src/data/projects/` |
| Debugging guide | `src/data/debugging.ts` |
| Files students download | `public/starters/` |

- Lesson text supports only `` `code` `` and `[links](/path/)`. Other Markdown and HTML show up as plain text.
- Slugs are public URLs and are used as links across the data files. Search for the old slug when you rename one; `check:links` catches any link you miss.
- Lessons with a letter in their number (`02B`) sort after all the plain numbers.
- A new page in `src/pages/` must be added by hand to `src/data/staticPages.ts`, which feeds the sitemap and `llms.txt`. Lessons and projects are added automatically.

## Interactive demos

Each demo is a component in `src/components/`. To add one to a lesson:

1. Import it in `src/pages/lessons/[slug].astro` and add its `lesson.slug === '...'` line.
2. Add `demoSourceFile` to the lesson in `lessonMeta.ts`. Without it, the demo doesn't show. It also adds the `interactive` tag and the source link, so don't add the tag yourself.

Demo scripts must be `<script type="module" is:inline data-astro-rerun>`. The site uses Astro's `ClientRouter`, so without `data-astro-rerun` a demo can stop working when a student moves between pages. Inline scripts aren't type checked or bundled: write plain JavaScript with no imports.

Some demos keep their styles in the component and others in `src/styles/global.css`. Check both.

## Colors and styles

- Use the variables in `src/styles/tokens.css`, which come from the `quebert-design-system` package. A color that should change across all of Quinton's sites belongs in Quebert, not here.
- An undefined variable fails silently in the browser. This has already broken demo spacing; `check:links` catches it.
- Inter and Montserrat are self-hosted: `src/styles/fonts.css` loads them and `BaseLayout.astro` preloads them. The files cover basic Latin only; other characters use a fallback font.
- Put `--color-brand-fill` behind text, never `--color-brand`, which is too light for white text (2.62:1).
- Check every visual change in light and dark mode. New colors need a value in both.
- `check:contrast` can't see text over images or gradients, or text that appears after a click. Check those by eye.
- `check:a11y` tests pages as they load. Test menus and demos by hand with a keyboard.
- `npm run check:visual -- <other build's dist>` compares how every page looks in two builds. GitHub runs it on each pull request against `master` and attaches images. It only reports, so read the list: a page you didn't mean to change is a bug.
