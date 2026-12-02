import { grantedScope, type LoanRecord } from '@cecaw/shared';
import { GuaranteeForm, type GuaranteeFormKind } from '@cecaw/ui';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSession } from '@/features/auth/use-session';
import { declareGuaranteeOffline } from '@/offline/execution';
import { browserDevice } from '@/services/device';

/**
 * Déclaration terrain d'une garantie ou d'une caution depuis la fiche crédit (D-041) : relevé
 * GPS ponctuel à la demande, mise en file chiffrée, suivi sur l'écran Synchro jusqu'à la
 * confirmation du serveur (jamais de succès affiché avant).
 */
export function useDeclareGuarantee() {
  const { data: session } = useSession();
  const navigate = useNavigate();
  const canDeclare = !!grantedScope(session?.user.permissions ?? [], 'guarantee', 'create');
  const [target, setTarget] = useState<{ kind: GuaranteeFormKind; loan: LoanRecord } | null>(null);
  const open = (kind: GuaranteeFormKind) => (loan: LoanRecord) => setTarget({ kind, loan });
  const form = target ? (
    <GuaranteeForm
      key={`${target.kind}:${target.loan.id}`}
      kind={target.kind}
      loanLabel={`Dossier ${target.loan.sourceLoanId}`}
      allowGps
      onCapture={async () => {
        const r = await browserDevice.capturePositionOnce();
        return 'gps' in r ? r.gps : undefined;
      }}
      onCancel={() => setTarget(null)}
      onSave={async (payload) => {
        await declareGuaranteeOffline(
          target.loan.id,
          `Dossier ${target.loan.sourceLoanId}`,
          payload,
        );
        setTarget(null);
        navigate('/sync');
      }}
    />
  ) : null;
  return {
    onAddGuarantee: canDeclare ? open('GUARANTEE') : undefined,
    onAddGuarantor: canDeclare ? open('GUARANTOR') : undefined,
    form,
  };
}
