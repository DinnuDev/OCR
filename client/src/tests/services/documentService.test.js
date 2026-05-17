import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  getDocument,
  listDocuments,
  uploadDocument,
  deleteDocument,
  getOCR,
  reprocessOCR,
  postProcessDocument,
} from '@/services/documentService';

describe('documentService', () => {
  beforeEach(() => {
    global.fetch = vi.fn();
  });

  describe('listDocuments', () => {
    it('should return list of documents', async () => {
      const mockDocs = [
        { id: '1', name: 'doc1.pdf', status: 'completed' },
        { id: '2', name: 'doc2.pdf', status: 'processing' },
      ];
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => mockDocs,
      });

      const result = await listDocuments('token');
      expect(result).toEqual(mockDocs);
    });

    it('should return empty array when no documents', async () => {
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => [],
      });

      const result = await listDocuments('token');
      expect(result).toEqual([]);
    });

    it('should handle network errors', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({ detail: 'Server error' }),
      });

      await expect(listDocuments('token')).rejects.toThrow();
    });
  });

  describe('getDocument', () => {
    it('should return document details', async () => {
      const mockDoc = { id: '123', name: 'test.pdf', pages: 5 };
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => mockDoc,
      });

      const result = await getDocument('123');
      expect(result).toEqual(mockDoc);
    });

    it('should handle document not found', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({ detail: 'Not found' }),
      });

      await expect(getDocument('nonexistent')).rejects.toThrow('Not found');
    });
  });

  describe('uploadDocument', () => {
    it('should upload file successfully', async () => {
      const mockFile = new File(['content'], 'test.pdf', { type: 'application/pdf' });
      const mockResponse = { id: '123', status: 'uploaded' };
      
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => mockResponse,
      });

      const result = await uploadDocument(mockFile, 'token');
      expect(result).toEqual(mockResponse);
    });

    it('should reject unsupported file types', async () => {
      const mockFile = new File(['content'], 'test.exe', { type: 'application/exe' });
      
      global.fetch.mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ detail: 'Unsupported file type' }),
      });

      await expect(uploadDocument(mockFile, 'token')).rejects.toThrow('Unsupported file type');
    });

    it('should reject files exceeding size limit', async () => {
      const largeContent = new Array(100 * 1024 * 1024).join('a');
      const mockFile = new File([largeContent], 'large.pdf', { type: 'application/pdf' });
      
      global.fetch.mockResolvedValue({
        ok: false,
        status: 413,
        json: async () => ({ detail: 'File too large' }),
      });

      await expect(uploadDocument(mockFile, 'token')).rejects.toThrow('File too large');
    });

    it('should handle upload progress', async () => {
      const mockFile = new File(['content'], 'test.pdf', { type: 'application/pdf' });
      const onProgress = vi.fn();
      
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ id: '123' }),
      });

      await uploadDocument(mockFile, 'token', onProgress);
      expect(global.fetch).toHaveBeenCalled();
    });
  });

  describe('deleteDocument', () => {
    it('should delete document successfully', async () => {
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ success: true }),
      });

      await deleteDocument('123', 'token');
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/documents/123',
        expect.objectContaining({ method: 'DELETE' })
      );
    });

    it('should handle delete of non-existent document', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({ detail: 'Not found' }),
      });

      await expect(deleteDocument('ghost', 'token')).rejects.toThrow('Not found');
    });
  });

  describe('getOCR', () => {
    it('should return OCR text for completed document', async () => {
      const mockOCR = { text: 'Extracted text', status: 'completed' };
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ data: mockOCR }),
      });

      const result = await getOCR('123');
      expect(result.data.text).toBe('Extracted text');
      expect(result.data.status).toBe('completed');
    });

    it('should handle processing status', async () => {
      const mockOCR = { text: '', status: 'processing' };
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ data: mockOCR }),
      });

      const result = await getOCR('123');
      expect(result.data.status).toBe('processing');
    });

    it('should handle failed OCR', async () => {
      const mockOCR = { text: '', status: 'failed', error: 'OCR failed' };
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ data: mockOCR }),
      });

      const result = await getOCR('123');
      expect(result.data.status).toBe('failed');
    });
  });

  describe('reprocessOCR', () => {
    it('should trigger OCR reprocessing', async () => {
      const mockResult = { text: 'Reprocessed text', status: 'completed' };
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => mockResult,
      });

      const result = await reprocessOCR('123');
      expect(result.text).toBe('Reprocessed text');
    });

    it('should handle reprocess errors', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({ detail: 'Reprocessing failed' }),
      });

      await expect(reprocessOCR('123')).rejects.toThrow('Reprocessing failed');
    });
  });

  describe('postProcessDocument', () => {
    it('should extract data with schema', async () => {
      const mockExtracted = {
        document_type: 'invoice',
        data: { invoice_number: '12345', total: '100.00' },
        confidence: { invoice_number: { confidence: 0.95 } },
        valid: true,
      };
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => mockExtracted,
      });

      const result = await postProcessDocument('123', 'invoice');
      expect(result.document_type).toBe('invoice');
      expect(result.valid).toBe(true);
    });

    it('should auto-detect schema when not specified', async () => {
      const mockExtracted = {
        document_type: 'receipt',
        data: { merchant: 'Store', total: '50.00' },
        valid: true,
      };
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => mockExtracted,
      });

      const result = await postProcessDocument('123');
      expect(result.document_type).toBe('receipt');
    });

    it('should return validation errors', async () => {
      const mockExtracted = {
        document_type: 'invoice',
        data: { invoice_number: '' },
        valid: false,
        errors: ['Invoice number is required'],
      };
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => mockExtracted,
      });

      const result = await postProcessDocument('123', 'invoice');
      expect(result.valid).toBe(false);
      expect(result.errors).toHaveLength(1);
    });

    it('should include confidence scores', async () => {
      const mockExtracted = {
        document_type: 'invoice',
        data: { total: '100.00' },
        confidence: {
          total: { confidence: 0.92, method: 'ml' },
        },
        valid: true,
      };
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => mockExtracted,
      });

      const result = await postProcessDocument('123', 'invoice');
      expect(result.confidence.total.confidence).toBeGreaterThan(0.9);
    });
  });
});
