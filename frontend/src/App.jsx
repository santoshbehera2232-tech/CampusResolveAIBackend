import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { ProtectedRoute } from './components/ProtectedRoute.jsx';

import { HomePage } from './pages/public/HomePage.jsx';
import { AboutPage } from './pages/public/AboutPage.jsx';
import { FeaturesPage } from './pages/public/FeaturesPage.jsx';
import { HowItWorksPage } from './pages/public/HowItWorksPage.jsx';
import { TechnologyPage } from './pages/public/TechnologyPage.jsx';
import { FaqPage } from './pages/public/FaqPage.jsx';
import { ArticlePage, ResourcesPage } from './pages/public/ResourcesPage.jsx';
import { PressPage } from './pages/public/PressPage.jsx';
import { ContactPage } from './pages/public/ContactPage.jsx';
import { PrivacyPage, TermsPage } from './pages/public/LegalPages.jsx';
import { NotFoundPage } from './pages/public/NotFoundPage.jsx';

import {
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage
} from './pages/auth/AuthPages.jsx';
import { AdminLoginPage } from './pages/auth/AdminLoginPage.jsx';

import { StudentDashboardPage } from './pages/student/StudentDashboardPage.jsx';
import { SubmitComplaintPage } from './pages/student/SubmitComplaintPage.jsx';
import { ComplaintDetailPage } from './pages/student/ComplaintDetailPage.jsx';
import { ProfileSettingsPage } from './pages/student/ProfileSettingsPage.jsx';

import { AdminOverviewPage } from './pages/admin/AdminOverviewPage.jsx';
import { AdminComplaintsPage } from './pages/admin/AdminComplaintsPage.jsx';
import { AdminApprovalsPage } from './pages/admin/AdminApprovalsPage.jsx';
import { AdminResolutionsPage } from './pages/admin/AdminResolutionsPage.jsx';
import { AdminDepartmentsPage } from './pages/admin/AdminDepartmentsPage.jsx';
import { AdminLogsPage } from './pages/admin/AdminLogsPage.jsx';
import { AdminNotificationsPage } from './pages/admin/AdminNotificationsPage.jsx';
import { AdminReportsPage } from './pages/admin/AdminReportsPage.jsx';
import { AdminProfilePage } from './pages/admin/AdminProfilePage.jsx';

const STUDENT_ROLES = ['student'];
const ADMIN_ROLES = ['admin', 'super_admin'];

export function AppRoutes() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            {/* Public Indexable SEO Pages */}
            <Route path="/" element={<HomePage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/features" element={<FeaturesPage />} />
            <Route path="/how-it-works" element={<HowItWorksPage />} />
            <Route path="/technology" element={<TechnologyPage />} />
            <Route path="/faq" element={<FaqPage />} />
            <Route path="/resources" element={<ResourcesPage />} />
            <Route path="/resources/:slug" element={<ArticlePage />} />
            <Route path="/press" element={<PressPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/terms" element={<TermsPage />} />

            {/* Auth Pages (noindex) */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />

            {/* Protected Student Portal (Students Only — Admins redirected to /admin) */}
            <Route path="/student" element={<ProtectedRoute allowedRoles={STUDENT_ROLES}><StudentDashboardPage /></ProtectedRoute>} />
            <Route path="/student/submit" element={<ProtectedRoute allowedRoles={STUDENT_ROLES}><SubmitComplaintPage /></ProtectedRoute>} />
            <Route path="/student/complaints/:id" element={<ProtectedRoute allowedRoles={STUDENT_ROLES}><ComplaintDetailPage /></ProtectedRoute>} />
            <Route path="/student/profile" element={<ProtectedRoute allowedRoles={STUDENT_ROLES}><ProfileSettingsPage /></ProtectedRoute>} />

            {/* Protected Admin Portal (Admins & Super Admins Only — Students redirected to /student) */}
            <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="/admin/dashboard" element={<ProtectedRoute allowedRoles={ADMIN_ROLES} loginPath="/admin/login"><AdminOverviewPage /></ProtectedRoute>} />
            <Route path="/admin/complaints" element={<ProtectedRoute allowedRoles={ADMIN_ROLES} loginPath="/admin/login"><AdminComplaintsPage /></ProtectedRoute>} />
            <Route path="/admin/approvals" element={<ProtectedRoute allowedRoles={ADMIN_ROLES} loginPath="/admin/login"><AdminApprovalsPage /></ProtectedRoute>} />
            <Route path="/admin/resolutions" element={<ProtectedRoute allowedRoles={ADMIN_ROLES} loginPath="/admin/login"><AdminResolutionsPage /></ProtectedRoute>} />
            <Route path="/admin/departments" element={<ProtectedRoute allowedRoles={ADMIN_ROLES} loginPath="/admin/login"><AdminDepartmentsPage /></ProtectedRoute>} />
            <Route path="/admin/logs" element={<ProtectedRoute allowedRoles={ADMIN_ROLES} loginPath="/admin/login"><AdminLogsPage /></ProtectedRoute>} />
            <Route path="/admin/notifications" element={<ProtectedRoute allowedRoles={ADMIN_ROLES} loginPath="/admin/login"><AdminNotificationsPage /></ProtectedRoute>} />
            <Route path="/admin/reports" element={<ProtectedRoute allowedRoles={ADMIN_ROLES} loginPath="/admin/login"><AdminReportsPage /></ProtectedRoute>} />
            <Route path="/admin/analytics" element={<ProtectedRoute allowedRoles={ADMIN_ROLES} loginPath="/admin/login"><AdminReportsPage /></ProtectedRoute>} />
            <Route path="/admin/profile" element={<ProtectedRoute allowedRoles={ADMIN_ROLES} loginPath="/admin/login"><AdminProfilePage /></ProtectedRoute>} />

            {/* Custom 404 */}
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
