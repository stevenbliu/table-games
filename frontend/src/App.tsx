import React, { Suspense, lazy, useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from './app/hooks';
import { selectAuthStatus, logout } from './features/auth/authSlice';

import Layout from './components/Layout';
import Login from './features/auth/LoginPage';
import ErrorBanner from './features/ErrorBanner/ErrorBanner';
import { clearError } from './features/error/errorSlice';
import styles from './App.module.css';
import socketService from './features/websocket/socketServiceSingleton';
import { useSelector } from 'react-redux';
import type { RootState } from './app/store'; // ✅ Make sure this points to your store

const HomePage = lazy(() => import('./pages/home/homePage'));
const LobbyPage = lazy(() => import('./pages/lobby/lobbyPage'));
const LeaderboardPage = lazy(() => import('./pages/leaderboard/leaderboardPage'));
const StorePage = lazy(() => import('./pages/store/storePage'));
const CatanGame = lazy(() => import('./features/game/catan/GamePage'));

const App: React.FC = () => {
  const dispatch = useAppDispatch();
  const errorMessage = useAppSelector(state => state.error.message);
  const isAuthenticated = useAppSelector(selectAuthStatus);

  const token = useSelector((state: RootState) => state.auth.token);
  const username = useSelector((state: RootState) => state.auth.username);
  const user_id = useSelector((state: RootState) => state.auth.userId);

  const signedIn = isAuthenticated === 'succeeded' && !!token;

  useEffect(() => {
    if (!signedIn) return;
    socketService.connect(token, username!, user_id!).catch(console.error);

    // A saved login can be stale (expired, or the server was restarted).
    let cancelled = false;
    fetch(`${import.meta.env.VITE_API_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (!cancelled && res.status === 401) dispatch(logout());
      })
      .catch(() => {}); // offline: the sockets keep retrying

    return () => {
      cancelled = true;
      socketService.disconnect();
    };
  }, [signedIn, token, username, user_id, dispatch]);

  if (!signedIn) {
    return (
      <div className={styles.loginOverlay}>
        {/* <Login onSuccess={() => setShowLogin(false)} /> */}
        <Login/>

      </div>
    );
  }

  return (
    <div className={styles.appRoot}>
      <Layout>
        <Suspense fallback={<div>Loading...</div>}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/lobby" element={<LobbyPage />} />
            <Route path="/leaderboard" element={<LeaderboardPage />} />
            <Route path="/store" element={<StorePage />} />
            <Route path="/catan" element={<Navigate to="/lobby" replace />} />
            <Route path="/catan/:gameId" element={<CatanGame />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>

        {errorMessage && (
          <ErrorBanner
            message={errorMessage}
            onClose={() => dispatch(clearError())}
          />
        )}
      </Layout>
    </div>
  );
};

export default App;
