'use client';

import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiRequest } from '@/lib/api';

interface SimMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text?: string;
  imageUrl?: string;
  caption?: string;
  mode?: string | null;
}

interface SimulatorApiResponse {
  status: string;
  mode: 'owner' | 'customer' | null;
  sender_phone: string;
  replies: Array<{
    type: 'text' | 'image';
    toPhone: string;
    text?: string;
    imageUrl?: string;
    caption?: string;
  }>;
}

const CUSTOMER_PRESETS = [
  'Halo kak, kopi susu gula aren ready? Harganya berapa?',
  'Saya mau pesan Kopi Susu Gula Aren 2 dan Americano Dingin 1 ya kak',
  'Pesanan saya kemarin tumpah semua, saya mau komplain dan minta refund!',
];

const OWNER_PRESETS = [
  'Beli susu segar dan es batu 45000 tunai untuk bahan baku',
  'YA konfirmasi simpan transaksi draft tadi',
  'Cek omzet dan laba bersih hari ini dong',
];

export default function SimulatorPage() {
  const [presetMode, setPresetMode] = useState<'customer' | 'owner'>('customer');
  const [senderPhone, setSenderPhone] = useState('628990001122');
  const [senderName, setSenderName] = useState('Andi (Pelanggan)');
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<SimMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function switchPreset(mode: 'customer' | 'owner') {
    setPresetMode(mode);
    setMessages([]);
    setError(null);
    if (mode === 'owner') {
      setSenderPhone('6283844619720');
      setSenderName('Budi Santoso (Owner)');
    } else {
      setSenderPhone('628990001122');
      setSenderName('Andi (Pelanggan)');
    }
  }

  async function sendMessage(textToSend: string) {
    const trimmed = textToSend.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setError(null);
    setInput('');

    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: trimmed },
    ]);

    try {
      const res = await apiRequest<SimulatorApiResponse>('/api/admin/simulator/chat', {
        method: 'POST',
        body: JSON.stringify({
          sender_phone: senderPhone,
          sender_name: senderName,
          message: trimmed,
        }),
      });

      if (res.status === 'skipped_handover') {
        setMessages((prev) => [
          ...prev,
          {
            id: `s-${Date.now()}`,
            role: 'system',
            text: 'Sesi ini sedang dalam mode Human Handover — AI tidak membalas otomatis. Aktifkan kembali bot di menu Pengaturan & Handover.',
            mode: res.mode,
          },
        ]);
      } else {
        const mapped: SimMessage[] = res.replies
          .filter((r) => r.toPhone === res.sender_phone)
          .map((r, idx) => ({
            id: `a-${Date.now()}-${idx}`,
            role: 'assistant',
            text: r.text,
            imageUrl: r.imageUrl,
            caption: r.caption,
            mode: res.mode,
          }));

        setMessages((prev) => [...prev, ...mapped]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim pesan ke simulator');
    } finally {
      setSending(false);
    }
  }

  const quickPrompts = presetMode === 'owner' ? OWNER_PRESETS : CUSTOMER_PRESETS;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Simulator Chat WhatsApp (E2E)</h1>
          <p className="text-sm text-muted-foreground">
            Uji langsung Dual-Mode AI Agent (Gemini 2.5 Flash + Tool Calling + Supabase) dari browser.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant={presetMode === 'customer' ? 'default' : 'outline'}
            onClick={() => switchPreset('customer')}
          >
            Mode Pelanggan
          </Button>
          <Button
            size="sm"
            variant={presetMode === 'owner' ? 'default' : 'outline'}
            onClick={() => switchPreset('owner')}
          >
            Mode Pemilik (Whitelist)
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </div>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Identitas Pengirim Simulasi</CardTitle>
          <CardDescription>
            Nomor yang terdaftar di whitelist otomatis masuk ke <strong>Owner Agent</strong>; selain
            itu masuk ke <strong>Customer Agent</strong>.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <Input
            value={senderPhone}
            onChange={(e) => setSenderPhone(e.target.value)}
            placeholder="Nomor WA Pengirim (628...)"
          />
          <Input
            value={senderName}
            onChange={(e) => setSenderName(e.target.value)}
            placeholder="Nama Pengirim"
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Ruang Percakapan</CardTitle>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {quickPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={sending}
                onClick={() => void sendMessage(prompt)}
                className="rounded-full border bg-slate-50 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="min-h-[300px] max-h-[460px] space-y-3 overflow-y-auto rounded-md border bg-slate-50 p-4">
            {messages.length === 0 ? (
              <p className="text-center text-sm text-muted-foreground">
                Klik salah satu contoh pesan di atas atau ketik pesan di bawah untuk memulai.
              </p>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={
                    m.role === 'user'
                      ? 'ml-auto max-w-[80%] rounded-lg bg-slate-900 px-3.5 py-2.5 text-sm text-white'
                      : m.role === 'system'
                        ? 'mx-auto max-w-[90%] rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800'
                        : 'mr-auto max-w-[85%] space-y-2 rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm'
                  }
                >
                  {m.role === 'assistant' && m.mode && (
                    <Badge variant={m.mode === 'owner' ? 'default' : 'secondary'} className="mb-1">
                      {m.mode === 'owner' ? 'Owner Agent' : 'Customer Agent'}
                    </Badge>
                  )}
                  {m.text && <p className="whitespace-pre-wrap">{m.text}</p>}
                  {m.imageUrl && (
                    <div className="space-y-1">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={m.imageUrl}
                        alt={m.caption ?? 'QRIS'}
                        className="max-h-56 rounded border object-contain"
                      />
                      {m.caption && <p className="text-xs text-muted-foreground">{m.caption}</p>}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="flex gap-2"
          >
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ketik pesan WhatsApp..."
              disabled={sending}
            />
            <Button type="submit" disabled={sending || !input.trim()}>
              {sending ? 'Memproses...' : 'Kirim'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
