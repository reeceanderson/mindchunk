"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Loader2, Mail } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  async function requestCode(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth/request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setError(data.error);
    setNote(data.emailed ? `We sent a code to ${email}` : "No email service is set up, so the code is in the server log");
    setStep("code");
    setTimeout(() => boxes.current[0]?.focus(), 350);
  }

  async function verify(code: string) {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, code }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBusy(false);
      setError(data.error);
      setDigits(Array(6).fill(""));
      boxes.current[0]?.focus();
      return;
    }
    router.replace("/");
    router.refresh();
  }

  function setDigit(i: number, value: string) {
    const clean = value.replace(/\D/g, "");
    if (clean.length > 1) {
      // Pasted a whole code.
      const next = clean.slice(0, 6).split("");
      const filled = [...next, ...Array(6 - next.length).fill("")];
      setDigits(filled);
      if (next.length === 6) verify(next.join(""));
      else boxes.current[next.length]?.focus();
      return;
    }
    const next = [...digits];
    next[i] = clean;
    setDigits(next);
    if (clean && i < 5) boxes.current[i + 1]?.focus();
    if (next.every((d) => d)) verify(next.join(""));
  }

  return (
    <main className="app-backdrop relative flex h-full items-center justify-center overflow-hidden px-6">
      <motion.div
        initial={{ opacity: 0, y: 16, filter: "blur(8px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="glass relative w-full max-w-sm rounded-3xl p-8"
      >
        <div className="mb-8 flex items-center gap-3">
          <Logo />
          <div>
            <h1 className="text-lg font-semibold tracking-tight">Mindchunk</h1>
            <p className="text-sm text-ink-400">Text it. Forget it. Find it.</p>
          </div>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {step === "email" ? (
            <motion.form
              key="email"
              onSubmit={requestCode}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.25 }}
              className="space-y-3"
            >
              <label className="block text-sm text-ink-300">Email</label>
              <div className="flex items-center gap-2 rounded-xl border border-ink-700 bg-ink-900 px-3 focus-within:border-ink-100 transition">
                <Mail className="size-4 text-ink-400" />
                <input
                  autoFocus
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="h-11 w-full bg-transparent text-sm outline-none placeholder:text-ink-600"
                />
              </div>
              <button
                disabled={busy}
                className="group flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent text-sm font-medium text-paper transition hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
              >
                {busy ? <Loader2 className="size-4 animate-spin" /> : <>Send me a code <ArrowRight className="size-4 transition group-hover:translate-x-0.5" /></>}
              </button>
            </motion.form>
          ) : (
            <motion.div
              key="code"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              transition={{ duration: 0.25 }}
              className="space-y-4"
            >
              <p className="text-sm text-ink-300">{note}</p>
              <div className="flex justify-between gap-2">
                {digits.map((d, i) => (
                  <motion.input
                    key={i}
                    ref={(el) => {
                      boxes.current[i] = el;
                    }}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0, scale: d ? [1, 1.08, 1] : 1 }}
                    transition={{ delay: i * 0.04, duration: 0.25 }}
                    inputMode="numeric"
                    autoComplete={i === 0 ? "one-time-code" : "off"}
                    value={d}
                    disabled={busy}
                    onChange={(e) => setDigit(i, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Backspace" && !d && i > 0) boxes.current[i - 1]?.focus();
                    }}
                    className="h-13 w-11 rounded-xl border border-ink-700 bg-ink-900 text-center font-mono text-xl outline-none transition focus:border-ink-100"
                  />
                ))}
              </div>
              <div className="flex items-center justify-between text-sm">
                <button onClick={() => setStep("email")} className="text-ink-400 hover:text-ink-200">
                  Change email
                </button>
                <button onClick={() => requestCode()} disabled={busy} className="text-ink-400 hover:text-ink-200">
                  {busy ? <Loader2 className="size-4 animate-spin" /> : "Resend"}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {error && (
            <motion.p
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="mt-4 text-sm text-rose-300"
            >
              {error}
            </motion.p>
          )}
        </AnimatePresence>
      </motion.div>
    </main>
  );
}

function Logo() {
  return <span aria-hidden className="size-10 rounded-full bg-accent" />;
}

