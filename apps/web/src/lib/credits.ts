/**
 * Everything on Khelghar that came from outside: data, words, text, art,
 * music, fonts and the main open-source software. Shown on /credits.
 *
 * Rule (see AGENTS.md): any game that adds an outside asset, data set, text
 * or music adds an entry here, with its source and license, in the same change.
 */

export type Credit = {
  /** Anchor on the page, e.g. /credits#akshar. */
  id: string;
  /** What it is. */
  name: string;
  /** Who made it. */
  by: string;
  /** Where it's used on the site. */
  usedIn: string;
  license: string;
  licenseUrl?: string;
  sourceUrl?: string;
  /** Changes we made, or anything else worth saying. */
  note?: string;
};

export type CreditSection = { title: string; intro?: string; items: Credit[] };

export const CREDITS: CreditSection[] = [
  {
    title: "Words, text and data",
    items: [
      {
        id: "akshar",
        name: "Nepali SpellChecking Dictionary (Hunspell ne_NP 1.1)",
        by: "Madan Puraskar Pustakalaya, Patan Dhoka, Lalitpur: Amar Gurung, Bal Krishna Bal, Basanta Karki, Basanta Shrestha, Ishwor Sharma, Laxmi Prasad Khatiwada, Paras Pradhan, Prajol Shrestha, Subir Pradhanang",
        usedIn: "Akshar (answer words and the list of accepted guesses)",
        license: "GNU LGPL 2.1",
        licenseUrl: "https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html",
        sourceUrl: "https://github.com/LibreOffice/dictionaries/tree/master/ne_NP",
        note: "We kept the dictionary's 3-akshara words and suffix forms and hand-picked the answers from its headwords. Our modified lists stay under the LGPL 2.1 and are kept separate in packages/word-puzzle/data, with the license text and a note of the changes.",
      },
      {
        id: "quiz-wiktionary",
        name: "Wiktionary and Wikivoyage",
        by: "Wiktionary and Wikivoyage contributors (Wiktionary read through kaikki.org, by Tatu Ylonen)",
        usedIn:
          'Nepal quiz battle, Guess the language (checking short words and phrases such as "hello" and "thank you")',
        license: "CC BY-SA 4.0",
        licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
        sourceUrl: "https://en.wiktionary.org/",
        note: "The samples are everyday words written for Khelghar and checked against these entries. Each question names the entry it was checked against.",
      },
      {
        id: "quiz-wikipedia",
        name: "Wikipedia",
        by: "Wikipedia contributors",
        usedIn:
          "Nepal quiz battle (facts, and language samples such as the opening words of Article 1 of the Universal Declaration of Human Rights in Newar and Maithili); Baghchal rules",
        license: "CC BY-SA 4.0 (text); facts and game rules aren't owned by anyone",
        licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
        sourceUrl: "https://www.wikipedia.org/",
        note: "Each quiz question names the page it was checked against.",
      },
      {
        id: "everest-route",
        name: "Everest South Col route guide",
        by: "Alan Arnette, alanarnette.com",
        usedIn:
          "Everest Climb (the order of camps and landmarks on the route, and their rough heights)",
        license: "Facts only; no text copied. Facts aren't owned by anyone",
        sourceUrl: "https://www.alanarnette.com/everest/everestsouthroutes.php",
        note: "Heights are rounded. The summit height, 8,849 m, is the 2020 China–Nepal survey figure.",
      },
      {
        id: "map-pin-boundaries",
        name: "Nepal district boundaries, official map since 2020 (COD-AB, admin level 2)",
        by: "Survey Department of Nepal; published by UN OCHA on the Humanitarian Data Exchange; simplified GeoJSON from the nepali-geo-pro-max package by l3lackcurtains",
        usedIn: "Drop the Pin: Nepal (the map, its 77 districts and 7 provinces)",
        license:
          "MIT (the nepali-geo-pro-max package, which names HDX COD-AB as its source); HDX's own district data is CC BY-IGO 3.0",
        licenseUrl: "https://github.com/l3lackcurtains/nepali-geo-pro-max/blob/main/LICENSE",
        sourceUrl: "https://data.humdata.org/dataset/cod-ab-npl",
        note: "This is Nepal's official map since 2020, with Lipulekh, Kalapani and Limpiyadhura in Darchula. HDX's own data doesn't include that area, and the package doesn't name where it came from. We simplified the shapes further (about 1 km), rounded coordinates to about 100 m, merged districts into provinces and the outline, and added the old names to Nawalpur and Parasi (Nawalparasi East and West).",
      },
      {
        id: "map-pin-places",
        name: "Wikipedia articles on Nepal's peaks, lakes and temples",
        by: "Wikipedia contributors",
        usedIn: "Drop the Pin: Nepal (where each peak, lake, temple or shrine is)",
        license: "CC BY-SA 4.0 (text); coordinates are facts, which nobody owns",
        licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
        sourceUrl: "https://en.wikipedia.org/",
        note: "Only coordinates were taken, one article per place, listed in packages/map-pin/src/places.ts. Each was checked against the district map.",
      },
    ],
  },
  {
    title: "Art, music and fonts",
    intro:
      "Boards, pieces and tiles are drawn in code for Khelghar. Sound effects are generated in the browser from the theme's recipes, and the mask dance songs were composed for Khelghar, with no recordings. One voice in First Contact and the sounds of Echolight, Foldlands, Party Line, Five of Me and Wobblekin start from recordings; all are listed below. The site bundles the fonts below, so Nepali and English text look the same on every device.",
    items: [
      {
        id: "first-contact-voice",
        name: "Tuvan Internationale Vocal, Self Recorded",
        by: "Cactus Ronin (Wikimedia Commons)",
        usedIn: "One of the visitors' voices in First Contact",
        license: "CC0 1.0",
        licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
        sourceUrl:
          "https://commons.wikimedia.org/wiki/File:Tuvan_Internationale_Vocal,_Self_Recorded.wav",
        note: "Changed: cut into short pieces, bent in pitch and layered into new words.",
      },
      {
        id: "party-line-exchange-sounds",
        name: "Switchboard, telephone, plug, weather and stove recordings on Freesound",
        by: "ortseng, unfa, meisterleise, DexD73, qubodup, SoundsofTheMachine, JORDI77RS, wwstudioswastaken, kgeshev, puppetmaster685719 and NeoSpica",
        usedIn:
          "Party Line (relays, plugs, keys, the bell, the wind, the stove and the hill giving way)",
        license: "CC0 1.0 (each recording)",
        licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
        sourceUrl: "https://freesound.org/people/ortseng/sounds/859577/",
        note: "Freesound numbers 859577, 170378, 170379, 332073, 634525, 183994, 844544, 840120, 624429, 378799, 627059 and 426174. Changed: cut, filtered, looped, and the sliding soil slowed down four times.",
      },
      {
        id: "party-line-voices",
        name: "Short Ghost and Horror Collection 001",
        by: "LibriVox readers Glen Hallstrom, Joseph Langley, Kat Matfield and Naf",
        usedIn: "Party Line (the murmur of people talking on the line)",
        license: "Public domain",
        licenseUrl: "https://librivox.org/pages/public-domain/",
        sourceUrl: "https://librivox.org/short-ghost-and-horror-collection-001/",
        note: "Changed: cut into pieces shorter than a word, shuffled and muffled, so no words are left.",
      },
      {
        id: "font-kalam",
        name: "Kalam (via Fontsource)",
        by: "Indian Type Foundry; packaged by Fontsource",
        usedIn: "Handwriting in Party Line (Latin only)",
        license: "SIL Open Font License 1.1",
        licenseUrl: "https://openfontlicense.org/",
        sourceUrl: "https://fontsource.org/fonts/kalam",
        note: "Self-hosted from apps/web/public/fonts, with the licence text. Unchanged.",
      },
      {
        id: "wobblekin-tide",
        name: "Water over rocks as tide recedes",
        by: "earthcalling (PDSounds, via Wikimedia Commons)",
        usedIn: "The sea in Wobblekin",
        license: "Public domain",
        licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/",
        sourceUrl: "https://commons.wikimedia.org/wiki/File:Water_over_rocks_as_tide_recedes.ogg",
        note: "Changed: cut, filtered, made mono and levelled, and looped.",
      },
      {
        id: "wobblekin-brook",
        name: "Swale",
        by: "Ksd5 (Wikimedia Commons)",
        usedIn: "The stream in Wobblekin",
        license: "CC0 1.0",
        licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
        sourceUrl: "https://commons.wikimedia.org/wiki/File:Swale.ogg",
        note: "Changed: cut, filtered, made mono and levelled, and looped.",
      },
      {
        id: "wobblekin-gulls",
        name: "Gull 1 and Gull 2",
        by: "avphillips (PDSounds, via Wikimedia Commons)",
        usedIn: "Gulls in Wobblekin",
        license: "Public domain",
        licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/",
        sourceUrl: "https://commons.wikimedia.org/wiki/File:Gull_1.ogg",
        note: "Changed: cut, filtered, made mono and levelled.",
      },
      {
        id: "wobblekin-splash",
        name: "Bathtub water splashes",
        by: "gradha (PDSounds, via Wikimedia Commons)",
        usedIn: "Splashes in Wobblekin",
        license: "Public domain",
        licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/",
        sourceUrl: "https://commons.wikimedia.org/wiki/File:Bathtub_water_splashes.ogg",
        note: "Changed: cut, filtered, made mono and levelled.",
      },
      {
        id: "wobblekin-wood",
        name: "Hitting wooden pole",
        by: "stephan (PDSounds, via Wikimedia Commons)",
        usedIn: "Steps on logs and the start signal in Wobblekin",
        license: "Public domain",
        licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/",
        sourceUrl: "https://commons.wikimedia.org/wiki/File:Hitting_wooden_pole.ogg",
        note: "Changed: cut, filtered, made mono and levelled.",
      },
      {
        id: "wobblekin-thud",
        name: "Dull thud",
        by: "gregoryweir (PDSounds, via Wikimedia Commons)",
        usedIn: "The weight under each footstep in Wobblekin",
        license: "Public domain",
        licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/",
        sourceUrl: "https://commons.wikimedia.org/wiki/File:Dull_thud.ogg",
        note: "Changed: cut, filtered, made mono and levelled.",
      },
      {
        id: "font-mukta",
        name: "Mukta (via Fontsource)",
        by: "Girish Dalvi, Ek Type; packaged by Fontsource",
        usedIn: "Body text in every theme, and Modern's headings (Latin and Devanagari)",
        license: "SIL Open Font License 1.1",
        licenseUrl: "https://openfontlicense.org/",
        sourceUrl: "https://fontsource.org/fonts/mukta",
        note: "Self-hosted from apps/web/public/fonts, with the licence text. Unchanged.",
      },
      {
        id: "font-rozha-one",
        name: "Rozha One (via Fontsource)",
        by: "Indian Type Foundry; packaged by Fontsource",
        usedIn: "Headings in the Temple Stone and Dhaka themes",
        license: "SIL Open Font License 1.1",
        licenseUrl: "https://openfontlicense.org/",
        sourceUrl: "https://fontsource.org/fonts/rozha-one",
        note: "Self-hosted from apps/web/public/fonts, with the licence text. Unchanged.",
      },
      {
        id: "font-martel",
        name: "Martel (via Fontsource)",
        by: "Dan Reynolds and Sorkin Type; packaged by Fontsource",
        usedIn: "Headings in the Himalayan Snow and Night themes",
        license: "SIL Open Font License 1.1",
        licenseUrl: "https://openfontlicense.org/",
        sourceUrl: "https://fontsource.org/fonts/martel",
        note: "Self-hosted from apps/web/public/fonts, with the licence text. Unchanged.",
      },
      {
        id: "impeccable",
        name: "Impeccable design guide",
        by: "Paul Bakaus (builds on Anthropic's frontend-design skill)",
        usedIn:
          "Reference for the site's design rules in docs/design.md (written in our own words; no text or code copied)",
        license: "Apache 2.0",
        licenseUrl: "https://www.apache.org/licenses/LICENSE-2.0",
        sourceUrl: "https://github.com/pbakaus/impeccable",
      },
      {
        id: "noto-sans-limbu",
        name: "Noto Sans Limbu (via Fontsource)",
        by: "The Noto Project Authors (Google); packaged by Fontsource",
        usedIn:
          "Nepal quiz battle, so Limbu (Sirijanga) samples show on devices without a Limbu font",
        license: "SIL Open Font License 1.1",
        licenseUrl: "https://openfontlicense.org/",
        sourceUrl: "https://github.com/notofonts/limbu",
      },
      {
        id: "favicon",
        name: "Browser tab icon (favicon.ico)",
        by: "Vercel, from the Next.js starter",
        usedIn: "The tab icon, until Khelghar has its own",
        license: "MIT",
        licenseUrl: "https://github.com/vercel/next.js/blob/canary/license.md",
      },
      {
        id: "gemini-art",
        name: "Game pictures and sprite sheets (characters, animals, pieces, props and textures)",
        by: "Made with Google Gemini from Khelghar's own prompts (docs/sprite-prompts.md)",
        usedIn: "In-game art in the games that have it, on top of the art drawn in code",
        license: "Generated for Khelghar with Google Gemini; Google's generative AI terms apply",
        note: "Cut out and packed into one sheet per game (apps/web/public/art). Each game falls back to its code-drawn art if the sheet doesn't load.",
      },
      {
        id: "echolight-sounds",
        name: "Fifteen field and studio recordings from freesound.org",
        by: "Garuda1982 (bat echolocation, sound 755272), TheKingOfGeeks360 (chick, 826677), Selector (cave drops, 402929), Sclolex (cave drip, 177958), marc.om (Vieng Xai and Lod caves, 804853 and 806574), TurboFool (wings, 561009), Kragnour (pebbles, 475287), alegemaate (stone scrape, 667283), Tairblenn (wine glass, 549899), Karma-Ron (breathing, 547826), qubodup (teeth, 841350), Bon_Vivant_Pictures (crunch, 456366), ristooooo1 (bubbles, 539823) and benj500 (splash, 545823)",
        usedIn: "Echolight (every sound in the caves)",
        license: "CC0 1.0 (each one, checked on its own page)",
        licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
        sourceUrl: "https://freesound.org/",
        note: "Changed: cut short, filtered, bent in pitch and layered. Any of them opens at freesound.org/s/ and its number. The script that cuts them is apps/web/scripts/art/echolight-sounds.py.",
      },
      {
        id: "foldlands-sounds",
        name: "Recordings of paper, a map, a stamp, a bell, oars, birds and crickets",
        by: "Anthousai, kindofjo, jakobhandersen, Breviceps, eyesonlegs, krb21, I.fekry, steffcaffrey, SkibkaMusic, WhisperingEarth and Nox_Sound, on Freesound",
        usedIn: "Foldlands (every sound)",
        license: "CC0 1.0",
        licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
        sourceUrl: "https://freesound.org/",
        note: "Freesound numbers 398896, 851276, 181053, 181054, 181055, 447931, 464302, 118606, 470710, 452379, 478973, 798842 and 482118. We cut, filtered, levelled and looped them (apps/web/scripts/art/foldlands-sounds.py).",
      },
    ],
  },
  {
    title: "Open-source software",
    intro:
      "Khelghar is built with these projects. Their full license texts ship with each package.",
    items: [
      {
        id: "nextjs",
        name: "Next.js",
        by: "Vercel",
        usedIn: "The website",
        license: "MIT",
        sourceUrl: "https://github.com/vercel/next.js",
      },
      {
        id: "react",
        name: "React",
        by: "Meta Platforms",
        usedIn: "The website",
        license: "MIT",
        sourceUrl: "https://github.com/facebook/react",
      },
      {
        id: "pixijs",
        name: "PixiJS",
        by: "PixiJS contributors",
        usedIn: "2D game boards",
        license: "MIT",
        sourceUrl: "https://github.com/pixijs/pixijs",
      },
      {
        id: "colyseus",
        name: "Colyseus",
        by: "Endel Dreyer and contributors",
        usedIn: "Online game server",
        license: "MIT",
        sourceUrl: "https://github.com/colyseus/colyseus",
      },
      {
        id: "better-auth",
        name: "Better Auth",
        by: "Better Auth contributors",
        usedIn: "Accounts and sign-in",
        license: "MIT",
        sourceUrl: "https://github.com/better-auth/better-auth",
      },
      {
        id: "drizzle",
        name: "Drizzle ORM",
        by: "Drizzle Team",
        usedIn: "Database access",
        license: "Apache 2.0",
        sourceUrl: "https://github.com/drizzle-team/drizzle-orm",
      },
      {
        id: "node-postgres",
        name: "node-postgres (pg)",
        by: "Brian Carlson and contributors",
        usedIn: "Database driver",
        license: "MIT",
        sourceUrl: "https://github.com/brianc/node-postgres",
      },
      {
        id: "tailwind",
        name: "Tailwind CSS",
        by: "Tailwind Labs",
        usedIn: "Page styles",
        license: "MIT",
        sourceUrl: "https://github.com/tailwindlabs/tailwindcss",
      },
      {
        id: "postgres",
        name: "PostgreSQL",
        by: "PostgreSQL Global Development Group",
        usedIn: "Database (Docker)",
        license: "PostgreSQL License",
        sourceUrl: "https://www.postgresql.org/",
      },
      {
        id: "livekit",
        name: "LiveKit server",
        by: "LiveKit",
        usedIn: "Voice chat (Docker)",
        license: "Apache 2.0",
        sourceUrl: "https://github.com/livekit/livekit",
      },
    ],
  },
];
