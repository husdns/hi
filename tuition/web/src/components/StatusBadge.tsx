import { AlarmClock, CheckCircle2, CircleDashed, Clock, Hourglass, PauseCircle, PlayCircle, Archive } from 'lucide-react';
import { Badge } from './ui';
import { INST_LABEL, type InstState } from '../lib/format';
import type { StudentStatus } from '../lib/api';

export function StudentStatusBadge({ status, archived }: { status: StudentStatus; archived?: boolean }) {
  if (archived) return <Badge tone="muted" icon={<Archive className="size-3.5" />}>مؤرشف</Badge>;
  if (status === 'active') return <Badge tone="ok" icon={<PlayCircle className="size-3.5" />}>نشط</Badge>;
  if (status === 'stopped') return <Badge tone="warn" icon={<PauseCircle className="size-3.5" />}>متوقف</Badge>;
  return <Badge tone="info" icon={<CheckCircle2 className="size-3.5" />}>مكتمل</Badge>;
}

export function InstBadge({ state }: { state: InstState }) {
  const map = {
    paid: { tone: 'ok', icon: <CheckCircle2 className="size-3.5" /> },
    partial: { tone: 'gold', icon: <CircleDashed className="size-3.5" /> },
    today: { tone: 'warn', icon: <AlarmClock className="size-3.5" /> },
    overdue: { tone: 'bad', icon: <Hourglass className="size-3.5" /> },
    upcoming: { tone: 'muted', icon: <Clock className="size-3.5" /> },
  } as const;
  return <Badge tone={map[state].tone} icon={map[state].icon}>{INST_LABEL[state]}</Badge>;
}
