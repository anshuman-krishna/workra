import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import type {
  ActiveSessionResponse,
  ActivityCategory,
  DashboardCalendarDay,
  Device,
  DraftResponse,
  InvitePreview,
  MeResponse,
  PendingInvite,
  PersonHours,
  PublicActivity,
  PublicFile,
  PublicMessage,
  PublicRoom,
  PublicSession,
  PublicTask,
  ReportResponse,
  ReportShare,
  RoomCalendarResponse,
  RoomMember,
  SessionChange,
  TimesheetResponse,
  TodayResponse,
} from '@workra/shared';
import { toast } from 'sonner';
import { api, LONG, messageOf, query } from './api';
import { zone } from './format';

// everything about you is under ['me'] and everything in a room under ['room', id], so a
// push from the server can invalidate the right half without knowing the details.
export const meQuery = queryOptions({
  queryKey: ['me', 'account'],
  queryFn: () => api<MeResponse>('GET', '/users/me'),
});

export const timerQuery = queryOptions({
  queryKey: ['me', 'timer'],
  queryFn: async () => {
    const { session, serverTime } = await api<ActiveSessionResponse>('GET', '/sessions/active');
    // laptops are often a minute off. count from the server's clock.
    return { session, skew: Date.parse(serverTime) - Date.now() };
  },
});

export const todayQuery = queryOptions({
  queryKey: ['me', 'today'],
  queryFn: () => api<TodayResponse>('GET', `/users/me/today${query({ tz: zone() })}`),
});

export const timesheetQuery = (from: string, to: string) =>
  queryOptions({
    queryKey: ['me', 'timesheet', from, to],
    queryFn: () =>
      api<TimesheetResponse>('GET', `/users/me/timesheet${query({ from, to, tz: zone() })}`),
  });

export const myCalendarQuery = (from: string, to: string) =>
  queryOptions({
    queryKey: ['me', 'calendar', from, to],
    queryFn: async () =>
      (
        await api<{ days: DashboardCalendarDay[] }>(
          'GET',
          `/users/me/calendar${query({ from, to, tz: zone() })}`,
        )
      ).days,
  });

export const devicesQuery = queryOptions({
  queryKey: ['me', 'devices'],
  queryFn: async () => (await api<{ devices: Device[] }>('GET', '/users/me/devices')).devices,
});

export const roomsQuery = queryOptions({
  queryKey: ['me', 'rooms'],
  queryFn: async () => (await api<{ rooms: PublicRoom[] }>('GET', '/rooms')).rooms,
});

export const roomQuery = (id: string) =>
  queryOptions({
    queryKey: ['room', id, 'room'],
    queryFn: async () => (await api<{ room: PublicRoom }>('GET', `/rooms/${id}`)).room,
  });

export const membersQuery = (id: string) =>
  queryOptions({
    queryKey: ['room', id, 'members'],
    queryFn: async () =>
      (await api<{ members: RoomMember[] }>('GET', `/rooms/${id}/members`)).members,
  });

export const invitesQuery = (id: string) =>
  queryOptions({
    queryKey: ['room', id, 'invites'],
    queryFn: async () =>
      (await api<{ invites: PendingInvite[] }>('GET', `/rooms/${id}/invites`)).invites,
  });

export const sessionsQuery = (id: string) =>
  queryOptions({
    queryKey: ['room', id, 'sessions'],
    queryFn: async () =>
      (await api<{ sessions: PublicSession[] }>('GET', `/rooms/${id}/sessions?limit=200`)).sessions,
  });

// one day of a room, as the clock here has it.
export const daySessionsQuery = (id: string, day: string) =>
  queryOptions({
    queryKey: ['room', id, 'sessions', day],
    queryFn: async () => {
      const from = new Date(`${day}T00:00`).toISOString();
      const to = new Date(`${day}T23:59:59.999`).toISOString();
      return (
        await api<{ sessions: PublicSession[] }>(
          'GET',
          `/rooms/${id}/sessions${query({ from, to, limit: 200 })}`,
        )
      ).sessions.reverse();
    },
  });

export const hoursQuery = (id: string) =>
  queryOptions({
    queryKey: ['room', id, 'hours'],
    queryFn: async () => (await api<{ hours: PersonHours[] }>('GET', `/rooms/${id}/hours`)).hours,
  });

export const changesQuery = (sessionId: string) =>
  queryOptions({
    queryKey: ['me', 'changes', sessionId],
    queryFn: async () =>
      (await api<{ changes: SessionChange[] }>('GET', `/sessions/${sessionId}/changes`)).changes,
  });

export const tasksQuery = (id: string) =>
  queryOptions({
    queryKey: ['room', id, 'tasks'],
    queryFn: async () => (await api<{ tasks: PublicTask[] }>('GET', `/rooms/${id}/tasks`)).tasks,
  });

export const taskTimeQuery = (roomId: string, taskId: string) =>
  queryOptions({
    queryKey: ['room', roomId, 'task-time', taskId],
    queryFn: async () =>
      (await api<{ sessions: PublicSession[] }>('GET', `/tasks/${taskId}/sessions`)).sessions,
  });

export const filesQuery = (id: string) =>
  queryOptions({
    queryKey: ['room', id, 'files'],
    queryFn: async () => (await api<{ files: PublicFile[] }>('GET', `/rooms/${id}/files`)).files,
  });

export const versionsQuery = (fileId: string) =>
  queryOptions({
    queryKey: ['file', fileId, 'versions'],
    queryFn: async () =>
      (await api<{ versions: PublicFile[] }>('GET', `/files/${fileId}/versions`)).versions,
  });

export const activityQuery = (id: string, limit: number, category?: ActivityCategory) =>
  queryOptions({
    queryKey: ['room', id, 'activity', limit, category],
    queryFn: async () =>
      (
        await api<{ activity: PublicActivity[] }>(
          'GET',
          `/rooms/${id}/activity${query({ limit, category })}`,
        )
      ).activity,
  });

export const fetchMessages = async (id: string, before?: string) =>
  (await api<{ messages: PublicMessage[] }>('GET', `/rooms/${id}/messages${query({ before, limit: 40 })}`))
    .messages;

export const roomCalendarQuery = (id: string, from: string, to: string) =>
  queryOptions({
    queryKey: ['room', id, 'calendar', from, to],
    queryFn: () =>
      api<RoomCalendarResponse>('GET', `/rooms/${id}/calendar${query({ from, to, tz: zone() })}`),
  });

export const reportQuery = (id: string, from: string, to: string, userId?: string) =>
  queryOptions({
    queryKey: ['room', id, 'report', from, to, userId],
    queryFn: async () =>
      (
        await api<{ report: ReportResponse }>(
          'GET',
          `/rooms/${id}/report${query({ from, to, tz: zone(), userId })}`,
        )
      ).report,
  });

export const sharesQuery = (id: string) =>
  queryOptions({
    queryKey: ['room', id, 'shares'],
    queryFn: async () => (await api<{ shares: ReportShare[] }>('GET', `/rooms/${id}/shares`)).shares,
  });

export const invitePreviewQuery = (code: string) =>
  queryOptions({
    queryKey: ['invite', code],
    queryFn: async () =>
      (await api<{ invite: InvitePreview }>('POST', '/rooms/join/preview', { code })).invite,
    retry: false,
  });

export const draftText = async (path: string, body?: unknown) =>
  (await api<DraftResponse>('POST', path, body, LONG)).text;

// a change you make yourself refreshes everything on screen. it's a handful of small
// requests, and it can't miss one.
export function useAction<Input = void, Output = unknown>(
  run: (input: Input) => Promise<Output>,
  options: {
    done?: string | ((output: Output) => void);
    // for dialogs, which show the error themselves. a toast would be behind them.
    quiet?: boolean;
  } = {},
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: async (output) => {
      if (typeof options.done === 'string') toast(options.done);
      else options.done?.(output);
      await client.invalidateQueries();
    },
    onError: (err) => {
      if (!options.quiet) toast.error(messageOf(err));
    },
  });
}
