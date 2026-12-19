/**
 * The places you can be asked to find, besides the 77 districts.
 *
 * Every coordinate was read from the English Wikipedia article named in
 * `source` (December 2026) and then checked against the district map: each
 * point falls inside the district the article names (border peaks sit on the
 * border of theirs). See docs/map-pin.md. Coordinates are facts; the articles
 * are CC BY-SA 4.0 and listed on /credits.
 *
 * Keep it accurate: add a place only with a source you read, and run the
 * tests (they check every point is in Nepal and in its district).
 */
import type { LonLat } from "./geo";

export type PointCategory = "peak" | "lake" | "temple";

export interface PointPlace {
  id: string;
  name: string;
  category: PointCategory;
  /** [lon, lat] */
  at: LonLat;
  /** District the source names, checked in the tests ("" when the source names none, e.g. border peaks). */
  district: string;
  /** English Wikipedia article title the coordinates came from. */
  source: string;
}

export const POINT_PLACES: PointPlace[] = [
  { id: "everest", name: "Mount Everest (Sagarmatha)", category: "peak", at: [86.92528, 27.98833], district: "solukhumbu", source: "Mount Everest" },
  { id: "kangchenjunga", name: "Kangchenjunga", category: "peak", at: [88.14667, 27.70250], district: "taplejung", source: "Kangchenjunga" },
  { id: "lhotse", name: "Lhotse", category: "peak", at: [86.9333, 27.9617], district: "solukhumbu", source: "Lhotse" },
  { id: "makalu", name: "Makalu", category: "peak", at: [87.08889, 27.88972], district: "", source: "Makalu" },
  { id: "cho-oyu", name: "Cho Oyu", category: "peak", at: [86.66083, 28.09417], district: "", source: "Cho Oyu" },
  { id: "dhaulagiri", name: "Dhaulagiri I", category: "peak", at: [83.49528, 28.69611], district: "", source: "Dhaulagiri" },
  { id: "manaslu", name: "Manaslu", category: "peak", at: [84.56194, 28.54944], district: "gorkha", source: "Manaslu" },
  { id: "annapurna", name: "Annapurna I", category: "peak", at: [83.82028, 28.59611], district: "", source: "Annapurna" },
  { id: "machapuchare", name: "Machhapuchhre", category: "peak", at: [83.94917, 28.49500], district: "", source: "Machapuchare" },
  { id: "ama-dablam", name: "Ama Dablam", category: "peak", at: [86.86111, 27.86111], district: "solukhumbu", source: "Ama Dablam" },
  { id: "langtang-lirung", name: "Langtang Lirung", category: "peak", at: [85.51583, 28.25750], district: "", source: "Langtang Lirung" },
  { id: "gauri-shankar", name: "Gauri Shankar", category: "peak", at: [86.33583, 27.95333], district: "dolakha", source: "Gaurishankar" },
  { id: "api", name: "Api", category: "peak", at: [80.93333, 30.00417], district: "darchula", source: "Api (mountain)" },
  { id: "saipal", name: "Saipal", category: "peak", at: [81.49472, 29.88778], district: "bajhang", source: "Saipal" },
  { id: "kanjiroba", name: "Kanjiroba", category: "peak", at: [82.63917, 29.37833], district: "dolpa", source: "Kanjiroba" },
  { id: "himalchuli", name: "Himalchuli", category: "peak", at: [84.63750, 28.43417], district: "", source: "Himalchuli" },
  { id: "annapurna-south", name: "Annapurna South", category: "peak", at: [83.80611, 28.51833], district: "", source: "Annapurna South" },
  { id: "nuptse", name: "Nuptse", category: "peak", at: [86.89, 27.9664], district: "solukhumbu", source: "Nuptse" },
  { id: "pumori", name: "Pumori", category: "peak", at: [86.8281, 28.0156], district: "solukhumbu", source: "Pumori" },
  { id: "yangra", name: "Ganesh I (Yangra)", category: "peak", at: [85.13000, 28.39250], district: "", source: "Yangra" },
  { id: "rara", name: "Rara Lake", category: "lake", at: [82.09306, 29.52917], district: "mugu", source: "Rara Lake" },
  { id: "phewa", name: "Phewa Lake", category: "lake", at: [83.9472, 28.2142], district: "kaski", source: "Phewa Lake" },
  { id: "begnas", name: "Begnas Lake", category: "lake", at: [84.097333, 28.173944], district: "kaski", source: "Begnas Lake" },
  { id: "rupa", name: "Rupa Lake", category: "lake", at: [84.11111, 28.14861], district: "kaski", source: "Rupa Lake" },
  { id: "tilicho", name: "Tilicho Lake", category: "lake", at: [83.85278, 28.69167], district: "manang", source: "Tilicho Lake" },
  { id: "gosaikunda", name: "Gosaikunda", category: "lake", at: [85.417, 28.083], district: "rasuwa", source: "Gosaikunda" },
  { id: "phoksundo", name: "Shey Phoksundo Lake", category: "lake", at: [82.95833, 29.20833], district: "dolpa", source: "Phoksundo Lake" },
  { id: "gokyo", name: "Gokyo Lakes", category: "lake", at: [86.66861, 27.98028], district: "solukhumbu", source: "Gokyo Lakes" },
  { id: "tsho-rolpa", name: "Tsho Rolpa", category: "lake", at: [86.467, 27.867], district: "dolakha", source: "Tsho Rolpa" },
  { id: "imja", name: "Imja Tsho", category: "lake", at: [86.928, 27.898], district: "", source: "Imja Tsho" },
  { id: "panch-pokhari", name: "Panch Pokhari", category: "lake", at: [85.716, 28.042], district: "sindhupalchok", source: "Panch Pokhari" },
  { id: "ghodaghodi", name: "Ghodaghodi Tal", category: "lake", at: [80.94583, 28.68333], district: "kailali", source: "Ghodaghodi Tal" },
  { id: "bishazari", name: "Bishazari Tal", category: "lake", at: [84.43639, 27.61806], district: "chitwan", source: "Bishazari Tal" },
  { id: "taudaha", name: "Taudaha Lake", category: "lake", at: [85.2820, 27.6487], district: "kathmandu", source: "Taudaha Lake" },
  { id: "jagdishpur", name: "Jagdishpur Reservoir", category: "lake", at: [83.08333, 27.58333], district: "kapilvastu", source: "Jagdishpur Reservoir" },
  { id: "pashupatinath", name: "Pashupatinath Temple", category: "temple", at: [85.34861, 27.70972], district: "kathmandu", source: "Pashupatinath Temple" },
  { id: "swayambhunath", name: "Swayambhunath", category: "temple", at: [85.29000, 27.71500], district: "kathmandu", source: "Swayambhunath" },
  { id: "boudhanath", name: "Boudhanath Stupa", category: "temple", at: [85.36194, 27.72139], district: "kathmandu", source: "Boudhanath" },
  { id: "changu-narayan", name: "Changu Narayan Temple", category: "temple", at: [85.427889, 27.716278], district: "bhaktapur", source: "Changu Narayan Temple" },
  { id: "muktinath", name: "Muktinath", category: "temple", at: [83.871694, 28.817083], district: "mustang", source: "Muktinath" },
  { id: "janaki-mandir", name: "Janaki Mandir", category: "temple", at: [85.92556, 26.73056], district: "dhanusha", source: "Janaki Mandir" },
  { id: "maya-devi", name: "Maya Devi Temple, Lumbini", category: "temple", at: [83.275860, 27.469634], district: "rupandehi", source: "Maya Devi Temple, Lumbini" },
  { id: "manakamana", name: "Manakamana Temple", category: "temple", at: [84.584250, 27.904500], district: "gorkha", source: "Manakamana Temple" },
  { id: "pathibhara", name: "Pathibhara Devi Temple", category: "temple", at: [87.767722, 27.42944], district: "taplejung", source: "Pathibhara Devi Temple" },
  { id: "dakshinkali", name: "Dakshinkali Temple", category: "temple", at: [85.25000, 27.58333], district: "kathmandu", source: "Dakshinkali Temple" },
  { id: "halesi", name: "Halesi Mahadev (Maratika Caves)", category: "temple", at: [86.622391, 27.19006], district: "khotang", source: "Halesi-Maratika Caves" },
  { id: "tengboche", name: "Tengboche Monastery", category: "temple", at: [86.6999583, 27.83361], district: "solukhumbu", source: "Tengboche Monastery" },
  { id: "barahakshetra", name: "Barahakshetra", category: "temple", at: [87.18, 26.83], district: "sunsari", source: "Barahakshetra" },
  { id: "gadhimai", name: "Gadhimai Temple", category: "temple", at: [85.046611, 26.993250], district: "bara", source: "Gadhimai Temple" },
  { id: "badimalika", name: "Badimalika Temple", category: "temple", at: [81.477488, 29.346916], district: "bajura", source: "Badimalika Temple" },
  { id: "swargadwari", name: "Swargadwari", category: "temple", at: [82.6734861, 28.1213000], district: "pyuthan", source: "Swargadwari" },
  { id: "kalinchowk", name: "Kalinchowk Bhagwati Temple", category: "temple", at: [86.04139, 27.75778], district: "dolakha", source: "Kalinchowk Bhagwati Temple" },
  { id: "bindhyabasini", name: "Bindhyabasini Temple", category: "temple", at: [83.9842, 28.2378], district: "kaski", source: "Bindhyabasini Temple" },
  { id: "devghat", name: "Devghat", category: "temple", at: [84.41, 27.80], district: "tanahun", source: "Devghat" },
  { id: "dantakali", name: "Dantakali Temple", category: "temple", at: [87.2909, 26.8186], district: "sunsari", source: "Dantakali Temple" },
];
