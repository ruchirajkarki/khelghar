/**
 * Guess the language. Every sample was copied from the source named next to
 * it: Omniglot's phrase pages, or the start of Article 1 of the Universal
 * Declaration of Human Rights ("All human beings are born free and equal...")
 * as given on Omniglot or Wikipedia. Options leave out languages too close to
 * call from the sample (e.g. Hindi next to Bhojpuri, Rai languages next to
 * Limbu), so a careful reader can always tell.
 *
 * Checked and dropped for lack of a usable written sample: Gurung (Omniglot
 * shows its scripts only as images), Kirat Rai script (no sample text found),
 * Sherpa and Tharu (no source read), Sinhala, Tamil and Georgian (pages
 * couldn't be read), Burmese (the page's text is in an old non-Unicode
 * encoding). Gurung, Kirat Rai and Khema appear below as fact questions.
 */
import { maker, omniglot, wiki } from "./make";

const q = maker("languages", "lan");
const ask = "Which language is this?";
const udhr = "The start of Article 1 of the human rights declaration: \"All human beings are born free...\"";

export const languages = [
  // East and Southeast Asia
  q(1, ask, "Japanese", ["Chinese", "Korean", "Thai"], omniglot("Useful Japanese phrases"),
    { sample: { text: "ありがとうございます", lang: "ja" }, note: "Arigatō gozaimasu: \"thank you\", written in hiragana." }),
  q(2, ask, "Japanese", ["Chinese", "Korean", "Tibetan"], omniglot("Useful Japanese phrases"),
    { sample: { text: "お名前はなんですか?", lang: "ja" }, note: "\"What's your name?\" The kanji 名 sits among hiragana like は and か, which Chinese doesn't use." }),
  q(3, ask, "Japanese", ["Chinese", "Korean", "Bengali"], omniglot("Useful Japanese phrases"),
    { sample: { text: "英語はできますか", lang: "ja" }, note: "\"Do you speak English?\" Kanji (英語, English) mixed with hiragana: a sure sign of Japanese." }),
  q(4, ask, "Chinese (Mandarin)", ["Japanese", "Korean", "Thai"], omniglot("Useful Mandarin phrases"),
    { sample: { text: "你好", lang: "zh" }, note: "Nǐ hǎo: \"hello\", in Chinese characters only, with no kana." }),
  q(5, ask, "Chinese (Mandarin)", ["Japanese", "Korean", "Tibetan"], omniglot("Useful Mandarin phrases"),
    { sample: { text: "你叫什么名字?", lang: "zh" }, note: "Nǐ jiào shénme míngzì: \"What's your name?\" in simplified characters." }),
  q(6, ask, "Chinese (Mandarin)", ["Japanese", "Korean", "Greek"], omniglot("Useful Mandarin phrases"),
    { sample: { text: "谢谢", lang: "zh" }, note: "Xièxie: \"thank you\"." }),
  q(7, ask, "Korean", ["Japanese", "Chinese", "Thai"], omniglot("Useful Korean phrases"),
    { sample: { text: "감사합니다", lang: "ko" }, note: "Kamsahamnida: \"thank you\". Hangul letters are built from circles and lines in blocks." }),
  q(8, ask, "Korean", ["Japanese", "Chinese", "Tibetan"], omniglot("Useful Korean phrases"),
    { sample: { text: "안녕하세요", lang: "ko" }, note: "Annyeonghaseyo: \"hello\"." }),
  q(9, ask, "Thai", ["Tibetan", "Bengali", "Korean"], omniglot("Useful Thai phrases"),
    { sample: { text: "สวัสดี", lang: "th" }, note: "Sà-wàt-dee: \"hello\"." }),
  q(10, ask, "Thai", ["Japanese", "Russian", "Hindi"], omniglot("Useful Thai phrases"),
    { sample: { text: "ขอบคุณ", lang: "th" }, note: "Kòp kun: \"thank you\"." }),
  q(11, ask, "Tibetan", ["Thai", "Bengali", "Korean"], omniglot("Useful Tibetan phrases"),
    { sample: { text: "བཀྲ་ཤིས་བདེ་ལེགས།", lang: "bo" }, note: "Tashi delek: a greeting that means \"good fortune\"." }),

  // South Asia and beyond
  q(12, ask, "Bengali", ["Hindi", "Nepali", "Thai"], omniglot("Useful Bengali phrases"),
    { sample: { text: "ধন্যবাদ", lang: "bn" }, note: "Dhônyôbad: \"thank you\", in Bengali script rather than Devanagari." }),
  q(13, ask, "Hindi", ["Nepali", "Newar", "Tamang"], omniglot("Useful Hindi phrases"),
    { sample: { text: "आप कैसे हैं?", lang: "hi" }, note: "Āp kaise haiṅ: \"How are you?\" Nepali would say तपाईंलाई कस्तो छ?" }),
  q(14, ask, "Hindi", ["Nepali", "Maithili", "Magar"], omniglot("Useful Hindi phrases"),
    { sample: { text: "आप का नाम क्या है", lang: "hi" }, note: "\"What's your name?\" Nepali would say तपाईँको नाम के हो?" }),
  q(15, ask, "Russian", ["Greek", "Arabic", "Korean"], omniglot("Useful Russian phrases"),
    { sample: { text: "Спасибо", lang: "ru" }, note: "Spasibo: \"thank you\", in Cyrillic." }),
  q(16, ask, "Greek", ["Russian", "Arabic", "Hindi"], omniglot("Useful Greek phrases"),
    { sample: { text: "Ευχαριστώ", lang: "el" }, note: "Efharistó: \"thank you\"." }),
  q(17, ask, "Arabic", ["Russian", "Greek", "Thai"], omniglot("Useful Arabic phrases"),
    { sample: { text: "شكرا", lang: "ar" }, note: "Shukran: \"thank you\", written right to left." }),

  // Languages of Nepal
  q(18, ask, "Nepali", ["Hindi", "Bhojpuri", "Newar"], omniglot("Useful Nepali phrases"),
    { sample: { text: "तपाईंलाई कस्तो छ?", lang: "ne" }, note: "Tapāī lai kasto cha: \"How are you?\"" }),
  q(19, ask, "Nepali", ["Hindi", "Maithili", "Tamang"], omniglot("Useful Nepali phrases"),
    { sample: { text: "मैले बुझिनँ", lang: "ne" }, note: "Maile bujhinã: \"I don't understand.\"" }),
  q(20, ask, "Newar (Nepal Bhasa)", ["Nepali", "Maithili", "Magar"], omniglot("Useful Newar phrases"),
    { sample: { text: "ज्वजलपा", lang: "new" }, note: "Jwajalapa: the Newar greeting." }),
  q(21, ask, "Newar (Nepal Bhasa)", ["Nepali", "Hindi", "Tamang"], omniglot("Useful Newar phrases"),
    { sample: { text: "सुभाय्", lang: "new" }, note: "Subhay: \"thank you\" in Newar." }),
  q(22, ask, "Newar (Nepal Bhasa)", ["Nepali", "Maithili", "Bhojpuri"], omniglot("Newar"),
    { sample: { text: "सकलें मनूत स्वतन्त्र व ज्वलिज्वः", lang: "new" }, note: udhr }),
  q(23, ask, "Bhojpuri", ["Nepali", "Newar", "Tamang"], omniglot("Useful Bhojpuri phrases"),
    { sample: { text: "का हाल बा?", lang: "bho" }, note: "Kaa haal ba: \"How are you?\"" }),
  q(24, ask, "Maithili", ["Nepali", "Newar", "Tamang"], wiki("Maithili language"),
    { sample: { text: "सभ मानव जन्मतः स्वतन्त्र अछि", lang: "mai" }, note: `${udhr} "अछि" (achhi) gives it away.` }),
  q(25, ask, "Tamang", ["Nepali", "Maithili", "Newar"], omniglot("Tamang"),
    { sample: { text: "बेनान म्हीकादे प्रतिष्ठा थेन", lang: "taj" }, note: `${udhr} This is Eastern Tamang.` }),
  q(26, ask, "Magar", ["Nepali", "Maithili", "Bhojpuri"], omniglot("Magar"),
    { sample: { text: "पट्ट भर्मीको मनीटा, लोयाटाङ फून्चलीन स्वतन्त्र बरोबर ले।", lang: "mgp" }, note: udhr }),
  q(27, ask, "Bantawa (Rai)", ["Nepali", "Maithili", "Newar"], omniglot("Bantawa"),
    { sample: { text: "झाराक मनाचि सावालोङ", lang: "bap" }, note: `${udhr} Bantawa is a Rai language of eastern Nepal.` }),
  q(28, ask, "Limbu", ["Tibetan", "Thai", "Bengali"], wiki("Limbu language"),
    { sample: { text: "ᤕᤠᤰᤌᤢᤱ ᤐᤠᤴ", lang: "lif" }, note: "Yakthung Pan, the Limbu name for the language, in the Limbu (Sirijonga) script." }),

  // Facts about Nepal's languages and scripts
  q(29, "\"Tamu Kyi\" is the Gurung people's own name for which language?", "Gurung", ["Tamang", "Thakali", "Magar"], wiki("Gurung language"),
    { sample: { text: "तमु क्यी", lang: "ggn" } }),
  q(30, "Nepal's Language Commission names the Khema script as the official script for which language?", "Gurung", ["Limbu", "Newar", "Tharu"], omniglot("Gurung")),
  q(31, "The Sirijonga (Sirijanga) script is used to write which language?", "Limbu", ["Gurung", "Tamang", "Sherpa"], omniglot("Limbu")),
  q(32, "The Kirat Rai script, added to Unicode in 2024, is used to write which language?", "Bantawa", ["Maithili", "Magar", "Newar"], wiki("Kirat Rai")),
  q(33, "Newar was once written in Ranjana and Nepal Lipi. What script is most used for it today?", "Devanagari", ["Tibetan", "Latin", "Limbu"], omniglot("Newar")),
  q(34, "Which is the second most commonly spoken native language of Nepal?", "Maithili", ["Bhojpuri", "Newar", "Tamang"], wiki("Maithili language")),
  q(35, "Tamang is written mainly in which script?", "Devanagari", ["Tibetan", "Ranjana", "Latin"], omniglot("Tamang")),
] as const;
