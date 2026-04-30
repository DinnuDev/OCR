import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  listUsers,
  createUser,
  updateUser,
  deleteUser,
  syncFromFiles,
} from '@/services/adminService';

describe('adminService', () => {
  beforeEach(() => {
    global.fetch = vi.fn();
  });

  describe('listUsers', () => {
    it('should return list of users', async () => {
      const mockUsers = [
        { username: 'admin', roles: ['admin'] },
        { username: 'user1', roles: ['user'] },
      ];
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => mockUsers,
      });

      const result = await listUsers('token-123');
      expect(result).toEqual(mockUsers);
      expect(global.fetch).toHaveBeenCalledWith('/api/admin/users', {
        headers: { Authorization: 'Bearer token-123' },
      });
    });

    it('should return empty array when no users', async () => {
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => [],
      });

      const result = await listUsers('token');
      expect(result).toEqual([]);
    });

    it('should reject non-admin users', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({ detail: 'Admin access required' }),
      });

      await expect(listUsers('user-token')).rejects.toThrow('Admin access required');
    });
  });

  describe('createUser', () => {
    it('should create new user successfully', async () => {
      const newUser = {
        username: 'newuser',
        password: 'password123',
        roles: ['user'],
        permissions: ['dashboard'],
      };
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ success: true }),
      });

      await createUser('admin-token', newUser);
      expect(global.fetch).toHaveBeenCalledWith('/api/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer admin-token',
        },
        body: JSON.stringify(newUser),
      });
    });

    it('should reject duplicate usernames', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ detail: 'Username already exists' }),
      });

      await expect(createUser('token', { username: 'admin' })).rejects.toThrow('Username already exists');
    });

    it('should reject weak passwords', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ detail: 'Password must be at least 8 characters' }),
      });

      await expect(createUser('token', { username: 'test', password: '123' })).rejects.toThrow();
    });

    it('should handle missing required fields', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 422,
        json: async () => ({ detail: 'Username required' }),
      });

      await expect(createUser('token', {})).rejects.toThrow();
    });

    it('should create user with optional fields', async () => {
      const userWithProfile = {
        username: 'user',
        password: 'pass123',
        display_name: 'Test User',
        email: 'test@example.com',
        phone: '1234567890',
        avatar_data: 'base64...',
      };
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ success: true }),
      });

      await createUser('token', userWithProfile);
      expect(global.fetch).toHaveBeenCalled();
    });
  });

  describe('updateUser', () => {
    it('should update user profile', async () => {
      const updates = {
        display_name: 'Updated Name',
        email: 'new@example.com',
      };
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ success: true }),
      });

      await updateUser('token', 'user1', updates);
      expect(global.fetch).toHaveBeenCalledWith('/api/admin/users/user1', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token',
        },
        body: JSON.stringify(updates),
      });
    });

    it('should update user password', async () => {
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ success: true }),
      });

      await updateUser('token', 'user1', { password: 'newpassword123' });
      expect(global.fetch).toHaveBeenCalled();
    });

    it('should update user roles', async () => {
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ success: true }),
      });

      await updateUser('token', 'user1', { roles: ['admin', 'user'] });
      expect(global.fetch).toHaveBeenCalled();
    });

    it('should update user permissions', async () => {
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ success: true }),
      });

      await updateUser('token', 'user1', { permissions: ['dashboard', 'upload'] });
      expect(global.fetch).toHaveBeenCalled();
    });

    it('should toggle user active status', async () => {
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ success: true }),
      });

      await updateUser('token', 'user1', { is_active: false });
      expect(global.fetch).toHaveBeenCalled();
    });

    it('should reject invalid username', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({ detail: 'User not found' }),
      });

      await expect(updateUser('token', 'nonexistent', {})).rejects.toThrow('User not found');
    });

    it('should handle URL encoding for special characters', async () => {
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ success: true }),
      });

      await updateUser('token', 'user@example.com', { email: 'new@test.com' });
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('user%40example.com'),
        expect.any(Object)
      );
    });
  });

  describe('deleteUser', () => {
    it('should delete user successfully', async () => {
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ success: true }),
      });

      await deleteUser('admin-token', 'user1');
      expect(global.fetch).toHaveBeenCalledWith('/api/admin/users/user1', {
        method: 'DELETE',
        headers: { Authorization: 'Bearer admin-token' },
      });
    });

    it('should reject deleting non-existent user', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({ detail: 'User not found' }),
      });

      await expect(deleteUser('token', 'ghost')).rejects.toThrow('User not found');
    });

    it('should prevent self-deletion', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ detail: 'Cannot delete yourself' }),
      });

      await expect(deleteUser('token', 'admin')).rejects.toThrow('Cannot delete yourself');
    });

    it('should prevent deleting last admin', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ detail: 'Cannot delete the last admin' }),
      });

      await expect(deleteUser('token', 'admin')).rejects.toThrow('Cannot delete the last admin');
    });
  });

  describe('syncFromFiles', () => {
    it('should sync successfully', async () => {
      const mockResult = {
        success: true,
        stats: {
          schemas_synced: 5,
          rules_synced: 10,
          workflows_synced: 3,
          errors: [],
        },
      };
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => mockResult,
      });

      const result = await syncFromFiles('token');
      expect(result).toEqual(mockResult);
    });

    it('should return errors when sync partially fails', async () => {
      const mockResult = {
        success: false,
        stats: {
          schemas_synced: 3,
          rules_synced: 5,
          workflows_synced: 0,
          errors: ['Invalid workflow format'],
        },
      };
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => mockResult,
      });

      const result = await syncFromFiles('token');
      expect(result.success).toBe(false);
      expect(result.stats.errors).toHaveLength(1);
    });

    it('should reject non-admin access', async () => {
      global.fetch.mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({ detail: 'Admin access required' }),
      });

      await expect(syncFromFiles('user-token')).rejects.toThrow('Admin access required');
    });
  });
});
