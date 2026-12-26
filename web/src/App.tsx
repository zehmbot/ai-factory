import { useEffect } from 'react';
import type { Project } from '../../server/project.ts';
import { useFactory } from './api';
import { needsYou } from './crew';
import { MeetingRoom } from './MeetingRoom';
import { NewProject } from './NewProject';
import { Office } from './Office';
import { SETTINGS, useRoute } from './route';
import { SettingsPage } from './SettingsPage';
import { Sidebar } from './Sidebar';

const pickForMe = (projects: Project[]) => projects.find(needsYou) ?? projects[0];

export function App() {
  const { snapshot, online } = useFactory();
  const route = useRoute();
  const projects = snapshot?.projects ?? [];
  const project = route.id ? projects.find((p) => p.id === route.id) : pickForMe(projects);
  const waiting = projects.filter(needsYou).length;

  useEffect(() => {
    document.title = waiting ? `(${waiting}) AI factory` : 'AI factory';
  }, [waiting]);

  const inSettings = `#${route.id}` === SETTINGS;

  let page = <NewProject />;
  if (!snapshot) page = <p className="quiet">Opening the factory…</p>;
  else if (inSettings) {
    page = <SettingsPage saved={snapshot.settings} canChooseFolder={snapshot.canChooseFolder} />;
  } else if (project) {
    const Room = route.inMeeting ? MeetingRoom : Office;
    page = <Room key={project.id} project={project} />;
  }

  return (
    <div className="app">
      <Sidebar
        projects={projects}
        current={project}
        inMeeting={route.inMeeting}
        inSettings={inSettings}
        energy={snapshot?.energy ?? null}
      />
      <main>
        {!online && (
          <p className="notice" role="alert">
            The factory is closed. Start it again and this page will reconnect.
          </p>
        )}
        {page}
      </main>
    </div>
  );
}
