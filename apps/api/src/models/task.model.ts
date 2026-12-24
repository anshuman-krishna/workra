import { Schema, model, type HydratedDocument, type Types } from 'mongoose';
import { TASK_STATUSES, type TaskStatus } from '@workra/shared';

export interface ITask {
  _id: Types.ObjectId;
  roomId: Types.ObjectId;
  title: string;
  description: string | null;
  status: TaskStatus;
  assignedTo: Types.ObjectId | null;
  dueDate: Date | null;
  completedAt: Date | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const taskSchema = new Schema<ITask>(
  {
    roomId: { type: Schema.Types.ObjectId, ref: 'Room', required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: null, trim: true, maxlength: 2000 },
    status: { type: String, enum: TASK_STATUSES, required: true, default: 'todo' },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    dueDate: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

taskSchema.index({ roomId: 1, createdAt: -1 });
taskSchema.index({ roomId: 1, completedAt: 1 });
taskSchema.index({ assignedTo: 1, status: 1, completedAt: 1 });

export type TaskDoc = HydratedDocument<ITask>;
export const Task = model<ITask>('Task', taskSchema);
