import { MISSION_STATUS_LABELS, type MissionStatus } from '@cecaw/shared';
import { Badge, type BadgeTone } from '@/components/ui/badge';

const TONE: Record<MissionStatus, BadgeTone> = {
  DRAFT: 'neutral',
  PLANNED: 'neutral',
  DECLARED: 'info',
  ASSIGNED: 'info',
  ACCEPTED: 'info',
  IN_PROGRESS: 'warning',
  REPORT_SUBMITTED: 'success',
  CLOSED: 'success',
  POSTPONED: 'warning',
  CANCELLED: 'danger',
};

export function MissionStatusBadge({ status, late }: { status: MissionStatus; late?: boolean }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Badge tone={TONE[status]}>{MISSION_STATUS_LABELS[status]}</Badge>
      {late && <Badge tone="danger">En retard</Badge>}
    </span>
  );
}
