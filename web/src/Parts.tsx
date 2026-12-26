import type { ReactNode } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export type Part = { name: string; content: ReactNode };

/** Shows one part at a time, so a long text fits on the screen. */
export const Parts = ({ parts }: { parts: Part[] }) => (
  <Tabs defaultValue={parts[0]!.name} className="min-h-0 flex-1 gap-4">
    <div className="overflow-x-auto overflow-y-hidden border-b px-4 pb-1">
      <TabsList variant="line" className="-ml-1.5 gap-2">
        {parts.map(({ name }) => (
          <TabsTrigger key={name} value={name} className="after:bg-primary">
            {name}
          </TabsTrigger>
        ))}
      </TabsList>
    </div>
    {parts.map(({ name, content }) => (
      <TabsContent key={name} value={name} className="flex min-h-0 flex-col gap-4 overflow-y-auto px-4 pb-1">
        {content}
      </TabsContent>
    ))}
  </Tabs>
);
