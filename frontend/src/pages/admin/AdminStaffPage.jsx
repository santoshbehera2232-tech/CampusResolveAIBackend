import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Shield, UserCheck } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { apiRequest, apiWithFallback } from '../../lib/api.js';
import {
  fetchAdminStaffDirect,
  fetchDepartmentsDirect,
  updateAdminStaffDirect
} from '../../lib/supabaseData.js';

export function AdminStaffPage() {
  const { addToast } = useToast();
  const [users, setUsers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterRole, setFilterRole] = useState('ALL');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const { staffRes, deptRes } = await apiWithFallback(
        async () => {
          const [s, d] = await Promise.all([apiRequest('/api/admin/staff'), apiRequest('/api/admin/departments')]);
          return { staffRes: s, deptRes: d };
        },
        async (sb) => {
          const [s, d] = await Promise.all([fetchAdminStaffDirect(sb), fetchDepartmentsDirect(sb)]);
          return { staffRes: s, deptRes: d };
        }
      );
      setUsers(staffRes?.users || []);
      setDepartments(deptRes?.departments || []);
    } catch (err) {
      addToast(err.message || 'Failed to load staff directory.', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const updateUser = async (id, patch) => {
    try {
      await apiWithFallback(
        () => apiRequest(`/api/admin/staff/${id}`, { method: 'PATCH', body: patch }),
        (sb) => updateAdminStaffDirect(sb, id, patch)
      );
      addToast('Staff permissions / department updated.', 'success');
      loadData();
    } catch (err) {
      addToast(err.message || 'Update failed.', 'error');
    }
  };

  const filtered = users.filter((u) => filterRole === 'ALL' || u.role === filterRole);

  return (
    <DashboardLayout title="Staff Management & Access Control">
      <SeoHead title="Staff Management — CampusResolve AI" description="Manage campus staff & administrators." canonicalPath="/admin/staff" noindex />

      <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <p className="text-sm text-slate-500">
          Assign authorized staff to departments and manage role-based portal permissions.
        </p>
        <div className="flex gap-2">
          <select
            value={filterRole}
            onChange={(e) => setFilterRole(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
          >
            <option value="ALL">All Roles</option>
            <option value="admin">Admins</option>
            <option value="super_admin">Super Admins</option>
            <option value="student">Students</option>
          </select>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Assigned Department</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading ? (
                <tr><td colSpan={5} className="p-6 text-center text-slate-500">Loading staff directory...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={5} className="p-6 text-center text-slate-500">No users matched.</td></tr>
              ) : (
                filtered.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                        {u.role === 'student' ? <UserCheck className="w-3.5 h-3.5 text-slate-400" /> : <Shield className="w-3.5 h-3.5 text-brand-600" />}
                        {u.full_name}
                      </p>
                      <p className="text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-4 py-3">{u.phone || 'Not registered'}</td>
                    <td className="px-4 py-3">
                      <select
                        value={u.role}
                        onChange={(e) => updateUser(u.id, { role: e.target.value })}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                      >
                        <option value="student">student</option>
                        <option value="admin">admin</option>
                        <option value="super_admin">super_admin</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={u.department_id || ''}
                        onChange={(e) => updateUser(u.id, { department_id: e.target.value || null })}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      >
                        <option value="">Unassigned</option>
                        {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => updateUser(u.id, { is_active: !(u.is_active ?? true) })}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                          u.is_active !== false
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                        }`}
                      >
                        {u.is_active !== false ? 'Active' : 'Disabled'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </DashboardLayout>
  );
}
