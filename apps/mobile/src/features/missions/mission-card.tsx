import {
  MISSION_STATUS_LABELS,
  type MissionSummary,
  doualaTime,
  formatDateDouala,
} from '@cecaw/shared';
import { Link } from 'react-router-dom';

const TONE: Record<string, string> = {
  ASSIGNED: 'bg-cecaw-blue-50 text-cecaw-blue-900',
  ACCEPTED: 'bg-cecaw-blue-50 text-cecaw-blue-900',
  DECLARED: 'bg-cecaw-blue-50 text-cecaw-blue-900',
  IN_PROGRESS: 'bg-cecaw-yellow-50 text-status-warning',
  REPORT_SUBMITTED: 'bg-green-50 text-status-success',
  CLOSED: 'bg-green-50 text-status-success',
  POSTPONED: 'bg-cecaw-yellow-50 text-status-warning',
  CANCELLED: 'bg-cecaw-gray-100 text-cecaw-gray-700',
};

export function MissionCard({
  mission,
  showDate = false,
}: {
  mission: MissionSummary;
  showDate?: boolean;
}) {
  return (
    <Link
      to={`/missions/${mission.id}`}
      className="border-cecaw-gray-300 active:bg-cecaw-blue-50 flex flex-col gap-1 rounded-lg border bg-white p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-cecaw-blue-900 font-mono text-sm font-semibold">
          {mission.scheduledStartAt ? doualaTime(mission.scheduledStartAt) : '—'}
          {showDate && mission.scheduledStartAt && (
            <span className="text-cecaw-gray-700 ml-2 font-sans font-normal">
              {formatDateDouala(mission.scheduledStartAt)}
            </span>
          )}
        </span>
        <span className="flex gap-1">
          {mission.late && (
            <span className="text-status-danger rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold">
              En retard
            </span>
          )}
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[mission.status] ?? ''}`}
          >
            {MISSION_STATUS_LABELS[mission.status]}
          </span>
        </span>
      </div>
      <div className="font-semibold">{mission.target.label}</div>
      <div className="text-cecaw-gray-700 text-sm">
        {mission.missionType.name}
        {mission.spontaneous && ' · sortie spontanée'}
      </div>
    </Link>
  );
}
