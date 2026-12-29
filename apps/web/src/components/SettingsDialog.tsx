"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bot, Check, ExternalLink, GitCommitHorizontal, Loader2, LogOut, Send, Sparkles, X } from "lucide-react";
import type { User } from "@/lib/auth";
import { api } from "./useChunks";
import UpdateControls, { describeVersion } from "./UpdateControls";
import type { VersionState } from "./useVersion";

type Me = { user: User; features: { ai: boolean; telegram: boolean; telegramBot: string | null } };

export default function SettingsDialog({ open, onClose: close, version }: { open: boolean; onClose: () => void; version: VersionState }) {
  const [me, setMe] = useState<Me | null>(null);
  const [tgLink, setTgLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    api<Me>("/api/me").then(setMe).catch((e) => setError(e.message));
  }, [open]);

  // While a Telegram link is open, check back until the chat is connected.
  useEffect(() => {
    if (!open || !tgLink || me?.user.telegram_chat_id) return;
    const t = setInterval(() => api<Me>("/api/me").then(setMe).catch(() => {}), 3000);
    return () => clearInterval(t);
  }, [open, tgLink, me?.user.telegram_chat_id]);

  const onClose = () => {
    setError(null);
    close();
  };

  async function connectTelegram() {
    setBusy(true);
    setError(null);
    try {
      const { url } = await api<{ url: string }>("/api/telegram/link", { method: "POST" });
      setTgLink(url);
      window.open(url, "_blank", "noopener");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function patch(body: Record<string, unknown>) {
    await api("/api/me", { method: "PATCH", body: JSON.stringify(body) });
    setMe(await api<Me>("/api/me"));
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    window.location.replace("/login");
  }

  const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 grid place-items-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 340, damping: 30 }}
            className="glass relative w-full max-w-md rounded-3xl p-6"
          >
            <div className="mb-5 flex items-center">
              <h2 className="text-lg font-semibold tracking-tight">Settings</h2>
              <button onClick={onClose} className="ml-auto rounded-lg p-1.5 text-ink-400 hover:bg-white/5 hover:text-ink-100" aria-label="Close">
                <X className="size-4" />
              </button>
            </div>

            {!me ? (
              <div className="grid h-40 place-items-center">{error ? <p className="text-sm text-rose-300">{error}</p> : <Loader2 className="size-5 animate-spin text-ink-400" />}</div>
            ) : (
              <div className="space-y-5">
                <Row icon={<Send className="size-4 text-sky-300" />} title="Telegram" desc="Text the bot anything; it lands here, sorted.">
                  {!me.features.telegram ? (
                    <p className="text-xs text-ink-400">Set TELEGRAM_BOT_TOKEN on the server to turn this on.</p>
                  ) : me.user.telegram_chat_id ? (
                    <div className="flex items-center gap-2 text-sm">
                      <span className="flex items-center gap-1 text-k-task">
                        <Check className="size-4" /> Connected{me.features.telegramBot ? ` to @${me.features.telegramBot}` : ""}
                      </span>
                      <button onClick={() => patch({ disconnectTelegram: true })} className="ml-auto text-xs text-ink-400 hover:text-rose-300">
                        Disconnect
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <button onClick={connectTelegram} disabled={busy} className="flex h-9 items-center gap-2 rounded-xl bg-sky-500/15 px-3 text-sm text-sky-200 transition hover:bg-sky-500/25">
                        {busy ? <Loader2 className="size-4 animate-spin" /> : <ExternalLink className="size-4" />} Connect Telegram
                      </button>
                      {tgLink && <p className="text-xs text-ink-400">Press Start in Telegram. This updates by itself once you do.</p>}
                    </div>
                  )}
                </Row>

                <Row icon={<Sparkles className="size-4 text-accent" />} title="AI sorting" desc={me.features.ai ? "Using your OpenAI-compatible endpoint." : "Off. Using simple rules (set LLM_BASE_URL to turn on)."}>
                  <span className={`text-xs ${me.features.ai ? "text-k-task" : "text-ink-400"}`}>{me.features.ai ? "On" : "Rules only"}</span>
                </Row>

                <Row icon={<Bot className="size-4 text-k-reminder" />} title="Time zone" desc="Reminders like “tomorrow at 9” use this.">
                  <select
                    value={me.user.timezone}
                    onChange={(e) => patch({ timezone: e.target.value })}
                    className="h-9 w-full rounded-lg border border-ink-700 bg-ink-900 px-2 text-sm outline-none [color-scheme:dark]"
                  >
                    {(zones.includes(me.user.timezone) ? zones : [me.user.timezone, ...zones]).map((z) => (
                      <option key={z}>{z}</option>
                    ))}
                  </select>
                </Row>

                <Row
                  icon={<GitCommitHorizontal className="size-4 text-ink-300" />}
                  title="Version"
                  desc={version.info ? describeVersion(version.info.current) : "…"}
                >
                  <UpdateControls version={version} />
                </Row>

                <div className="flex items-center border-t border-white/5 pt-4 text-sm">
                  <span className="truncate text-ink-400">{me.user.email}</span>
                  <button onClick={logout} className="ml-auto flex items-center gap-1.5 text-ink-300 hover:text-rose-300">
                    <LogOut className="size-4" /> Sign out
                  </button>
                </div>
                {error && <p className="text-sm text-rose-300">{error}</p>}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Row({ icon, title, desc, children }: { icon: React.ReactNode; title: string; desc: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-white/5">{icon}</div>
      <div className="min-w-0 flex-1 space-y-2">
        <div>
          <div className="text-sm font-medium">{title}</div>
          <div className="text-xs text-ink-400">{desc}</div>
        </div>
        {children}
      </div>
    </div>
  );
}
