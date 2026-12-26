import type { ReactNode } from 'react';
import { Separator } from '@/components/ui/separator';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { cn } from '@/lib/utils';

type Props = {
  title: string;
  description?: string;
  actions?: ReactNode;
  /** Something the user should know before anything else on the page. */
  notice?: ReactNode;
  className?: string;
  children: ReactNode;
};

/** One slim bar with the title and what can be done here, and the content below it. */
export const Page = ({ title, description, actions, notice, className, children }: Props) => (
  <>
    <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="h-5 self-center!" />
      <div className="min-w-0 flex-1 basis-48">
        <h1 className="truncate text-sm font-semibold">{title}</h1>
        {description && (
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
    {notice}
    <div className={cn('min-h-0 flex-1 overflow-y-auto p-4', className)}>{children}</div>
  </>
);
