/** Invented collectibles for development and demos. Slugs start with "demo-" and items are tagged "demo". */
export const demoCategories = [
  { slug: 'demo-relics', name: 'Relics (demo)', description: 'Objects from lost places.' },
  { slug: 'demo-machines', name: 'Machines (demo)', description: 'Things that hum and tick.' },
  { slug: 'demo-curios', name: 'Curios (demo)', description: 'Hard to explain, easy to want.' },
];

interface DemoItem {
  slug: string;
  category: string;
  name: string;
  description: string;
  startingPrice: number;
  tags: string[];
  metadata: { rarity: 'Common' | 'Rare' | 'Epic' | 'Legendary'; year: number };
}

const item = (
  category: string,
  slug: string,
  name: string,
  description: string,
  startingPrice: number,
  rarity: DemoItem['metadata']['rarity'],
  year: number,
  ...tags: string[]
): DemoItem => ({
  category: `demo-${category}`,
  slug: `demo-${slug}`,
  name,
  description,
  startingPrice,
  tags,
  metadata: { rarity, year },
});

export const demoItems: DemoItem[] = [
  item(
    'relics',
    'tide-crown',
    'Tide Crown',
    'A coral circlet that is always slightly damp.',
    8000,
    'Legendary',
    1204,
    'royal',
    'sea',
  ),
  item(
    'relics',
    'ember-seal',
    'Ember Seal',
    'A wax stamp that never cools down.',
    3500,
    'Epic',
    1391,
    'fire',
  ),
  item(
    'relics',
    'cartographers-ring',
    "Cartographer's Ring",
    'Its engraving shows a coast nobody has found.',
    2200,
    'Rare',
    1522,
    'map',
  ),
  item(
    'relics',
    'salt-idol',
    'Salt Idol',
    'A small figure carved from a single crystal.',
    900,
    'Common',
    1610,
    'sea',
  ),
  item(
    'machines',
    'moonlight-engine',
    'Moonlight Engine',
    'Runs all night and stops at sunrise.',
    9500,
    'Legendary',
    1888,
    'night',
  ),
  item(
    'machines',
    'brass-songbird',
    'Brass Songbird',
    'Knows eleven tunes and hums a twelfth.',
    4200,
    'Epic',
    1873,
    'music',
  ),
  item(
    'machines',
    'storm-barometer',
    'Storm Barometer',
    'Predicts yesterday with perfect accuracy.',
    1800,
    'Rare',
    1902,
    'weather',
  ),
  item(
    'machines',
    'pocket-orrery',
    'Pocket Orrery',
    'A folding solar system with one spare planet.',
    1200,
    'Common',
    1911,
    'night',
  ),
  item(
    'curios',
    'bottled-aurora',
    'Bottled Aurora',
    'Northern lights, sealed with a cork.',
    7000,
    'Legendary',
    1967,
    'night',
    'weather',
  ),
  item(
    'curios',
    'impossible-knot',
    'Impossible Knot',
    'It has no ends and no beginning.',
    2800,
    'Epic',
    1978,
    'puzzle',
  ),
  item(
    'curios',
    'left-handed-map',
    'Left-Handed Map',
    'Accurate only when held in the left hand.',
    1500,
    'Rare',
    1954,
    'map',
    'puzzle',
  ),
  item(
    'curios',
    'unsent-postcard',
    'Unsent Postcard',
    'Addressed to someone with your initials.',
    500,
    'Common',
    1983,
    'paper',
  ),
];
