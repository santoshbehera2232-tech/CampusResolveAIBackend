import React from 'react';
import { DashboardLayout } from '../../components/DashboardLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { CampusAISolverWidget } from '../../components/CampusAISolverWidget.jsx';

export function CampusAIPage() {
  return (
    <DashboardLayout title="Campus AI — Intelligent Campus Problem Solver">
      <SeoHead
        title="Campus AI Problem Solver — CampusResolve AI"
        description="Upload a campus issue photo for Gemini multimodal analysis and text-format solving ideas."
        canonicalPath="/student/campus-ai"
        noindex
      />
      <CampusAISolverWidget />
    </DashboardLayout>
  );
}
