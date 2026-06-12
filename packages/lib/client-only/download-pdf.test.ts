import { beforeEach, describe, expect, it, vi } from 'vitest';

import { downloadPDF } from './download-pdf';

vi.mock('../utils/envelope-download', () => ({
  getEnvelopeItemPdfUrl: () => 'https://example.com/download',
}));

vi.mock('./download-file', () => ({
  downloadFile: vi.fn(),
}));

const { downloadFile } = await import('./download-file');

const envelopeItem = { id: 'item-1', envelopeId: 'env-1' };

const mockFetch = (options: {
  ok: boolean;
  status: number;
  statusText?: string;
  contentType?: string;
  body?: unknown;
}) => {
  const headers = new Headers();

  if (options.contentType) {
    headers.set('Content-Type', options.contentType);
  }

  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: options.ok,
      status: options.status,
      statusText: options.statusText ?? '',
      headers,
      json: () => Promise.resolve(options.body),
      blob: () => Promise.resolve(new Blob(['pdf-bytes'], { type: 'application/pdf' })),
    }),
  );
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('downloadPDF', () => {
  it('should not save file and throw when server returns 400 JSON error', async () => {
    mockFetch({
      ok: false,
      status: 400,
      body: { error: 'Envelope env-1 must be pending to download a partially signed PDF', code: 'ENVELOPE_COMPLETED' },
    });

    await expect(
      downloadPDF({ envelopeItem, token: undefined, fileName: 'test.pdf', version: 'pending' }),
    ).rejects.toThrow('Envelope env-1 must be pending to download a partially signed PDF');

    expect(downloadFile).not.toHaveBeenCalled();
  });

  it('should not save file and throw when server returns 404', async () => {
    mockFetch({
      ok: false,
      status: 404,
      statusText: 'Not Found',
      body: { error: 'File not found' },
    });

    await expect(
      downloadPDF({ envelopeItem, token: undefined, fileName: 'test.pdf', version: 'original' }),
    ).rejects.toThrow('File not found');

    expect(downloadFile).not.toHaveBeenCalled();
  });

  it('should fall back to statusText when error JSON cannot be parsed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        headers: new Headers(),
        json: () => Promise.reject(new Error('invalid json')),
      }),
    );

    await expect(
      downloadPDF({ envelopeItem, token: undefined, fileName: 'test.pdf', version: 'signed' }),
    ).rejects.toThrow('Internal Server Error');

    expect(downloadFile).not.toHaveBeenCalled();
  });

  it('should throw when response is 200 but content-type is not PDF', async () => {
    mockFetch({
      ok: true,
      status: 200,
      contentType: 'application/json',
      body: { error: 'something' },
    });

    await expect(
      downloadPDF({ envelopeItem, token: undefined, fileName: 'test.pdf', version: 'pending' }),
    ).rejects.toThrow('Unexpected response content type');

    expect(downloadFile).not.toHaveBeenCalled();
  });

  it('should download signed PDF with correct filename', async () => {
    mockFetch({
      ok: true,
      status: 200,
      contentType: 'application/pdf',
    });

    await downloadPDF({ envelopeItem, token: undefined, fileName: 'contract.pdf', version: 'signed' });

    expect(downloadFile).toHaveBeenCalledWith({
      filename: 'contract_signed.pdf',
      data: expect.any(Blob),
    });
  });

  it('should download original PDF with correct filename', async () => {
    mockFetch({
      ok: true,
      status: 200,
      contentType: 'application/pdf',
    });

    await downloadPDF({ envelopeItem, token: undefined, fileName: 'contract.pdf', version: 'original' });

    expect(downloadFile).toHaveBeenCalledWith({
      filename: 'contract.pdf',
      data: expect.any(Blob),
    });
  });

  it('should download pending PDF with correct filename', async () => {
    mockFetch({
      ok: true,
      status: 200,
      contentType: 'application/pdf',
    });

    await downloadPDF({ envelopeItem, token: undefined, fileName: 'contract.pdf', version: 'pending' });

    expect(downloadFile).toHaveBeenCalledWith({
      filename: 'contract_pending.pdf',
      data: expect.any(Blob),
    });
  });
});
