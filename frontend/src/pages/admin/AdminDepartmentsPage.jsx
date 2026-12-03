import React, { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout.jsx';
import { SeoHead } from '../../components/SeoHead.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { apiRequest, apiWithFallback } from '../../lib/api.js';
import {
  createDepartmentDirect,
  fetchDepartmentsDirect,
  updateDepartmentDirect
} from '../../lib/supabaseData.js';

export function AdminDepartmentsPage() {
  const { addToast } = useToast();
  const [departments, setDepartments] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [newDept, setNewDept] = useState({ code: '', name: '', contact_email: '', sla_hours: 24, max_concurrent_tickets: 25 });

  const loadDepts = useCallback(async () => {
    try {
      const res = await apiWithFallback(
        () => apiRequest('/api/admin/departments'),
        (sb) => fetchDepartmentsDirect(sb)
      );
      setDepartments(res?.departments || []);
    } catch (err) {
      addToast(err.message || 'Failed to load departments.', 'error');
    }
  }, [addToast]);

  useEffect(() => {
    loadDepts();
  }, [loadDepts]);

  const toggleAvailability = async (dept) => {
    try {
      await apiWithFallback(
        () =>
          apiRequest(`/api/admin/departments/${dept.id}`, {
            method: 'PATCH',
            body: { is_available: !dept.is_available }
          }),
        (sb) => updateDepartmentDirect(sb, dept.id, { is_available: !dept.is_available })
      );
      addToast(`${dept.name} marked ${!dept.is_available ? 'available' : 'unavailable'}.`, 'success');
      loadDepts();
    } catch (err) {
      addToast(err.message || 'Update failed.', 'error');
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    const payload = {
      ...newDept,
      sla_hours: Number(newDept.sla_hours),
      max_concurrent_tickets: Number(newDept.max_concurrent_tickets)
    };
    try {
      await apiWithFallback(
        () =>
          apiRequest('/api/admin/departments', {
            method: 'POST',
            body: payload
          }),
        (sb) => createDepartmentDirect(sb, payload)
      );
      addToast('Department created.', 'success');
      setShowAdd(false);
      setNewDept({ code: '', name: '', contact_email: '', sla_hours: 24, max_concurrent_tickets: 25 });
      loadDepts();
    } catch (err) {
      addToast(err.message || 'Failed to create department.', 'error');
    }
  };

  return (
    <DashboardLayout title="Campus Departments & Availability">
      <SeoHead title="Departments — CampusResolve AI" description="Manage campus departments." canonicalPath="/admin/departments" noindex />

      <div className="flex justify-between items-center mb-6">
        <p className="text-sm text-slate-500">Agent 3 (Resolution Planning) reads this operational table before proposing routing.</p>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-semibold"
        >
          <Plus className="w-4 h-4" /> Add Department
        </button>
      </div>

      {showAdd && (
        <form onSubmit={handleCreate} className="mb-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <input required placeholder="Code (e.g. MAINT)" value={newDept.code} onChange={(e) => setNewDept({ ...newDept, code: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
          <input required placeholder="Department Name" value={newDept.name} onChange={(e) => setNewDept({ ...newDept, name: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
          <input type="email" placeholder="Contact Email" value={newDept.contact_email} onChange={(e) => setNewDept({ ...newDept, contact_email: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
          <input type="number" min={1} placeholder="SLA Hours" value={newDept.sla_hours} onChange={(e) => setNewDept({ ...newDept, sla_hours: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
          <input type="number" min={1} placeholder="Max Capacity" value={newDept.max_concurrent_tickets} onChange={(e) => setNewDept({ ...newDept, max_concurrent_tickets: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
          <button type="submit" className="px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-semibold">Save Department</button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {departments.map((d) => (
          <div key={d.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{d.code}</span>
                <span className={`text-xs font-semibold ${d.is_available ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {d.is_available ? 'Available' : 'Unavailable'}
                </span>
              </div>
              <h3 className="mt-2 font-bold text-base">{d.name}</h3>
              <p className="mt-1 text-xs text-slate-500">{d.description}</p>
              <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">
                Load: <strong>{d.active_ticket_count} / {d.max_concurrent_tickets}</strong> • SLA: <strong>{d.sla_hours}h</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => toggleAvailability(d)}
              className="mt-4 w-full py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Mark as {d.is_available ? 'Unavailable' : 'Available'}
            </button>
          </div>
        ))}
      </div>
    </DashboardLayout>
  );
}
