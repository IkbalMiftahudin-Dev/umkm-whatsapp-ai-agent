'use client';

import type { ChatSession, Tenant, TenantUser } from '@umkm/shared';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiRequest } from '@/lib/api';

export default function PengaturanPage() {
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [whitelist, setWhitelist] = useState<TenantUser[]>([]);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [storeForm, setStoreForm] = useState({
    business_name: '',
    bot_persona: '',
    qris_image_url: '',
  });
  const [newUser, setNewUser] = useState({
    phone_number: '',
    full_name: '',
    role: 'owner' as 'owner' | 'staff',
  });

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [settingsRes, handoversRes] = await Promise.all([
        apiRequest<{ tenant: Tenant; whitelist: TenantUser[] }>('/api/admin/settings'),
        apiRequest<{ data: ChatSession[] }>('/api/admin/handovers'),
      ]);
      setTenant(settingsRes.tenant);
      setWhitelist(settingsRes.whitelist);
      setSessions(handoversRes.data);
      setStoreForm({
        business_name: settingsRes.tenant.business_name,
        bot_persona: settingsRes.tenant.bot_persona,
        qris_image_url: settingsRes.tenant.qris_image_url ?? '',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat pengaturan toko');
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    try {
      await apiRequest('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify(storeForm),
      });
      setMessage('Pengaturan toko berhasil disimpan.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan');
    }
  }

  async function handleAddWhitelist(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    try {
      await apiRequest('/api/admin/settings/whitelist', {
        method: 'POST',
        body: JSON.stringify(newUser),
      });
      setNewUser({ phone_number: '', full_name: '', role: 'owner' });
      setMessage('Nomor whitelist berhasil ditambahkan (dinormalisasi ke E.164).');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah whitelist');
    }
  }

  async function handleRemoveWhitelist(id: string) {
    setError(null);
    try {
      await apiRequest(`/api/admin/settings/whitelist/${id}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus nomor whitelist');
    }
  }

  async function handleToggleHandover(sessionId: string, nextValue: boolean) {
    setError(null);
    try {
      await apiRequest(`/api/admin/handovers/${sessionId}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_human_handover: nextValue }),
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status handover');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Pengaturan Toko &amp; Human Handover</h1>
        <p className="text-sm text-muted-foreground">
          Konfigurasi persona bot, QRIS toko, whitelist Owner/Staf, dan kontrol bot per sesi chat.
        </p>
      </div>

      {message && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Profil Toko, Persona Bot &amp; QRIS</CardTitle>
            <CardDescription>
              WA Bisnis: {tenant?.wa_display_number ?? '-'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveSettings} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Nama Toko
                </label>
                <Input
                  required
                  value={storeForm.business_name}
                  onChange={(e) => setStoreForm({ ...storeForm, business_name: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Persona AI Agent
                </label>
                <textarea
                  rows={3}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={storeForm.bot_persona}
                  onChange={(e) => setStoreForm({ ...storeForm, bot_persona: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  URL Gambar QRIS Statis
                </label>
                <Input
                  type="url"
                  placeholder="https://..."
                  value={storeForm.qris_image_url}
                  onChange={(e) => setStoreForm({ ...storeForm, qris_image_url: e.target.value })}
                />
              </div>
              <Button type="submit">Simpan Pengaturan</Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Whitelist Owner &amp; Staf ({whitelist.length})</CardTitle>
            <CardDescription>
              Nomor terdaftar di sini otomatis masuk ke <strong>Owner Agent</strong> (pembukuan &amp; stok).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleAddWhitelist} className="grid gap-2 sm:grid-cols-3">
              <Input
                required
                placeholder="No WA (08xx / 628xx)"
                value={newUser.phone_number}
                onChange={(e) => setNewUser({ ...newUser, phone_number: e.target.value })}
              />
              <Input
                required
                placeholder="Nama Lengkap"
                value={newUser.full_name}
                onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })}
              />
              <div className="flex gap-2">
                <select
                  className="h-9 flex-1 rounded-md border border-input bg-background px-2 text-sm"
                  value={newUser.role}
                  onChange={(e) =>
                    setNewUser({ ...newUser, role: e.target.value as 'owner' | 'staff' })
                  }
                >
                  <option value="owner">Owner</option>
                  <option value="staff">Staff</option>
                </select>
                <Button type="submit" size="sm">
                  Tambah
                </Button>
              </div>
            </form>

            <div className="divide-y rounded-md border">
              {whitelist.map((u) => (
                <div key={u.id} className="flex items-center justify-between px-3 py-2 text-sm">
                  <div>
                    <div className="font-medium">{u.full_name}</div>
                    <div className="font-mono text-xs text-muted-foreground">{u.phone_number}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary">{u.role}</Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleRemoveWhitelist(u.id)}
                    >
                      Hapus
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Sesi Chat &amp; Kontrol Human Handover ({sessions.length})</CardTitle>
          <CardDescription>
            Saat <strong>Handover Aktif</strong>, AI berhenti membalas otomatis agar admin dapat menangani chat secara manual.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {sessions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Belum ada sesi chat yang tercatat.</p>
          ) : (
            <div className="divide-y rounded-md border">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
                >
                  <div>
                    <div className="font-mono font-medium">{s.contact_phone}</div>
                    {s.handover_reason && (
                      <div className="text-xs text-amber-700">Alasan: {s.handover_reason}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={s.is_human_handover ? 'warning' : 'success'}>
                      {s.is_human_handover ? 'Handover Aktif (Bot Pause)' : 'Bot Aktif'}
                    </Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleToggleHandover(s.id, !s.is_human_handover)}
                    >
                      {s.is_human_handover ? 'Aktifkan Bot' : 'Ambil Alih Manual'}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
