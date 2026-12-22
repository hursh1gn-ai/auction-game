/** Real products by real companies. Their pictures are drawn for this game and show no logos. */
export const starterCategories = [
  { slug: 'cars', name: 'Cars', description: 'From family cars to supercars.' },
  { slug: 'electronics', name: 'Electronics', description: 'Phones, consoles, sound and cameras.' },
  { slug: 'food-and-drinks', name: 'Food and drinks', description: 'Famous names from the shop.' },
  { slug: 'fashion', name: 'Fashion', description: 'Things to wear and carry.' },
];

interface StarterItem {
  category: string;
  slug: string;
  name: string;
  description: string;
  startingPrice: number;
  tags: string[];
  /** The year is when the product first went on sale or was first shown. */
  metadata: { company: string; introduced: number };
}

const inCategory =
  (category: string) =>
  (
    slug: string,
    name: string,
    company: string,
    introduced: number,
    startingPrice: number,
    description: string,
    ...tags: string[]
  ): StarterItem => ({
    category,
    slug,
    name,
    description,
    startingPrice,
    tags,
    metadata: { company, introduced },
  });

const car = inCategory('cars');
const electronics = inCategory('electronics');
const food = inCategory('food-and-drinks');
const fashion = inCategory('fashion');

// prettier-ignore
export const starterItems: StarterItem[] = [
  car('ferrari-f40', 'Ferrari F40', 'Ferrari', 1987, 9500, 'A supercar made for the 40th birthday of its company.', 'supercar', 'italy'),
  car('tesla-model-s', 'Tesla Model S', 'Tesla', 2012, 7000, 'A large electric car with a hatchback.', 'electric', 'usa'),
  car('ford-mustang', 'Ford Mustang', 'Ford', 1964, 5500, 'The sporty coupe that gave pony cars their name.', 'sports-car', 'usa'),
  car('mahindra-thar', 'Mahindra Thar', 'Mahindra', 2010, 4000, 'An off-roader for hills, mud and beaches.', 'off-road', 'india'),
  car('volkswagen-golf', 'Volkswagen Golf', 'Volkswagen', 1974, 3500, 'The hatchback that followed the Beetle.', 'family-car', 'germany'),
  car('toyota-corolla', 'Toyota Corolla', 'Toyota', 1966, 3000, 'A family car sold all over the world.', 'family-car', 'japan'),

  electronics('canon-eos-r5', 'Canon EOS R5', 'Canon', 2020, 3800, 'A full-frame mirrorless camera.', 'camera', 'japan'),
  electronics('apple-iphone', 'Apple iPhone', 'Apple', 2007, 3200, 'The first model, with one round button under the screen.', 'phone', 'usa'),
  electronics('samsung-galaxy-s', 'Samsung Galaxy S', 'Samsung', 2010, 2600, 'The Android phone that started the Galaxy S series.', 'phone', 'south-korea'),
  electronics('nintendo-switch', 'Nintendo Switch', 'Nintendo', 2017, 2400, 'A games console for the TV and for the road.', 'gaming', 'japan'),
  electronics('sony-playstation', 'Sony PlayStation', 'Sony', 1994, 2200, 'The first model, which plays games from CDs.', 'gaming', 'japan'),
  electronics('bose-quietcomfort-35', 'Bose QuietComfort 35', 'Bose', 2016, 1500, 'Wireless headphones that cancel noise.', 'sound', 'usa'),

  food('nutella', 'Nutella', 'Ferrero', 1964, 700, 'A hazelnut and cocoa spread.', 'sweet', 'italy'),
  food('cadbury-dairy-milk', 'Cadbury Dairy Milk', 'Cadbury', 1905, 600, 'A bar of milk chocolate.', 'sweet', 'uk'),
  food('coca-cola', 'Coca-Cola', 'The Coca-Cola Company', 1886, 500, 'A fizzy drink first sold at a pharmacy in Atlanta.', 'drink', 'usa'),
  food('red-bull', 'Red Bull Energy Drink', 'Red Bull', 1987, 450, 'An energy drink in a slim can.', 'drink', 'austria'),
  food('heinz-tomato-ketchup', 'Heinz Tomato Ketchup', 'Heinz', 1876, 400, 'A bottle of tomato sauce, first spelled catsup.', 'sauce', 'usa'),
  food('parle-g', 'Parle-G', 'Parle Products', 1939, 300, 'Glucose biscuits, often dipped in tea.', 'sweet', 'india'),

  fashion('hermes-birkin', 'Hermès Birkin', 'Hermès', 1984, 8500, 'A leather handbag named after Jane Birkin.', 'bag', 'france'),
  fashion('rolex-submariner', 'Rolex Submariner', 'Rolex', 1953, 8000, 'A diving watch, waterproof to 100 metres at its launch.', 'watch', 'switzerland'),
  fashion('north-face-nuptse', 'The North Face Nuptse Jacket', 'The North Face', 1992, 1800, 'A puffy down jacket for cold mountains.', 'clothes', 'usa'),
  fashion('ray-ban-aviator', 'Ray-Ban Aviator', 'Ray-Ban', 1937, 1200, 'Sunglasses first made for pilots.', 'glasses'),
  fashion('nike-air-max-1', 'Nike Air Max 1', 'Nike', 1987, 1000, 'Running shoes with an air cushion you can see.', 'shoes', 'usa'),
  fashion('levis-501', "Levi's 501 Jeans", "Levi's", 1873, 800, 'Blue jeans with rivets. The number 501 came later.', 'clothes', 'usa'),
];
