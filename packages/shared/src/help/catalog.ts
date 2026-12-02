// Aide locale : aucun texte de recherche ni donnée métier n’est envoyé à un service.
import {
  grantedScope,
  type PermissionAction,
  type PermissionResource,
  type PermissionScope,
} from '../permissions/index';
export type HelpPlatform = 'web' | 'mobile';
export interface HelpRule {
  resource: PermissionResource;
  action: PermissionAction;
  scope?: PermissionScope;
}
export interface HelpArticle {
  id: string;
  title: string;
  summary: string;
  paths: Partial<Record<HelpPlatform, readonly string[]>>;
  href: Partial<Record<HelpPlatform, string>>;
  access: string;
  requires: readonly HelpRule[];
  audience: 'member' | 'guest';
  keywords: string;
  steps: readonly string[];
  notes: readonly string[];
  related: readonly string[];
}
interface Input {
  id: string;
  title: string;
  summary: string;
  web?: string | readonly string[];
  mobile?: string | readonly string[];
  entry?: Partial<Record<HelpPlatform, string>>;
  access?: string;
  requires?: readonly HelpRule[];
  guest?: boolean;
  keywords?: string;
  steps: readonly string[];
  notes: readonly string[];
  related: readonly string[];
}
const list = (v: string | readonly string[] | undefined): readonly string[] =>
  typeof v === 'string' ? [v] : (v ?? []);
function page(p: Input): HelpArticle {
  const paths = { web: list(p.web), mobile: list(p.mobile) };
  return {
    ...p,
    paths,
    href: {
      web: p.entry?.web ?? paths.web.find((v) => !v.includes(':')),
      mobile: p.entry?.mobile ?? paths.mobile.find((v) => !v.includes(':')),
    },
    access: p.access ?? p.title,
    requires: p.requires ?? [],
    audience: p.guest ? 'guest' : 'member',
    keywords: p.keywords ?? '',
  };
}

const INPUTS: readonly Input[] = [
  {
    id: 'login',
    title: 'Se connecter',
    summary: 'Accéder à CECAW 360 avec le compte attribué par votre administrateur.',
    web: ['/login', '/'],
    mobile: '/login',
    guest: true,
    keywords: 'connexion matricule email mot de passe identifiant',
    steps: [
      'Saisissez votre matricule ou votre adresse e-mail, puis votre mot de passe.',
      'Sélectionnez Se connecter. Les menus correspondent aux habilitations et agences de votre compte.',
      'Pour un accès désactivé ou un mot de passe oublié, contactez votre administrateur.',
    ],
    notes: [
      'Ne communiquez pas votre mot de passe dans une recherche ou un rapport.',
      'Le mot de passe provisoire est communiqué lors de la création ou de la réinitialisation du compte.',
    ],
    related: [],
  },
  {
    id: 'home',
    title: 'Accueil',
    summary: 'Retrouver vos activités, vos alertes et les informations de votre périmètre.',
    web: ['/dashboard', '/'],
    mobile: '/today',
    keywords: 'aujourd’hui accueil raccourcis alertes tableau bord',
    steps: [
      'Vérifiez le compte et l’agence affichés avant de commencer.',
      'Sur mobile, ouvrez une activité avec les raccourcis carrés. Sur le web, utilisez les menus et les informations de pilotage disponibles.',
      'Consultez les alertes puis ouvrez le module concerné.',
    ],
    notes: [
      'Les données et actions dépendent de vos habilitations et agences autorisées.',
      'Sur mobile, les opérations en attente restent à suivre dans Synchro jusqu’à confirmation du serveur.',
    ],
    related: ['missions', 'clients', 'portfolio', 'sync', 'kpis'],
  },
  {
    id: 'planning',
    title: 'Planning des missions',
    summary: 'Consulter la répartition des interventions sur une période.',
    web: '/planning',
    requires: [
      {
        resource: 'mission',
        action: 'read',
      },
    ],
    keywords: 'calendrier dates horaire affectation',
    steps: [
      'Choisissez la période et les filtres proposés.',
      'Repérez les missions et leur statut, puis ouvrez une fiche pour consulter la cible et l’affectation.',
      'Pour organiser une nouvelle intervention, utilisez la création de mission si elle vous est autorisée.',
    ],
    notes: [
      'Examinez les alertes de disponibilité et de redondance avant de valider une planification.',
      'Les missions reportées et annulées conservent leurs statuts propres.',
    ],
    related: ['missions', 'mission-new', 'mission-board', 'agents'],
  },
  {
    id: 'missions',
    title: 'Missions',
    summary: 'Rechercher les interventions autorisées et suivre leur avancement.',
    web: '/missions',
    mobile: '/missions',
    requires: [
      {
        resource: 'mission',
        action: 'read',
      },
    ],
    keywords: 'intervention visite liste recherche référence',
    steps: [
      'Recherchez une mission par sa référence ou son objet et appliquez les filtres utiles.',
      'Ouvrez sa fiche pour vérifier les consignes, les dates, la cible et l’agent affecté.',
      'Sur mobile, ouvrez votre mission pour réaliser la visite et préparer son rapport.',
    ],
    notes: [
      'Les actions disponibles dépendent des permissions et du statut.',
      'L’exécution d’une intervention reste réservée à l’agent affecté.',
    ],
    related: ['planning', 'mission-board', 'mission-new', 'clients', 'sync'],
  },
  {
    id: 'mission-new',
    title: 'Nouvelle mission',
    summary: 'Préparer une intervention et son affectation.',
    web: '/missions/new',
    requires: [
      {
        resource: 'mission',
        action: 'create',
      },
    ],
    access: 'Missions → Nouvelle mission',
    keywords: 'créer planifier cible agent affecter',
    steps: [
      'Choisissez une agence autorisée, le type de mission et la cible.',
      'Renseignez l’objet, les horaires et l’agent éligible.',
      'Examinez les alertes éventuelles et fournissez les justifications demandées avant d’enregistrer.',
    ],
    notes: [
      'Une affectation doit correspondre aux agences autorisées de l’agent.',
      'Après confirmation, la mission apparaît dans les listes et le suivi.',
    ],
    related: ['missions', 'planning', 'agents', 'clients'],
  },
  {
    id: 'mission-detail',
    title: 'Fiche d’une mission',
    summary: 'Consulter les consignes et réaliser les étapes autorisées d’une intervention.',
    web: '/missions/:id',
    mobile: '/missions/:id',
    entry: {
      web: '/missions',
      mobile: '/missions',
    },
    requires: [
      {
        resource: 'mission',
        action: 'read',
      },
    ],
    access: 'Missions → Choisir une mission',
    keywords: 'visite accepter démarrer terminer rapport preuve photo GPS',
    steps: [
      'Vérifiez la cible, le lieu de référence, les dates et l’affectation.',
      'Si la mission vous est affectée, utilisez les actions proposées pour l’accepter, la démarrer et terminer la visite.',
      'Capturez le GPS sur le lieu concerné ou indiquez le motif de son absence, puis complétez le rapport et les preuves.',
      'Contrôlez le contenu avant la soumission et vérifiez sa transmission.',
    ],
    notes: [
      'Un GPS d’adresse ne doit pas être réutilisé pour une autre adresse.',
      'Un rapport soumis est figé ; les corrections passent par les mécanismes autorisés, notamment l’addendum.',
      'Hors connexion sur mobile, la file locale reprend automatiquement ses envois lorsque les conditions le permettent.',
    ],
    related: ['missions', 'reports', 'locations', 'clients', 'sync', 'actions'],
  },
  {
    id: 'mission-board',
    title: 'Suivi des missions',
    summary: 'Piloter les interventions avec les indicateurs et les colonnes de progression.',
    web: '/missions/kanban',
    requires: [
      {
        resource: 'mission',
        action: 'read',
      },
    ],
    keywords: 'kanban suivi retard priorité domaine progression',
    steps: [
      'Filtrez par recherche, agence, priorité ou domaine.',
      'Consultez les indicateurs de la sélection et les cartes des cinq colonnes.',
      'Ouvrez une carte pour traiter la mission depuis sa fiche.',
    ],
    notes: [
      'La progression compte les missions clôturées hors annulations.',
      'Chaque carte affiche son statut exact, même lorsque plusieurs statuts sont regroupés.',
      'Les compteurs couvrent toute la sélection et les colonnes restent paginées.',
    ],
    related: ['missions', 'planning', 'agents', 'kpis'],
  },
  {
    id: 'agents',
    title: 'Agents',
    summary: 'Consulter la charge et la réalisation des agents de votre périmètre.',
    web: '/agents',
    requires: [
      {
        resource: 'mission',
        action: 'read',
        scope: 'AGENCY',
      },
    ],
    keywords: 'équipe charge réalisation effectif',
    steps: [
      'Choisissez la période pour examiner les missions prévues, réalisées et en retard.',
      'Consultez l’agent et les informations proposées.',
      'Pour ajouter un compte terrain, ouvrez Nouvel agent si vous disposez des droits de gestion des utilisateurs.',
    ],
    notes: [
      'Le périmètre de chaque agent limite ses affectations possibles.',
      'La charge des missions est distincte de la carte des relevés ponctuels.',
    ],
    related: ['agent-new', 'missions', 'planning', 'field-map', 'users'],
  },
  {
    id: 'agent-new',
    title: 'Nouvel agent',
    summary: 'Créer un compte terrain avec son rattachement et ses accès.',
    web: '/agents/new',
    requires: [
      {
        resource: 'user',
        action: 'manage',
      },
    ],
    access: 'Agents → Nouvel agent',
    keywords: 'création compte matricule mot de passe agence',
    steps: [
      'Renseignez un matricule unique, les nom et prénom et les coordonnées demandées.',
      'Vérifiez les profils, l’agence de rattachement et les agences autorisées.',
      'Créez le compte et transmettez le mot de passe provisoire par un canal approprié.',
    ],
    notes: [
      'Le matricule comprend 3 à 20 lettres majuscules, chiffres ou tirets.',
      'Le mot de passe provisoire est affiché une seule fois.',
      'Créer le compte ne lui attribue pas une mission.',
    ],
    related: ['agents', 'users', 'roles', 'agencies'],
  },
  {
    id: 'clients',
    title: 'Clients et prêts',
    summary: 'Rechercher un client et consulter ses informations et ses crédits.',
    web: '/clients',
    mobile: '/clients',
    requires: [
      {
        resource: 'client',
        action: 'read',
      },
    ],
    keywords: 'recherche nom téléphone référence prêt crédit',
    steps: [
      'Recherchez le client par nom, code ou téléphone.',
      'Vérifiez son agence et sa référence source avant d’ouvrir sa fiche.',
      'Consultez ses crédits et complétez ses localisations si votre profil le permet.',
    ],
    notes: [
      'Les références bancaires importées restent en lecture seule.',
      'La recherche respecte votre périmètre d’agences.',
    ],
    related: ['portfolio', 'prospects', 'prospect-new', 'locations', 'missions'],
  },
  {
    id: 'client-detail',
    title: 'Fiche client',
    summary: 'Rassembler les informations du client, ses prêts et ses lieux terrain.',
    web: '/clients/:id',
    mobile: '/clients/:id',
    entry: {
      web: '/clients',
      mobile: '/clients',
    },
    requires: [
      {
        resource: 'client',
        action: 'read',
      },
    ],
    access: 'Clients et prêts → Choisir un client',
    keywords: 'domicile activité adresse localisation GPS crédit caution garantie',
    steps: [
      'Contrôlez le nom, la référence, l’agence et les coordonnées du client.',
      'Consultez ses crédits puis leurs garanties et cautions.',
      'Pour compléter les lieux, sélectionnez le bon propriétaire et saisissez séparément les adresses.',
      'Capturez chaque position sur le lieu concerné et vérifiez l’enregistrement.',
    ],
    notes: [
      'Un client peut posséder plusieurs crédits.',
      'Chaque adresse garde son propre GPS. Sur mobile, suivez l’envoi dans Synchro.',
    ],
    related: ['clients', 'portfolio', 'locations', 'missions', 'sync'],
  },
  {
    id: 'portfolio',
    title: 'Suivi du portefeuille',
    summary: 'Consulter les crédits, leurs encours de référence et leurs retards.',
    web: '/portfolio',
    mobile: '/portfolio',
    requires: [
      {
        resource: 'client',
        action: 'read',
      },
      {
        resource: 'loan',
        action: 'read',
      },
    ],
    keywords: 'crédit prêt encours impayé retard garantie caution',
    steps: [
      'Recherchez un client ou une référence de crédit et utilisez le filtre de retard.',
      'Sur le web, affinez aussi l’agence ou le statut source si nécessaire.',
      'Vérifiez la date de situation puis ouvrez le dossier pour consulter ses éléments liés.',
    ],
    notes: [
      'Les encours sont ceux d’extractions datées, pas des soldes en temps réel.',
      'La consultation financière sur mobile nécessite une connexion.',
      'Les indicateurs portent sur la sélection autorisée.',
    ],
    related: ['clients', 'recovery', 'locations', 'kpis'],
  },
  {
    id: 'portfolio-detail',
    title: 'Dossier de crédit, garanties et cautions',
    summary: 'Consulter les éléments rattachés à un crédit précis.',
    web: '/portfolio/:id',
    mobile: '/portfolio/:id',
    entry: {
      web: '/portfolio',
      mobile: '/portfolio',
    },
    requires: [
      {
        resource: 'client',
        action: 'read',
      },
      {
        resource: 'loan',
        action: 'read',
      },
    ],
    access: 'Suivi du portefeuille → Consulter un dossier',
    keywords: 'crédit prêt garantie caution garant bien déclaration ajout carte GPS',
    steps: [
      'Vérifiez le client, la référence, l’encours, le statut et la date de situation.',
      'Consultez séparément les garanties et les cautions de ce dossier.',
      'Si l’ajout est autorisé, renseignez le formulaire de garantie ou de caution et ses adresses.',
      'Utilisez la carte ou les liens de localisation pour les lieux disposant d’un GPS.',
    ],
    notes: [
      'Les déclarations terrain restent distinguées des références importées.',
      'La carte ne crée pas de position pour un lieu sans GPS.',
      'Sur mobile, les déclarations sont confirmées uniquement après leur réception par le serveur.',
    ],
    related: ['portfolio', 'clients', 'locations', 'imports', 'sync'],
  },
  {
    id: 'prospects',
    title: 'Prospects',
    summary: 'Rechercher et consulter les personnes ou activités prospectées.',
    web: '/prospects',
    requires: [
      {
        resource: 'prospect',
        action: 'read',
      },
    ],
    keywords: 'prospection contact qualification liste',
    steps: [
      'Utilisez la recherche et le statut pour retrouver le prospect.',
      'Ouvrez sa référence pour consulter ses informations et ses lieux.',
      'Pour une nouvelle entrée, utilisez Nouveau prospect si cette action est autorisée.',
    ],
    notes: [
      'Un prospect n’est pas automatiquement un client bancaire.',
      'Les adresses déclarées gardent leurs propres statuts de vérification.',
    ],
    related: ['prospect-new', 'clients', 'missions'],
  },
  {
    id: 'prospect-new',
    title: 'Nouveau prospect',
    summary: 'Enregistrer un prospect et ses lieux d’activité et de domicile.',
    web: '/prospects/new',
    mobile: '/prospects/new',
    requires: [
      {
        resource: 'prospect',
        action: 'create',
      },
    ],
    access: 'Prospects → Nouveau prospect ; mobile : raccourci Nouveau prospect',
    keywords: 'ajouter prospect activité domicile GPS adresse prospection',
    steps: [
      'Renseignez les nom et prénom, l’agence autorisée et les informations disponibles.',
      'Complétez séparément le lieu d’activité et le domicile souhaités.',
      'Sur place, capturez le GPS du lieu concerné ; le web permet aussi la saisie sans GPS.',
      'Enregistrez et contrôlez la confirmation ; sur mobile, suivez la transmission dans Synchro.',
    ],
    notes: [
      'Ne recopiez pas la position du lieu d’activité vers le domicile.',
      'Une position captée ne rend pas automatiquement le lieu vérifié.',
    ],
    related: ['prospects', 'clients', 'missions', 'sync'],
  },
  {
    id: 'prospect-detail',
    title: 'Fiche prospect',
    summary: 'Consulter l’identité, le besoin exprimé et les lieux d’un prospect.',
    web: '/prospects/:id',
    entry: {
      web: '/prospects',
    },
    requires: [
      {
        resource: 'prospect',
        action: 'read',
      },
    ],
    access: 'Prospects → Choisir une référence',
    keywords: 'coordonnées qualification activité domicile contact',
    steps: [
      'Vérifiez l’identité, la référence et l’agence.',
      'Consultez le besoin, l’activité, les coordonnées et le statut.',
      'Examinez les adresses, les éventuelles positions GPS et leurs états de vérification.',
    ],
    notes: [
      'L’absence de GPS est indiquée explicitement.',
      'Les missions liées restent limitées à celles que vous pouvez consulter.',
    ],
    related: ['prospects', 'prospect-new', 'missions', 'locations'],
  },
  {
    id: 'locations',
    title: 'Lieux et localisations',
    summary: 'Visualiser les adresses terrain et leur état de vérification.',
    web: '/locations',
    requires: [
      {
        resource: 'location',
        action: 'read',
      },
    ],
    keywords: 'carte lieu adresse GPS domicile activité position',
    steps: [
      'Appliquez les filtres pour limiter les lieux à consulter.',
      'Sélectionnez un point ou une ligne pour retrouver son propriétaire et ses informations.',
      'Pour compléter une adresse, ouvrez la fiche du client, du prospect ou du crédit concerné.',
    ],
    notes: [
      'Les statuts déclaré, visité, vérifié, contesté et obsolète sont distincts.',
      'Le fond cartographique nécessite une connexion ; une adresse peut exister sans GPS.',
    ],
    related: ['clients', 'prospects', 'portfolio', 'field-map'],
  },
  {
    id: 'field-map',
    title: 'Terminaux sur le terrain',
    summary: 'Consulter les dernières positions et reconstituer le parcours d’un agent.',
    web: '/field-map',
    requires: [
      {
        resource: 'field_position',
        action: 'read',
      },
    ],
    keywords:
      'terminal appareil itinéraire parcours trajet géolocalisation agent carte journée période',
    steps: [
      'Choisissez une agence et la fenêtre de recherche des dernières positions.',
      'Pour un parcours, choisissez l’agent puis les dates ou un raccourci Aujourd’hui, Hier ou 7 derniers jours.',
      'Lisez les points numérotés avec leur source, précision, heure du terminal et réception serveur.',
      'Utilisez le tableau des relevés lorsque le fond cartographique n’est pas disponible.',
    ],
    notes: [
      'Les parcours portent sur une période bornée et une limite de relevés est signalée si elle est atteinte.',
      'Les traits relient les positions ponctuelles à vol d’oiseau ; ils ne décrivent pas la route réellement empruntée.',
      'La position entre deux relevés reste inconnue. Les consultations sont journalisées.',
    ],
    related: ['agents', 'missions', 'locations', 'settings'],
  },
  {
    id: 'reports',
    title: 'Rapports terrain',
    summary: 'Retrouver les comptes rendus, leurs pièces et leurs contrôles.',
    web: '/reports',
    requires: [
      {
        resource: 'report',
        action: 'read',
      },
    ],
    keywords: 'visite rapport preuve compte rendu',
    steps: [
      'Filtrez les rapports accessibles et vérifiez leur mission.',
      'Ouvrez un rapport pour consulter le contenu, les preuves et la cohérence.',
      'Utilisez les actions de correction, de relecture ou de contrôle autorisées.',
    ],
    notes: [
      'Un rapport soumis conserve son contenu et ses empreintes.',
      'Une correction ultérieure ne remplace pas le constat initial.',
    ],
    related: ['missions', 'verifications', 'actions', 'exports'],
  },
  {
    id: 'report-detail',
    title: 'Fiche d’un rapport',
    summary: 'Consulter le constat de visite et les suites autorisées.',
    web: '/reports/:id',
    entry: {
      web: '/reports',
    },
    requires: [
      {
        resource: 'report',
        action: 'read',
      },
    ],
    access: 'Rapports → Choisir un rapport',
    keywords: 'rapport soumis addendum correction relecture preuve cohérence GPS PDF',
    steps: [
      'Contrôlez la mission, l’auteur, les horodatages et le contenu.',
      'Examinez les pièces et les explications de cohérence GPS ou de délai.',
      'Selon vos droits, relisez, ajoutez un addendum ou demandez une contre-vérification.',
      'Consultez les actions de suivi liées au constat.',
    ],
    notes: [
      'Une alerte de cohérence est un signal à examiner, pas une qualification automatique de fraude.',
      'L’auteur ne peut pas être son propre contre-vérificateur.',
      'Les rapports soumis ne sont pas réécrits par une nouvelle configuration.',
    ],
    related: ['reports', 'verifications', 'actions', 'missions', 'exports'],
  },
  {
    id: 'verifications',
    title: 'Contre-vérifications',
    summary: 'Suivre les contrôles indépendants des constats de terrain.',
    web: '/verifications',
    requires: [
      {
        resource: 'verification',
        action: 'read',
      },
    ],
    keywords: 'contrôle contre-vérification écart auditeur vérificateur',
    steps: [
      'Filtrez les contrôles et ouvrez celui qui vous concerne.',
      'Identifiez le rapport initial et le vérificateur affecté.',
      'Consultez le résultat et les écarts dans la fiche de contrôle.',
    ],
    notes: [
      'La contre-vérification conserve le constat initial.',
      'Créer, exécuter et revoir un contrôle nécessitent des permissions distinctes.',
    ],
    related: ['reports', 'missions', 'actions', 'audit'],
  },
  {
    id: 'verification-detail',
    title: 'Fiche de contre-vérification',
    summary: 'Comparer le contrôle à son rapport d’origine et suivre les écarts.',
    web: '/verifications/:id',
    entry: {
      web: '/verifications',
    },
    requires: [
      {
        resource: 'verification',
        action: 'read',
      },
    ],
    access: 'Contre-vérifications → Choisir un contrôle',
    keywords: 'vérificateur écart comparaison résultat revue',
    steps: [
      'Consultez le rapport d’origine, la cible et l’affectation.',
      'Examinez les observations, preuves et écarts saisis indépendamment.',
      'Utilisez les actions de revue et de suivi proposées.',
    ],
    notes: [
      'Le rapport initial n’est pas écrasé.',
      'L’auteur d’origine ne peut pas réaliser sa propre contre-vérification.',
    ],
    related: ['verifications', 'reports', 'missions', 'actions'],
  },
  {
    id: 'actions',
    title: 'Actions de suivi',
    summary: 'Retrouver les suites à réaliser après une visite, un rapport ou un contrôle.',
    web: '/actions',
    mobile: '/actions',
    requires: [
      {
        resource: 'action',
        action: 'read',
      },
    ],
    keywords: 'action échéance retard tâche réalisation suivi',
    steps: [
      'Repérez les actions affectées et leurs échéances.',
      'Ouvrez une fiche pour lire l’objectif et les éléments liés.',
      'Démarrez ou déclarez la réalisation avec les observations et preuves demandées.',
    ],
    notes: [
      'Déclarer une réalisation et la faire vérifier sont deux étapes distinctes.',
      'Sur mobile, contrôlez la transmission dans Synchro.',
    ],
    related: ['missions', 'reports', 'verifications', 'recovery', 'sync'],
  },
  {
    id: 'action-detail',
    title: 'Fiche d’une action de suivi',
    summary: 'Consulter l’objectif, l’historique et les suites d’une action.',
    web: '/actions/:id',
    mobile: '/actions/:id',
    entry: {
      web: '/actions',
      mobile: '/actions',
    },
    requires: [
      {
        resource: 'action',
        action: 'read',
      },
    ],
    access: 'Actions → Choisir une action',
    keywords: 'action démarrer terminer vérifier réaffecter preuve historique échéance',
    steps: [
      'Vérifiez l’affectation, l’échéance et la mission ou le rapport lié.',
      'Utilisez les actions proposées pour démarrer, déclarer ou vérifier la réalisation.',
      'Fournissez les notes ou motifs demandés et consultez l’historique après confirmation.',
    ],
    notes: [
      'Les permissions et le statut limitent les transitions possibles.',
      'Les opérations mobiles sont confirmées après réponse du serveur.',
    ],
    related: ['actions', 'missions', 'reports', 'sync'],
  },
  {
    id: 'recovery',
    title: 'Recouvrement',
    summary: 'Suivre les impayés, les interventions et les promesses de votre périmètre.',
    web: '/recovery',
    requires: [
      {
        resource: 'debtor',
        action: 'read',
      },
    ],
    keywords: 'recouvrement impayé débiteur promesse remboursement couverture',
    steps: [
      'Choisissez la période d’intervention et les filtres utiles.',
      'Vérifiez la date du portefeuille avant d’interpréter les résultats.',
      'Consultez les interventions et les promesses puis ouvrez les éléments autorisés.',
    ],
    notes: [
      'Les débiteurs sont distincts par client, même si un client possède plusieurs crédits.',
      'Une promesse n’est pas tenue sans rapprochement de référence.',
      'Une tentative de contact se distingue d’un contact effectif.',
    ],
    related: ['portfolio', 'actions', 'missions', 'kpis', 'exports'],
  },
  {
    id: 'kpis',
    title: 'Indicateurs et tableau croisé',
    summary: 'Analyser les indicateurs avec leurs bases de calcul.',
    web: '/dashboard/kpis',
    requires: [
      {
        resource: 'dashboard',
        action: 'read',
      },
    ],
    access: 'Indicateurs',
    keywords:
      'kpi indicateurs tableau croisé pivot agence agent domaine mois semaine numérateur dénominateur',
    steps: [
      'Choisissez la période et les filtres de votre analyse.',
      'Consultez les fiches ou le tableau croisé et son regroupement.',
      'Lisez les valeurs avec leurs numérateurs, dénominateurs et dates de situation.',
      'Utilisez l’export proposé avec les droits nécessaires.',
    ],
    notes: [
      'Le total est recalculé sur la sélection, pas obtenu par addition des lignes.',
      'NON CALCULABLE et DONNÉES NON DISPONIBLES sont différents de zéro.',
      'Certaines couvertures de portefeuille ne se ventilent pas par agent, domaine ou type de mission.',
    ],
    related: ['agencies-dashboard', 'recovery-dashboard', 'recovery', 'exports', 'settings'],
  },
  {
    id: 'agencies-dashboard',
    title: 'Tableau de bord des agences',
    summary: 'Comparer l’activité des agences autorisées.',
    web: '/dashboard/agencies',
    requires: [
      {
        resource: 'dashboard',
        action: 'read',
      },
    ],
    keywords: 'agence comparaison pilotage réalisation',
    steps: [
      'Ajustez les dates et le périmètre.',
      'Comparez les valeurs avec leurs formules et bases disponibles.',
      'Ouvrez les listes détaillées autorisées pour analyser un résultat.',
    ],
    notes: [
      'Un total ou un taux ne résulte pas toujours de la somme des lignes.',
      'Une donnée indisponible ne signifie pas une absence d’activité.',
    ],
    related: ['kpis', 'missions', 'agents', 'exports'],
  },
  {
    id: 'recovery-dashboard',
    title: 'Tableau de bord du recouvrement',
    summary: 'Visualiser l’activité de recouvrement et la couverture du portefeuille.',
    web: '/dashboard/recovery',
    requires: [
      {
        resource: 'dashboard',
        action: 'read',
      },
    ],
    keywords: 'recouvrement tableau bord couverture portefeuille promesse',
    steps: [
      'Choisissez les dates et les agences autorisées.',
      'Consultez la couverture, les interventions et les promesses disponibles.',
      'Ouvrez le recouvrement pour poursuivre l’analyse.',
    ],
    notes: [
      'La période d’intervention et la date du portefeuille de référence peuvent être distinctes.',
      'Une promesse de paiement reste à vérifier par rapprochement.',
    ],
    related: ['recovery', 'portfolio', 'kpis', 'exports'],
  },
  {
    id: 'exports',
    title: 'Exports',
    summary: 'Produire les fichiers disponibles sur votre périmètre.',
    web: '/exports',
    requires: [
      {
        resource: 'export',
        action: 'create',
      },
    ],
    keywords: 'export CSV PDF télécharger téléchargement rapport fichier',
    steps: [
      'Choisissez le rapport et le format proposé.',
      'Vérifiez la période et les filtres avant la génération.',
      'Téléchargez et contrôlez le périmètre, la date et les mentions de source.',
    ],
    notes: [
      'Les fichiers respectent les droits et les agences autorisées.',
      'Les données de démonstration restent identifiées comme fictives.',
    ],
    related: ['kpis', 'reports', 'recovery', 'audit'],
  },
  {
    id: 'imports',
    title: 'Imports',
    summary: 'Charger des extractions et consulter leurs résultats.',
    web: '/imports',
    requires: [
      {
        resource: 'import',
        action: 'read',
      },
    ],
    keywords: 'import charger modèle CSV JSON fichier colonnes référence source garantie caution',
    steps: [
      'Choisissez l’entité et utilisez un modèle de chargement compatible si nécessaire.',
      'Préparez le fichier avec les colonnes attendues puis vérifiez-le.',
      'Examinez les erreurs avant d’exécuter l’import avec les droits nécessaires.',
      'Consultez le résultat et les rejets.',
    ],
    notes: [
      'Consulter et exécuter un import nécessitent des permissions distinctes.',
      'Les références doivent correspondre aux entités et agences autorisées.',
      'Aucune écriture n’est créée dans les systèmes bancaires sources.',
    ],
    related: ['import-detail', 'portfolio', 'clients', 'audit'],
  },
  {
    id: 'import-detail',
    title: 'Résultat d’un import',
    summary: 'Examiner les lignes traitées et les causes de rejet.',
    web: '/imports/:id',
    entry: {
      web: '/imports',
    },
    requires: [
      {
        resource: 'import',
        action: 'read',
      },
    ],
    access: 'Imports → Choisir un chargement',
    keywords: 'import résultat rejet erreur colonne doublon référence',
    steps: [
      'Vérifiez l’entité, la date et le statut du chargement.',
      'Consultez les compteurs et les causes de rejet.',
      'Corrigez les données du fichier puis reprenez selon les contrôles proposés.',
    ],
    notes: [
      'Une ligne rejetée n’est pas une mise à jour confirmée.',
      'Les détails restent limités à votre périmètre.',
    ],
    related: ['imports', 'portfolio', 'clients', 'audit'],
  },
  {
    id: 'admin',
    title: 'Administration',
    summary: 'Accéder aux configurations, comptes et habilitations.',
    web: '/admin',
    requires: [
      {
        resource: 'role',
        action: 'read',
      },
    ],
    keywords: 'administration paramètres profils comptes agences projet',
    steps: [
      'Choisissez la rubrique correspondant à votre besoin.',
      'Vérifiez votre habilitation et préparez la modification.',
      'Renseignez le motif demandé et contrôlez la confirmation d’enregistrement.',
    ],
    notes: [
      'Les menus dépendent des droits du compte connecté.',
      'Les modifications sensibles sont journalisées.',
    ],
    related: ['users', 'roles', 'settings', 'agencies', 'project'],
  },
  {
    id: 'users',
    title: 'Utilisateurs et habilitations',
    summary: 'Rechercher les comptes internes accessibles dans votre périmètre.',
    web: '/admin/users',
    requires: [
      {
        resource: 'role',
        action: 'read',
      },
      {
        resource: 'user',
        action: 'read',
      },
    ],
    access: 'Administration → Utilisateurs et habilitations',
    keywords: 'utilisateur compte activation désactivation matricule mot de passe agence rôle',
    steps: [
      'Recherchez le compte par code, nom, téléphone, profil ou agence.',
      'Ouvrez sa fiche pour vérifier ses coordonnées, rôles et périmètres.',
      'Utilisez les actions de création ou de modification avec les droits nécessaires.',
    ],
    notes: [
      'Le code identifie le compte de façon unique.',
      'Désactiver ou réinitialiser un accès peut révoquer les sessions.',
    ],
    related: ['agent-new', 'user-detail', 'roles', 'agencies', 'audit'],
  },
  {
    id: 'user-detail',
    title: 'Fiche utilisateur',
    summary: 'Consulter les coordonnées, profils et accès d’un compte.',
    web: '/admin/users/:id',
    entry: {
      web: '/admin/users',
    },
    requires: [
      {
        resource: 'role',
        action: 'read',
      },
      {
        resource: 'user',
        action: 'read',
      },
    ],
    access: 'Administration → Utilisateurs → Choisir un compte',
    keywords: 'compte profil périmètre accès téléphone e-mail réinitialisation mot de passe',
    steps: [
      'Vérifiez le matricule et l’identité.',
      'Utilisez les sections coordonnées, profils et périmètres selon les actions disponibles.',
      'Saisissez les motifs demandés et confirmez les changements.',
      'Transmettez un mot de passe provisoire par un canal approprié lors d’une réinitialisation.',
    ],
    notes: [
      'Ces formulaires ne permettent pas de gérer soi-même ses propres accès.',
      'Le secret provisoire est affiché une fois et n’est pas journalisé.',
    ],
    related: ['users', 'roles', 'agencies', 'audit'],
  },
  {
    id: 'roles',
    title: 'Rôles et permissions',
    summary: 'Consulter les profils et leurs matrices d’habilitations.',
    web: '/admin/roles',
    requires: [
      {
        resource: 'role',
        action: 'read',
      },
    ],
    access: 'Administration → Rôles et permissions',
    keywords: 'rôle profil permission habilitation droit catalogue',
    steps: [
      'Recherchez un profil et consultez ses compteurs.',
      'Ouvrez la matrice pour examiner les actions du catalogue.',
      'Pour modifier, utilisez un compte autorisé à administrer les rôles.',
    ],
    notes: [
      'Un profil ne donne pas à lui seul accès à toutes les agences.',
      'Les habilitations et le périmètre utilisateur se complètent.',
    ],
    related: ['role-detail', 'users', 'admin', 'audit'],
  },
  {
    id: 'role-detail',
    title: 'Matrice d’habilitations',
    summary: 'Ajuster les permissions d’un profil avec un motif et un contrôle de révision.',
    web: '/admin/roles/:code',
    entry: {
      web: '/admin/roles',
    },
    requires: [
      {
        resource: 'role',
        action: 'read',
      },
    ],
    access: 'Administration → Rôles et permissions → Choisir un profil',
    keywords: 'matrice permission habilitation cocher catalogue administrateur IT hors profil',
    steps: [
      'Recherchez un domaine ou une permission.',
      'Cochez ou décochez les actions si la modification vous est autorisée.',
      'Examinez les indications Hors profil de référence et les droits verrouillés.',
      'Renseignez le motif, enregistrez puis actualisez les menus ou la session concernée.',
    ],
    notes: [
      'Les cinq droits essentiels d’administration IT sont conservés.',
      'La modification des autres profils que vous portez reste protégée.',
      'Les contrôles d’agence et d’intégrité métier continuent à s’appliquer.',
    ],
    related: ['roles', 'users', 'settings', 'audit'],
  },
  {
    id: 'settings',
    title: 'Configurations métier',
    summary: 'Ajuster les seuils et les valeurs proposées par défaut.',
    web: '/admin/configurations',
    requires: [
      {
        resource: 'role',
        action: 'read',
      },
      {
        resource: 'threshold',
        action: 'read',
      },
    ],
    access: 'Administration → Configurations',
    keywords: 'configuration paramètre seuil GPS délai période analyse ancienneté global',
    steps: [
      'Lisez le paramètre, son unité, sa valeur par défaut et sa plage autorisée.',
      'Avec les droits nécessaires, saisissez la nouvelle valeur et un motif.',
      'Enregistrez et vérifiez la confirmation ; en cas de conflit, rechargez avant de reprendre.',
    ],
    notes: [
      'Ces paramètres sont globaux ; un choix explicite de période reste prioritaire.',
      'Les rapports déjà soumis conservent leur constat.',
      'Une valeur provisoire ne vaut pas homologation métier.',
    ],
    related: ['field-map', 'kpis', 'missions', 'admin', 'audit'],
  },
  {
    id: 'agencies',
    title: 'Création d’une agence',
    summary: 'Créer une agence dans une région active et préparer ses accès.',
    web: '/admin/agencies',
    requires: [
      {
        resource: 'role',
        action: 'read',
      },
      {
        resource: 'agency',
        action: 'manage',
        scope: 'GLOBAL',
      },
    ],
    access: 'Administration → Agences',
    keywords: 'agence création région code périmètre rattachement',
    steps: [
      'Renseignez le code unique, le nom et la région existante.',
      'Complétez les coordonnées et le motif.',
      'Créez l’agence puis attribuez séparément les accès des autres utilisateurs.',
    ],
    notes: [
      'La création exige l’habilitation globale dédiée.',
      'Le nouveau périmètre est attribué au créateur, pas automatiquement aux autres utilisateurs.',
    ],
    related: ['agent-new', 'users', 'roles', 'admin'],
  },
  {
    id: 'project',
    title: 'Tableau de bord du projet',
    summary: 'Suivre les tâches de réalisation de CECAW 360.',
    web: '/admin/project',
    requires: [
      {
        resource: 'role',
        action: 'read',
      },
      {
        resource: 'project',
        action: 'read',
      },
    ],
    access: 'Administration → Tableau de bord du projet',
    keywords: 'projet kanban tâche priorité module plateforme progression réalisation',
    steps: [
      'Filtrez les tâches par recherche, module, plateforme ou priorité.',
      'Consultez les colonnes ou la vue par module et les indicateurs de sélection.',
      'Avec les droits nécessaires, créez une tâche ou utilisez Modifier / déplacer avec son motif.',
    ],
    notes: [
      'La progression provient des tâches enregistrées et ne certifie pas tout le cahier des charges.',
      'Le projet et les missions de terrain ont des statuts distincts.',
    ],
    related: ['mission-board', 'admin', 'settings'],
  },
  {
    id: 'audit',
    title: 'Journal d’audit',
    summary: 'Consulter la trace des actions sensibles de votre périmètre.',
    web: '/audit',
    requires: [
      {
        resource: 'audit',
        action: 'read',
      },
    ],
    keywords: 'audit journal traçabilité historique événement acteur motif intégrité',
    steps: [
      'Filtrez les événements avec les options proposées.',
      'Examinez le motif, les valeurs avant/après et les horodatages.',
      'Utilisez les contrôles d’intégrité disponibles pour analyser la chaîne.',
    ],
    notes: [
      'Le journal ne sert pas à modifier les données métier.',
      'Ne consignez aucun secret dans un motif.',
    ],
    related: ['users', 'roles', 'settings', 'imports'],
  },
  {
    id: 'search',
    title: 'Recherche transversale',
    summary: 'Retrouver les éléments métier que vous pouvez consulter.',
    web: '/search',
    keywords: 'recherche globale mission client prospect lieu action nom référence',
    steps: [
      'Saisissez un nom ou une référence précis.',
      'Parcourez les catégories et ouvrez le résultat correspondant.',
      'Vérifiez le contexte et l’agence avant d’agir.',
    ],
    notes: [
      'Les catégories et résultats respectent vos permissions et agences.',
      'La recherche de cette bulle trouve des explications, pas des données clients.',
    ],
    related: ['missions', 'clients', 'prospects', 'locations', 'actions'],
  },
  {
    id: 'sync',
    title: 'Synchronisation mobile',
    summary: 'Suivre la transmission automatique des opérations du terminal.',
    mobile: '/sync',
    keywords:
      'synchro synchronisation automatique envoi hors connexion réseau attente erreur confirmation',
    steps: [
      'Consultez les opérations en attente et leur état.',
      'Laissez les envois reprendre automatiquement au retour du réseau avec une session valide.',
      'Lisez les motifs d’erreur et utilisez les actions de reprise proposées.',
    ],
    notes: [
      'Une opération est confirmée après la réponse du serveur.',
      'Un arrêt forcé du navigateur ou du téléphone peut suspendre l’envoi jusqu’à sa reprise.',
      'Examinez les conséquences indiquées avant de vous déconnecter avec des opérations non transmises.',
    ],
    related: ['home', 'missions', 'clients', 'portfolio', 'prospect-new', 'actions'],
  },
];
export const HELP_ARTICLES: readonly HelpArticle[] = INPUTS.map(page);

export const GENERAL_HELP: HelpArticle = page({
  id: 'general',
  title: 'Guide d’utilisation',
  summary: 'Retrouver les orientations des pages accessibles dans CECAW 360.',
  web: [],
  mobile: [],
  steps: [
    'Utilisez la recherche pour retrouver une page ou une action.',
    'Consultez les orientations puis les pages liées en bas du guide.',
  ],
  notes: [
    'Les actions dépendent des habilitations et agences du compte connecté.',
    'Pour une page refusée, demandez à votre administrateur de vérifier votre compte et votre périmètre.',
  ],
  related: ['home', 'missions', 'clients', 'admin'],
});
export function canReadHelp(
  article: HelpArticle,
  platform: HelpPlatform,
  permissions: readonly string[],
  authenticated: boolean,
) {
  const searchable =
    article.id !== 'search' ||
    (['mission', 'client', 'prospect', 'location', 'action'] as const).some(
      (resource) => grantedScope(permissions, resource, 'read') !== null,
    );
  return (
    searchable &&
    !!article.href[platform] &&
    (article.audience === 'guest' ? !authenticated : authenticated) &&
    article.requires.every((rule) => {
      const scope = grantedScope(permissions, rule.resource, rule.action);
      return rule.scope ? scope === rule.scope : scope !== null;
    })
  );
}
export function visibleHelpArticles(
  platform: HelpPlatform,
  permissions: readonly string[],
  authenticated: boolean,
) {
  return HELP_ARTICLES.filter((a) => canReadHelp(a, platform, permissions, authenticated));
}
export function cleanHelpPath(pathname: string) {
  const path = pathname.split(/[?#]/, 1)[0] ?? '/';
  return path.length > 1 ? path.replace(/\/+$/, '') : path;
}
function matchPath(pattern: string, path: string) {
  const want = cleanHelpPath(pattern).split('/');
  const got = cleanHelpPath(path).split('/');
  if (want.length !== got.length) return -1;
  let score = 0;
  for (let i = 0; i < want.length; i++) {
    if (want[i]!.startsWith(':')) {
      if (!got[i]) return -1;
      score += 1;
    } else if (want[i] === got[i]) score += 10;
    else return -1;
  }
  return score;
}
export function resolveHelpArticle(
  pathname: string,
  platform: HelpPlatform,
  permissions: readonly string[],
  authenticated: boolean,
): HelpArticle {
  let best = GENERAL_HELP;
  let score = -1;
  for (const article of visibleHelpArticles(platform, permissions, authenticated)) {
    for (const pattern of article.paths[platform] ?? []) {
      const value = matchPath(pattern, pathname);
      if (value > score) {
        best = article;
        score = value;
      }
    }
  }
  return best;
}
const normalize = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
export function searchHelpArticles(
  query: string,
  platform: HelpPlatform,
  permissions: readonly string[],
  authenticated: boolean,
) {
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  const articles = visibleHelpArticles(platform, permissions, authenticated);
  if (!terms.length) return articles;
  return articles
    .map((article) => {
      const title = normalize(article.title);
      const text = normalize(
        [article.title, article.summary, article.keywords, ...article.steps, ...article.notes].join(
          ' ',
        ),
      );
      return {
        article,
        score: terms.every((t) => text.includes(t))
          ? terms.reduce((n, t) => n + (title.includes(t) ? 10 : 1), 0)
          : 0,
      };
    })
    .filter((v) => v.score > 0)
    .sort((a, b) => b.score - a.score || a.article.title.localeCompare(b.article.title, 'fr'))
    .map((v) => v.article);
}
export function relatedHelpArticles(
  article: HelpArticle,
  platform: HelpPlatform,
  permissions: readonly string[],
  authenticated: boolean,
) {
  const available = visibleHelpArticles(platform, permissions, authenticated);
  const used = new Set<string>();
  return article.related
    .map((id) => available.find((a) => a.id === id))
    .filter((a): a is HelpArticle => {
      if (!a || a.id === article.id || used.has(a.href[platform]!)) return false;
      used.add(a.href[platform]!);
      return true;
    });
}
