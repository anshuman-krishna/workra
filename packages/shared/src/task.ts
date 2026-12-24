import { z } from 'zod';
import { isoDay, isoInstant } from './dates.ts';

export const TASK_STATUSES = ['todo', 'in_progress', 'done'] as const;
export const taskStatusSchema = z.enum(TASK_STATUSES);
export type TaskStatus = z.infer<typeof taskStatusSchema>;

const title = z.string().trim().min(1, 'title is required').max(200, 'title too long');
const description = z.string().trim().max(2000, 'description too long');
const dueDate = z.union([isoDay, isoInstant]).nullable();
const assignedTo = z.string().min(1).max(64).nullable();

export const createTaskSchema = z.object({
  title,
  description: description.optional(),
  status: taskStatusSchema.default('todo'),
  assignedTo: assignedTo.optional(),
  dueDate: dueDate.optional(),
});

export const updateTaskSchema = z
  .object({
    title,
    description: description.nullable(),
    status: taskStatusSchema,
    assignedTo,
    dueDate,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'no fields to update' });

export const listTasksQuerySchema = z.object({ status: taskStatusSchema.optional() });

export type CreateTaskInput = z.input<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;
