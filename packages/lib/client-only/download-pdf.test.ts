import { beforeEach, describe, expect, it, vi } from 'vitest';

import { downloadFile } from './download-file';
import { DownloadPDFError, downloadPDF } from './download-pdf';

// Mock the download-file module so we can verify it is / isn't called.
vi.mock('./download-file', () => ({
  downloadFile: vi.fn(),
}));

// Mock the URL builder – we only care that fetch is invoked; the exact URL
// doesn't matter for these tests.
vi.mock('../utils/envelope-download', () => ({
  getEnvelopeItemPdfUrl: vi.fn().mockReturnValue('https://app.test/download'),
}));

const mockedDownloadFile = vi.mocked(downloadFile);

const envelopeItem = { id: 'item-1', envelopeId: 'env-1' };

/** Helper: stub `fetch` for a single call and return the given Response. */
const stubFetch = (response: Response) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
};

const pdfResponse = (blob?: Blob) =>
  new Response(blob ?? new Blob(['%PDF-1.4'], { type: 'application/pdf' }), {
    status: 200,
    headers: { 'content-type': 'application/pdf' },
  });

const jsonErrorResponse = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const htmlResponse = (status: number, body: string) =>
  new Response(body, {
    status,
    headers: { 'content-type': 'text/html' },
  });

beforeEach(() => {
  mockedDownloadFile.mockClear();
  vi.unstubAllGlobals();
});

describe('downloadPDF', () => {
  // ---------------------------------------------------------------------------
  // Success paths – file should be saved with the correct filename
  // ---------------------------------------------------------------------------

  it.each([
    { version: 'original' as const, expectedSuffix: '.pdf' },
    { version: 'signed' as const, expectedSuffix: '_signed.pdf' },
    { version: 'pending' as const, expectedSuffix: '_pending.pdf' },
  ])('saves the blob with the correct filename for version=$version', async ({ version, expectedSuffix }) => {
    stubFetch(pdfResponse());

    await downloadPDF({ envelopeItem, token: undefined, fileName: 'contract.pdf', version });

    expect(mockedDownloadFile).toHaveBeenCalledOnce();
    expect(mockedDownloadFile).toHaveBeenCalledWith(
      expect.objectContaining({
        filename: `contract${expectedSuffix}`,
      }),
    );
  });

  it('uses "document" as default filename when fileName is omitted', async () => {
    stubFetch(pdfResponse());

    await downloadPDF({ envelopeItem, token: undefined, version: 'signed' });

    expect(mockedDownloadFile).toHaveBeenCalledWith(
      expect.objectContaining({ filename: 'document_signed.pdf' }),
    );
  });

  // ---------------------------------------------------------------------------
  // Error paths – downloadFile must NOT be called
  // ---------------------------------------------------------------------------

  describe('when the server returns a non-2xx response', () => {
    it('throws DownloadPDFError for a 400 JSON error and does not save', async () => {
      stubFetch(
        jsonErrorResponse(400, {
          error: 'Envelope env-1 must be pending to download a partially signed PDF',
          code: 'ENVELOPE_COMPLETED',
        }),
      );

      await expect(
        downloadPDF({ envelopeItem, token: undefined, version: 'pending' }),
      ).rejects.toThrow(DownloadPDFError);

      expect(mockedDownloadFile).not.toHaveBeenCalled();
    });

    it('extracts the server error message from JSON', async () => {
      const serverMsg = 'Envelope env-1 is a legacy envelope and does not support partially signed PDF downloads';
      stubFetch(jsonErrorResponse(400, { error: serverMsg, code: 'ENVELOPE_LEGACY' }));

      try {
        await downloadPDF({ envelopeItem, token: undefined, version: 'pending' });
        expect.fail('Expected DownloadPDFError to be thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(DownloadPDFError);
        const downloadError = error as DownloadPDFError;
        expect(downloadError.status).toBe(400);
        expect(downloadError.serverMessage).toBe(serverMsg);
      }
    });

    it('throws DownloadPDFError for a 404 response and does not save', async () => {
      stubFetch(jsonErrorResponse(404, { error: 'Envelope not found' }));

      await expect(
        downloadPDF({ envelopeItem, token: undefined, version: 'pending' }),
      ).rejects.toThrow(DownloadPDFError);

      expect(mockedDownloadFile).not.toHaveBeenCalled();
    });

    it('extracts message from the "message" key when "error" is absent', async () => {
      stubFetch(jsonErrorResponse(500, { message: 'Internal server error' }));

      try {
        await downloadPDF({ envelopeItem, token: undefined, version: 'signed' });
        expect.fail('Expected DownloadPDFError to be thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(DownloadPDFError);
        expect((error as DownloadPDFError).serverMessage).toBe('Internal server error');
      }
    });

    it('falls back to status text for non-JSON error bodies', async () => {
      stubFetch(htmlResponse(503, '<h1>Service Unavailable</h1>'));

      try {
        await downloadPDF({ envelopeItem, token: undefined, version: 'signed' });
        expect.fail('Expected DownloadPDFError to be thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(DownloadPDFError);
        expect((error as DownloadPDFError).status).toBe(503);
        // text/html body content should be extracted
        expect((error as DownloadPDFError).serverMessage).toContain('Service Unavailable');
      }
    });
  });

  describe('when the server returns a 200 with a non-PDF content type', () => {
    it('throws DownloadPDFError for a JSON 200 response and does not save', async () => {
      stubFetch(
        new Response(JSON.stringify({ redirect: '/login' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );

      await expect(
        downloadPDF({ envelopeItem, token: undefined, version: 'pending' }),
      ).rejects.toThrow(DownloadPDFError);

      expect(mockedDownloadFile).not.toHaveBeenCalled();
    });

    it('throws DownloadPDFError for an HTML 200 response and does not save', async () => {
      stubFetch(htmlResponse(200, '<html>Login page</html>'));

      await expect(
        downloadPDF({ envelopeItem, token: undefined, version: 'signed' }),
      ).rejects.toThrow(DownloadPDFError);

      expect(mockedDownloadFile).not.toHaveBeenCalled();
    });
  });
});
