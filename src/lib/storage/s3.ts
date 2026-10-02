// Files in S3-compatible storage (Amazon S3, Cloudflare R2, Backblaze B2, MinIO: anything that speaks the S3 API).
//
// Not exercised by the test suite: there is no S3 service on the development machine. It is a thin wrapper over the
// official client, and the same three operations the local storage is tested with.
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

import { assertSafeKey, type Storage } from "@/lib/storage";

export class S3Storage implements Storage {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
  ) {}

  static fromEnvironment(): S3Storage {
    const need = (name: string): string => {
      const value = process.env[name];
      if (!value) throw new Error(`STORAGE_DRIVER is "s3" but ${name} is not set`);
      return value;
    };
    const client = new S3Client({
      region: process.env.S3_REGION || "auto",
      endpoint: process.env.S3_ENDPOINT || undefined,
      forcePathStyle: Boolean(process.env.S3_ENDPOINT),   // (most S3-compatible services want the bucket in the path)
      credentials: { accessKeyId: need("S3_ACCESS_KEY_ID"), secretAccessKey: need("S3_SECRET_ACCESS_KEY") },
    });
    return new S3Storage(client, need("S3_BUCKET"));
  }

  async put(key: string, data: Buffer, contentType: string): Promise<void> {
    assertSafeKey(key);
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: data, ContentType: contentType }));
  }

  async get(key: string): Promise<Buffer | null> {
    assertSafeKey(key);
    try {
      const object = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      return object.Body ? Buffer.from(await object.Body.transformToByteArray()) : null;
    } catch (error) {
      if ((error as { name?: string }).name === "NoSuchKey") return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    assertSafeKey(key);
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}
