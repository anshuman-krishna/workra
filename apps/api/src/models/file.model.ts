import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

// every upload is a row. the same name in the same room is the same file, and its highest
// version is the current one. nothing else records that, so nothing can disagree with it.
export interface IFile {
  _id: Types.ObjectId;
  roomId: Types.ObjectId;
  name: string;
  mimeType: string;
  size: number;
  storageKey: string;
  version: number;
  uploadedBy: Types.ObjectId;
  createdAt: Date;
}

const fileSchema = new Schema<IFile>(
  {
    roomId: { type: Schema.Types.ObjectId, ref: 'Room', required: true },
    name: { type: String, required: true, trim: true, maxlength: 255 },
    mimeType: { type: String, required: true, maxlength: 200 },
    size: { type: Number, required: true, min: 0 },
    storageKey: { type: String, required: true },
    version: { type: Number, required: true, min: 1 },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

// two uploads of one name can arrive together. this is what gives each its own number.
fileSchema.index({ roomId: 1, name: 1, version: -1 }, { unique: true });

export type FileDoc = HydratedDocument<IFile>;
export const FileModel = model<IFile>('File', fileSchema);

// the current version of every file that matches, newest first. aggregations don't cast, so
// ids have to be ObjectIds already.
export function currentFiles(
  match: { roomId: Types.ObjectId | { $in: Types.ObjectId[] }; name?: RegExp },
  limit: number,
): Promise<IFile[]> {
  return FileModel.aggregate<IFile>([
    { $match: match },
    { $sort: { roomId: 1, name: 1, version: -1 } },
    { $group: { _id: { roomId: '$roomId', name: '$name' }, file: { $first: '$$ROOT' } } },
    { $replaceRoot: { newRoot: '$file' } },
    { $sort: { createdAt: -1, _id: 1 } },
    { $limit: limit },
  ]).exec();
}
