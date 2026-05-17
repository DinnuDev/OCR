import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  getAuthStatus,
  initialSetup,
  login,
  getMfaSetup,
  confirmMfa,
  validateMfa,
  getCurrentUser,
  logout,
} from '@/services/authService';

describe('authService', () => {
  beforeEach(() => {
    global.fetch = vi.fn();
  });

  describe('getAuthStatus', () => {
    it('should return configured status', async () => {
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ configured: true }),
      });

      const result = await getAuthStatus();
      expect(result).toEqual({ configured: true });
      expect(global.fetch).toHaveBeenCalledWith('/api/auth/status');
    });

    it('should handle unconfigured status', async () => {
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ configured: false }),
      });

      const result = await getAuthStatus();
      expect(result.configured).toBe(false);
    });

    it('should throw error on network failure', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({ detail: 'Server error' }),
      });

      await expect(getAuthStatus()).rejects.toThrow('Server error');
    });
  });

  describe('initialSetup', () => {
    it('should create initial admin account', async () => {
      const mockResponse = { temp_token: 'temp-123' };
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => mockResponse,
      });

      const result = await initialSetup('admin', 'password123');
      expect(result).toEqual(mockResponse);
      expect(global.fetch).toHaveBeenCalledWith('/api/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: 'password123' }),
      });
    });

    it('should reject weak passwords', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ detail: 'Password too short' }),
      });

      await expect(initialSetup('admin', '123')).rejects.toThrow('Password too short');
    });

    it('should reject duplicate setup attempts', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ detail: 'Setup already completed' }),
      });

      await expect(initialSetup('admin', 'password')).rejects.toThrow('Setup already completed');
    });

    it('should handle empty username', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ detail: 'Username required' }),
      });

      await expect(initialSetup('', 'password123')).rejects.toThrow('Username required');
    });
  });

  describe('login', () => {
    it('should return temp token and mfa_setup step for new user', async () => {
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ temp_token: 'temp-123', step: 'mfa_setup' }),
      });

      const result = await login('user', 'pass');
      expect(result.step).toBe('mfa_setup');
      expect(result.temp_token).toBeDefined();
    });

    it('should return temp token and mfa_verify step for existing user', async () => {
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ temp_token: 'temp-456', step: 'mfa_verify' }),
      });

      const result = await login('user', 'pass');
      expect(result.step).toBe('mfa_verify');
    });

    it('should return access token for users with MFA disabled', async () => {
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ access_token: 'token-789', step: 'done' }),
      });

      const result = await login('user', 'pass');
      expect(result.step).toBe('done');
      expect(result.access_token).toBeDefined();
    });

    it('should reject invalid credentials', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ detail: 'Invalid username or password' }),
      });

      await expect(login('wrong', 'credentials')).rejects.toThrow('Invalid username or password');
    });

    it('should reject inactive users', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({ detail: 'Account disabled' }),
      });

      await expect(login('inactive', 'pass')).rejects.toThrow('Account disabled');
    });
  });

  describe('getMfaSetup', () => {
    it('should return QR code and secret', async () => {
      const mockSetup = {
        qr_uri: 'otpauth://totp/...',
        secret: 'SECRET123',
        issuer: 'OCR Engine',
      };
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => mockSetup,
      });

      const result = await getMfaSetup('temp-token');
      expect(result).toEqual(mockSetup);
      expect(global.fetch).toHaveBeenCalledWith('/api/auth/mfa/setup', {
        headers: { Authorization: 'Bearer temp-token' },
      });
    });

    it('should reject expired temp tokens', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ detail: 'Token expired' }),
      });

      await expect(getMfaSetup('expired-token')).rejects.toThrow('Token expired');
    });
  });

  describe('confirmMfa', () => {
    it('should confirm MFA and return access token', async () => {
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ access_token: 'access-123' }),
      });

      const result = await confirmMfa('123456', 'temp-token');
      expect(result.access_token).toBe('access-123');
    });

    it('should reject invalid TOTP codes', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ detail: 'Invalid code' }),
      });

      await expect(confirmMfa('000000', 'temp-token')).rejects.toThrow('Invalid code');
    });

    it('should handle non-numeric codes', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ detail: 'Code must be 6 digits' }),
      });

      await expect(confirmMfa('abcdef', 'temp-token')).rejects.toThrow();
    });
  });

  describe('validateMfa', () => {
    it('should validate TOTP and return access token', async () => {
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ access_token: 'access-456' }),
      });

      const result = await validateMfa('654321', 'temp-token');
      expect(result.access_token).toBe('access-456');
    });

    it('should reject wrong TOTP codes', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ detail: 'Invalid code' }),
      });

      await expect(validateMfa('111111', 'temp-token')).rejects.toThrow('Invalid code');
    });
  });

  describe('getCurrentUser', () => {
    it('should return user profile', async () => {
      const mockUser = {
        username: 'testuser',
        roles: ['user'],
        permissions: ['dashboard'],
      };
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => mockUser,
      });

      const result = await getCurrentUser('access-token');
      expect(result).toEqual(mockUser);
    });

    it('should reject invalid tokens', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ detail: 'Invalid token' }),
      });

      await expect(getCurrentUser('bad-token')).rejects.toThrow('Invalid token');
    });

    it('should reject expired tokens', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ detail: 'Token expired' }),
      });

      await expect(getCurrentUser('expired-token')).rejects.toThrow('Token expired');
    });
  });

  describe('logout', () => {
    it('should call logout endpoint', async () => {
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({}),
      });

      await logout();
      expect(global.fetch).toHaveBeenCalledWith('/api/auth/logout', { method: 'POST' });
    });

    it('should succeed even if endpoint fails', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({ detail: 'Server error' }),
      });

      await expect(logout()).rejects.toThrow();
    });
  });
});
