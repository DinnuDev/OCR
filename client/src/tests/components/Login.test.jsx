import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import Login from '@/pages/login/Login';
import { AuthContext } from '@/contexts/AuthContext';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('@/services/authService', () => ({
  getAuthStatus: vi.fn(),
  login: vi.fn(),
}));

describe('Login Component', () => {
  const mockAuthContext = {
    token: null,
    user: null,
    login: vi.fn(),
    logout: vi.fn(),
  };

  const renderLogin = () => {
    return render(
      <BrowserRouter>
        <AuthContext.Provider value={mockAuthContext}>
          <Login />
        </AuthContext.Provider>
      </BrowserRouter>
    );
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should render login form', () => {
    renderLogin();
    expect(screen.getByPlaceholderText('Username')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Password')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
  });

  it('should redirect when already authenticated', () => {
    const authContext = { ...mockAuthContext, token: 'valid-token' };
    render(
      <BrowserRouter>
        <AuthContext.Provider value={authContext}>
          <Login />
        </AuthContext.Provider>
      </BrowserRouter>
    );
    expect(mockNavigate).toHaveBeenCalledWith('/', { replace: true });
  });

  it('should show validation error for empty username', async () => {
    renderLogin();
    const submitButton = screen.getByRole('button', { name: /sign in/i });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.getByText(/please enter your username/i)).toBeInTheDocument();
    });
  });

  it('should show validation error for empty password', async () => {
    renderLogin();
    const usernameInput = screen.getByPlaceholderText('Username');
    fireEvent.change(usernameInput, { target: { value: 'testuser' } });
    
    const submitButton = screen.getByRole('button', { name: /sign in/i });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.getByText(/please enter your password/i)).toBeInTheDocument();
    });
  });

  it('should handle successful login with MFA setup', async () => {
    const { getAuthStatus, login } = await import('@/services/authService');
    getAuthStatus.mockResolvedValue({ configured: true });
    login.mockResolvedValue({ temp_token: 'temp-123', step: 'mfa_setup' });

    renderLogin();
    
    fireEvent.change(screen.getByPlaceholderText('Username'), {
      target: { value: 'newuser' },
    });
    fireEvent.change(screen.getByPlaceholderText('Password'), {
      target: { value: 'password123' },
    });
    
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/mfa-setup', {
        state: { tempToken: 'temp-123' },
      });
    });
  });

  it('should handle successful login with MFA verify', async () => {
    const { getAuthStatus, login } = await import('@/services/authService');
    getAuthStatus.mockResolvedValue({ configured: true });
    login.mockResolvedValue({ temp_token: 'temp-456', step: 'mfa_verify' });

    renderLogin();
    
    fireEvent.change(screen.getByPlaceholderText('Username'), {
      target: { value: 'existinguser' },
    });
    fireEvent.change(screen.getByPlaceholderText('Password'), {
      target: { value: 'password123' },
    });
    
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/mfa-verify', {
        state: { tempToken: 'temp-456' },
      });
    });
  });

  it('should handle login with disabled MFA', async () => {
    const { getAuthStatus, login } = await import('@/services/authService');
    getAuthStatus.mockResolvedValue({ configured: true });
    login.mockResolvedValue({ access_token: 'access-789', step: 'done' });

    renderLogin();
    
    fireEvent.change(screen.getByPlaceholderText('Username'), {
      target: { value: 'nomfauser' },
    });
    fireEvent.change(screen.getByPlaceholderText('Password'), {
      target: { value: 'password123' },
    });
    
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/mfa-verify', {
        state: { accessToken: 'access-789' },
      });
    });
  });

  it('should display error message on failed login', async () => {
    const { getAuthStatus, login } = await import('@/services/authService');
    getAuthStatus.mockResolvedValue({ configured: true });
    login.mockRejectedValue(new Error('Invalid credentials'));

    renderLogin();
    
    fireEvent.change(screen.getByPlaceholderText('Username'), {
      target: { value: 'wronguser' },
    });
    fireEvent.change(screen.getByPlaceholderText('Password'), {
      target: { value: 'wrongpass' },
    });
    
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByText(/invalid credentials/i)).toBeInTheDocument();
    });
  });

  it('should disable form during login', async () => {
    const { getAuthStatus, login } = await import('@/services/authService');
    getAuthStatus.mockResolvedValue({ configured: true });
    login.mockImplementation(() => new Promise(resolve => setTimeout(resolve, 1000)));

    renderLogin();
    
    fireEvent.change(screen.getByPlaceholderText('Username'), {
      target: { value: 'user' },
    });
    fireEvent.change(screen.getByPlaceholderText('Password'), {
      target: { value: 'pass' },
    });
    
    const submitButton = screen.getByRole('button', { name: /sign in/i });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(submitButton).toHaveClass('ant-btn-loading');
    });
  });

  it('should show link to registration', () => {
    renderLogin();
    expect(screen.getByText(/create account/i)).toBeInTheDocument();
  });

  it('should clear error when typing', async () => {
    const { getAuthStatus, login } = await import('@/services/authService');
    getAuthStatus.mockResolvedValue({ configured: true });
    login.mockRejectedValue(new Error('Login failed'));

    renderLogin();
    
    fireEvent.change(screen.getByPlaceholderText('Username'), {
      target: { value: 'user' },
    });
    fireEvent.change(screen.getByPlaceholderText('Password'), {
      target: { value: 'pass' },
    });
    
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByText(/login failed/i)).toBeInTheDocument();
    });

    const closeButton = screen.getByRole('button', { name: /close/i });
    fireEvent.click(closeButton);

    await waitFor(() => {
      expect(screen.queryByText(/login failed/i)).not.toBeInTheDocument();
    });
  });
});
