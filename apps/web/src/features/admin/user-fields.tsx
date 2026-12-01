'use client';

import { ROLE_CODES, ROLE_LABELS, type RoleCode, rolesRequireHomeAgency } from '@cecaw/shared';
import { Select } from '@/components/ui/form-controls';
import { Label } from '@/components/ui/label';
import type { AgencyOption } from './api';

/** Rôles (cases à cocher, 3 au plus). */
export function RolesField({
  value,
  onChange,
}: {
  value: RoleCode[];
  onChange: (roles: RoleCode[]) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="text-cecaw-gray-900 mb-1 text-sm font-medium">Rôles</legend>
      <div className="grid gap-1 sm:grid-cols-2">
        {ROLE_CODES.map((r) => (
          <label key={r} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={value.includes(r)}
              onChange={(e) =>
                onChange(e.target.checked ? [...value, r] : value.filter((x) => x !== r))
              }
            />
            {ROLE_LABELS[r]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Agence de rattachement et périmètre (le rattachement fait toujours partie du périmètre). */
export function ScopeFields({
  agencies,
  roles,
  agencyId,
  scopeAgencyIds,
  onChange,
}: {
  agencies: AgencyOption[];
  roles: RoleCode[];
  agencyId: string | null;
  scopeAgencyIds: string[];
  onChange: (v: { agencyId: string | null; scopeAgencyIds: string[] }) => void;
}) {
  const homeRequired = rolesRequireHomeAgency(roles);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <Label htmlFor="adm-home">Agence de rattachement</Label>
        <Select
          id="adm-home"
          value={agencyId ?? ''}
          onChange={(e) => {
            const next = e.target.value || null;
            onChange({
              agencyId: next,
              scopeAgencyIds:
                next && !scopeAgencyIds.includes(next) ? [...scopeAgencyIds, next] : scopeAgencyIds,
            });
          }}
        >
          <option value="">Aucune (profil transverse)</option>
          {agencies.map((a) => (
            <option key={a.id} value={a.id}>
              {a.code} — {a.name}
            </option>
          ))}
        </Select>
        {homeRequired && !agencyId && (
          <p className="text-status-warning text-xs">
            Ce rôle exige une agence de rattachement (droits limités à sa propre agence).
          </p>
        )}
      </div>
      <fieldset className="flex flex-col gap-1">
        <legend className="text-cecaw-gray-900 mb-1 text-sm font-medium">
          Périmètre (agences accessibles)
        </legend>
        <div className="grid gap-1 sm:grid-cols-2">
          {agencies.map((a) => (
            <label key={a.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={scopeAgencyIds.includes(a.id)}
                disabled={a.id === agencyId}
                onChange={(e) =>
                  onChange({
                    agencyId,
                    scopeAgencyIds: e.target.checked
                      ? [...scopeAgencyIds, a.id]
                      : scopeAgencyIds.filter((x) => x !== a.id),
                  })
                }
              />
              {a.code} — {a.name}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
