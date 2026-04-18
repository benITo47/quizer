import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import SessionBrowser from '../../../pages/admin/SessionBrowser';

vi.mock('../../../api', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

import { api } from '../../../api';

function renderBrowser() {
  render(
    <MemoryRouter initialEntries={['/admin/sessions']}>
      <Routes>
        <Route path="/admin/sessions" element={<SessionBrowser />} />
        <Route path="/admin/sessions/:joinCode/results" element={<div>Results Page</div>} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => vi.clearAllMocks());

describe('SessionBrowser', () => {
  it('shows loading state initially', () => {
    api.get.mockReturnValue(new Promise(() => {})); // never resolves
    renderBrowser();
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  it('shows empty state when no sessions exist', async () => {
    api.get.mockResolvedValueOnce([]);
    renderBrowser();
    await waitFor(() => {
      expect(screen.getByText(/no sessions yet/i)).toBeInTheDocument();
    });
  });

  it('renders session list with quiz title and code', async () => {
    api.get.mockResolvedValueOnce([
      {
        id: 1,
        quiz_title: 'JavaScript Quiz',
        join_code: 'ABC123',
        status: 'finished',
        participant_count: 5,
        created_at: '2024-01-15T10:00:00.000Z',
      },
    ]);
    renderBrowser();
    await waitFor(() => {
      expect(screen.getByText('JavaScript Quiz')).toBeInTheDocument();
      expect(screen.getByText('ABC123')).toBeInTheDocument();
      expect(screen.getByText(/5 participants/i)).toBeInTheDocument();
    });
  });

  it('shows error message on fetch failure', async () => {
    api.get.mockRejectedValueOnce(new Error('Network error'));
    renderBrowser();
    await waitFor(() => {
      expect(screen.getByText(/failed to load sessions/i)).toBeInTheDocument();
    });
  });

  it('navigates to results on row click', async () => {
    api.get.mockResolvedValueOnce([
      {
        id: 1,
        quiz_title: 'Click Test',
        join_code: 'XYZ789',
        status: 'finished',
        participant_count: 2,
        created_at: '2024-01-15T10:00:00.000Z',
      },
    ]);
    renderBrowser();
    await waitFor(() => screen.getByText('Click Test'));
    await userEvent.click(screen.getByText('Click Test'));
    expect(screen.getByText('Results Page')).toBeInTheDocument();
  });

  it('displays correct status badge for each status', async () => {
    api.get.mockResolvedValueOnce([
      { id: 1, quiz_title: 'A', join_code: 'AA1111', status: 'lobby', participant_count: 0, created_at: '2024-01-15T10:00:00.000Z' },
      { id: 2, quiz_title: 'B', join_code: 'BB2222', status: 'active', participant_count: 3, created_at: '2024-01-15T10:00:00.000Z' },
      { id: 3, quiz_title: 'C', join_code: 'CC3333', status: 'finished', participant_count: 7, created_at: '2024-01-15T10:00:00.000Z' },
    ]);
    renderBrowser();
    await waitFor(() => {
      expect(screen.getByText('lobby')).toBeInTheDocument();
      expect(screen.getByText('active')).toBeInTheDocument();
      expect(screen.getByText('finished')).toBeInTheDocument();
    });
  });
});
