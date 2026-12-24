import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

// every upload is a row. versions of the same file share rootFileId, which is the _id of
// the first one, and only the newest has isLatest set.
export interface IFile {
  _id: Types.ObjectId;
  roomId: Types.ObjectId;
  rootFileId: Types.ObjectId;
  name: string;
  mimeType: string;
  size: number;
  storageKey: string;
  version: number;
  isLatest: boolean;
  uploadedBy: Types.ObjectId;
  createdAt: Date;
}

const fileSchema = new Schema<IFile>(
  {
    roomId: { type: Schema.Types.ObjectId, ref: 'Room', required: true },
    rootFileId: { type: Schema.Types.ObjectId, ref: 'File', required: true },
    name: { type: String, required: true, trim: true, maxlength: 255 },
    mimeType: { type: String, required: true, maxlength: 200 },
    size: { type: Number, required: true, min: 0 },
    storageKey: { type: String, required: true },
    version: { type: Number, required: true, min: 1, default: 1 },
    isLatest: { type: Boolean, required: true, default: true },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

fileSchema.index({ roomId: 1, isLatest: 1, createdAt: -1 });
fileSchema.index({ rootFileId: 1, version: -1 });
fileSchema.index({ roomId: 1, name: 1, isLatest: 1 });

export type FileDoc = HydratedDocument<IFile>;
export const FileModel = model<IFile>('File', fileSchema);
