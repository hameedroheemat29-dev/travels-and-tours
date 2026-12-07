"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/classes";

type Booking = {
  id: string;
  name: string;
  email: string;
  phone: string;
  service: string;
  date: string;
  time: string;
  notes: string;
  createdAt: number;
};

const services = [
  "Passport photographs",
  "Portrait sitting",
  "Occasion commission",
  "Business headshots",
  "Other / not sure yet",
];

const STORE = "lumen.bookings.v1";

export default function BookingForm() {
  const [form, setForm] = useState({ name: "", email: "", phone: "", service: services[0], date: "", time: "", notes: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<Booking | null>(null);
  const [existing, setExisting] = useState<Booking[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORE);
      if (raw) setExisting(JSON.parse(raw));
    } catch {
      /* ignore */
    }
  }, []);

  const set = (k: keyof typeof form, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: "" }));
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (form.name.trim().length < 2) next.name = "Please share your name.";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) next.email = "That email doesn't look right.";
    if (form.phone.replace(/\D/g, "").length < 7) next.phone = "A reachable phone number, please.";
    if (!form.date) next.date = "Pick a day.";
    if (!form.time) next.time = "Pick a time.";
    setErrors(next);
    if (Object.keys(next).length) return;

    const booking: Booking = { ...form, id: `b-${Date.now()}`, createdAt: Date.now() };
    const list = [booking, ...existing].slice(0, 20);
    setExisting(list);
    try {
      localStorage.setItem(STORE, JSON.stringify(list));
    } catch {
      /* ignore */
    }
    setDone(booking);
    setForm({ name: "", email: "", phone: "", service: services[0], date: "", time: "", notes: "" });
  };

  const today = new Date().toISOString().slice(0, 10);

  if (done) {
    return (
      <div className="rounded-2xl border border-line bg-paper p-6 shadow-soft">
        <span className="grid h-10 w-10 place-items-center rounded-full bg-sage/12 text-sage">
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="m4 10.4 4 3.9 8-8.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <h2 className="mt-4 font-display text-[1.5rem] leading-tight">Request noted, {done.name.split(" ")[0]}.</h2>
        <p className="mt-2 text-[0.875rem] leading-relaxed text-ink-mute">
          We&apos;ve saved your request for <strong className="font-semibold text-ink">{new Date(`${done.date}T${done.time}`).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</strong>.
          This demo stores requests in your browser — call the studio on <a href="tel:+2348012345678" className="text-brass-deep underline decoration-brass/40 underline-offset-2">+234 801 234 5678</a> to confirm a slot in the book.
        </p>
        <button
          type="button"
          onClick={() => setDone(null)}
          className="focus-ring mt-5 rounded-full border border-line px-4 py-2 text-[0.75rem] font-medium hover:border-brass"
        >
          Book another sitting
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-line bg-paper p-6 shadow-soft">
      <h2 className="font-display text-[1.5rem] leading-tight">Request a sitting</h2>
      <p className="mt-1 text-[0.8125rem] leading-relaxed text-ink-mute">
        Tell us when suits you. We confirm by phone within one working day.
      </p>

      <form onSubmit={submit} className="mt-5 space-y-3.5" noValidate>
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Full name" error={errors.name}>
            <input value={form.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" className={inputCls(!!errors.name)} placeholder="Adaeze Okonkwo" />
          </Field>
          <Field label="Phone" error={errors.phone}>
            <input value={form.phone} onChange={(e) => set("phone", e.target.value)} autoComplete="tel" inputMode="tel" className={inputCls(!!errors.phone)} placeholder="080 1234 5678" />
          </Field>
        </div>
        <Field label="Email" error={errors.email}>
          <input value={form.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" inputMode="email" className={inputCls(!!errors.email)} placeholder="you@example.com" />
        </Field>
        <Field label="What are we shooting?">
          <select value={form.service} onChange={(e) => set("service", e.target.value)} className={inputCls(false)}>
            {services.map((s) => <option key={s}>{s}</option>)}
          </select>
        </Field>
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Preferred day" error={errors.date}>
            <input type="date" min={today} value={form.date} onChange={(e) => set("date", e.target.value)} className={inputCls(!!errors.date)} />
          </Field>
          <Field label="Preferred time" error={errors.time}>
            <input type="time" value={form.time} onChange={(e) => set("time", e.target.value)} className={inputCls(!!errors.time)} />
          </Field>
        </div>
        <Field label="Anything we should know?">
          <textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} rows={3} className={cn(inputCls(false), "resize-none")} placeholder="Traditional attire for the second set, two children joining…" />
        </Field>
        <button type="submit" className="focus-ring w-full rounded-xl bg-ink px-4 py-3 text-[0.8125rem] font-semibold text-bone transition-colors hover:bg-ink-soft">
          Request the sitting
        </button>
        <p className="text-[0.625rem] leading-relaxed text-ink-mute">
          No payment now. Requests are stored locally in this demo; nothing is sent to a server.
        </p>
      </form>

      {existing.length > 0 && (
        <div className="mt-5 border-t border-line pt-4">
          <p className="text-[0.5625rem] font-semibold uppercase tracking-[0.16em] text-ink-mute">Your recent requests</p>
          <ul className="mt-2 space-y-1.5">
            {existing.slice(0, 3).map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 text-[0.75rem]">
                <span className="truncate text-ink">{b.service}</span>
                <span className="shrink-0 tabular-nums text-ink-mute">{b.date} · {b.time}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[0.625rem] font-semibold uppercase tracking-[0.14em] text-ink-mute">{label}</span>
      {children}
      {error && <span className="mt-1 block text-[0.6875rem] text-ember">{error}</span>}
    </label>
  );
}

function inputCls(invalid: boolean) {
  return cn(
    "w-full rounded-lg border bg-bone/40 px-3 py-2.5 text-[0.8125rem] text-ink placeholder:text-ink-mute/50 transition-colors focus:outline-none focus:ring-2 focus:ring-brass/40",
    invalid ? "border-ember/60" : "border-line focus:border-brass",
  );
}
