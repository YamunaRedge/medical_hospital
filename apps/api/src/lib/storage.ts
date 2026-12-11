/**
 * Object storage on the S3 API (MinIO in dev; AWS S3 / R2 / any S3-compatible store later by
 * configuration only). Clients upload straight to storage with a presigned POST whose policy
 * pins the key, the exact Content-Type and a content-length-range, so the API never streams
 * uploads through itself and storage enforces the size limit.
 */
import {
  CopyObjectCommand,
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutBucketLifecycleConfigurationCommand,
  PutObjectCommand,
  PutBucketPolicyCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Readable } from "node:stream";

export interface StorageOptions {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
  buckets: { public: string; private: string };
}

export class FileStorage {
  readonly client: S3Client;
  constructor(readonly opts: StorageOptions) {
    this.client = new S3Client({
      endpoint: opts.endpoint,
      region: opts.region,
      forcePathStyle: opts.forcePathStyle,
      credentials: { accessKeyId: opts.accessKeyId, secretAccessKey: opts.secretAccessKey },
      // Fail fast; the API reports storage problems instead of hanging requests.
      requestHandler: { requestTimeout: 15_000, connectionTimeout: 3_000 },
    });
  }

  bucketFor(kind: "public" | "private"): string {
    return this.opts.buckets[kind];
  }

  /** Dev/test bootstrap: create buckets if missing; the public one allows anonymous GET only. */
  async ensureBuckets(): Promise<void> {
    for (const [kind, bucket] of Object.entries(this.opts.buckets)) {
      try {
        await this.client.send(new HeadBucketCommand({ Bucket: bucket }));
      } catch {
        await this.client.send(new CreateBucketCommand({ Bucket: bucket })).catch((e: unknown) => {
          if ((e as { name?: string }).name !== "BucketAlreadyOwnedByYou") throw e;
        });
      }
      if (kind === "private") {
        // Abandoned uploads (staging/) and interrupted verifications (verifying/) are never served; they expire after a day.
        await this.client.send(
          new PutBucketLifecycleConfigurationCommand({
            Bucket: bucket,
            LifecycleConfiguration: {
              Rules: [
                { ID: "expire-staging", Status: "Enabled", Filter: { Prefix: "staging/" }, Expiration: { Days: 1 } },
                { ID: "expire-verifying", Status: "Enabled", Filter: { Prefix: "verifying/" }, Expiration: { Days: 1 } },
              ],
            },
          }),
        );
      }
      if (kind === "public") {
        const policy = {
          Version: "2012-10-17",
          Statement: [{ Effect: "Allow", Principal: { AWS: ["*"] }, Action: ["s3:GetObject"], Resource: [`arn:aws:s3:::${bucket}/*`] }],
        };
        await this.client.send(new PutBucketPolicyCommand({ Bucket: bucket, Policy: JSON.stringify(policy) }));
      }
    }
  }

  async presignUpload(bucket: string, key: string, mime: string, maxBytes: number, ttlSec: number) {
    return createPresignedPost(this.client, {
      Bucket: bucket,
      Key: key,
      Expires: ttlSec,
      Fields: { "Content-Type": mime },
      Conditions: [
        ["eq", "$key", key],
        ["eq", "$Content-Type", mime],
        ["content-length-range", 1, maxBytes],
      ],
    });
  }

  /** Server-side copy (no bytes through the API). */
  async copy(from: { bucket: string; key: string }, to: { bucket: string; key: string }, contentType: string): Promise<void> {
    await this.client.send(
      new CopyObjectCommand({ Bucket: to.bucket, Key: to.key, CopySource: `/${from.bucket}/${encodeURIComponent(from.key).replace(/%2F/g, "/")}`, ContentType: contentType, MetadataDirective: "REPLACE" }),
    );
  }

  async head(bucket: string, key: string): Promise<{ size: number; contentType: string | undefined } | null> {
    try {
      const r = await this.client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
      return { size: r.ContentLength ?? 0, contentType: r.ContentType };
    } catch (e) {
      const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status === 404) return null;
      throw e;
    }
  }

  async readStream(bucket: string, key: string): Promise<Readable> {
    const r = await this.client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    return r.Body as Readable;
  }

  /** Writes bytes the API produced itself (encrypted reports, receipts). */
  async put(bucket: string, key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType, ContentLength: body.length }));
  }

  async readAll(bucket: string, key: string, maxBytes: number): Promise<Buffer> {
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const c of (await this.readStream(bucket, key)) as AsyncIterable<Buffer>) {
      total += c.length;
      if (total > maxBytes) throw new Error("object larger than allowed");
      chunks.push(c);
    }
    return Buffer.concat(chunks);
  }

  async delete(bucket: string, key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  }

  async presignDownload(bucket: string, key: string, ttlSec: number, filename?: string | null): Promise<string> {
    const safe = filename ? filename.replace(/[^\w.\- ]+/g, "_").slice(0, 100) : undefined;
    return getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: bucket, Key: key, ResponseContentDisposition: safe ? `attachment; filename="${safe}"` : "attachment" }),
      { expiresIn: ttlSec },
    );
  }
}
