import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import JoinPage from '../../../pages/participant/JoinPage';

vi.mock('../../../api', () => ({
  api: { post: vi.fn(), get: vi.fn() },
}));

import { api } from '../../../api';

function renderJoinPage(joinCode = 'ABC123') {
  render(
    <MemoryRouter initialEntries={[`/join/${joinCode}`]}>
      <Routes>
        <Route path="/join/:joinCode" element={<JoinPage />} />
        <Route path="/play/:joinCode" element={<div>Play Page</div>} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
});

describe('JoinPage', () => {
  it('renders join form with join code displayed', () => {
    renderJoinPage('ABC123');
    expect(screen.getByText('ABC123')).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/your nickname/i)).toBeInTheDocument();
  });

  it('join button is disabled when nickname is empty', () => {
    renderJoinPage();
    expect(screen.getByRole('button', { name: /join/i })).toBeDisabled();
  });

  it('enables join button when nickname is typed', async () => {
    renderJoinPage();
    await userEvent.type(screen.getByPlaceholderText(/your nickname/i), 'Alice');
    expect(screen.getByRole('button', { name: /join/i })).not.toBeDisabled();
  });

  it('redirects to play page on successful join', async () => {
    api.post.mockResolvedValueOnce({ participantId: 42, nickname: 'Alice' });
    renderJoinPage('ABC123');

    await userEvent.type(screen.getByPlaceholderText(/your nickname/i), 'Alice');
    await userEvent.click(screen.getByRole('button', { name: /join/i }));

    await waitFor(() => {
      expect(screen.getByText('Play Page')).toBeInTheDocument();
    });

    // Check sessionStorage was set
    const stored = JSON.parse(sessionStorage.getItem('participant_ABC123'));
    expect(stored.nickname).toBe('Alice');
    expect(stored.participantId).toBe(42);
  });

  it('shows error when nickname is taken', async () => {
    api.post.mockRejectedValueOnce(
      Object.assign(new Error('Nickname already taken in this session'), { status: 409 })
    );
    renderJoinPage();

    await userEvent.type(screen.getByPlaceholderText(/your nickname/i), 'Alice');
    await userEvent.click(screen.getByRole('button', { name: /join/i }));

    await waitFor(() => {
      expect(screen.getByText(/already taken/i)).toBeInTheDocument();
    });
  });

  it('shows error when session is not found', async () => {
    api.post.mockRejectedValueOnce(
      Object.assign(new Error('Session not found'), { status: 404 })
    );
    renderJoinPage('XXXXXX');

    await userEvent.type(screen.getByPlaceholderText(/your nickname/i), 'Bob');
    await userEvent.click(screen.getByRole('button', { name: /join/i }));

    await waitFor(() => {
      expect(screen.getByText(/session not found/i)).toBeInTheDocument();
    });
  });

  it('trims whitespace from nickname before joining', async () => {
    api.post.mockResolvedValueOnce({ participantId: 1, nickname: 'Alice' });
    renderJoinPage();

    await userEvent.type(screen.getByPlaceholderText(/your nickname/i), '  Alice  ');
    await userEvent.click(screen.getByRole('button', { name: /join/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ nickname: 'Alice' })
      );
    });
  });
});
