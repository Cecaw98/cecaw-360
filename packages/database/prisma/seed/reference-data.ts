// Données de référence FICTIVES du seed de démonstration.
// Les noms d'agences sont des noms géographiques plausibles : ils ne prétendent pas correspondre
// à l'inventaire officiel des agences de CECAW FINANCE S.A. (§6.2).
// Les noms de personnes sont des combinaisons synthétiques de prénoms et noms courants.

export interface RegionSeed {
  code: string;
  name: string;
}

export interface AgencySeed {
  code: string;
  name: string;
  regionCode: string;
  city: string;
  latitude: number;
  longitude: number;
  neighborhoods: string[];
  /** Nombre d'agents terrain rattachés (total 15, §6.2) */
  fieldAgents: number;
}

export const REGIONS: RegionSeed[] = [
  { code: 'REG-01', name: 'Région Littoral (fictive)' },
  { code: 'REG-02', name: 'Région Centre (fictive)' },
  { code: 'REG-03', name: 'Région Ouest (fictive)' },
];

export const AGENCIES: AgencySeed[] = [
  {
    code: 'AG-01',
    name: 'Agence Douala Akwa',
    regionCode: 'REG-01',
    city: 'Douala',
    latitude: 4.0483,
    longitude: 9.7043,
    neighborhoods: ['Akwa', 'Bonanjo', 'Deïdo', 'Bali', 'Bonapriso'],
    fieldAgents: 3,
  },
  {
    code: 'AG-02',
    name: 'Agence Douala Bonabéri',
    regionCode: 'REG-01',
    city: 'Douala',
    latitude: 4.0711,
    longitude: 9.6567,
    neighborhoods: ['Bonabéri', 'Mabanda', 'Sodiko', 'Bojongo', 'Grand-Hangar'],
    fieldAgents: 3,
  },
  {
    code: 'AG-03',
    name: 'Agence Yaoundé Centre',
    regionCode: 'REG-02',
    city: 'Yaoundé',
    latitude: 3.8667,
    longitude: 11.5167,
    neighborhoods: ['Centre commercial', 'Mvog-Ada', 'Elig-Essono', 'Briqueterie', 'Mokolo'],
    fieldAgents: 3,
  },
  {
    code: 'AG-04',
    name: 'Agence Yaoundé Mvog-Mbi',
    regionCode: 'REG-02',
    city: 'Yaoundé',
    latitude: 3.8521,
    longitude: 11.5236,
    neighborhoods: ['Mvog-Mbi', 'Ekounou', 'Kondengui', 'Nkolndongo', 'Ahala'],
    fieldAgents: 2,
  },
  {
    code: 'AG-05',
    name: 'Agence Bafoussam',
    regionCode: 'REG-03',
    city: 'Bafoussam',
    latitude: 5.4781,
    longitude: 10.4176,
    neighborhoods: ['Tamdja', 'Djeleng', 'Banengo', 'Famla', 'Kouogouo'],
    fieldAgents: 2,
  },
  {
    code: 'AG-06',
    name: 'Agence Dschang',
    regionCode: 'REG-03',
    city: 'Dschang',
    latitude: 5.4447,
    longitude: 10.0533,
    neighborhoods: ['Centre', 'Foto', 'Keleng', 'Tsinkop', 'Paid-Ground'],
    fieldAgents: 2,
  },
];

export const FIRST_NAMES = [
  'Aïcha',
  'Alain',
  'Albert',
  'Alice',
  'Ange',
  'Arnaud',
  'Bernadette',
  'Blaise',
  'Brice',
  'Carine',
  'Cédric',
  'Christelle',
  'Clarisse',
  'Daniel',
  'Denise',
  'Didier',
  'Edwige',
  'Emmanuel',
  'Estelle',
  'Eric',
  'Fabrice',
  'Félicité',
  'Francine',
  'Gaston',
  'Germaine',
  'Gisèle',
  'Hervé',
  'Hortense',
  'Ibrahim',
  'Irène',
  'Jacques',
  'Jeanne',
  'Joseph',
  'Josiane',
  'Junior',
  'Laure',
  'Léonie',
  'Marc',
  'Martine',
  'Mireille',
  'Moussa',
  'Nadège',
  'Nathalie',
  'Olivier',
  'Pascal',
  'Patience',
  'Paul',
  'Pélagie',
  'Raoul',
  'Régine',
  'Roger',
  'Rose',
  'Samuel',
  'Sandrine',
  'Serge',
  'Solange',
  'Sylvie',
  'Thérèse',
  'Thierry',
  'Valérie',
  'Vanessa',
  'Victor',
  'Yannick',
];

export const LAST_NAMES = [
  'Abena',
  'Atangana',
  'Bekono',
  'Bella',
  'Biyong',
  'Djomo',
  'Ebogo',
  'Ekambi',
  'Essomba',
  'Etoundi',
  'Fokou',
  'Fotso',
  'Kamdem',
  'Kana',
  'Kenfack',
  'Mbarga',
  'Mballa',
  'Mvondo',
  'Meka',
  'Mengue',
  'Moukoko',
  'Ndjock',
  'Ndongo',
  'Ngando',
  'Ngono',
  'Ngo Bassa',
  'Njoya',
  'Nkoulou',
  'Noubissi',
  'Nyamsi',
  'Ombga',
  'Ondoa',
  'Onana',
  'Owona',
  'Simo',
  'Tagne',
  'Tchakounté',
  'Tchinda',
  'Tchoupo',
  'Wandji',
  'Yemdji',
  'Zambo',
];

export const ACTIVITIES = [
  'Commerce de vivres',
  'Boutique de quartier',
  'Couture',
  'Coiffure',
  'Restauration',
  'Transport moto-taxi',
  'Vente de pièces détachées',
  'Élevage de volaille',
  'Agriculture maraîchère',
  'Menuiserie',
  'Quincaillerie',
  'Vente de tissus',
  'Call-box et transfert',
  'Boulangerie artisanale',
  'Pharmacie de rue agréée',
];

export const BUSINESS_PREFIXES = ['Ets', 'Boutique', 'Atelier', 'Maison', 'Comptoir'];

export const PROSPECT_INTERESTS = [
  'Crédit fonds de roulement',
  'Crédit équipement',
  'Épargne mobile journalière',
  'Compte épargne',
  'Crédit scolaire',
];
