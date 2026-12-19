import PDFDocument from 'pdfkit';

export type SupportedEvidenceMime =
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'application/pdf';

// Valid minimal 1x1 EXIF-free PNG (signature + IHDR + IDAT + IEND)
const MINIMAL_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

// Valid minimal 1x1 EXIF-free JFIF JPEG (SOI + APP0 JFIF + DQT + SOF0 + DHT + SOS + EOI)
const MINIMAL_JPEG = Buffer.from(
  'ffd8ffe000104a46494600010101004800480000ffdb0043000302020302020303030304030304050805050404050a070706080c0a0c0c0b0a0b0b0d0e12100d0e110e0b0b1016101113141515150c0f171816141812141514ffc0000b080001000101011100ffc40014000100000000000000000000000000000009ffc40014100100000000000000000000000000000000ffda0008010100003f007f9fffffd9',
  'hex',
);

// Valid 1x1 lossless WebP (RIFF + size + WEBP + VP8L chunk, strictly 26 bytes, zero EXIF/XMP metadata)
const MINIMAL_WEBP = Buffer.from(
  '524946461a000000574542505650384c0d0000002f00000010071011118888fe0700',
  'hex',
);

export async function generateSyntheticEvidenceBuffer(params: {
  mimeType: SupportedEvidenceMime;
  title: string;
  organizationName: string;
  customerName: string;
  agentName: string;
  caption: string;
}): Promise<Buffer> {
  if (params.mimeType === 'image/png') {
    return Buffer.from(MINIMAL_PNG);
  }
  if (params.mimeType === 'image/jpeg') {
    return Buffer.from(MINIMAL_JPEG);
  }
  if (params.mimeType === 'image/webp') {
    return Buffer.from(MINIMAL_WEBP);
  }

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 48,
      info: {
        Title: params.title,
        Author: 'TraceMind Synthetic Enrichment',
        Subject: 'Fictional Visit Verification Record (Non-Location)',
        Creator: 'TraceMind Development Fixture Builder',
      },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    doc.fontSize(16).text('TraceMind — Fictional Visit Verification Document');
    doc.moveDown(0.5);
    doc.fontSize(10).fillColor('#5C6773').text('Synthetic Development Fixture (No GPS / No Personal Data)');
    doc.moveDown(1);
    doc.fillColor('#1E242B').fontSize(11);
    doc.text(`Document Title: ${params.title}`);
    doc.text(`Organization: ${params.organizationName}`);
    doc.text(`Customer Account: ${params.customerName}`);
    doc.text(`Assigned Representative: ${params.agentName}`);
    doc.moveDown(0.8);
    doc.text('Checklist Summary:');
    doc.text(`- ${params.caption}`);
    doc.text('- Operational verification scope: Documentation & customer acknowledgment only.');
    doc.text('- Location telemetry status: Excluded (zero coordinates recorded).');
    doc.end();
  });
}

export function verifyBinarySignature(mimeType: SupportedEvidenceMime, buf: Buffer): boolean {
  if (buf.byteLength === 0) return false;
  switch (mimeType) {
    case 'application/pdf':
      return buf.subarray(0, 4).toString('ascii') === '%PDF';
    case 'image/png':
      return buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
    case 'image/jpeg':
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case 'image/webp':
      return (
        buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    default:
      return false;
  }
}
