import type { CreateEventInput, ListEventsQuery, PublicEvent } from '@workra/shared';
import { can } from '@workra/shared';
import { EventModel, type IEvent } from '../models/event.model.js';
import { tellRoom } from '../realtime/emit.js';
import { forbidden, notFound } from '../utils/errors.js';
import { assertCan, toId } from './access.js';
import * as activityLog from './activity-log.service.js';
import { loadPeople } from './people.js';

async function toPublicEvents(events: IEvent[]): Promise<PublicEvent[]> {
  const person = await loadPeople(events.map((e) => e.createdBy));
  return events.map((event) => ({
    id: String(event._id),
    roomId: String(event.roomId),
    title: event.title,
    description: event.description ?? null,
    type: event.type,
    date: event.date.toISOString(),
    createdBy: person(event.createdBy),
    createdAt: event.createdAt.toISOString(),
  }));
}

export async function createEvent(
  userId: string,
  roomId: string,
  input: CreateEventInput,
): Promise<PublicEvent> {
  await assertCan(userId, roomId, 'events.write');
  const event = await EventModel.create({
    ...input,
    description: input.description || null,
    date: new Date(input.date),
    roomId,
    createdBy: userId,
  });
  void activityLog.record({
    userId,
    roomId,
    type: 'event_created',
    entityId: event._id,
    metadata: { title: event.title, eventType: event.type },
  });
  tellRoom(roomId, 'events');
  return (await toPublicEvents([event]))[0];
}

export async function listEvents(
  userId: string,
  roomId: string,
  query: ListEventsQuery,
): Promise<PublicEvent[]> {
  await assertCan(userId, roomId, 'room.read');
  const events = await EventModel.find({
    roomId,
    ...(query.type ? { type: query.type } : {}),
    ...(query.from || query.to
      ? {
          date: {
            ...(query.from ? { $gte: new Date(query.from) } : {}),
            ...(query.to ? { $lte: new Date(query.to) } : {}),
          },
        }
      : {}),
  })
    .sort({ date: 1, _id: 1 })
    .limit(500)
    .lean();
  return toPublicEvents(events);
}

export async function deleteEvent(userId: string, eventId: string): Promise<void> {
  const event = await EventModel.findById(toId(eventId, 'event'));
  if (!event) throw notFound('event not found');
  const role = await assertCan(userId, event.roomId, 'room.read');
  const mine = String(event.createdBy) === userId && can(role, 'events.write');
  if (!mine && !can(role, 'room.manage')) throw forbidden("cannot delete others' events");

  await event.deleteOne();
  void activityLog.record({
    userId,
    roomId: event.roomId,
    type: 'event_deleted',
    entityId: event._id,
    metadata: { title: event.title, eventType: event.type },
  });
  tellRoom(event.roomId, 'events');
}
