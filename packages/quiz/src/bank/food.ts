import { maker, wiki } from "./make";

const q = maker("food", "foo");

export const food = [
  q(1, "Yomari is a delicacy of which community?", "Newar", ["Sherpa", "Tharu", "Thakali"], wiki("Yomari")),
  q(2, "Yomari is the namesake of which festival?", "Yomari Punhi", ["Janai Purnima", "Maghe Sankranti", "Gai Jatra"], wiki("Yomari")),
  q(3, "What is yomari's outer covering made of?", "Rice flour", ["Wheat flour", "Maize flour", "Buckwheat flour"], wiki("Yomari")),
  q(4, "Chaku and khuwa are classic fillings for which steamed treat?", "Yomari", ["Sel roti", "Bara", "Chatamari"], wiki("Yomari")),
  q(5, "What is gundruk?", "Fermented leafy greens", ["Dried buffalo meat", "Sprouted beans", "Hard yak cheese"], wiki("Gundruk")),
  q(6, "Gundruk is traditionally made from the leaves of mustard, cauliflower and what?", "Radish", ["Banana", "Tea", "Bamboo"], wiki("Gundruk")),
  q(7, "What shape is sel roti?", "A ring", ["A square", "A half-moon", "A ball"], wiki("Sel roti")),
  q(8, "Sel roti's batter is mainly made of what?", "Rice flour", ["Gram flour", "Semolina", "Millet flour"], wiki("Sel roti")),
  q(9, "Sel roti is mostly made during which festivals?", "Dashain and Tihar", ["Holi and Teej", "Losar and Chhath", "Indra Jatra and Gai Jatra"], wiki("Sel roti")),
  q(10, "Chatamari, from Newa cuisine, is best described as what?", "A rice crepe", ["A lentil soup", "A sweet dumpling", "A rice beer"], wiki("Chatamari")),
  q(11, "In dal bhat, what is the dal?", "Lentil soup", ["Rice", "Pickle", "Spinach"], wiki("Nepalese cuisine")),
  q(12, "Dhido is mainly made from the flour of which grain?", "Millet", ["Wheat", "Rice", "Oats"], wiki("Nepalese cuisine")),
  q(13, "Kinema, a food of the Limbu community, is fermented what?", "Soybeans", ["Bamboo shoots", "Radish", "Fish"], wiki("Nepalese cuisine")),
  q(14, "Tongba is a traditional Limbu drink made from what?", "Millet", ["Barley", "Rice", "Apples"], wiki("Nepalese cuisine")),
  q(15, "Chhurpi, made after butter is churned, is what kind of food?", "A hard cheese", ["A dried fruit", "A spice mix", "A noodle"], wiki("Nepalese cuisine")),
  q(16, "Choila is spiced meat grilled over flames. Which meat, traditionally?", "Water buffalo", ["Chicken", "Goat", "Fish"], wiki("Nepalese cuisine")),
  q(17, "Kwati is a soup made of how many types of sprouted beans?", "Nine", ["Three", "Five", "Twelve"], wiki("Newa cuisine")),
  q(18, "Juju dhau, the famous yogurt, comes from which city?", "Bhaktapur", ["Pokhara", "Janakpur", "Tansen"], wiki("Newa cuisine")),
  q(19, "In Newa cuisine, what is a bara?", "A fried lentil cake", ["A rice pudding", "A steamed dumpling", "A meat curry"], wiki("Newa cuisine")),
  q(20, "Samay baji is a set built around which ingredient?", "Beaten rice", ["Momo", "Sel roti", "Dhido"], wiki("Newa cuisine")),
  q(21, "Jhol momo is served in what?", "A thin, spiced soup (jhol)", ["Yogurt", "Honey", "A sweet syrup"], wiki("Momo (food)")),
  q(22, "How is kothey momo cooked?", "Pan-fried", ["Boiled in milk", "Baked in clay", "Raw"], wiki("Momo (food)")),
  q(23, "C-momo is served in what?", "Chili sauce", ["Cheese sauce", "Coconut milk", "Lentil soup"], wiki("Momo (food)")),
  q(24, "What dipping sauce usually comes with momo?", "Achar", ["Raita", "Ketchup", "Gundruk"], wiki("Momo (food)")),
  q(25, "Lakhamari, a Newa sweet, is made from flour and sugar and then what?", "Fried in hot oil", ["Steamed", "Frozen", "Sun-dried"], wiki("Newa cuisine")),
] as const;
