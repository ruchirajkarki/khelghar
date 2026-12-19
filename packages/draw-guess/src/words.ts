/**
 * The word list: Nepali places, food, festivals and everyday things.
 *
 * Each word has the text the drawer sees and other answers we accept:
 * English names and romanised Nepali spellings. Matching is forgiving about
 * case, spaces and common spelling swaps (see guess.ts), so list only the
 * spellings that differ in more than that.
 *
 * Keep it family-friendly.
 */
export type WordCategory =
  | "food"
  | "places"
  | "festivals"
  | "culture"
  | "everyday"
  | "nature";

export interface Word {
  /** Stable id (the text, lower-case, dashes). */
  id: string;
  /** What the drawer sees, and what everyone sees when the turn ends. */
  text: string;
  /** Other accepted answers. */
  also: string[];
  category: WordCategory;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const group = (category: WordCategory, list: [string, ...string[]][]): Word[] =>
  list.map(([text, ...also]) => ({ id: slug(text), text, also, category }));

export const WORDS: readonly Word[] = [
  ...group("food", [
    ["Momo", "dumpling", "dumplings"],
    ["Dal Bhat", "daal bhaat", "dal bhat tarkari", "lentils and rice"],
    ["Sel Roti", "sel"],
    ["Chatamari", "newari pizza"],
    ["Yomari"],
    ["Bara", "wo", "woh", "lentil pancake"],
    ["Gundruk"],
    ["Dhido", "dhindo"],
    ["Chiya", "tea", "chai", "milk tea"],
    ["Lassi"],
    ["Jalebi", "jeri", "jilebi"],
    ["Samosa", "singada"],
    ["Chowmein", "chaumin", "chow mein", "noodles"],
    ["Thukpa", "noodle soup"],
    ["Juju Dhau", "king curd", "curd", "dahi", "yoghurt", "yogurt"],
    ["Aloo Tama", "alu tama"],
    ["Pani Puri", "golgappa", "phuchka", "chatpate"],
    ["Achar", "pickle"],
    ["Kheer", "rice pudding", "khir"],
    ["Chiura", "beaten rice", "chiwda"],
    ["Sekuwa", "skewer", "kebab", "barbecue"],
    ["Laddu", "laddoo", "ladoo"],
    ["Makai", "corn", "maize", "bhutta"],
    ["Suntala", "orange"],
    ["Kera", "banana"],
    ["Aanp", "mango", "aap"],
    ["Roti", "chapati", "chapatti"],
    ["Pakoda", "pakora"],
    ["Anda", "egg", "phul"],
    ["Wai Wai", "instant noodles"],
  ]),
  ...group("places", [
    ["Dharahara", "bhimsen tower"],
    ["Mount Everest", "everest", "sagarmatha", "chomolungma"],
    ["Pashupatinath", "pashupati"],
    ["Swayambhunath", "swayambhu", "monkey temple"],
    ["Boudhanath", "boudha", "bouddha", "boudha stupa"],
    ["Lumbini", "birthplace of buddha"],
    ["Pokhara"],
    ["Phewa Lake", "phewa tal", "fewa lake", "phewa"],
    ["Kathmandu", "ktm"],
    ["Patan", "lalitpur"],
    ["Bhaktapur"],
    ["Durbar Square", "durbar", "darbar square"],
    ["Chitwan", "chitwan national park"],
    ["Annapurna"],
    ["Machhapuchhre", "fishtail", "fish tail", "machapuchare"],
    ["Janakpur", "janaki mandir"],
    ["Rara Lake", "rara"],
    ["Thamel"],
    ["Gosaikunda"],
    ["Mustang", "upper mustang"],
    ["Gorkha"],
    ["Nagarkot"],
    ["Tilicho Lake", "tilicho"],
  ]),
  ...group("festivals", [
    ["Dashain", "dasain", "bada dashain"],
    ["Tihar", "deepawali", "diwali"],
    ["Holi", "fagu purnima"],
    ["Teej", "tij"],
    ["Chhath", "chhat"],
    ["Indra Jatra"],
    ["Lhosar", "losar"],
    ["Gai Jatra", "cow festival"],
    ["Shivaratri", "maha shivaratri"],
    ["Janai Purnima", "rakhi", "raksha bandhan"],
    ["Bisket Jatra", "biska"],
    ["Tika", "tikka", "dashain tika"],
    ["Jamara"],
    ["Deusi Bhailo", "deusi", "bhailo"],
    ["Rangoli"],
    ["Diyo", "diya", "oil lamp", "lamp"],
    ["Ping", "linge ping", "swing", "dashain swing"],
    ["Changa", "kite", "guddi"],
    ["Bhai Tika", "bhai tikka"],
    ["Laxmi Puja", "lakshmi puja"],
    ["Mha Puja"],
    ["Sayapatri", "marigold", "marigold garland"],
    ["Rato Machhindranath", "machhindranath", "machindranath"],
    ["Kumari", "living goddess"],
  ]),
  ...group("culture", [
    ["Prayer Flags", "prayer flag", "lungta", "lung ta"],
    ["Prayer Wheel", "mane", "mani wheel"],
    ["Madal"],
    ["Sarangi"],
    ["Damphu"],
    ["Panche Baja", "panchai baja"],
    ["Dhaka Topi", "topi", "nepali cap", "nepali topi"],
    ["Daura Suruwal", "daura"],
    ["Khukuri", "khukri", "kukri"],
    ["Namaste", "namaskar"],
    ["Doko", "basket"],
    ["Namlo", "head strap"],
    ["Gagri", "gagro", "water pot"],
    ["Stupa", "chaitya"],
    ["Mandir", "temple"],
    ["Ghanti", "bell", "temple bell"],
    ["Sindoor", "sindur"],
    ["Pote", "potey", "green beads"],
    ["Chura", "bangles", "bangle"],
    ["Sari", "saree"],
    ["Kurta", "kurta suruwal"],
    ["Jholunge Pul", "suspension bridge", "jholunge", "hanging bridge"],
    ["Chautari", "resting place"],
    ["Bihe", "wedding", "biha", "bibaha", "marriage"],
    ["Patro", "calendar", "nepali calendar"],
  ]),
  ...group("everyday", [
    ["Load Shedding", "power cut", "batti gayo", "blackout"],
    ["Tempo", "safa tempo", "electric tempo"],
    ["Micro Bus", "micro", "microbus"],
    ["Bus", "local bus"],
    ["Rickshaw", "riksha"],
    ["Motorbike", "bike", "motorcycle", "scooter", "scooty"],
    ["Traffic Police", "traffic", "traffic police officer"],
    ["Traffic Jam", "jam", "traffic"],
    ["Pothole", "khalto", "khaldo"],
    ["Water Tank", "tanki", "pani tanki", "water tanker"],
    ["Pressure Cooker", "cooker"],
    ["Gas Cylinder", "cylinder", "gas", "lpg"],
    ["Chhata", "umbrella", "chata"],
    ["Chappal", "slippers", "chappals", "flip flops"],
    ["Cricket"],
    ["Football", "soccer"],
    ["Carrom Board", "carrom", "karambot"],
    ["Ludo"],
    ["Pasa", "dice"],
    ["Jhola", "cloth bag", "bag"],
    ["Bhariya", "porter"],
    ["Trekking", "trek", "hiking", "hike"],
    ["Mobile Phone", "phone", "mobile", "smartphone"],
    ["Selfie"],
    ["Pariksha", "exam", "test", "examination"],
    ["School Bus"],
    ["Cycle", "bicycle", "saikal"],
    ["Helmet"],
    ["Ambulance"],
    ["Zebra Crossing", "zebra cross"],
    ["Mask", "face mask", "dust mask"],
    ["Pankha", "fan", "ceiling fan"],
    ["Heater", "room heater"],
    ["Thermos", "flask"],
    ["Tea Shop", "chiya pasal", "tea stall"],
    ["Airplane", "plane", "hawaijahaj", "aeroplane"],
    ["Gas Queue", "queue", "line", "lam"],
    ["Bus Park", "bus station", "bus stop"],
  ]),
  ...group("nature", [
    ["Yak", "chauri"],
    ["Gaida", "rhino", "rhinoceros", "one horned rhino"],
    ["Bagh", "tiger"],
    ["Bakhra", "goat"],
    ["Gai", "cow"],
    ["Bhaisi", "buffalo"],
    ["Badar", "monkey", "bandar"],
    ["Hatti", "elephant"],
    ["Red Panda", "habre"],
    ["Danfe", "danphe", "himalayan monal", "monal"],
    ["Kag", "crow", "kaag"],
    ["Kukur", "dog"],
    ["Kukhura", "chicken", "rooster", "hen"],
    ["Lamkhutte", "mosquito"],
    ["Himal", "mountain", "himalaya", "himalayas", "snow mountain"],
    ["Khola", "river", "nadi", "stream"],
    ["Barsat", "rain", "monsoon", "pani paryo"],
    ["Ghaam", "sun", "surya", "gham"],
    ["Jun", "moon", "chandrama"],
    ["Tara", "star", "stars"],
    ["Laliguras", "rhododendron", "lali gurans"],
    ["Pipal", "peepal", "pipal tree", "bodhi tree"],
    ["Khet", "rice field", "paddy field", "paddy"],
    ["Bhuichalo", "earthquake", "bhukampa"],
    ["Pahiro", "landslide"],
    ["Jhanda", "flag", "nepal flag", "nepali flag"],
    ["Indreni", "rainbow"],
    ["Pahad", "hill", "hills", "danda"],
  ]),
];

export function wordById(id: string): Word | undefined {
  return WORDS.find((w) => w.id === id);
}
