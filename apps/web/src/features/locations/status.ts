// Couleurs des statuts de vérification (carte et légende), sans dépendance à Leaflet.
export const STATUS_COLORS: Record<string, string> = {
  VERIFIED: '#1e7a46',
  VISITED: '#2453a6',
  DECLARED: '#7a8494',
  DISPUTED: '#b42318',
  OBSOLETE: '#485467',
};

export interface MapLocation {
  id: string;
  latitude: number;
  longitude: number;
  verificationStatus: string;
  ownerLabel: string;
  addressText: string | null;
}
