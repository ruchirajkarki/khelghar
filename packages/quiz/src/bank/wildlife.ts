import { maker, wiki } from "./make";

const q = maker("wildlife", "wil");

export const wildlife = [
  q(1, "Which was Nepal's first national park?", "Chitwan", ["Sagarmatha", "Bardiya", "Langtang"], wiki("Chitwan National Park")),
  q(2, "In which year was Chitwan National Park set up?", "1973", ["1955", "1984", "1996"], wiki("Chitwan National Park")),
  q(3, "Chitwan National Park became a UNESCO World Heritage Site in which year?", "1984", ["1973", "1979", "1997"], wiki("Chitwan National Park")),
  q(4, "Chitwan's rhinos belong to which species?", "Indian (one-horned) rhinoceros", ["Black rhinoceros", "White rhinoceros", "Sumatran rhinoceros"], wiki("Chitwan National Park")),
  q(5, "In Chitwan, gharials have long lived in which river?", "Narayani", ["Bagmati", "Seti", "Kali Gandaki"], wiki("Chitwan National Park")),
  q(6, "How many national parks does Nepal have?", "13", ["7", "9", "20"], wiki("Protected areas of Nepal")),
  q(7, "What is Nepal's largest national park?", "Shey Phoksundo", ["Chitwan", "Sagarmatha", "Bardiya"], wiki("Protected areas of Nepal")),
  q(8, "What is Nepal's smallest national park?", "Rara", ["Shivapuri Nagarjun", "Banke", "Parsa"], wiki("Protected areas of Nepal")),
  q(9, "Sagarmatha National Park has been a UNESCO World Heritage Site since which year?", "1979", ["1953", "1990", "2005"], wiki("Protected areas of Nepal")),
  q(10, "Koshi Tappu Wildlife Reserve shelters Nepal's last herd of which animal?", "Wild water buffalo", ["Wild yak", "Swamp deer", "Blackbuck"], wiki("Koshi Tappu Wildlife Reserve")),
  q(11, "Koshi Tappu lies on the floodplain of which river?", "Kosi", ["Karnali", "Bagmati", "Narayani"], wiki("Koshi Tappu Wildlife Reserve")),
  q(12, "Shuklaphanta's grasslands hold the world's largest known herd of which deer?", "Barasingha (swamp deer)", ["Musk deer", "Spotted deer", "Barking deer"], wiki("Shuklaphanta National Park")),
  q(13, "The \"phanta\" in Shuklaphanta refers to what?", "A grassland", ["A river", "A temple", "A cave"], wiki("Shuklaphanta National Park")),
  q(14, "What is Nepal's national bird?", "Himalayan monal (danphe)", ["Spiny babbler", "Sarus crane", "Peacock"], wiki("Himalayan monal")),
  q(15, "The danphe is also the state bird of which Indian state?", "Uttarakhand", ["Sikkim", "Bihar", "Assam"], wiki("Himalayan monal")),
  q(16, "The spiny babbler, found only in Nepal's Middle Hills, is called Kande Bhyakur. What does that mean?", "Thorny bird", ["Singing bird", "Hill sparrow", "Red bird"], wiki("Spiny babbler")),
  q(17, "Which rhododendron is Nepal's national flower?", "Rhododendron arboreum", ["Rhododendron ponticum", "Rhododendron indicum", "Rhododendron luteum"], wiki("Rhododendron arboreum")),
  q(18, "What does the red panda mainly eat?", "Bamboo", ["Fish", "Insects", "Small rodents"], wiki("Red panda")),
  q(19, "Is the red panda closely related to the giant panda?", "No, the giant panda is a bear", ["Yes, they are sister species", "Yes, it's a young giant panda", "Only in Nepal"], wiki("Red panda")),
  q(20, "The gharial's name comes from \"ghara\". What is a ghara?", "An earthen pot", ["A fishing net", "A river bank", "A sharp tooth"], wiki("Gharial")),
  q(21, "The gharial's long, narrow snout is adapted to catching what?", "Fish", ["Deer", "Birds", "Fruit"], wiki("Gharial")),
  q(22, "Bardiya National Park lies on the eastern bank of which river?", "Karnali", ["Koshi", "Bagmati", "Mechi"], wiki("Bardiya National Park")),
  q(23, "Which river mammal is found in Bardiya National Park?", "Gangetic dolphin", ["Sea otter", "Manatee", "Beaver"], wiki("Bardiya National Park")),
  q(24, "In which year was Sagarmatha National Park set up?", "1976", ["1953", "1966", "1990"], wiki("Sagarmatha National Park")),
  q(25, "In Sagarmatha National Park, which big cat lives above 3,500 m?", "Snow leopard", ["Bengal tiger", "Lion", "Cheetah"], wiki("Sagarmatha National Park")),
] as const;
