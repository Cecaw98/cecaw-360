// Référentiels d'organisation et utilisateurs, filtrés par périmètre (règle 1).
import { ROLE_CODES, type RoleCode } from '@cecaw/shared';
import {
  accessibleAgencyIds,
  assertAgencyAccess,
  restrictAgencyFilter,
} from '../../policies/agency-scope.js';
import type { AccessGrant, AuthUser } from '../../types.js';
import type { OrganizationsRepository } from './organizations.repository.js';

type Access = { user: AuthUser; grant: AccessGrant };

export class OrganizationsService {
  constructor(private readonly repo: OrganizationsRepository) {}

  listAgencies({ user, grant }: Access) {
    return this.repo.listAgencies(accessibleAgencyIds(user, grant.scope));
  }

  async getAgency({ user, grant }: Access, id: string) {
    const agency = await this.repo.findAgency(id);
    assertAgencyAccess(accessibleAgencyIds(user, grant.scope), agency?.id);
    return agency!;
  }

  listZones({ user, grant }: Access, requestedAgencyIds?: string[]) {
    const allowed = accessibleAgencyIds(user, grant.scope);
    return this.repo.listZones(restrictAgencyFilter(allowed, requestedAgencyIds));
  }

  async listUsers(
    { user, grant }: Access,
    query: { page: number; pageSize: number; agencyId?: string[]; role?: string },
  ) {
    const allowed = accessibleAgencyIds(user, grant.scope);
    const role = ROLE_CODES.includes(query.role as RoleCode) ? (query.role as RoleCode) : undefined;
    const { items, total } = await this.repo.listUsers(
      restrictAgencyFilter(allowed, query.agencyId),
      query.page,
      query.pageSize,
      role,
    );
    return { items: items.map(toUserSummary), page: query.page, pageSize: query.pageSize, total };
  }

  async getUser({ user, grant }: Access, id: string) {
    const found = await this.repo.findUser(id);
    assertAgencyAccess(accessibleAgencyIds(user, grant.scope), found?.agencyId);
    return toUserSummary(found!);
  }
}

function toUserSummary(u: {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  active: boolean;
  agencyId: string | null;
  roles: { role: { code: string } }[];
}) {
  return { ...u, roles: u.roles.map((r) => r.role.code) };
}
