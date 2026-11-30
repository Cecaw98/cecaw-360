import {
  ACTION_STATUS_LABELS,
  ACTION_TYPE_LABELS,
  type ActionSummary,
  formatDateTimeDouala,
} from '@cecaw/shared';
import { Link } from 'react-router-dom';

const TONE: Record<string, string> = {
  OPEN: 'bg-cecaw-blue-50 text-cecaw-blue-900',
  IN_PROGRESS: 'bg-cecaw-yellow-50 text-status-warning',
  OVERDUE: 'bg-red-50 text-status-danger',
  COMPLETED: 'bg-green-50 text-status-success',
  VERIFIED: 'bg-green-50 text-status-success',
  CLOSED: 'bg-cecaw-gray-100 text-cecaw-gray-700',
};

export function ActionCard({ action }: { action: ActionSummary }) {
  return (
    <Link
      to={`/actions/${action.id}`}
      className="border-cecaw-gray-300 active:bg-cecaw-blue-50 flex flex-col gap-1 rounded-lg border bg-white p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-cecaw-blue-900 text-sm font-semibold">
          {ACTION_TYPE_LABELS[action.actionType]}
        </span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[action.status]}`}>
          {ACTION_STATUS_LABELS[action.status]}
        </span>
      </div>
      <div className="text-sm">{action.description}</div>
      <div className="text-cecaw-gray-700 text-xs">
        Échéance : {formatDateTimeDouala(action.dueAt)}
        {action.clientLabel ? ` · ${action.clientLabel}` : ''}
        {action.escalatedAt ? ' · escaladée' : ''}
      </div>
    </Link>
  );
}
