import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Home from './pages/Home';
import JoinPage from './pages/participant/JoinPage';
import PlayPage from './pages/participant/PlayPage';
import AdminLayout from './pages/admin/AdminLayout';
import QuizList from './pages/admin/QuizList';
import QuizEditor from './pages/admin/QuizEditor';
import SessionControl from './pages/admin/SessionControl';
import SessionBrowser from './pages/admin/SessionBrowser';
import SessionResults from './pages/admin/SessionResults';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/join/:joinCode" element={<JoinPage />} />
        <Route path="/play/:joinCode" element={<PlayPage />} />
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="quizzes" replace />} />
          <Route path="quizzes" element={<QuizList />} />
          <Route path="quizzes/new" element={<QuizEditor />} />
          <Route path="quizzes/:id/edit" element={<QuizEditor />} />
          <Route path="sessions" element={<SessionBrowser />} />
          <Route path="sessions/:joinCode" element={<SessionControl />} />
          <Route path="sessions/:joinCode/results" element={<SessionResults />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
