import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import QuizEditor from '../../../pages/admin/QuizEditor';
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

function renderEditor(path = '/admin/quizzes/new') {
  // Put a valid key in sessionStorage so AdminLayout skips login
  sessionStorage.setItem('adminKey', 'test-key');
  // Mock verify
  api.post.mockResolvedValue({ ok: true });

  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin" element={<AdminLayout />}>
          <Route path="quizzes/new" element={<QuizEditor />} />
          <Route path="quizzes/:id/edit" element={<QuizEditor />} />
          <Route path="quizzes" element={<div>Quiz List</div>} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
});

describe('QuizEditor - new quiz', () => {
  it('renders title input and add-question buttons', () => {
    renderEditor();
    expect(screen.getByPlaceholderText(/javascript basics/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /\+ multiple choice/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /\+ open-ended/i })).toBeInTheDocument();
  });

  it('adds a multiple choice question card', async () => {
    renderEditor();
    await userEvent.click(screen.getByRole('button', { name: /\+ multiple choice/i }));
    expect(screen.getByText('Q1')).toBeInTheDocument();
    // The badge text is exactly "Multiple Choice" (not the button)
    const badges = screen.getAllByText(/multiple choice/i);
    expect(badges.length).toBeGreaterThanOrEqual(1);
  });

  it('adds an open-ended question card', async () => {
    renderEditor();
    await userEvent.click(screen.getByRole('button', { name: /\+ open-ended/i }));
    expect(screen.getByText('Q1')).toBeInTheDocument();
    const badges = screen.getAllByText(/open-ended/i);
    expect(badges.length).toBeGreaterThanOrEqual(1);
  });

  it('can add multiple questions', async () => {
    renderEditor();
    await userEvent.click(screen.getByRole('button', { name: /\+ multiple choice/i }));
    await userEvent.click(screen.getByRole('button', { name: /\+ open-ended/i }));
    expect(screen.getByText('Q1')).toBeInTheDocument();
    expect(screen.getByText('Q2')).toBeInTheDocument();
  });

  it('delete button removes a question', async () => {
    renderEditor();
    await userEvent.click(screen.getByRole('button', { name: /\+ multiple choice/i }));
    expect(screen.getByText('Q1')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '✕' }));
    expect(screen.queryByText('Q1')).not.toBeInTheDocument();
  });

  it('saves quiz and redirects on success', async () => {
    api.post
      .mockResolvedValueOnce({ ok: true })         // verify (from AdminLayout)
      .mockResolvedValueOnce({ id: 42, title: 'My Quiz' }) // create quiz
      .mockResolvedValueOnce({ id: 1, type: 'open_ended' }); // add question

    renderEditor();
    await userEvent.type(screen.getByPlaceholderText(/javascript basics/i), 'My Quiz');
    await userEvent.click(screen.getByRole('button', { name: /\+ open-ended/i }));
    await userEvent.type(screen.getByPlaceholderText(/enter question text/i), 'What is AI?');

    await userEvent.click(screen.getByRole('button', { name: /save quiz/i }));

    await waitFor(() => {
      expect(screen.getByText('Quiz List')).toBeInTheDocument();
    });
  });

  it('shows image URL input for each question', async () => {
    renderEditor();
    await userEvent.click(screen.getByRole('button', { name: /\+ multiple choice/i }));
    expect(screen.getByPlaceholderText(/https:\/\/example.com\/image.jpg/i)).toBeInTheDocument();
  });
});

describe('QuizEditor - edit mode', () => {
  it('loads existing quiz data', async () => {
    api.get.mockResolvedValueOnce({
      id: 5,
      title: 'Existing Quiz',
      questions: [
        {
          id: 10,
          type: 'multiple_choice',
          prompt: 'Old question?',
          time_limit_s: 20,
          image_url: '',
          options: [
            { id: 1, label: 'A', text: 'Opt A', is_correct: false },
            { id: 2, label: 'B', text: 'Opt B', is_correct: true },
            { id: 3, label: 'C', text: 'Opt C', is_correct: false },
            { id: 4, label: 'D', text: 'Opt D', is_correct: false },
          ],
        },
      ],
    });

    renderEditor('/admin/quizzes/5/edit');

    await waitFor(() => {
      expect(screen.getByDisplayValue('Existing Quiz')).toBeInTheDocument();
    });
    expect(screen.getByDisplayValue('Old question?')).toBeInTheDocument();
  });
});
