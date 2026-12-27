import {
  BellRing,
  Check,
  Gamepad2,
  Globe,
  LoaderCircle,
  Moon,
  OctagonX,
  Plus,
  Settings,
  Sun,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Progress } from '@/components/ui/progress';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';
import { cn } from '@/lib/utils';
import type { Kind } from '../../server/crews.ts';
import type { Energy, Project } from '../../server/project.ts';
import { clock, needsYou, shortStatus, stopOf, WHY_STOPPED, type Status } from './crew';
import { NEW_PROJECT, officeOf, roomThatNeedsYou, SETTINGS } from './route';
import { isDark, setDark } from './theme';

type Props = {
  projects: Project[];
  current: Project | undefined;
  inSettings: boolean;
  energy: Energy | null;
};

export const KIND_ICONS: Record<Kind, LucideIcon> = { web: Globe, game: Gamepad2 };

const URGENT = 'bg-primary text-primary-foreground';
const STATUS: Record<Status, { Icon: LucideIcon; look: string }> = {
  'Needs you': { Icon: BellRing, look: URGENT },
  Working: { Icon: LoaderCircle, look: 'text-muted-foreground [&>svg]:animate-spin motion-reduce:[&>svg]:animate-none' },
  Stopped: { Icon: OctagonX, look: 'bg-destructive text-background' },
  Finished: { Icon: Check, look: 'text-muted-foreground' },
};

/** Folds to a strip of icons on wide screens, and slides in on narrow ones. */
export function AppSidebar({ projects, current, inSettings, energy }: Props) {
  const { setOpenMobile } = useSidebar();
  useEffect(() => {
    const close = () => setOpenMobile(false);
    addEventListener('hashchange', close);
    return () => removeEventListener('hashchange', close);
  }, [setOpenMobile]);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex h-10 items-center gap-2 overflow-hidden px-1 text-sm font-semibold whitespace-nowrap">
          <img src="/clawd.svg" alt="" className="size-6 shrink-0" />
          <span className="group-data-[collapsible=icon]:hidden">AI factory</span>
        </div>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip="New project"
              className="bg-foreground text-background hover:bg-foreground/85 hover:text-background active:bg-foreground active:text-background"
              render={<a href={NEW_PROJECT} />}
            >
              <Plus />
              <span>New project</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {projects.length > 0 && (
          <SidebarGroup>
            <SidebarGroupLabel>Projects</SidebarGroupLabel>
            <nav aria-label="Projects">
              <SidebarMenu>
                {projects.map((p) => (
                  <ProjectItem key={p.id} project={p} isCurrent={p === current && !inSettings} />
                ))}
              </SidebarMenu>
            </nav>
          </SidebarGroup>
        )}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <ThemeItem />
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip="Settings"
              isActive={inSettings}
              aria-current={inSettings ? 'page' : undefined}
              render={<a href={SETTINGS} />}
            >
              <Settings />
              <span>Settings</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        {energy && <EnergyBar {...energy} />}
      </SidebarFooter>
    </Sidebar>
  );
}

function ThemeItem() {
  const [dark, setShown] = useState(isDark);
  const label = dark ? 'Light mode' : 'Dark mode';
  const change = () => {
    setDark(!dark);
    setShown(!dark);
  };
  return (
    <SidebarMenuItem>
      <SidebarMenuButton tooltip={label} onClick={change}>
        {dark ? <Sun /> : <Moon />}
        <span>{label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function ProjectItem({ project, isCurrent }: { project: Project; isCurrent: boolean }) {
  const status = shortStatus(project);
  const stop = stopOf(project);
  const news = stop ? `stopped, ${WHY_STOPPED[stop.reason].toLowerCase()}` : status.toLowerCase();
  const KindIcon = KIND_ICONS[project.kind];
  const { Icon, look } = STATUS[status];
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        tooltip={`${project.name}: ${news}`}
        isActive={isCurrent}
        aria-current={isCurrent ? 'page' : undefined}
        className="pr-8"
        render={<a href={needsYou(project) ? roomThatNeedsYou(project) : officeOf(project.id)} />}
      >
        <KindIcon className={cn(isCurrent && 'text-clawd')} />
        <span>{project.name}</span>
      </SidebarMenuButton>
      <span
        className={cn(
          'pointer-events-none absolute top-1.5 right-1.5 grid size-5 place-items-center [&>svg]:size-3.5',
          'group-data-[collapsible=icon]:-top-0.5 group-data-[collapsible=icon]:-right-0.5 group-data-[collapsible=icon]:size-3.5 group-data-[collapsible=icon]:[&>svg]:size-2.5',
          look,
        )}
      >
        <Icon />
        <span className="sr-only">{news}</span>
      </span>
    </SidebarMenuItem>
  );
}

function EnergyBar({ left, resetsAt }: Energy) {
  const percent = Math.round(left * 100);
  const refill = resetsAt ? `Refills ${clock(resetsAt)}` : '';
  return (
    <div className="flex flex-col gap-2 border-t px-2 pt-3 pb-1 text-xs group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:px-0">
      <div className="flex items-center gap-1.5 group-data-[collapsible=icon]:flex-col">
        <Zap className="size-3.5 text-clawd" />
        <span className="flex-1 group-data-[collapsible=icon]:hidden">Claude plan</span>
        <span className="font-medium tabular-nums">{percent}%</span>
      </div>
      <Progress
        value={percent}
        aria-label={`Claude plan left. ${refill}`}
        className="group-data-[collapsible=icon]:hidden"
      />
      <span className="text-muted-foreground group-data-[collapsible=icon]:hidden">{refill}</span>
    </div>
  );
}
