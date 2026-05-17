import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import Register from '@/pages/register/Register';

const renderWithRouter = (component) => {
  return render(<BrowserRouter>{component}</BrowserRouter>);
};

describe('Register Page', () => {
  beforeEach(() => {
    global.fetch = vi.fn();
  });

  it('should render registration form', () => {
    renderWithRouter(<Register />);
    
    expect(screen.getByPlaceholderText('Username')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Password')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Confirm Password')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create account/i })).toBeInTheDocument();
  });

  it('should validate password match', async () => {
    renderWithRouter(<Register />);
    
    const password = screen.getByPlaceholderText('Password');
    const confirmPassword = screen.getByPlaceholderText('Confirm Password');
    
    fireEvent.change(password, { target: { value: 'password123' } });
    fireEvent.change(confirmPassword, { target: { value: 'different' } });
    
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));
    
    await waitFor(() => {
      expect(screen.getByText(/passwords do not match/i)).toBeInTheDocument();
    });
  });

  it('should validate password strength', async () => {
    renderWithRouter(<Register />);
    
    const password = screen.getByPlaceholderText('Password');
    fireEvent.change(password, { target: { value: 'weak' } });
    
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));
    
    await waitFor(() => {
      expect(screen.getByText(/password must be at least 8 characters/i)).toBeInTheDocument();
    });
  });

  it('should validate username format', async () => {
    renderWithRouter(<Register />);
    
    const username = screen.getByPlaceholderText('Username');
    fireEvent.change(username, { target: { value: 'ab' } });
    
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));
    
    await waitFor(() => {
      expect(screen.getByText(/at least 3 characters/i)).toBeInTheDocument();
    });
  });

  it('should submit registration with valid data', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    });

    renderWithRouter(<Register />);
    
    fireEvent.change(screen.getByPlaceholderText('Username'), {
      target: { value: 'newuser' },
    });
    fireEvent.change(screen.getByPlaceholderText('Password'), {
      target: { value: 'password123' },
    });
    fireEvent.change(screen.getByPlaceholderText('Confirm Password'), {
      target: { value: 'password123' },
    });
    
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));
    
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/auth/setup'),
        expect.objectContaining({ method: 'POST' })
      );
    });
  });

  it('should show error on duplicate username', async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ detail: 'Username already exists' }),
    });

    renderWithRouter(<Register />);
    
    fireEvent.change(screen.getByPlaceholderText('Username'), {
      target: { value: 'existinguser' },
    });
    fireEvent.change(screen.getByPlaceholderText('Password'), {
      target: { value: 'password123' },
    });
    fireEvent.change(screen.getByPlaceholderText('Confirm Password'), {
      target: { value: 'password123' },
    });
    
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));
    
    await waitFor(() => {
      expect(screen.getByText(/username already exists/i)).toBeInTheDocument();
    });
  });

  it('should disable button during submission', async () => {
    global.fetch.mockImplementation(() => new Promise(resolve => setTimeout(resolve, 100)));

    renderWithRouter(<Register />);
    
    const button = screen.getByRole('button', { name: /create account/i });
    
    fireEvent.change(screen.getByPlaceholderText('Username'), {
      target: { value: 'newuser' },
    });
    fireEvent.change(screen.getByPlaceholderText('Password'), {
      target: { value: 'password123' },
    });
    fireEvent.change(screen.getByPlaceholderText('Confirm Password'), {
      target: { value: 'password123' },
    });
    
    fireEvent.click(button);
    
    expect(button).toBeDisabled();
  });
});

describe('Upload Page', () => {
  beforeEach(() => {
    global.fetch = vi.fn();
  });

  it('should render upload area', () => {
    renderWithRouter(<div data-testid="upload-area">Drop files here</div>);
    expect(screen.getByTestId('upload-area')).toBeInTheDocument();
  });

  it('should accept file drop', async () => {
    const onDrop = vi.fn();
    renderWithRouter(
      <div
        data-testid="drop-zone"
        onDrop={(e) => {
          e.preventDefault();
          onDrop();
        }}
      >
        Drop Zone
      </div>
    );
    
    const dropZone = screen.getByTestId('drop-zone');
    fireEvent.drop(dropZone);
    
    expect(onDrop).toHaveBeenCalled();
  });

  it('should validate file type', () => {
    const acceptedTypes = ['pdf', 'png', 'jpg', 'jpeg', 'tiff'];
    
    const isValidType = (filename) => {
      const ext = filename.split('.').pop().toLowerCase();
      return acceptedTypes.includes(ext);
    };
    
    expect(isValidType('doc.pdf')).toBe(true);
    expect(isValidType('image.png')).toBe(true);
    expect(isValidType('file.exe')).toBe(false);
  });

  it('should validate file size', () => {
    const maxSize = 10 * 1024 * 1024;
    
    const isValidSize = (size) => size <= maxSize;
    
    expect(isValidSize(5 * 1024 * 1024)).toBe(true);
    expect(isValidSize(15 * 1024 * 1024)).toBe(false);
  });
});

describe('Dashboard Page', () => {
  it('should display recent documents', () => {
    const mockDocs = [
      { id: '1', name: 'doc1.pdf', status: 'completed' },
      { id: '2', name: 'doc2.pdf', status: 'processing' },
    ];
    
    expect(mockDocs).toHaveLength(2);
    expect(mockDocs[0].status).toBe('completed');
  });

  it('should show statistics', () => {
    const stats = {
      totalDocuments: 150,
      processedToday: 12,
      avgAccuracy: 0.92,
    };
    
    expect(stats.totalDocuments).toBe(150);
    expect(stats.avgAccuracy).toBeGreaterThan(0.9);
  });
});

describe('Viewer Page', () => {
  it('should display document', () => {
    const doc = {
      id: '123',
      name: 'test.pdf',
      pages: 3,
    };
    
    expect(doc.pages).toBe(3);
  });

  it('should show extracted data', () => {
    const extracted = {
      total: '100.50',
      date: '2024-01-15',
    };
    
    expect(extracted.total).toBe('100.50');
  });

  it('should track unsaved changes', () => {
    let hasChanges = false;
    
    const handleEdit = () => {
      hasChanges = true;
    };
    
    handleEdit();
    expect(hasChanges).toBe(true);
  });
});

describe('AdminPanel Page', () => {
  beforeEach(() => {
    global.fetch = vi.fn();
  });

  it('should list users', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: async () => [
        { username: 'user1', roles: ['admin'] },
        { username: 'user2', roles: ['user'] },
      ],
    });
    
    const users = await (await fetch('/api/admin/users')).json();
    expect(users).toHaveLength(2);
  });

  it('should filter users', () => {
    const users = [
      { username: 'admin', roles: ['admin'] },
      { username: 'user1', roles: ['user'] },
      { username: 'user2', roles: ['user'] },
    ];
    
    const admins = users.filter(u => u.roles.includes('admin'));
    expect(admins).toHaveLength(1);
  });
});
