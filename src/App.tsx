/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { CreateRequestPage } from './pages/CreateRequestPage';
import { VerificationDetailsPage } from './pages/VerificationDetailsPage';
import { VerificationHistoryPage } from './pages/VerificationHistoryPage';
import { AdministrationPage } from './pages/AdministrationPage';

const AuthLoadingScreen: React.FC = () => (
  <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
    <div className="bg-white border border-slate-200 rounded-md px-6 py-5 text-center space-y-2 shadow-xs">
      <div className="w-6 h-6 border-2 border-[#0C2340] border-t-transparent rounded-full animate-spin mx-auto" />
      <p className="text-xs font-semibold text-[#0C2340]">Verifying staff session...</p>
    </div>
  </div>
);

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, authLoading } = useApp();
  if (authLoading) {
    return <AuthLoadingScreen />;
  }
  if (!currentUser) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

const PublicOnlyRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, authLoading } = useApp();
  if (authLoading) {
    return <AuthLoadingScreen />;
  }
  if (currentUser) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
};

const AppRoutes: React.FC = () => {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <LoginPage />
          </PublicOnlyRoute>
        }
      />

      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="requests/new" element={<CreateRequestPage />} />
        <Route path="requests/:id" element={<VerificationDetailsPage />} />
        <Route path="history" element={<VerificationHistoryPage />} />
        <Route path="admin" element={<AdministrationPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <AppRoutes />
      </AppProvider>
    </BrowserRouter>
  );
}
