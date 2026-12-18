import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as crypto from 'node:crypto';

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

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MiB

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);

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
    const safeName = path
      .basename(input.originalName)
      .replace(/[^a-zA-Z0-9._-]/g, '_');
    const fileKey = `${input.organizationId}/${input.folder}/${crypto.randomUUID()}-${safeName}`;

    if (driver === 's3') {
      throw new BadRequestException(
        'S3 driver is configured via environment variables but S3 client adapter is scheduled for deployment integration.',
      );
    }

    const baseDir = path.resolve(this.configService.get<string>('storage.localDir', './uploads'));
    const targetPath = path.resolve(baseDir, fileKey);
    if (!targetPath.startsWith(`${baseDir}${path.sep}`)) {
      throw new BadRequestException('Invalid storage path');
    }

    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, input.buffer);

    this.logger.debug(`Stored local file ${fileKey} (${input.buffer.byteLength} bytes)`);

    return {
      fileKey,
      fileName: safeName,
      mimeType: input.mimeType,
      fileSizeBytes: input.buffer.byteLength,
    };
  }

  async readLocalObject(fileKey: string, expectedOrganizationId: string): Promise<Buffer> {
    const driver = this.configService.get<'local' | 's3'>('storage.driver', 'local');
    if (driver === 's3') {
      throw new BadRequestException('S3 object retrieval requires S3 adapter configuration');
    }

    if (!fileKey.startsWith(`${expectedOrganizationId}/`)) {
      throw new NotFoundException('Evidence file not found for organization');
    }

    const baseDir = path.resolve(this.configService.get<string>('storage.localDir', './uploads'));
    const targetPath = path.resolve(baseDir, fileKey);
    if (!targetPath.startsWith(`${baseDir}${path.sep}`)) {
      throw new BadRequestException('Invalid storage key');
    }

    try {
      return await fs.readFile(targetPath);
    } catch {
      throw new NotFoundException('Evidence file could not be located on storage');
    }
  }
}
