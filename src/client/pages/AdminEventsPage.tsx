import React, { useEffect, useState } from 'react';
import { Calendar, Plus, Trash2 } from 'lucide-react';
import type { AcademicCalendarItem, AdminEventItem, EventCategoryItem } from '../../shared/phase6Types';
import { Toast } from '../components/Toast';
import { ApiClientError, apiRequest } from '../lib/api';

interface AdminEventsResponse {
  items: AdminEventItem[];
  calendars: AcademicCalendarItem[];
  categories: EventCategoryItem[];
}

export function AdminEventsPage() {
  const [tab, setTab] = useState<'events' | 'calendars'>('events');
  const [events, setEvents] = useState<AdminEventItem[]>([]);
  const [calendars, setCalendars] = useState<AcademicCalendarItem[]>([]);
  const [categories, setCategories] = useState<EventCategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // Event form
  const [categoryId, setCategoryId] = useState('');
  const [titleId, setTitleId] = useState('');
  const [descriptionId, setDescriptionId] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [descriptionEn, setDescriptionEn] = useState('');
  const [startsAt, setStartsAt] = useState('2026-07-15T08:00');
  const [endsAt, setEndsAt] = useState('');
  const [location, setLocation] = useState('');
  const [status, setStatus] = useState<'DRAFT' | 'PUBLISHED'>('PUBLISHED');
  const [savingEvent, setSavingEvent] = useState(false);

  // Calendar form
  const [academicYear, setAcademicYear] = useState('2026/2027');
  const [calTitleId, setCalTitleId] = useState('');
  const [calTitleEn, setCalTitleEn] = useState('');
  const [startDate, setStartDate] = useState('2026-07-13');
  const [endDate, setEndDate] = useState('2026-07-17');
  const [savingCal, setSavingCal] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AdminEventsResponse>('/api/v1/admin/events');
      setEvents(res.items || []);
      setCalendars(res.calendars || []);
      setCategories(res.categories || []);
      if (res.categories.length > 0 && !categoryId) {
        setCategoryId(res.categories[0].id);
      }
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal memuat agenda sekolah.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEvent(true);
    try {
      await apiRequest('/api/v1/admin/events', {
        method: 'POST',
        body: {
          categoryId: categoryId || null,
          titleId,
          descriptionId,
          titleEn,
          descriptionEn,
          startsAt: new Date(startsAt).toISOString(),
          endsAt: endsAt ? new Date(endsAt).toISOString() : null,
          location: location.trim() || null,
          status,
        },
      });
      setTitleId('');
      setDescriptionId('');
      setTitleEn('');
      setDescriptionEn('');
      setLocation('');
      setToast({ tone: 'success', text: 'Agenda sekolah berhasil disimpan.' });
      await loadData();
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal menyimpan agenda.',
      });
    } finally {
      setSavingEvent(false);
    }
  };

  const handleToggleEventStatus = async (ev: AdminEventItem) => {
    const nextStatus = ev.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED';
    try {
      await apiRequest(`/api/v1/admin/events/${ev.id}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      setToast({ tone: 'success', text: `Status agenda diperbarui menjadi ${nextStatus}.` });
      await loadData();
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal memperbarui status agenda.',
      });
    }
  };

  const handleDeleteEvent = async (id: string) => {
    try {
      await apiRequest(`/api/v1/admin/events/${id}`, { method: 'DELETE' });
      setToast({ tone: 'success', text: 'Agenda dihapus.' });
      await loadData();
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal menghapus agenda.',
      });
    }
  };

  const handleCreateCalendar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCal(true);
    try {
      await apiRequest('/api/v1/admin/events/calendars', {
        method: 'POST',
        body: {
          academicYear,
          titleId: calTitleId,
          titleEn: calTitleEn.trim() || null,
          startDate,
          endDate,
          isPublished: true,
        },
      });
      setCalTitleId('');
      setCalTitleEn('');
      setToast({ tone: 'success', text: 'Entri kalender akademik ditambahkan.' });
      await loadData();
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal menambah kalender akademik.',
      });
    } finally {
      setSavingCal(false);
    }
  };

  const handleDeleteCalendar = async (id: string) => {
    try {
      await apiRequest(`/api/v1/admin/events/calendars/${id}`, { method: 'DELETE' });
      setToast({ tone: 'success', text: 'Entri kalender akademik dihapus.' });
      await loadData();
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal menghapus entri kalender.',
      });
    }
  };

  return (
    <div className="space-y-6">
      {toast && <Toast type={toast.tone} message={toast.text} onClose={() => setToast(null)} />}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1F3A]">Agenda & Kalender Akademik</h1>
          <p className="mt-1 text-sm text-slate-600">
            Kelola agenda kegiatan sekolah dwibahasa (ID/EN) dan jadwal resmi kalender akademik.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('events')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold ${
              tab === 'events'
                ? 'bg-[#0B1F3A] text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Agenda Sekolah ({events.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('calendars')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold ${
              tab === 'calendars'
                ? 'bg-[#0B1F3A] text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Kalender Akademik ({calendars.length})
          </button>
        </div>
      </div>

      {tab === 'events' ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreateEvent}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5"
          >
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#0B1F3A]">
              <Plus className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              <span>Tambah Agenda Baru</span>
            </h2>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Kategori</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nameId}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Judul Agenda (ID) *</label>
              <input
                type="text"
                required
                minLength={3}
                value={titleId}
                onChange={(e) => setTitleId(e.target.value)}
                placeholder="Contoh: Rapat Awal Tahun Ajaran"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Deskripsi (ID) *</label>
              <textarea
                required
                minLength={5}
                rows={3}
                value={descriptionId}
                onChange={(e) => setDescriptionId(e.target.value)}
                placeholder="Uraian singkat kegiatan sekolah..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Judul (EN Opsional)</label>
                <input
                  type="text"
                  value={titleEn}
                  onChange={(e) => setTitleEn(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Lokasi</label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Aula Utama / Ruang Rapat"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Deskripsi (EN Opsional)</label>
              <textarea
                rows={2}
                value={descriptionEn}
                onChange={(e) => setDescriptionEn(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Mulai *</label>
                <input
                  type="datetime-local"
                  required
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Selesai (Opsional)</label>
                <input
                  type="datetime-local"
                  value={endsAt}
                  onChange={(e) => setEndsAt(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Status Publikasi</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'DRAFT' | 'PUBLISHED')}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="PUBLISHED">PUBLISHED (Tampil di Website)</option>
                <option value="DRAFT">DRAFT (Internal CMS)</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={savingEvent}
              className="w-full rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {savingEvent ? 'Menyimpan...' : 'Simpan Agenda'}
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
            <h2 className="font-display text-base font-bold text-[#0B1F3A]">Daftar Agenda Sekolah</h2>
            {loading ? (
              <p className="mt-4 text-xs text-slate-500">Memuat data...</p>
            ) : events.length === 0 ? (
              <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                Belum ada agenda sekolah tersimpan.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-slate-200">
                {events.map((ev) => (
                  <div key={ev.id} className="flex flex-wrap items-start justify-between gap-3 py-3.5">
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-[11px] font-semibold text-[#1D4ED8]">
                        {ev.status} · {new Date(ev.startsAt).toLocaleDateString('id-ID')}
                        {ev.categoryName ? ` · ${ev.categoryName}` : ''}
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-slate-900">{ev.titleId}</p>
                      <p className="mt-1 line-clamp-2 text-xs text-slate-600">{ev.descriptionId}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleEventStatus(ev)}
                        className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {ev.status === 'PUBLISHED' ? 'Jadikan Draft' : 'Terbitkan'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteEvent(ev.id)}
                        aria-label="Hapus agenda"
                        className="rounded-md border border-rose-200 p-1.5 text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreateCalendar}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5"
          >
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#0B1F3A]">
              <Calendar className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              <span>Tambah Jadwal Kalender Akademik</span>
            </h2>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Tahun Ajaran *</label>
              <input
                type="text"
                required
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                placeholder="2026/2027"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Nama Kegiatan (ID) *</label>
              <input
                type="text"
                required
                minLength={3}
                value={calTitleId}
                onChange={(e) => setCalTitleId(e.target.value)}
                placeholder="Masa Pengenalan Lingkungan Sekolah (MPLS)"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Activity Name (EN Opsional)</label>
              <input
                type="text"
                value={calTitleEn}
                onChange={(e) => setCalTitleEn(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Tanggal Mulai *</label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Tanggal Selesai *</label>
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingCal}
              className="w-full rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {savingCal ? 'Menyimpan...' : 'Tambah ke Kalender Akademik'}
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
            <h2 className="font-display text-base font-bold text-[#0B1F3A]">Entri Kalender Akademik</h2>
            {calendars.length === 0 ? (
              <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                Belum ada entri kalender akademik.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-slate-200">
                {calendars.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums">
                        {c.academicYear} · {c.startDate} s.d. {c.endDate}
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900">{c.titleId}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteCalendar(c.id)}
                      aria-label="Hapus entri kalender"
                      className="rounded-md border border-rose-200 p-1.5 text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
