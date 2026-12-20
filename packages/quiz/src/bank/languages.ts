/**
 * Guess the language.
 *
 * Every sample is a short, everyday word or phrase written for Khelghar and
 * checked against an openly licensed reference: English Wiktionary (read
 * through kaikki.org), Wikivoyage phrasebooks, or Wikipedia's language
 * articles, all CC BY-SA and credited on /credits. Nothing is copied from
 * sites whose content isn't openly licensed.
 *
 * Options leave out languages too close to call from the sample (Hindi next
 * to Bhojpuri or Maithili, Rai languages next to Limbu), so a careful reader
 * can always tell.
 *
 * Dropped for now, because no openly licensed source confirmed a written
 * sample: Tamang, Magar, Gurung, Sherpa, Tharu, the Newar greetings
 * (ज्वजलपा, सुभाय्), Sinhala, Tamil, Georgian and Burmese. Gurung, Tamang,
 * Limbu and Kirat Rai still appear as fact questions.
 */
import { maker, wiki } from "./make";

const q = maker("languages", "lan");
const ask = "Which language is this?";
const wikt = (word: string) => `Wiktionary (via kaikki.org): ${word}`;
const voyage = (page: string) => `Wikivoyage: ${page}`;
const udhr =
  'The start of Article 1 of the human rights declaration: "All human beings are born free..."';

export const languages = [
  // East and Southeast Asia
  q(1, ask, "Japanese", ["Chinese", "Korean", "Thai"], wikt("ありがとう"), {
    sample: { text: "ありがとう", lang: "ja" },
    note: 'Arigatō: "thank you", written in hiragana, a script only Japanese uses.',
  }),
  q(2, ask, "Japanese", ["Chinese", "Korean", "Tibetan"], wikt("ありがとうございます"), {
    sample: { text: "ありがとうございます", lang: "ja" },
    note: 'Arigatō gozaimasu: the polite "thank you".',
  }),
  q(3, ask, "Japanese", ["Chinese", "Korean", "Bengali"], wikt("お元気ですか"), {
    sample: { text: "お元気ですか", lang: "ja" },
    note: 'O-genki desu ka: "How are you?" The kanji 元気 sit among hiragana like お, で and か, which Chinese never uses.',
  }),
  q(4, ask, "Chinese (Mandarin)", ["Japanese", "Korean", "Thai"], wikt("你好"), {
    sample: { text: "你好", lang: "zh" },
    note: 'Nǐ hǎo: "hello". Only Chinese characters, no kana.',
  }),
  q(5, ask, "Chinese (Mandarin)", ["Japanese", "Korean", "Tibetan"], wikt("謝謝"), {
    sample: { text: "谢谢", lang: "zh-Hans" },
    note: 'Xièxie: "thank you", in simplified characters.',
  }),
  q(6, ask, "Chinese (Mandarin)", ["Japanese", "Korean", "Greek"], wikt("謝謝"), {
    sample: { text: "謝謝", lang: "zh-Hant" },
    note: 'Xièxie: "thank you", in traditional characters.',
  }),
  q(7, ask, "Korean", ["Japanese", "Chinese", "Thai"], voyage("Korean phrasebook"), {
    sample: { text: "감사합니다", lang: "ko" },
    note: 'Gamsahamnida: "thank you". Hangul letters are built from circles and lines in blocks.',
  }),
  q(8, ask, "Korean", ["Japanese", "Chinese", "Tibetan"], voyage("Korean phrasebook"), {
    sample: { text: "안녕하세요", lang: "ko" },
    note: 'Annyeonghaseyo: the polite "hello".',
  }),
  q(9, ask, "Thai", ["Tibetan", "Bengali", "Korean"], wikt("สวัสดี"), {
    sample: { text: "สวัสดี", lang: "th" },
    note: 'Sawatdi: "hello" (and goodbye).',
  }),
  q(10, ask, "Thai", ["Japanese", "Russian", "Hindi"], wikt("ขอบคุณ"), {
    sample: { text: "ขอบคุณ", lang: "th" },
    note: 'Khop khun: "thank you".',
  }),
  q(11, ask, "Tibetan", ["Thai", "Bengali", "Korean"], wikt("བཀྲ་ཤིས་བདེ་ལེགས"), {
    sample: { text: "བཀྲ་ཤིས་བདེ་ལེགས", lang: "bo" },
    note: 'Tashi delek: an all-purpose greeting meaning "blessings and good luck".',
  }),

  // South Asia and beyond
  q(12, ask, "Bengali", ["Hindi", "Nepali", "Thai"], wikt("ধন্যবাদ"), {
    sample: { text: "ধন্যবাদ", lang: "bn" },
    note: 'Dhonnobad: "thank you", in Bengali script rather than Devanagari.',
  }),
  q(13, ask, "Hindi", ["Nepali", "Newar", "Bantawa (Rai)"], wikt("कैसे"), {
    sample: { text: "यह कैसे हुआ?", lang: "hi" },
    note: 'Yah kaise huā: "How did this happen?" In Nepali it would be यो कसरी भयो?',
  }),
  q(14, ask, "Russian", ["Greek", "Arabic", "Korean"], wikt("спасибо"), {
    sample: { text: "спасибо", lang: "ru" },
    note: 'Spasibo: "thank you", in Cyrillic.',
  }),
  q(15, ask, "Greek", ["Russian", "Arabic", "Hindi"], wikt("ευχαριστώ"), {
    sample: { text: "ευχαριστώ", lang: "el" },
    note: 'Efcharistó: "thank you".',
  }),
  q(16, ask, "Arabic", ["Russian", "Greek", "Thai"], wikt("شكرا"), {
    sample: { text: "شكرا", lang: "ar" },
    note: 'Shukran: "thanks", written right to left.',
  }),

  // Languages of Nepal
  q(17, ask, "Nepali", ["Hindi", "Bhojpuri", "Newar"], `${wikt("तपाईं")}; ${wikt("कस्तो")}`, {
    sample: { text: "तपाईंलाई कस्तो छ?", lang: "ne" },
    note: 'Tapāī̃lāī kasto cha: "How are you?" (polite).',
  }),
  q(18, ask, "Newar (Nepal Bhasa)", ["Nepali", "Maithili", "Bhojpuri"], wiki("Newar language"), {
    sample: { text: "फुक्क मनूत जन्मजात स्वतन्त्र", lang: "new" },
    note: udhr,
  }),
  q(19, ask, "Bhojpuri", ["Nepali", "Newar", "Bantawa (Rai)"], wiki("Bhojpuri language"), {
    sample: { text: "तोहार नाँव का ह?", lang: "bho" },
    note: 'Tohār nā̃v kā ha: "What\'s your name?" (informal).',
  }),
  q(20, ask, "Maithili", ["Nepali", "Newar", "Bantawa (Rai)"], wiki("Maithili language"), {
    sample: { text: "सभ मानव जन्मतः स्वतन्त्र अछि", lang: "mai" },
    note: `${udhr} The word अछि (achhi) gives it away.`,
  }),
  q(21, ask, "Bantawa (Rai)", ["Nepali", "Maithili", "Newar"], wiki("Bantawa language"), {
    sample: { text: "कोक त़चा?", lang: "bap" },
    note: 'Kok tücha: "Do you eat rice?" Bantawa is a Rai language of eastern Nepal.',
  }),
  q(22, ask, "Limbu", ["Tibetan", "Thai", "Bengali"], wiki("Limbu language"), {
    sample: { text: "ᤕᤠᤰᤌᤢᤱ ᤐᤠᤴ", lang: "lif" },
    note: "Yakthung Pan, the Limbu name for the language, in the Limbu (Sirijanga) script.",
  }),

  // Facts about Nepal's languages and scripts
  q(
    23,
    '"Tamu Kyi" is the Gurung people\'s own name for which language?',
    "Gurung",
    ["Tamang", "Thakali", "Magar"],
    wiki("Gurung language"),
    { sample: { text: "तमु क्यी", lang: "ggn" } },
  ),
  q(
    24,
    "The Khema script is one of the scripts proposed for writing which language?",
    "Gurung",
    ["Limbu", "Maithili", "Tharu"],
    wiki("Gurung language"),
  ),
  q(
    25,
    "The Limbu script is also known by which name?",
    "Sirijanga",
    ["Ranjana", "Tamyig", "Khema"],
    wiki("Limbu language"),
  ),
  q(
    26,
    "The Kirat Rai script, added to Unicode in 2024, is used to write which language?",
    "Bantawa",
    ["Maithili", "Magar", "Newar"],
    wiki("Kirat Rai"),
  ),
  q(
    27,
    "Which is the second most commonly spoken native language of Nepal?",
    "Maithili",
    ["Bhojpuri", "Newar", "Tamang"],
    wiki("Maithili language"),
  ),
  q(
    28,
    "Besides Devanagari and Tibetan, which script is listed for writing Tamang?",
    "Tamyig",
    ["Sirijanga", "Ranjana", "Khema"],
    wiki("Tamang language"),
  ),
  q(
    29,
    'In Bantawa, a Rai language, "sewa" is used for what?',
    "Greeting someone",
    ["Saying goodbye", "Asking for water", "Saying sorry"],
    wiki("Bantawa language"),
  ),
  q(
    30,
    "Which language did the Malla courts of the Kathmandu Valley use as their lingua franca?",
    "Newar",
    ["Maithili", "Sanskrit", "Tibetan"],
    wiki("Malla (Nepal)"),
  ),
] as const;
