import { pathToFileURL } from 'node:url';
import { connectDatabase, disconnectDatabase } from '../src/db/connect.js';
import { ActivityLog } from '../src/models/activity-log.model.js';
import { AuthSession } from '../src/models/auth-session.model.js';
import { FileModel } from '../src/models/file.model.js';
import { Membership } from '../src/models/membership.model.js';
import { Message } from '../src/models/message.model.js';
import { Room } from '../src/models/room.model.js';
import { Session } from '../src/models/session.model.js';
import { Task } from '../src/models/task.model.js';
import { User } from '../src/models/user.model.js';
import * as auth from '../src/services/auth.service.js';
import * as events from '../src/services/event.service.js';
import * as files from '../src/services/file.service.js';
import * as rooms from '../src/services/room.service.js';
import * as tasks from '../src/services/task.service.js';

// a made up freelancer, three made up clients, one she has finished with, and most of a year
// of work.
export const DEMO = { email: 'ines@example.com', password: 'demo-workspace' };

const MINUTE = 60_000;

const localDay = (offset: number, hour = 0, minute = 0) => {
  const d = new Date();
  d.setHours(hour, minute, 0, 0);
  d.setDate(d.getDate() + offset);
  return d;
};
const isoDay = (offset: number) => {
  const d = localDay(offset, 12);
  return new Date(d.getTime() - d.getTimezoneOffset() * MINUTE).toISOString().slice(0, 10);
};

// mongoose guards createdAt unless told otherwise.
const BACKDATE = { timestamps: false, overwriteImmutable: true };

interface Work {
  intent: string;
  summary?: string;
  task?: string;
  billable?: boolean;
}

interface Client {
  name: string;
  // days ago.
  since: number;
  until?: number;
  rate: number;
  taxPercent: number;
  details: string;
  tasks: Array<{ title: string; description?: string; done?: number; doing?: boolean; due?: number }>;
  work: Work[];
}

const clients: Client[] = [
  {
    name: 'Harbour ferries website',
    since: 62,
    rate: 6500,
    taxPercent: 23,
    details: 'Harbour Ferries Lda\nCais das Colunas 4\n1100-148 Lisboa',
    tasks: [
      { title: 'Booking flow on phones', done: -9 },
      { title: 'Timetable that staff can edit', done: -3, description: 'they change it twice a year, by hand, in a spreadsheet. import that.' },
      { title: 'Route map', doing: true, due: 4 },
      { title: 'Portuguese and English copy', due: 11 },
      { title: 'Move the domain over', due: 18, description: 'their old agency still holds the login. asked twice.' },
    ],
    work: [
      { intent: 'booking flow, date picker on small screens', task: 'Booking flow on phones', summary: 'native picker on phones, ours on desktop.' },
      { intent: 'call with Teresa about the winter timetable', billable: false },
      { intent: 'spreadsheet import for the timetable', task: 'Timetable that staff can edit', summary: 'reads their file as it is, including the merged cells.' },
      { intent: 'passenger types and prices', task: 'Booking flow on phones' },
      { intent: 'error messages when a sailing is full', task: 'Booking flow on phones', summary: 'offers the next two sailings instead of a dead end.' },
      { intent: 'draw the route map', task: 'Route map' },
      { intent: 'timetable edit screen', task: 'Timetable that staff can edit' },
      { intent: 'read the sea state feed', summary: 'updates every ten minutes. cache it, their server is slow.' },
      { intent: 'cancelled sailings on the front page', summary: 'big, red and gone again by itself.' },
      { intent: 'contrast and tab order on the booking pages', task: 'Booking flow on phones' },
      { intent: 'photos from the pier, cut and compressed', billable: false },
      { intent: 'fares for residents', task: 'Booking flow on phones', summary: 'needs a card number, checked at the gate.' },
    ],
  },
  {
    name: 'Kettle & Loom shop',
    since: 171,
    rate: 5800,
    taxPercent: 23,
    details: 'Kettle & Loom\nRua do Almada 210\n4050-032 Porto',
    tasks: [
      { title: 'Product photos on a plain background', done: -16 },
      { title: 'Shipping prices for the islands', done: -6 },
      { title: 'Gift wrapping as an option', doing: true, due: 2 },
      { title: 'Stock numbers from the till', due: 9 },
    ],
    work: [
      { intent: 'crop and level the new product photos', task: 'Product photos on a plain background', summary: '42 done, 6 need a new photo.' },
      { intent: 'shipping table for Madeira and the Azores', task: 'Shipping prices for the islands' },
      { intent: 'gift wrap checkbox and the note field', task: 'Gift wrapping as an option' },
      { intent: 'newsletter sign up in the footer' },
      { intent: 'look for what made the product page slow', summary: 'eleven fonts. now two.' },
      { intent: 'returns page', summary: 'took the wording from their paper form.' },
      { intent: 'fix the basket forgetting its contents', summary: 'the cookie expired after an hour. now two weeks.', billable: false },
    ],
  },
  {
    name: 'Norte physio booking',
    since: 94,
    rate: 7000,
    taxPercent: 0,
    details: 'Norte Fisioterapia\nAvenida da Boavista 1100\n4100-114 Porto',
    tasks: [
      { title: 'Reminder text the day before', done: -12 },
      { title: 'Two practitioners, one calendar', doing: true, due: 7 },
      { title: 'Export appointments for the accountant', due: 21 },
    ],
    work: [
      { intent: 'reminder messages, wording and timing', task: 'Reminder text the day before', summary: 'sent at 17:00, not after 20:00.' },
      { intent: 'overlapping appointments in the day view', task: 'Two practitioners, one calendar' },
      { intent: 'walk through the week with Rui', billable: false },
      { intent: 'cancel by replying to the reminder', task: 'Reminder text the day before' },
      { intent: 'holidays and lunch breaks in the day view', task: 'Two practitioners, one calendar' },
    ],
  },
  {
    name: 'Cooking school in Sintra',
    since: 310,
    until: 66,
    rate: 5200,
    taxPercent: 23,
    details: 'Cozinha da Serra\nRua Consiglieri Pedroso 16\n2710-550 Sintra',
    tasks: [
      { title: 'Course calendar', done: -150 },
      { title: 'Vouchers', done: -98 },
      { title: 'Hand over', done: -67 },
    ],
    work: [
      { intent: 'course pages from their printed leaflet', task: 'Course calendar' },
      { intent: 'sold out and waiting list', task: 'Course calendar', summary: 'people can leave a number.' },
      { intent: 'voucher as a pdf', task: 'Vouchers' },
      { intent: 'voucher codes at the checkout', task: 'Vouchers', summary: 'work once, expire after a year.' },
      { intent: 'recipe pages, print style' },
      { intent: 'call with the kitchen', billable: false },
      { intent: 'write down how to add a course', task: 'Hand over' },
    ],
  },
];

// weekday, start hour, start minute, length in minutes, which client. repeated every week
// with a little drift, so the calendar doesn't look stamped.
const WEEK: Array<[number, number, number, number, number]> = [
  [1, 9, 10, 95, 0], [1, 11, 5, 70, 1], [1, 14, 0, 130, 0],
  [2, 9, 0, 120, 0], [2, 13, 40, 85, 2], [2, 15, 30, 60, 1],
  [3, 9, 25, 150, 1], [3, 14, 10, 75, 0],
  [4, 8, 50, 110, 2], [4, 11, 0, 65, 0], [4, 14, 20, 140, 0],
  [5, 9, 15, 90, 1], [5, 11, 10, 50, 2],
];
// the ferries took over the hours the cooking school used to have.
const BEFORE: Record<number, number> = { 0: 3 };

// two weeks away in the summer, and a day off now and then.
const isDayOff = (daysAgo: number) =>
  (daysAgo > 128 && daysAgo < 143) || (daysAgo * 37) % 23 === 0;

export async function seed(): Promise<void> {
  if (await User.exists({})) throw new Error('this database already has people in it, not touching it');

  const { user: ines } = await auth.signup({ name: 'Ines Duarte', ...DEMO });
  await auth.updateProfile(ines.id, {
    displayName: 'Ines',
    billingDetails: 'Ines Duarte\nRua das Flores 12, 2 esq\n4050-262 Porto',
  });
  const { user: marta } = await auth.signup({ name: 'Marta Reis', email: 'marta@example.com', password: DEMO.password });
  const { user: teresa } = await auth.signup({ name: 'Teresa Pinho', email: 'teresa@example.com', password: DEMO.password });

  const made: Array<Client & { roomId: string; taskIds: Map<string, string>; next: number }> = [];
  for (const client of clients) {
    const { id: roomId } = await rooms.createRoom(ines.id, client.name);
    await rooms.updateRoom(ines.id, roomId, {
      hourlyRate: client.rate,
      taxPercent: client.taxPercent || null,
      clientDetails: client.details,
    });
    await Room.updateOne(
      { _id: roomId },
      { $set: { createdAt: localDay(-client.since, 8) } },
      BACKDATE,
    );

    const taskIds = new Map<string, string>();
    for (const t of client.tasks) {
      const task = await tasks.createTask(ines.id, roomId, {
        title: t.title,
        description: t.description,
        status: t.done === undefined ? (t.doing ? 'in_progress' : 'todo') : 'done',
        assignedTo: ines.id,
        dueDate: t.due === undefined ? null : isoDay(t.due),
      });
      taskIds.set(t.title, task.id);
      if (t.done !== undefined) {
        await Task.updateOne({ _id: task.id }, { $set: { completedAt: localDay(t.done, 16, 20) } });
      }
    }
    if (client.until) {
      await Room.updateOne({ _id: roomId }, { $set: { archivedAt: localDay(-client.until, 17) } });
    }
    made.push({ ...client, roomId, taskIds, next: 0 });
  }

  const log = (work: Work, room: (typeof made)[number], start: Date, minutes: number, userId = ines.id) => ({
    userId,
    roomId: room.roomId,
    startTime: start,
    endTime: new Date(start.getTime() + minutes * MINUTE),
    duration: minutes * MINUTE,
    intent: work.intent,
    summary: work.summary ?? null,
    linkedTaskId: work.task ? room.taskIds.get(work.task) : null,
    billable: work.billable ?? true,
    rate: room.rate,
  });

  const rows = [];
  for (let ago = 310; ago > 0; ago -= 1) {
    if (isDayOff(ago)) continue;
    const weekday = localDay(-ago, 12).getDay();
    for (const [day, hour, minute, length, client] of WEEK) {
      if (day !== weekday) continue;
      const room = made[client].since < ago ? made[BEFORE[client]] : made[client];
      if (!room || room.since < ago || (room.until ?? 0) > ago) continue;
      const drift = (ago * 7 + hour * 3) % 16;
      const work = room.work[room.next % room.work.length];
      room.next += 1;
      rows.push(log(work, room, localDay(-ago, hour, minute + drift), length - drift));
    }
  }
  const [harbour, kettle] = made;
  const hourAgo = new Date(Date.now() - 2.5 * 60 * MINUTE);
  rows.push(log({ intent: 'ferry icons for the route map', task: 'Route map', summary: 'three sizes, readable at the smallest.' }, harbour, hourAgo, 65));

  await rooms.joinRoom(marta.id, (await rooms.createInvite(ines.id, harbour.roomId, { role: 'collaborator', expiresInDays: 7 })).code);
  await rooms.joinRoom(teresa.id, (await rooms.createInvite(ines.id, harbour.roomId, { role: 'client', expiresInDays: 7 })).code);
  for (const offset of [-20, -13, -6]) {
    rows.push(log({ intent: 'translate the booking pages', task: 'Portuguese and English copy' }, harbour, localDay(offset, 10, 30), 100, marta.id));
  }
  await Session.insertMany(rows);
  for (const room of made) {
    await Membership.updateMany({ roomId: room.roomId }, { $set: { joinedAt: localDay(-room.since, 8) } });
  }
  await Membership.updateOne({ userId: marta.id }, { $set: { joinedAt: localDay(-22, 11) } });
  await Membership.updateOne({ userId: teresa.id }, { $set: { joinedAt: localDay(-21, 9) } });

  const day = (offset: number) => isoDay(offset);
  await events.createEvent(ines.id, harbour.roomId, { title: 'Show the map to Teresa', type: 'meeting', date: day(3) });
  await events.createEvent(ines.id, harbour.roomId, { title: 'Winter timetable goes live', type: 'milestone', date: day(12) });
  await events.createEvent(ines.id, kettle.roomId, { title: 'Last day to order before the holidays', type: 'deadline', date: day(6) });

  const chat: Array<[string, string, number, number]> = [
    [teresa.id, 'the crew tried the booking page on the ferry this morning. it worked, even with the bad signal.', -2, 9],
    [ines.id, 'good to hear. did anyone get stuck on the passenger types?', -2, 10],
    [teresa.id, 'one person asked where bicycles go.', -2, 10.4],
    [ines.id, 'fair. i will add bicycles as their own line.', -2, 11],
    [marta.id, 'english copy for the booking pages is in the files tab, second version.', -1, 15],
    [teresa.id, 'can the map show the pier numbers?', -1, 16.2],
  ];
  await Message.insertMany(
    chat.map(([senderId, content, offset, hour]) => ({
      senderId,
      content,
      roomId: harbour.roomId,
      createdAt: localDay(offset, Math.floor(hour), Math.round((hour % 1) * 60)),
    })),
  );

  const upload = async (ago: number, userId: string, name: string, text: string) => {
    const { id } = await files.uploadFile(userId, harbour.roomId, { name, buffer: Buffer.from(text) });
    await FileModel.updateOne({ _id: id }, { $set: { createdAt: localDay(-ago, 15) } }, BACKDATE);
  };
  await upload(12, teresa.id, 'winter timetable.csv', 'route,departs,arrives\nCais do Sodre to Cacilhas,07:10,07:20\nCais do Sodre to Cacilhas,07:30,07:40\n');
  await upload(8, marta.id, 'booking copy en.md', '# booking\n\nwhere are you going?\n');
  await upload(1, marta.id, 'booking copy en.md', '# booking\n\nwhere to, and when?\n\nbicycles travel free outside rush hour.\n');

  // the services just wrote a burst of "today" into the log. replace it with the history
  // the rows above describe.
  await ActivityLog.deleteMany({});
  await ActivityLog.insertMany([
    ...rows.map((r) => ({
      userId: r.userId,
      roomId: r.roomId,
      type: 'session_completed',
      metadata: { intent: r.intent, duration: r.duration },
      createdAt: r.endTime,
    })),
    ...made.flatMap((room) => [
      { userId: ines.id, roomId: room.roomId, type: 'room_created', metadata: { name: room.name }, createdAt: localDay(-room.since, 8) },
      ...room.tasks.flatMap((t) =>
        t.done === undefined
          ? []
          : [{ userId: ines.id, roomId: room.roomId, type: 'task_completed', metadata: { title: t.title }, createdAt: localDay(t.done, 16, 20) }],
      ),
    ]),
    { userId: marta.id, roomId: harbour.roomId, type: 'room_joined', createdAt: localDay(-22, 11) },
    { userId: teresa.id, roomId: harbour.roomId, type: 'room_joined', createdAt: localDay(-21, 9) },
    { userId: marta.id, roomId: harbour.roomId, type: 'file_versioned', metadata: { name: 'booking copy en.md', version: 2 }, createdAt: localDay(-1, 15) },
  ]);

  // signing up signed all three of them in. nobody is.
  await AuthSession.deleteMany({});
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await connectDatabase();
  await seed();
  await disconnectDatabase();
  console.log(`seeded. sign in as ${DEMO.email} with "${DEMO.password}"`);
}
