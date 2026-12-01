// Recherche transversale (F-021, T10, D-028).
// Chaque catégorie passe par le service de la liste correspondante : mêmes permissions, même
// périmètre d'agence, même propriété (portée OWN). Aucune requête de recherche n'est écrite ici,
// pour que la recherche ne puisse jamais montrer plus que les listes.
import type { PrismaClient } from '@cecaw/database';
import {
  type PermissionResource,
  SEARCH_MAX_PER_CATEGORY,
  type SearchCategory,
  type SearchCategoryResult,
  type SearchResult,
  actionListQuerySchema,
  grantedScope,
  missionListQuerySchema,
} from '@cecaw/shared';
import { forbidden } from '../../lib/errors.js';
import type { AuthUser } from '../../types.js';
import type { ActionsService } from '../actions/actions.service.js';
import type { AuditService } from '../audit/audit.service.js';
import type { ClientsService } from '../clients/clients.service.js';
import type { FieldService } from '../field/field.service.js';
import type { MissionsService } from '../missions/missions.service.js';

export interface SearchMeta {
  requestId: string;
  ipAddress: string | null;
}

const RESOURCE: Record<SearchCategory, PermissionResource> = {
  missions: 'mission',
  clients: 'client',
  prospects: 'prospect',
  locations: 'location',
  actions: 'action',
};

const take = SEARCH_MAX_PER_CATEGORY;
const shorten = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export class SearchService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly missions: MissionsService,
    private readonly clients: ClientsService,
    private readonly field: FieldService,
    private readonly actions: ActionsService,
    private readonly audit: AuditService,
  ) {}

  /** Catégories que l'utilisateur peut lire (permission `read` sur la ressource). */
  allowedCategories(user: AuthUser): SearchCategory[] {
    return (Object.keys(RESOURCE) as SearchCategory[]).filter(
      (c) => grantedScope(user.permissions, RESOURCE[c], 'read') !== null,
    );
  }

  async search(user: AuthUser, q: string, meta: SearchMeta): Promise<SearchResult> {
    const allowed = this.allowedCategories(user);
    if (allowed.length === 0) throw forbidden();
    const categories = await Promise.all(allowed.map((c) => this.category(user, c, q)));
    // Journal : qui a cherché et combien de résultats, jamais le texte saisi (D-028).
    await this.audit.append({
      actorId: user.id,
      action: 'SEARCH_PERFORMED',
      entityType: 'Search',
      after: Object.fromEntries(categories.map((c) => [c.category, c.total])),
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
    });
    return { q, categories };
  }

  private async category(
    user: AuthUser,
    category: SearchCategory,
    q: string,
  ): Promise<SearchCategoryResult> {
    switch (category) {
      case 'missions': {
        const r = await this.missions.list(
          user,
          missionListQuerySchema.parse({ q, pageSize: take, sort: 'createdAt:desc' }),
        );
        return {
          category,
          total: r.total,
          items: r.items.map((m) => ({
            id: m.id,
            label: `${m.reference} — ${m.title}`,
            detail: `${m.missionType.name} · ${m.target.label}`,
            agency: m.agency.name,
            reference: m.reference,
            owner: null,
          })),
        };
      }
      case 'clients': {
        const r = await this.clients.listClients(user, { page: 1, pageSize: take, q });
        return {
          category,
          total: r.total,
          items: r.items.map((c) => ({
            id: c.id,
            label: c.displayName,
            detail: `Client ${c.sourceSystem} ${c.sourceClientId}`,
            agency: c.agency.name,
            reference: null,
            owner: null,
          })),
        };
      }
      case 'prospects': {
        const r = await this.clients.listProspects(user, { page: 1, pageSize: take, q });
        return {
          category,
          total: r.total,
          items: r.items.map((p) => ({
            id: p.id,
            label: p.businessName ?? `${p.lastName} ${p.firstName}`,
            detail: `Prospect ${p.reference}${p.activity ? ` · ${p.activity}` : ''}`,
            agency: p.agency.name,
            reference: p.reference,
            owner: null,
          })),
        };
      }
      case 'locations': {
        const r = await this.field.listLocations(user, { page: 1, pageSize: take, q });
        const agencies = await this.agencyNames(r.items.map((l) => l.agencyId));
        return {
          category,
          total: r.total,
          items: r.items.map((l) => ({
            id: l.id,
            label: [l.addressText, l.neighborhood, l.city].filter(Boolean).join(', ') || '—',
            detail: `Lieu de ${l.ownerLabel}`,
            agency: agencies.get(l.agencyId) ?? '—',
            reference: null,
            owner:
              l.ownerType === 'CLIENT' || l.ownerType === 'PROSPECT'
                ? { type: l.ownerType, id: l.ownerId, label: l.ownerLabel }
                : null,
          })),
        };
      }
      case 'actions': {
        const r = await this.actions.list(
          user,
          actionListQuerySchema.parse({ q, pageSize: take, sort: 'createdAt:desc' }),
        );
        return {
          category,
          total: r.total,
          items: r.items.map((a) => ({
            id: a.id,
            label: a.reference,
            detail: shorten(a.description),
            agency: a.agency.name,
            reference: a.reference,
            owner: null,
          })),
        };
      }
    }
  }

  private async agencyNames(ids: string[]) {
    const rows = await this.prisma.agency.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, name: true },
    });
    return new Map(rows.map((a) => [a.id, a.name]));
  }
}
