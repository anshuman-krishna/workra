import type { ActivityCategory, ActivityType } from './activity.ts';
import type { EventType } from './event.ts';
import type { Currency } from './money.ts';
import type { RoomRole } from './roles.ts';
import type { TaskStatus } from './task.ts';

export type UserRole = 'user' | 'admin';

export interface PublicUser {
  id: string;
  name: string;
  displayName: string;
  email: string;
  role: UserRole;
  billingDetails: string | null;
  createdAt: string;
}

export interface AuthResponse {
  user: PublicUser;
  accessToken: string;
}

export interface MeResponse {
  user: PublicUser;
  // whether this install has a language model configured for drafting text.
  drafting: boolean;
  // false for someone who is only ever a client. there is no timesheet to show them.
  keepsTime: boolean;
}

export interface Device {
  id: string;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string;
  current: boolean;
}

export interface PublicMember {
  id: string;
  displayName: string;
}

export interface RoomMember extends PublicMember {
  role: RoomRole;
  joinedAt: string;
}

export interface RoomBilling {
  hourlyRate: number | null;
  currency: Currency;
  taxPercent: number | null;
  clientDetails: string | null;
}

export interface PublicRoom {
  id: string;
  name: string;
  ownerId: string;
  role: RoomRole;
  memberCount: number;
  archived: boolean;
  createdAt: string;
  // null for anyone who isn't the owner.
  billing: RoomBilling | null;
}

export interface PendingInvite {
  id: string;
  role: RoomRole;
  expiresAt: string;
  createdAt: string;
}

// the code is only ever returned once, right after it is created.
export interface NewInvite extends PendingInvite {
  code: string;
  link: string;
}

export interface InvitePreview {
  roomName: string;
  ownerName: string;
  role: RoomRole;
}

export interface TaskRef {
  id: string;
  title: string;
  status: TaskStatus;
}

export interface PublicSession {
  id: string;
  roomId: string;
  user: PublicMember;
  startTime: string;
  endTime: string | null;
  duration: number | null;
  intent: string;
  summary: string | null;
  linkedTask: TaskRef | null;
  // null for a client, who isn't told.
  billable: boolean | null;
  source: 'timer' | 'manual';
  editedAt: string | null;
  createdAt: string;
}

export interface ActiveSessionResponse {
  session: PublicSession | null;
  serverTime: string;
}

export interface SessionChange {
  id: string;
  kind: 'created' | 'edited' | 'deleted';
  by: PublicMember;
  at: string;
  changes: Array<{ field: string; from: unknown; to: unknown }>;
}

export interface TimesheetEntry extends PublicSession {
  roomName: string;
  // the calendar day the entry started on, in the viewer's time zone.
  day: string;
}

export interface TimesheetResponse {
  from: string;
  to: string;
  tz: string;
  entries: TimesheetEntry[];
}

export interface PublicTask {
  id: string;
  roomId: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  assignee: PublicMember | null;
  dueDate: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicFile {
  id: string;
  roomId: string;
  name: string;
  mimeType: string;
  size: number;
  version: number;
  uploadedBy: PublicMember;
  createdAt: string;
}

export interface FileWithUrl extends PublicFile {
  downloadUrl: string;
  expiresAt: string;
}

export interface PublicActivity {
  id: string;
  type: ActivityType;
  category: ActivityCategory;
  title: string;
  subtitle: string | null;
  user: PublicMember;
  createdAt: string;
}

export interface MessageAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
}

export interface PublicMessage {
  id: string;
  roomId: string;
  content: string;
  sender: PublicMember;
  attachments: MessageAttachment[];
  createdAt: string;
}

export interface PublicEvent {
  id: string;
  roomId: string;
  title: string;
  description: string | null;
  type: EventType;
  date: string;
  createdBy: PublicMember;
  createdAt: string;
}

export interface CalendarDay {
  date: string;
  totalDuration: number;
  sessionCount: number;
  completedTaskCount: number;
}

export interface RoomCalendarResponse {
  days: CalendarDay[];
  events: PublicEvent[];
}

export interface DashboardCalendarDay {
  date: string;
  totalDuration: number;
  sessionCount: number;
  rooms: Array<{ roomId: string; roomName: string; totalDuration: number }>;
}

// everything one person ever logged in a room.
export interface PersonHours {
  user: PublicMember;
  totalDuration: number;
  sessionCount: number;
}

export interface NewsItem extends PublicActivity {
  roomId: string;
  roomName: string;
}

export interface TodayResponse {
  date: string;
  tz: string;
  // null for someone who keeps no time.
  sentence: string | null;
  entries: TimesheetEntry[];
  completedTasks: Array<{ id: string; roomId: string; roomName: string; title: string }>;
  // tracked time for each day of the current week, monday first.
  week: Array<{ date: string; totalDuration: number }>;
  // what other people did in your rooms lately, newest first.
  news: NewsItem[];
  upcoming: Array<{
    kind: 'event' | 'task';
    id: string;
    roomId: string;
    roomName: string;
    title: string;
    label: string;
    date: string;
  }>;
}

export interface DraftResponse {
  text: string;
}

export interface ReportTopTask {
  taskId: string;
  title: string;
  status: TaskStatus;
  totalDuration: number;
  sessionCount: number;
}

export interface ReportSession extends PublicSession {
  day: string;
  rate: number | null;
  amount: number | null;
}

export interface ReportBilling {
  currency: Currency;
  billableDuration: number;
  subtotal: number;
  taxPercent: number | null;
  tax: number;
  total: number;
  clientDetails: string | null;
  senderDetails: string | null;
}

export interface ReportResponse {
  room: { id: string; name: string };
  range: { from: string; to: string; tz: string; days: number };
  // set when the report is about one person's time.
  person: PublicMember | null;
  preparedBy: string;
  summary: {
    totalDuration: number;
    sessionCount: number;
    taskCompletedCount: number;
    activeDays: number;
    narrative: string;
  };
  topTasks: ReportTopTask[];
  sessions: ReportSession[];
  completedTasks: PublicTask[];
  // null when the room has no rate, or the viewer isn't the owner.
  billing: ReportBilling | null;
  generatedAt: string;
}

export interface ReportShare {
  id: string;
  from: string;
  to: string;
  // whose time it shows, null for everybody's.
  person: string | null;
  includeAmounts: boolean;
  createdAt: string;
  expiresAt: string;
  lastViewedAt: string | null;
  viewCount: number;
}

export interface NewReportShare extends ReportShare {
  url: string;
}

// what someone with a link sees: the report as it stood when the link was made, with
// internal ids left out.
export interface SharedReport {
  roomName: string;
  preparedBy: string;
  // missing in links made before a report could be about one person.
  person?: string | null;
  range: ReportResponse['range'];
  note: string;
  summary: Omit<ReportResponse['summary'], 'narrative'>;
  sessions: Array<{
    day: string;
    startTime: string;
    endTime: string;
    duration: number;
    who: string;
    intent: string;
    summary: string | null;
    task: string | null;
    billable: boolean | null;
    rate: number | null;
    amount: number | null;
  }>;
  completedTasks: Array<{ title: string; completedAt: string }>;
  billing: ReportBilling | null;
  generatedAt: string;
}

export interface SearchResult {
  kind: 'room' | 'task' | 'session' | 'file';
  id: string;
  roomId: string;
  roomName: string;
  title: string;
  // when the work was done or the file came in. null for things without a moment.
  at: string | null;
}

export interface AdminStats {
  userCount: number;
  roomCount: number;
  sessionCount: number;
  requestsSinceBoot: number;
  errorsSinceBoot: number;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

export interface AdminRoom {
  id: string;
  name: string;
  memberCount: number;
  createdAt: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pages: number;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}
