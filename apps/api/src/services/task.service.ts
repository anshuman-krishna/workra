import type { Types } from 'mongoose';
import type {
  CreateTaskInput,
  ListTasksQuery,
  PublicTask,
  TaskStatus,
  UpdateTaskInput,
} from '@workra/shared';
import { Membership } from '../models/membership.model.js';
import { Session } from '../models/session.model.js';
import { Task, type ITask, type TaskDoc } from '../models/task.model.js';
import { tellRoom } from '../realtime/emit.js';
import { badRequest, notFound } from '../utils/errors.js';
import { assertCan, toId } from './access.js';
import * as activityLog from './activity-log.service.js';
import { loadPeople } from './people.js';

const NEXT: Record<TaskStatus, TaskStatus> = {
  todo: 'in_progress',
  in_progress: 'done',
  done: 'in_progress',
};

export async function toPublicTasks(tasks: ITask[]): Promise<PublicTask[]> {
  const person = await loadPeople(tasks.map((t) => t.assignedTo));
  return tasks.map((task) => ({
    id: String(task._id),
    roomId: String(task.roomId),
    title: task.title,
    description: task.description ?? null,
    status: task.status,
    assignee: task.assignedTo ? person(task.assignedTo) : null,
    dueDate: task.dueDate?.toISOString() ?? null,
    completedAt: task.completedAt?.toISOString() ?? null,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  }));
}

const present = async (task: ITask) => (await toPublicTasks([task]))[0];

async function assigneeIn(roomId: string, userId: string | null | undefined) {
  if (!userId) return null;
  const id = toId(userId, 'assignee');
  if (!(await Membership.exists({ userId: id, roomId }))) {
    throw badRequest('assignee is not a member of this room');
  }
  return id;
}

async function loadTask(taskId: string): Promise<TaskDoc> {
  const task = await Task.findById(toId(taskId, 'task'));
  if (!task) throw notFound('task not found');
  return task;
}

export async function createTask(
  userId: string,
  roomId: string,
  input: CreateTaskInput,
): Promise<PublicTask> {
  await assertCan(userId, roomId, 'tasks.write');
  const task = await Task.create({
    roomId,
    title: input.title,
    description: input.description || null,
    status: input.status ?? 'todo',
    completedAt: input.status === 'done' ? new Date() : null,
    assignedTo: await assigneeIn(roomId, input.assignedTo),
    dueDate: input.dueDate ? new Date(input.dueDate) : null,
    createdBy: userId,
  });
  void activityLog.record({
    userId,
    roomId,
    type: 'task_created',
    entityId: task._id,
    metadata: { title: task.title },
  });
  tellRoom(roomId, 'tasks');
  return present(task);
}

export async function listTasks(
  userId: string,
  roomId: string,
  query: ListTasksQuery,
): Promise<PublicTask[]> {
  await assertCan(userId, roomId, 'room.read');
  const tasks = await Task.find({ roomId, ...(query.status ? { status: query.status } : {}) })
    .sort({ createdAt: -1, _id: 1 })
    .limit(500)
    .lean();
  return toPublicTasks(tasks);
}

export async function getTask(userId: string, taskId: string): Promise<PublicTask> {
  const task = await loadTask(taskId);
  await assertCan(userId, task.roomId, 'room.read');
  return present(task);
}

export async function updateTask(
  userId: string,
  taskId: string,
  input: UpdateTaskInput,
): Promise<PublicTask> {
  const task = await loadTask(taskId);
  await assertCan(userId, task.roomId, 'tasks.write');
  const roomId = String(task.roomId);

  const from = task.status;
  const to = input.status ?? from;
  if (to !== from && NEXT[from] !== to) {
    throw badRequest(`cannot move task from ${from} to ${to}`);
  }
  if (to !== from) {
    task.status = to;
    task.completedAt = to === 'done' ? new Date() : null;
  }
  if (input.title !== undefined) task.title = input.title;
  if (input.description !== undefined) task.description = input.description || null;
  if (input.dueDate !== undefined) task.dueDate = input.dueDate ? new Date(input.dueDate) : null;
  if (input.assignedTo !== undefined) {
    task.assignedTo = await assigneeIn(roomId, input.assignedTo);
  }
  await task.save();

  void activityLog.record({
    userId,
    roomId,
    type: to === 'done' && from !== 'done' ? 'task_completed' : 'task_updated',
    entityId: task._id,
    metadata: { title: task.title },
  });
  tellRoom(roomId, 'tasks');
  return present(task);
}

export async function deleteTask(userId: string, taskId: string): Promise<void> {
  const task = await loadTask(taskId);
  await assertCan(userId, task.roomId, 'tasks.write');
  const roomId: Types.ObjectId = task.roomId;

  await Session.updateMany({ linkedTaskId: task._id }, { $set: { linkedTaskId: null } });
  await task.deleteOne();
  void activityLog.record({
    userId,
    roomId,
    type: 'task_deleted',
    entityId: task._id,
    metadata: { title: task.title },
  });
  tellRoom(roomId, 'tasks');
}
