import { useEffect, useState } from 'react';
import type { Pace } from '../../server/project.ts';
import { duration, timeLeft, usualTime } from './estimate';

const SECOND = 1000;

function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), SECOND);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export const TimeLeft = ({ pace }: { pace: Pace }) => <>{timeLeft(pace, useNow())}</>;

/** The time left, and what that is based on. */
export function TimeDetails({ pace }: { pace: Pace }) {
  const now = useNow();
  return (
    <div className="flex flex-col gap-1">
      <p className="font-medium">{timeLeft(pace, now)}</p>
      <p className="text-muted-foreground">
        Started {duration((now - pace.started) / SECOND)} ago. Jobs like this take {usualTime(pace)}.
      </p>
      {pace.isGuess && (
        <p className="text-muted-foreground">This is a first guess. It gets better with every job they finish.</p>
      )}
    </div>
  );
}
