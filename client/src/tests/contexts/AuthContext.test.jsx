import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';

vi.mock('@/services/authService', () => ({
  getCurrentUser: vi.fn(),
  logout: vi.fn(),
}));

vi.mock('@/utils/crypto', () => ({
  clearSession: vi.fn(),
}));

describe('AuthContext', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('should provide initial null state', () => {
    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    });

    expect(result.current.user).toBeNull();
    expect(result.current.token).toBeNull();
  });

  it('should load user from localStorage on mount', async () => {
    const { getCurrentUser } = await import('@/services/authService');
    const mockUser = { username: 'testuser', roles: ['user'] };
    
    localStorage.setItem('token', 'stored-token');
    getCurrentUser.mockResolvedValue(mockUser);

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    });

    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 100));
    });

    expect(result.current.user).toEqual(mockUser);
    expect(result.current.token).toBe('stored-token');
  });

  it('should handle login', async () => {
    const { getCurrentUser } = await import('@/services/authService');
    const mockUser = { username: 'newuser', roles: ['user'] };
    getCurrentUser.mockResolvedValue(mockUser);

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    });

    await act(async () => {
      await result.current.login('new-token');
    });

    expect(result.current.token).toBe('new-token');
    expect(result.current.user).toEqual(mockUser);
    expect(localStorage.getItem('token')).toBe('new-token');
  });

  it('should handle logout', async () => {
    const { logout: apiLogout } = await import('@/services/authService');
    const { clearSession } = await import('@/utils/crypto');
    apiLogout.mockResolvedValue({});
    
    localStorage.setItem('token', 'some-token');

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    });

    await act(async () => {
      await result.current.logout();
    });

    expect(result.current.token).toBeNull();
    expect(result.current.user).toBeNull();
    expect(localStorage.getItem('token')).toBeNull();
    expect(clearSession).toHaveBeenCalled();
  });

  it('should handle expired token on mount', async () => {
    const { getCurrentUser } = await import('@/services/authService');
    getCurrentUser.mockRejectedValue(new Error('Token expired'));
    
    localStorage.setItem('token', 'expired-token');

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    });

    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 100));
    });

    expect(result.current.token).toBeNull();
    expect(result.current.user).toBeNull();
    expect(localStorage.getItem('token')).toBeNull();
  });

  it('should refresh user data', async () => {
    const { getCurrentUser } = await import('@/services/authService');
    const mockUser = { username: 'user', roles: ['user'] };
    const updatedUser = { username: 'user', roles: ['admin', 'user'] };
    
    getCurrentUser.mockResolvedValueOnce(mockUser).mockResolvedValueOnce(updatedUser);
    
    localStorage.setItem('token', 'valid-token');

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    });

    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 100));
    });

    expect(result.current.user).toEqual(mockUser);

    await act(async () => {
      await result.current.login('valid-token');
    });

    expect(result.current.user).toEqual(updatedUser);
  });

  it('should handle concurrent login calls', async () => {
    const { getCurrentUser } = await import('@/services/authService');
    getCurrentUser.mockResolvedValue({ username: 'user' });

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    });

    await act(async () => {
      await Promise.all([
        result.current.login('token-1'),
        result.current.login('token-2'),
        result.current.login('token-3'),
      ]);
    });

    expect(result.current.token).toBeTruthy();
    expect(getCurrentUser).toHaveBeenCalled();
  });

  it('should maintain state across re-renders', () => {
    const { result, rerender } = renderHook(() => useAuth(), {
      wrapper: AuthProvider,
    });

    const initialUser = result.current.user;
    rerender();
    expect(result.current.user).toBe(initialUser);
  });

  it('should not throw when localStorage is unavailable', () => {
    const originalSetItem = localStorage.setItem;
    localStorage.setItem = vi.fn(() => {
      throw new Error('QuotaExceededError');
    });

    expect(() => {
      renderHook(() => useAuth(), { wrapper: AuthProvider });
    }).not.toThrow();

    localStorage.setItem = originalSetItem;
  });
});
