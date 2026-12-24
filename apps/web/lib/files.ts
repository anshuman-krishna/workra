import type { FileWithUrl, PublicFile } from '@workra/shared';
import { absolute, api } from './api';

export function uploadFile(roomId: string, file: File): Promise<{ file: PublicFile }> {
  const body = new FormData();
  body.set('file', file);
  return api('POST', `/rooms/${roomId}/files`, body);
}

// the link is signed and short-lived, so it's asked for at the moment of the click.
export async function openFile(fileId: string): Promise<void> {
  const { file } = await api<{ file: FileWithUrl }>('GET', `/files/${fileId}`);
  window.location.assign(absolute(file.downloadUrl));
}
