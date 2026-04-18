import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import AdminLayout from '../../../pages/admin/AdminLayout';

vi.mock('../../../api', () => ({
  api: {
    post: vi.fn(),
    get: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

import { api } from '../../../api';

function renderAdminLayout() {
  render(
    <MemoryRouter initialEntries={['/admin']}>
      <Routes>
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<div>Admin Home</div>} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  sessionStorage.clear();
  vi.clearAllMocks();
});

describe('AdminLayout', () => {
  it('renders the login form when no key is stored', () => {
    renderAdminLayout();
    expect(screen.getByPlaceholderText('Admin key')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /enter/i })).toBeInTheDocument();
  });

  it('submit button is disabled when input is empty', () => {
    renderAdminLayout();
    expect(screen.getByRole('button', { name: /enter/i })).toBeDisabled();
  });

  it('shows error message on wrong key', async () => {
    api.post.mockRejectedValueOnce(new Error('Unauthorized'));
    renderAdminLayout();

    await userEvent.type(screen.getByPlaceholderText('Admin key'), 'wrong-key');
    await userEvent.click(screen.getByRole('button', { name: /enter/i }));

    await waitFor(() => {
      expect(screen.getByText('Wrong key')).toBeInTheDocument();
    });
  });

  it('shows admin nav after successful login', async () => {
    api.post.mockResolvedValueOnce({ ok: true });
    renderAdminLayout();

    await userEvent.type(screen.getByPlaceholderText('Admin key'), 'correct-key');
    await userEvent.click(screen.getByRole('button', { name: /enter/i }));

    await waitFor(() => {
      expect(screen.getByText('Quizer Admin')).toBeInTheDocument();
    });
  });

  it('shows logout button in authenticated state', async () => {
    api.post.mockResolvedValueOnce({ ok: true });
    renderAdminLayout();

    await userEvent.type(screen.getByPlaceholderText('Admin key'), 'correct-key');
    await userEvent.click(screen.getByRole('button', { name: /enter/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /logout/i })).toBeInTheDocument();
    });
  });

  it('logout returns to login form', async () => {
    api.post.mockResolvedValueOnce({ ok: true });
    renderAdminLayout();

    await userEvent.type(screen.getByPlaceholderText('Admin key'), 'correct-key');
    await userEvent.click(screen.getByRole('button', { name: /enter/i }));

    await waitFor(() => screen.getByRole('button', { name: /logout/i }));
    await userEvent.click(screen.getByRole('button', { name: /logout/i }));

    expect(screen.getByPlaceholderText('Admin key')).toBeInTheDocument();
  });
});
