import { maker, wiki } from "./make";

const q = maker("sport", "spo");

export const sport = [
  q(1, "What is Nepal's national sport?", "Volleyball", ["Cricket", "Football", "Kabaddi"], wiki("Sports in Nepal")),
  q(2, "In which year did Nepal declare volleyball its national sport?", "2017", ["2008", "2012", "2021"], wiki("Sports in Nepal")),
  q(3, "What is the most popular sport in Nepal?", "Football", ["Cricket", "Volleyball", "Basketball"], wiki("Sports in Nepal")),
  q(4, "Nepal first competed at the Summer Olympics in which city?", "Tokyo, 1964", ["London, 1948", "Rome, 1960", "Seoul, 1988"], wiki("Sports in Nepal")),
  q(5, "In which year did Nepal's cricket team get ODI status?", "2018", ["2014", "2010", "2022"], wiki("Nepal national cricket team")),
  q(6, "Who did Nepal play in its first ever One Day International?", "Netherlands", ["Scotland", "UAE", "Bangladesh"], wiki("Nepal national cricket team")),
  q(7, "Nepal first played the men's T20 World Cup in which year?", "2014", ["2007", "2016", "2024"], wiki("Nepal national cricket team")),
  q(8, "Where was the 2014 T20 World Cup, Nepal's first, played?", "Bangladesh", ["Sri Lanka", "India", "England"], wiki("Nepal national cricket team")),
  q(9, "Against Mongolia, Nepal made a then-record T20I total. What was it?", "314/3", ["278/3", "263/3", "344/4"], wiki("Nepal national cricket team")),
  q(10, "Which body governs cricket in Nepal?", "Cricket Association of Nepal", ["All Nepal Football Association", "National Sports Council", "Nepal Olympic Committee"], wiki("Nepal national cricket team")),
  q(11, "Dipendra Singh Airee hit six sixes in an over in 2024 against which team?", "Qatar", ["Mongolia", "Hong Kong", "Oman"], wiki("Dipendra Singh Airee")),
  q(12, "Dipendra Singh Airee reached a T20I fifty in how many balls?", "9", ["12", "15", "18"], wiki("Dipendra Singh Airee")),
  q(13, "Who was the first Nepali woman to climb Mount Everest?", "Pasang Lhamu Sherpa", ["Pemba Doma Sherpa", "Maya Sherpa", "Lhakpa Sherpa"], wiki("Pasang Lhamu Sherpa")),
  q(14, "In which year did Pasang Lhamu Sherpa reach the top of Everest?", "1993", ["1953", "1975", "2003"], wiki("Pasang Lhamu Sherpa")),
  q(15, "How many times did Apa Sherpa summit Everest?", "21", ["10", "15", "30"], wiki("Apa Sherpa")),
  q(16, "What is Apa Sherpa's nickname?", "Super Sherpa", ["Snow Tiger", "Sky Runner", "The Lama"], wiki("Apa Sherpa")),
  q(17, "Which was the first 8,000 m peak ever climbed?", "Annapurna I", ["Everest", "Kangchenjunga", "Dhaulagiri"], wiki("Annapurna")),
  q(18, "The 1950 first ascent of Annapurna I was by an expedition from which country?", "France", ["Britain", "Switzerland", "Japan"], wiki("Annapurna")),
  q(19, "Who reached the top of Everest with Edmund Hillary on 29 May 1953?", "Tenzing Norgay", ["Apa Sherpa", "Ang Rita Sherpa", "Pasang Lhamu Sherpa"], wiki("Tenzing Norgay")),
  q(20, "Kathmandu's Dasharath Stadium is named after whom?", "Dasharath Chand, a martyr", ["King Dasharath of Ayodhya", "A football coach", "A cricket captain"], wiki("Dasharath Rangasala")),
  q(21, "What is the nickname of Nepal's men's football team?", "The Gorkhalis", ["The Rhinos", "The Yetis", "The Tigers"], wiki("Nepal national football team")),
  q(22, "Which body governs football in Nepal?", "ANFA (All Nepal Football Association)", ["CAN", "NVA", "FIFA Nepal"], wiki("Nepal national football team")),
  q(23, "Nepal's football team won gold at which South Asian Games?", "2016", ["2004", "2010", "1999"], wiki("Nepal national football team")),
  q(24, "Dandi biyo is played with a long stick and what?", "A small wooden pin", ["A rubber ball", "A shuttlecock", "Cowrie shells"], wiki("Traditional games of Nepal")),
  q(25, "In Bagh-chal, how many tigers does one player control?", "Four", ["Two", "Five", "Twenty"], wiki("Traditional games of Nepal")),
  q(26, "In kabaddi, how many players are on each team?", "Seven", ["Five", "Nine", "Eleven"], wiki("Traditional games of Nepal")),
  q(27, "Which city hosted the 2019 South Asian Games?", "Kathmandu", ["Dhaka", "Colombo", "Thimphu"], wiki("Sports in Nepal")),
] as const;
