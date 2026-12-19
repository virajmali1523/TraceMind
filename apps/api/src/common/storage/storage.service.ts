import * as crypto from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface UploadObjectInput {
  organizationId: string;
  folder: 'evidence' | 'avatars' | 'exports';
  originalName: string;
  mimeType: string;
  buffer: Buffer;
}

export interface StoredObjectResult {
  fileKey: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
}

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const ALLOWED_REPORT_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'text/csv; charset=utf-8',
]);

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MiB

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private s3Client: S3Client | null = null;

  constructor(private readonly configService: ConfigService) {}

  validateUpload(mimeType: string, sizeBytes: number): void {
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      throw new BadRequestException(
        `Unsupported file type "${mimeType}". Allowed: JPEG, PNG, WebP, PDF.`,
      );
    }

    if (sizeBytes <= 0 || sizeBytes > MAX_UPLOAD_BYTES) {
      throw new BadRequestException(
        `File size must be between 1 byte and ${MAX_UPLOAD_BYTES} bytes.`,
      );
    }
  }

  async putObject(input: UploadObjectInput): Promise<StoredObjectResult> {
    this.validateUpload(input.mimeType, input.buffer.byteLength);

    const driver = this.configService.get<'local' | 's3'>('storage.driver', 'local');
    const safePrefix = this.sanitizeScopePrefix(input.organizationId);
    const safeName = path.basename(input.originalName).replace(/[^a-zA-Z0-9._-]/g, '_');
    const fileKey = `${safePrefix}/${input.folder}/${crypto.randomUUID()}-${safeName}`;
    const checksum = crypto.createHash('sha256').update(input.buffer).digest('hex');

    if (driver === 's3') {
      await this.putS3Object({
        key: fileKey,
        mimeType: input.mimeType,
        buffer: input.buffer,
        checksum,
      });
    } else {
      const targetPath = this.resolveSafeLocalPath(fileKey);
      await fs.mkdir(path.dirname(targetPath), { recursive: true });
      await fs.writeFile(targetPath, input.buffer);
    }

    this.logger.debug(`Stored ${driver} object ${fileKey} (${input.buffer.byteLength} bytes)`);

    return {
      fileKey,
      fileName: safeName,
      mimeType: input.mimeType,
      fileSizeBytes: input.buffer.byteLength,
    };
  }

  async readLocalObject(fileKey: string, expectedOrganizationId: string): Promise<Buffer> {
    this.assertSafeKey(fileKey);
    const safeOrg = this.sanitizeScopePrefix(expectedOrganizationId);
    if (!fileKey.startsWith(`${safeOrg}/`)) {
      throw new NotFoundException('Evidence file not found for organization');
    }

    const driver = this.configService.get<'local' | 's3'>('storage.driver', 'local');
    if (driver === 's3') {
      return this.readS3Object(fileKey);
    }

    const targetPath = this.resolveSafeLocalPath(fileKey);
    try {
      return await fs.readFile(targetPath);
    } catch {
      throw new NotFoundException('Evidence file could not be located on storage');
    }
  }

  async putReportObject(params: {
    scopePrefix: string;
    fileName: string;
    mimeType: string;
    buffer: Buffer;
    maxBytes?: number;
  }): Promise<StoredObjectResult & { checksum: string }> {
    if (!ALLOWED_REPORT_MIME_TYPES.has(params.mimeType)) {
      throw new BadRequestException(`Unsupported report export MIME type "${params.mimeType}".`);
    }
    const maxBytes =
      params.maxBytes ??
      this.configService.get<number>('intelligence.reportMaxExportBytes', 8 * 1024 * 1024);
    if (params.buffer.byteLength <= 0 || params.buffer.byteLength > maxBytes) {
      throw new BadRequestException(
        `Report export size (${params.buffer.byteLength} bytes) exceeds allowed limit (${maxBytes} bytes).`,
      );
    }

    const driver = this.configService.get<'local' | 's3'>('storage.driver', 'local');
    const safePrefix = this.sanitizeScopePrefix(params.scopePrefix);
    const safeName = path.basename(params.fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
    const fileKey = `reports/${safePrefix}/${crypto.randomUUID()}-${safeName}`;
    const checksum = crypto.createHash('sha256').update(params.buffer).digest('hex');

    if (driver === 's3') {
      await this.putS3Object({
        key: fileKey,
        mimeType: params.mimeType,
        buffer: params.buffer,
        checksum,
      });
    } else {
      const targetPath = this.resolveSafeLocalPath(fileKey);
      await fs.mkdir(path.dirname(targetPath), { recursive: true });
      await fs.writeFile(targetPath, params.buffer);
    }

    return {
      fileKey,
      fileName: safeName,
      mimeType: params.mimeType,
      fileSizeBytes: params.buffer.byteLength,
      checksum,
    };
  }

  async readReportObject(
    fileKey: string,
    expectedScopePrefix: string,
    expectedChecksum?: string,
  ): Promise<Buffer> {
    this.assertSafeKey(fileKey);
    const safePrefix = this.sanitizeScopePrefix(expectedScopePrefix);
    if (!fileKey.startsWith(`reports/${safePrefix}/`)) {
      throw new NotFoundException('Report file not found for authorized scope.');
    }

    const driver = this.configService.get<'local' | 's3'>('storage.driver', 'local');
    let buffer: Buffer;
    if (driver === 's3') {
      buffer = await this.readS3Object(fileKey);
    } else {
      const targetPath = this.resolveSafeLocalPath(fileKey);
      try {
        buffer = await fs.readFile(targetPath);
      } catch {
        throw new NotFoundException('Report file could not be located on storage.');
      }
    }

    if (expectedChecksum) {
      const actual = crypto.createHash('sha256').update(buffer).digest('hex');
      if (actual !== expectedChecksum) {
        this.logger.error(`Checksum mismatch on report object ${fileKey}`);
        throw new NotFoundException('Stored report file failed integrity verification.');
      }
    }

    return buffer;
  }

  async headReportObject(fileKey: string): Promise<{
    exists: boolean;
    sizeBytes?: number;
    contentType?: string;
    checksum?: string;
  }> {
    this.assertSafeKey(fileKey);
    const driver = this.configService.get<'local' | 's3'>('storage.driver', 'local');
    if (driver === 's3') {
      try {
        const res = await this.getS3Client().send(
          new HeadObjectCommand({
            Bucket: this.getBucket(),
            Key: fileKey,
          }),
        );
        return {
          exists: true,
          sizeBytes: res.ContentLength,
          contentType: res.ContentType,
          checksum: res.Metadata?.sha256,
        };
      } catch {
        return { exists: false };
      }
    }

    try {
      const targetPath = this.resolveSafeLocalPath(fileKey);
      const stat = await fs.stat(targetPath);
      return { exists: true, sizeBytes: stat.size };
    } catch {
      return { exists: false };
    }
  }

  async deleteReportObject(fileKey: string): Promise<void> {
    if (!fileKey || fileKey.includes('..') || path.isAbsolute(fileKey)) return;
    const driver = this.configService.get<'local' | 's3'>('storage.driver', 'local');
    if (driver === 's3') {
      try {
        await this.getS3Client().send(
          new DeleteObjectCommand({
            Bucket: this.getBucket(),
            Key: fileKey,
          }),
        );
      } catch (err) {
        this.logger.warn(`Failed S3 object cleanup for ${fileKey}: ${(err as Error).message}`);
      }
      return;
    }

    try {
      const targetPath = this.resolveSafeLocalPath(fileKey);
      await fs.unlink(targetPath);
    } catch {
      // File already missing; non-fatal during retention purge
    }
  }

  async checkReadiness(): Promise<{ driver: 'local' | 's3'; status: 'up' | 'down' }> {
    const driver = this.configService.get<'local' | 's3'>('storage.driver', 'local');
    if (driver === 'local') {
      try {
        const baseDir = path.resolve(this.configService.get<string>('storage.localDir', './uploads'));
        await fs.mkdir(baseDir, { recursive: true });
        return { driver: 'local', status: 'up' };
      } catch {
        return { driver: 'local', status: 'down' };
      }
    }

    try {
      await this.getS3Client().send(new HeadBucketCommand({ Bucket: this.getBucket() }));
      return { driver: 's3', status: 'up' };
    } catch {
      return { driver: 's3', status: 'down' };
    }
  }

  private sanitizeScopePrefix(raw: string): string {
    const safePrefix = raw.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safePrefix) {
      throw new BadRequestException('Invalid storage scope identifier.');
    }
    return safePrefix;
  }

  private assertSafeKey(fileKey: string): void {
    if (!fileKey || fileKey.includes('..') || fileKey.includes('\0') || path.isAbsolute(fileKey)) {
      throw new BadRequestException('Invalid storage key.');
    }
  }

  private resolveSafeLocalPath(fileKey: string): string {
    this.assertSafeKey(fileKey);
    const baseDir = path.resolve(this.configService.get<string>('storage.localDir', './uploads'));
    const targetPath = path.resolve(baseDir, fileKey);
    if (!targetPath.startsWith(`${baseDir}${path.sep}`)) {
      throw new BadRequestException('Invalid storage path traversal attempt.');
    }
    return targetPath;
  }

  private getBucket(): string {
    const bucket = this.configService.get<string>('storage.s3Bucket', '').trim();
    if (!bucket) {
      throw new ServiceUnavailableException('S3_BUCKET is not configured for S3 storage driver.');
    }
    return bucket;
  }

  private getS3Client(): S3Client {
    if (this.s3Client) return this.s3Client;

    const region = this.configService.get<string>('storage.s3Region', 'us-east-1');
    const endpoint = this.configService.get<string>('storage.s3Endpoint');
    const forcePathStyle = this.configService.get<boolean>('storage.s3ForcePathStyle', false);
    const accessKeyId = this.configService.get<string>('storage.s3AccessKeyId');
    const secretAccessKey = this.configService.get<string>('storage.s3SecretAccessKey');

    const config: S3ClientConfig = {
      region,
      ...(endpoint ? { endpoint, forcePathStyle: forcePathStyle || true } : { forcePathStyle }),
      ...(accessKeyId && secretAccessKey
        ? { credentials: { accessKeyId, secretAccessKey } }
        : {}),
    };

    this.s3Client = new S3Client(config);
    return this.s3Client;
  }

  private async putS3Object(params: {
    key: string;
    mimeType: string;
    buffer: Buffer;
    checksum: string;
  }): Promise<void> {
    try {
      await this.getS3Client().send(
        new PutObjectCommand({
          Bucket: this.getBucket(),
          Key: params.key,
          Body: params.buffer,
          ContentType: params.mimeType,
          ContentLength: params.buffer.byteLength,
          Metadata: {
            sha256: params.checksum,
          },
        }),
      );
    } catch (err) {
      this.logger.error(`S3 upload failed for ${params.key}: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Object storage upload failed.');
    }
  }

  private async readS3Object(key: string): Promise<Buffer> {
    try {
      const response = await this.getS3Client().send(
        new GetObjectCommand({
          Bucket: this.getBucket(),
          Key: key,
        }),
      );
      if (!response.Body) {
        throw new NotFoundException('Stored object body is empty.');
      }
      const bytes = await response.Body.transformToByteArray();
      return Buffer.from(bytes);
    } catch (err) {
      if (err instanceof NotFoundException) throw err;
      const errName = (err as { name?: string })?.name;
      if (errName === 'NoSuchKey' || errName === 'NotFound') {
        throw new NotFoundException('Stored object not found.');
      }
      this.logger.error(`S3 read failed for ${key}: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Object storage retrieval failed.');
    }
  }
}
