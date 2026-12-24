import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../config/env.js';
import { attachment } from '../utils/http.js';
import type { Storage } from './index.js';

// aws, r2 and minio. anything with a custom endpoint gets path-style urls.
export function s3Storage(): Storage {
  const Bucket = env.STORAGE_BUCKET;
  const client = new S3Client({
    region: env.STORAGE_REGION,
    endpoint: env.STORAGE_ENDPOINT,
    forcePathStyle: Boolean(env.STORAGE_ENDPOINT),
    credentials: {
      accessKeyId: env.STORAGE_ACCESS_KEY ?? '',
      secretAccessKey: env.STORAGE_SECRET_KEY ?? '',
    },
  });

  return {
    async put(Key, Body, ContentType) {
      await client.send(new PutObjectCommand({ Bucket, Key, Body, ContentType }));
    },
    async delete(Key) {
      await client.send(new DeleteObjectCommand({ Bucket, Key }));
    },
    async link(Key, filename) {
      const command = new GetObjectCommand({
        Bucket,
        Key,
        ResponseContentDisposition: attachment(filename),
      });
      const expiresIn = env.STORAGE_SIGNED_URL_TTL;
      return {
        url: await getSignedUrl(client, command, { expiresIn }),
        expiresAt: new Date(Date.now() + expiresIn * 1000),
      };
    },
  };
}
