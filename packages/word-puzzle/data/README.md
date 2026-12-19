# Akshar word lists: source, license and changes

The two word lists in this folder are derived from the **Nepali
SpellChecking Dictionary** (Hunspell `ne_NP`, release 1.1, 2006-10-17),
compiled by **Madan Puraskar Pustakalaya**, Patan Dhoka, Lalitpur, Nepal.
It is released under the **GNU Lesser General Public License, version 2.1**
(full text: `LICENSE-LGPL-2.1.txt` in this folder).

- Downloaded from the LibreOffice dictionaries repository:
  https://github.com/LibreOffice/dictionaries/tree/master/ne_NP
  (files `ne_NP.dic`, `ne_NP.aff`, `README_ne_NP.txt`), on 2026-12-19.
- Original contributors (from `README_ne_NP.txt`): Amar Gurung, Bal Krishna
  Bal, Basanta Karki, Basanta Shrestha, Ishwor Sharma, Laxmi Prasad
  Khatiwada, Paras Pradhan, Prajol Shrestha, Subir Pradhanang. Supported by
  NUCES (Pakistan) and the PAN programme of IDRC (Canada).

Because these files are a modified copy of an LGPL work, they stay under the
LGPL 2.1. The rest of Khelghar is separate code that only reads these lists,
and anyone can replace this folder with an updated or different dictionary.

## What we changed

- `guesses.ts`: every word in the dictionary plus the forms made by applying
  one level of its suffix rules (and the न prefix) with
  `scripts/expand.py`, normalized to Unicode NFC, then filtered by
  `scripts/make-guesses.mjs` to words of exactly 3 aksharas (written
  syllables). The 377 answers are added. Stored as one space-separated
  string so the browser can load it lazily.
- `answers.ts`: 377 common, family-friendly words of 3 aksharas, chosen by
  hand from the dictionary's headwords (spelled as the dictionary spells
  them).

## Rebuilding

From `packages/word-puzzle`, with `ne_NP.aff` and `ne_NP.dic` downloaded:

```bash
python3 data/scripts/expand.py ne_NP.aff ne_NP.dic > /tmp/expanded.txt
node data/scripts/make-guesses.mjs /tmp/expanded.txt
pnpm test
```

## Credit shown to players

The game's How to play box and the site's Credits & licenses page (`/credits`)
name Madan Puraskar Pustakalaya and the LGPL 2.1, with a link to the source.
Keep both if these lists are kept.
