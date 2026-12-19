import { maker, wiki } from "./make";

const q = maker("festivals", "fes");

export const festivals = [
  q(1, "How many days does Dashain last?", "15", ["5", "8", "10"], wiki("Dashain")),
  q(2, "What is the first day of Dashain called?", "Ghatasthapana", ["Phulpati", "Kojagrat", "Mha Puja"], wiki("Dashain")),
  q(3, "Which seeds are sown in the pot at the start of Dashain to grow jamara?", "Barley", ["Rice", "Mustard", "Lentils"], wiki("Dashain")),
  q(4, "Dashain celebrates the victory of Durga over which demon?", "Mahishasura", ["Ravana", "Narakasura", "Kamsa"], wiki("Dashain")),
  q(5, "What is a Dashain bamboo swing called in Nepali?", "Ping", ["Doko", "Lingo", "Madal"], wiki("Dashain")),
  q(6, "On the tenth day of Dashain, elders put tika and what on younger relatives?", "Jamara", ["Marigold garlands", "Sel roti", "Sacred thread"], wiki("Dashain")),
  q(7, "How many days does Tihar last?", "Five", ["Three", "Seven", "Fifteen"], wiki("Tihar (festival)")),
  q(8, "Which bird is honoured on the first day of Tihar?", "The crow", ["The peacock", "The danphe", "The pigeon"], wiki("Tihar (festival)")),
  q(9, "Which animal is honoured on Kukur Tihar?", "The dog", ["The cow", "The ox", "The crow"], wiki("Tihar (festival)")),
  q(10, "Which goddess is welcomed into homes on the night of the third day of Tihar?", "Lakshmi", ["Durga", "Saraswati", "Taleju"], wiki("Tihar (festival)")),
  q(11, "At Bhai Tika, the tika on a brother's forehead has how many colours?", "Seven", ["Three", "Five", "Nine"], wiki("Tihar (festival)")),
  q(12, "Which flower is used for the garland at Bhai Tika?", "Makhamali", ["Lotus", "Rhododendron", "Jasmine"], wiki("Tihar (festival)")),
  q(13, "In Tihar, children go house to house playing what?", "Deusi and Bhailo", ["Lakhe and Pulu Kisi", "Dandi Biyo", "Panche Baja"], wiki("Tihar (festival)")),
  q(14, "The Newar Mha Puja usually falls on the first day of which calendar?", "Nepal Sambat", ["Bikram Sambat", "The Gregorian calendar", "The Tibetan calendar"], wiki("Tihar (festival)")),
  q(15, "What is the main venue of Indra Jatra?", "Kathmandu Durbar Square", ["Patan Durbar Square", "Tundikhel", "Pashupatinath"], wiki("Indra Jatra")),
  q(16, "Which living goddess is pulled in a chariot during Indra Jatra?", "The Kumari", ["Taleju", "Bhadrakali", "Sita"], wiki("Indra Jatra")),
  q(17, "Which pole, flying Indra's banner, is raised at the start of Indra Jatra?", "Yosin", ["Ping", "Dharahara", "Lingam"], wiki("Indra Jatra")),
  q(18, "How many days does Indra Jatra last?", "Eight", ["Three", "Five", "Fifteen"], wiki("Indra Jatra")),
  q(19, "Bisket Jatra is celebrated in Bhaktapur, Thimi and nearby. In which month?", "April", ["October", "August", "January"], wiki("Bisket Jatra")),
  q(20, "Bisket Jatra's chariot festival is for Bhairava and which consort?", "Bhadrakali", ["Lakshmi", "Parvati", "Sita"], wiki("Bisket Jatra")),
  q(21, "Gai Jatra honours family members who died when?", "In the past year", ["In wars", "Long ago", "At birth"], wiki("Gai Jatra")),
  q(22, "Rato Machhindranath Jatra is held in which city?", "Lalitpur (Patan)", ["Bhaktapur", "Kirtipur", "Pokhara"], wiki("Rato Machhindranath Jatra")),
  q(23, "Rato Machhindranath Jatra ends with the showing of what?", "A vest (Bhoto Jatra)", ["A sword", "A crown", "A conch shell"], wiki("Rato Machhindranath Jatra")),
  q(24, "About how tall is the Rato Machhindranath chariot?", "60 feet", ["15 feet", "30 feet", "120 feet"], wiki("Rato Machhindranath Jatra")),
  q(25, "Yomari Punhi is celebrated in which season?", "Winter", ["Summer", "Monsoon", "Spring"], wiki("Yomari")),
] as const;
