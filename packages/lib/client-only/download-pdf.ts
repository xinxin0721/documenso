import type { EnvelopeItem } from '@prisma/client';

import { getEnvelopeItemPdfUrl } from '../utils/envelope-download';
import { downloadFile } from './download-file';

type DocumentVersion = 'original' | 'signed' | 'pending';

type DownloadPDFProps = {
  envelopeItem: Pick<EnvelopeItem, 'id' | 'envelopeId'>;
  token: string | undefined;

  fileName?: string;
  /**
   * Specifies which version of the document to download.
   * 'signed': Downloads the signed version (default).
   * 'original': Downloads the original version.
   * 'pending': Downloads the original document with currently-inserted fields burned in.
   *            Only valid while the envelope is in PENDING status. Not supported via
   *            recipient token.
   */
  version?: DocumentVersion;
};

const versionToFilenameSuffix = (version: DocumentVersion): string => {
  switch (version) {
    case 'signed':
      return '_signed.pdf';
    case 'pending':
      return '_pending.pdf';
    case 'original':
      return '.pdf';
  }
};

/**
 * Thrown when the download endpoint returns a non-2xx response or the response
 * body is not a PDF. The dialog can catch this to surface the server-supplied
 * error message in a toast instead of a generic "something went wrong".
 */
export class DownloadPDFError extends Error {
  status: number;
  serverMessage: string;

  constructor(status: number, serverMessage: string) {
    super(serverMessage || `Download failed with status ${status}`);
    this.name = 'DownloadPDFError';
    this.status = status;
    this.serverMessage = serverMessage;
  }
}

/**
 * Try to extract a human-readable message from a non-2xx response body.
 *
 * The server may return JSON like `{ error: "...", code: "..." }` or a plain
 * text body. Falls back to a generic status-based message when parsing fails.
 */
const extractServerMessage = async (res: Response): Promise<string> => {
  try {
    const contentType = res.headers.get('content-type') || '';

    if (contentType.includes('application/json')) {
      const body = await res.json();

      if (typeof body === 'object' && body !== null) {
        // Server returns { error: "..." } for most file-route errors and
        // { message: "..." } for REST-API-style errors.
        return body.error || body.message || body.userMessage || '';
      }
    } else if (contentType.includes('text/')) {
      const text = await res.text();

      if (text) {
        return text;
      }
    }
  } catch {
    // Swallow – we'll fall through to the generic message.
  }

  return `Request failed with status ${res.status}`;
};

export const downloadPDF = async ({ envelopeItem, token, fileName, version = 'signed' }: DownloadPDFProps) => {
  const downloadUrl = getEnvelopeItemPdfUrl({
    type: 'download',
    envelopeItem: envelopeItem,
    token,
    version,
  });

  const res = await fetch(downloadUrl);

  // Non-2xx: extract the server error and throw so the caller can display it
  // instead of silently saving an error JSON as a PDF.
  if (!res.ok) {
    const serverMessage = await extractServerMessage(res);
    throw new DownloadPDFError(res.status, serverMessage);
  }

  // Sanity-check the content type. If the server somehow returned HTML or JSON
  // with a 200 status, do not save it as a PDF.
  const contentType = res.headers.get('content-type') || '';

  if (!contentType.includes('application/pdf')) {
    throw new DownloadPDFError(
      res.status,
      `Expected a PDF response but received "${contentType || 'unknown content type'}"`,
    );
  }

  const blob = await res.blob();

  const baseTitle = (fileName ?? 'document').replace(/\.pdf$/, '');

  downloadFile({
    filename: `${baseTitle}${versionToFilenameSuffix(version)}`,
    data: blob,
  });
};
