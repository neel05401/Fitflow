import React from 'react';
import { AlertCircle, CheckCircle2, Clock, PauseCircle } from 'lucide-react';
import type { MembershipStatus } from '../../shared/types';

export const StatusLabel: React.FC<{ status: MembershipStatus }> = ({ status }) => {
  if (status === 'active') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        Active
      </span>
    );
  }
  if (status === 'frozen') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 whitespace-nowrap">
        <PauseCircle className="h-3.5 w-3.5 shrink-0" />
        Frozen
      </span>
    );
  }
  if (status === 'pending_payment') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 whitespace-nowrap">
        <Clock className="h-3.5 w-3.5 shrink-0" />
        Pending Payment
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400 whitespace-nowrap">
      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
      Expired
    </span>
  );
};
