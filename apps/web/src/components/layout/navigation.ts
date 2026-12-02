import type { PermissionAction, PermissionResource } from '@cecaw/shared';
import {
  BarChart3,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  FileDown,
  FileText,
  FileUp,
  ScrollText,
  ShieldCheck,
  HandCoins,
  LayoutDashboard,
  ListTodo,
  type LucideIcon,
  MapPin,
  Navigation,
  UserCheck,
  Users,
} from 'lucide-react';

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Étape du plan qui livre l'écran ; tant qu'il n'existe pas, le lien est désactivé. */
  availableAtStep: number;
  /** Écran déjà livré au cours de l'étape en cours (lot terminé). */
  delivered?: boolean;
  /** Permission nécessaire pour afficher l'entrée (l'API revérifie toujours). */
  requires?: { resource: PermissionResource; action: PermissionAction; scope?: 'AGENCY' };
}

export const CURRENT_STEP = 5;

export const NAVIGATION: NavItem[] = [
  { label: 'Accueil', href: '/dashboard', icon: LayoutDashboard, availableAtStep: 1 },
  {
    label: 'Planning',
    href: '/planning',
    icon: CalendarDays,
    availableAtStep: 2,
    requires: { resource: 'mission', action: 'read' },
  },
  {
    label: 'Missions',
    href: '/missions',
    icon: ClipboardList,
    availableAtStep: 2,
    requires: { resource: 'mission', action: 'read' },
  },
  {
    label: 'Suivi des missions',
    href: '/missions/kanban',
    icon: ClipboardList,
    availableAtStep: 5,
    requires: { resource: 'mission', action: 'read' },
  },
  {
    label: 'Agents',
    href: '/agents',
    icon: UserCheck,
    availableAtStep: 2,
    requires: { resource: 'mission', action: 'read', scope: 'AGENCY' },
  },
  {
    label: 'Terminaux sur le terrain',
    href: '/field-map',
    icon: Navigation,
    availableAtStep: 5,
    requires: { resource: 'field_position', action: 'read' },
  },
  {
    label: 'Clients et prospects',
    href: '/clients',
    icon: Users,
    availableAtStep: 2,
    requires: { resource: 'client', action: 'read' },
  },
  {
    label: 'Suivi du portefeuille',
    href: '/portfolio',
    icon: HandCoins,
    availableAtStep: 5,
    requires: { resource: 'loan', action: 'read' },
  },
  {
    label: 'Rapports',
    href: '/reports',
    icon: FileText,
    availableAtStep: 3,
    requires: { resource: 'report', action: 'read' },
  },
  {
    label: 'Lieux',
    href: '/locations',
    icon: MapPin,
    availableAtStep: 3,
    requires: { resource: 'location', action: 'read' },
  },
  {
    label: 'Vérifications',
    href: '/verifications',
    icon: ClipboardCheck,
    availableAtStep: 4,
    delivered: true,
    requires: { resource: 'verification', action: 'read' },
  },
  {
    label: 'Actions à suivre',
    href: '/actions',
    icon: ListTodo,
    availableAtStep: 4,
    delivered: true,
    requires: { resource: 'action', action: 'read' },
  },
  {
    label: 'Recouvrement',
    href: '/recovery',
    icon: HandCoins,
    availableAtStep: 4,
    delivered: true,
    requires: { resource: 'debtor', action: 'read' },
  },
  {
    label: 'Exports',
    href: '/exports',
    icon: FileDown,
    availableAtStep: 4,
    delivered: true,
    requires: { resource: 'export', action: 'create' },
  },
  {
    label: 'Indicateurs',
    href: '/dashboard/kpis',
    icon: BarChart3,
    availableAtStep: 4,
    delivered: true,
    requires: { resource: 'dashboard', action: 'read' },
  },
  {
    label: 'Imports',
    href: '/imports',
    icon: FileUp,
    availableAtStep: 5,
    requires: { resource: 'import', action: 'read' },
  },
  {
    label: 'Administration',
    href: '/admin',
    icon: ShieldCheck,
    availableAtStep: 5,
    // Profils d'administration (fonctionnelle : consultation ; IT : gestion).
    requires: { resource: 'role', action: 'read' },
  },
  {
    label: 'Journal d’audit',
    href: '/audit',
    icon: ScrollText,
    availableAtStep: 5,
    requires: { resource: 'audit', action: 'read' },
  },
];
