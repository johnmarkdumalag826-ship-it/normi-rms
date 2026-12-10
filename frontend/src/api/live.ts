import { useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { API_URL, getToken } from './client';

/** What the server says changed (requirement 7). The message holds no private data: the page reloads it through the API. */
export type LiveTopic = 'research' | 'versions' | 'comments' | 'schedules' | 'notifications';

const topics: LiveTopic[] = ['research', 'versions', 'comments', 'schedules', 'notifications'];

/**
 * Keeps one live connection to the server while someone is signed in, and calls `onChange(topic)`
 * when that kind of data changed, so the screen updates within a second or two without a refresh.
 * `sessionKey` must change when the person or their active role changes: the connection then
 * reconnects with the new sign-in token. Several changes close together are reloaded once.
 */
export function useLiveUpdates(sessionKey: string | null, onChange: (topic: LiveTopic) => void) {
  const handler = useRef(onChange);
  handler.current = onChange;

  useEffect(() => {
    const token = getToken();
    if (!sessionKey || !token) return;

    const socket = io(API_URL.replace(/\/api\/?$/, ''), {
      auth: { token },
      transports: ['websocket', 'polling'],
    });

    const timers = new Map<LiveTopic, ReturnType<typeof setTimeout>>();
    const schedule = (topic: LiveTopic) => {
      clearTimeout(timers.get(topic));
      timers.set(topic, setTimeout(() => handler.current(topic), 250));
    };

    topics.forEach(topic => socket.on(`${topic}:changed`, () => schedule(topic)));
    // After the connection drops and comes back, things may have changed in between: reload all.
    let connectedBefore = false;
    socket.on('connect', () => {
      if (connectedBefore) topics.forEach(schedule);
      connectedBefore = true;
    });

    return () => {
      timers.forEach(t => clearTimeout(t));
      socket.disconnect();
    };
  }, [sessionKey]);
}
