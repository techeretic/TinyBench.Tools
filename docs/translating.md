# Translating TinyBench

Found a wrong word, or want to make a page read naturally? You don't need to be a developer, or to
install anything. Everything below works in the browser, on GitHub's website. You need a free GitHub
account.

Not comfortable editing files? [Report the mistake](https://github.com/techeretic/TinyBench.Tools/issues/new?template=translation-mistake.yml)
instead, and we'll fix it.

## How translations are made

AI translates each page and checks it a second time. After that, people who speak the language review
it. Until a person has read a page, the page says so. Your fix counts as a review of the text you
read.

## Fix a translation

1. **Find the file.** Each language has its own folder, named by its code (`es`, `pt-BR`, `fr`, `de`,
   `hi`, `mr`, `zh-Hans`, `ko`):

   | What you saw | File |
   | --- | --- |
   | A tool's name, description, steps or questions | `packages/tools/src/i18n/es/registry.json` |
   | Buttons, labels and messages inside a tool | `packages/tools/src/i18n/es/merge-pdf.json` (the tool's address) |
   | Words many tools share, like "Download" | `packages/tools/src/i18n/es/ui.json` |
   | Header, side panel, search, footer | `src/i18n/es/shell.json` |
   | Home, About, Privacy, Settings and other pages | `src/i18n/es/home.json`, `about.json`, `privacy.json`… |

   Can't find it? Search the repository for the words you saw, in quotes.
2. **Open the file on GitHub and press the pencil.** GitHub makes a copy for you to edit.
3. **Change only the text on the right** of the colon, between the quotes:

   ```json
   "merge": "Unir archivos PDF",
   ```
4. **Press "Commit changes", then "Propose changes"**, and open the pull request. In a sentence, say
   what was wrong. Several fixes in one language can go in one pull request.

Checks run by themselves. If one fails, its message says which line and why, for example *"{name} is
missing"*. You can fix it in the same place.

A maintainer who doesn't speak your language will ask another speaker, or check the meaning, before
merging. Your fix is live about half an hour after that.

## What must stay as it is

| You see | Keep it because |
| --- | --- |
| `{name}`, `{n}`, `{size}` | The page puts a name, number or size there. Move it to wherever your language needs it. |
| `<u>browse</u>`, `<link>…</link>` | The words inside become a link or are underlined. Translate them, and keep the tags around them. |
| The name on the left, `"merge":` | The page looks the text up by it. |
| `\"` and `\n` | A quote and a new line inside the text. |

**Counts** have one line for each form your language uses. For Spanish those are `one` and `other`,
and `many` for round millions if you want it. Chinese and Korean have only `other`:

```json
"pages": { "one": "{n} página", "other": "{n} páginas" }
```

Don't edit `status.json`. It records which English text each translation came from, and who checked it.

## Style

Each language has a page with its word list and how to address people:
[Español](languages/es.md) · [Português](languages/pt-BR.md) · [Français](languages/fr.md) ·
[Deutsch](languages/de.md) · [हिन्दी](languages/hi.md) · [मराठी](languages/mr.md) · [简体中文](languages/zh-Hans.md) ·
[한국어](languages/ko.md)

- **Write what you would say.** Short sentences and everyday words. Change the order or split a
  sentence if that reads better. The meaning has to stay, the words don't.
- **No brand names**, the same as in English.
- **Privacy and security text must mean exactly the same.** Never make a promise stronger or weaker
  than the English: "nothing is uploaded" must not become "completely secure". The same goes for
  "can't be undone".
- **Keep it short on buttons.** They have to fit on a phone.
- **Translate search words freely.** In `registry.json`, `keywords` are what people would type to find
  the tool in your language, not a translation of the English ones.

## See it before it is published (optional)

This needs Node 22.23.4 or later. [CONTRIBUTING.md](../CONTRIBUTING.md#set-up) shows how to set up.

```sh
PUBLIC_TB_LANGS=es npm run dev        # then open http://localhost:4321/es/
npm run translations -- es            # what is done, missing or out of date
npm run translations -- --check       # mistakes: lost {values}, wrong plural forms
```

## Review a whole page

Review issues have the label [`i18n`](https://github.com/techeretic/TinyBench.Tools/issues?q=is%3Aissue+is%3Aopen+label%3Ai18n).
Each lists the pages of one category in one language. Read the pages on the site, compare them with
the English ones, and fix what you find as described above. If everything is fine, say so in the
issue: that is a review too.

## A new language

Open an issue first. A language needs people who will keep it up to date, and some need changes to the
layout. The [design note](i18n.md) has the plan.

## For maintainers

- After merging a fix by a speaker: `npm run translations -- --stamp es --as reviewed --only merge-pdf`,
  for what they really read. Then `npm run translations -- --status` updates
  [the status page](translation-status.md).
- Compare privacy and security text with the English yourself before merging, by translating it back.
- Open review issues with the "Translation review" form, Privacy and security text first.
