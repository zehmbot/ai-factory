import { useEffect } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { TooltipProvider } from '@/components/ui/tooltip';
import type { Project } from '../../server/project.ts';
import { useFactory } from './api';
import { AppSidebar } from './AppSidebar';
import { ArtRoom } from './ArtRoom';
import { waitsForYou } from './crew';
import { MeetingRoom } from './MeetingRoom';
import { NewProject } from './NewProject';
import { Office } from './Office';
import { Page } from './Page';
import { SETTINGS, useRoute } from './route';
import { SettingsPage } from './SettingsPage';
import { SoundRoom } from './SoundRoom';

const pickForMe = (projects: Project[]) => projects.find(waitsForYou) ?? projects[0];
/** The sidebar component remembers in this cookie whether it was folded. */
const wasFolded = document.cookie.includes('sidebar_state=false');

export function App() {
  const { snapshot, online } = useFactory();
  const route = useRoute();
  const projects = snapshot?.projects ?? [];
  const project = route.id ? projects.find((p) => p.id === route.id) : pickForMe(projects);
  const waiting = projects.filter(waitsForYou).length;
  const inSettings = `#${route.id}` === SETTINGS;

  useEffect(() => {
    document.title = waiting ? `(${waiting}) AI factory` : 'AI factory';
  }, [waiting]);

  let page = <NewProject />;
  if (!snapshot) page = <Page title="Opening the factory…">{null}</Page>;
  else if (inSettings) {
    page = <SettingsPage saved={snapshot.settings} canChooseFolder={snapshot.canChooseFolder} />;
  } else if (project) {
    const { art = [], screens = [], sounds } = project.build ?? {};
    let Room = Office;
    if (route.room === 'meeting') Room = MeetingRoom;
    else if (route.room === 'art' && art.length + screens.length > 0) Room = ArtRoom;
    else if (route.room === 'sound' && sounds?.length) Room = SoundRoom;
    page = <Room key={project.id} project={project} />;
  }

  return (
    <TooltipProvider>
      <SidebarProvider defaultOpen={!wasFolded} className="h-svh">
        <AppSidebar
          projects={projects}
          current={project}
          inSettings={inSettings}
          energy={snapshot?.energy ?? null}
        />
        <SidebarInset className="h-svh min-w-0 overflow-hidden">
          {!online && (
            <Alert variant="destructive" className="border-x-0 border-t-0">
              <AlertTitle>The factory is closed</AlertTitle>
              <AlertDescription>Start it again and this page will reconnect.</AlertDescription>
            </Alert>
          )}
          {page}
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
