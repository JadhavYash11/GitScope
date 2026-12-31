import { Clock } from "lucide-react";

interface PlannedNoticeProps {
  title: string;
  phase: string;
  description: string;
  capabilities: string[];
}

export function PlannedNotice({ title, phase, description, capabilities }: PlannedNoticeProps) {
  return (
    <div className="mx-auto max-w-2xl py-16">
      <div className="card p-8">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-surface-muted px-3 py-1 text-xs font-medium text-muted">
          <Clock className="h-3.5 w-3.5" />
          Planned · {phase}
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{description}</p>
        <div className="mt-6 rounded-lg border border-border bg-surface-muted/50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
            What will be powered by real repository data
          </p>
          <ul className="mt-3 space-y-2 text-sm text-foreground/90">
            {capabilities.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="mt-5 text-xs text-muted">
          No placeholder charts or simulated metrics are displayed in GitScope. This view will
          activate as its deterministic analysis engine module is completed.
        </p>
      </div>
    </div>
  );
}
