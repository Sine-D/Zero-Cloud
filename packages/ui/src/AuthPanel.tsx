import React, { useEffect, useId, useRef, useState } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Radio,
  ShieldCheck,
  User,
  X,
} from "lucide-react";

export interface AuthUser {
  userId: string;
  username: string;
  email: string;
}

export type AuthMode = "login" | "register";

export interface AuthPanelProps {
  open: boolean;
  onClose: () => void;
  initialMode?: AuthMode;
  isSubmitting?: boolean;
  errorMessage?: string | null;
  onLogin: (identifier: string, password: string) => Promise<void> | void;
  onRegister: (username: string, email: string, password: string) => Promise<void> | void;
}

interface AuthFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  icon: React.ReactNode;
  trailing?: React.ReactNode;
}

const AuthField: React.FC<AuthFieldProps> = ({ id, label, icon, trailing, ...inputProps }) => (
  <div>
    <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-zinc-400">
      {label}
    </label>
    <div className="group relative flex items-center">
      <span className="pointer-events-none absolute left-3.5 text-zinc-500 transition-colors group-focus-within:text-indigo-300">
        {icon}
      </span>
      <input
        id={id}
        {...inputProps}
        className="w-full rounded-xl border border-white/10 bg-white/[0.03] py-2.5 pl-10 pr-11 text-sm text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-indigo-400/60 focus:bg-white/[0.05] focus:ring-4 focus:ring-indigo-500/10"
      />
      {trailing ? <span className="absolute right-1.5">{trailing}</span> : null}
    </div>
  </div>
);

/**
 * Accessible sign-in / sign-up modal built on the native <dialog> element
 * (focus trapping, Esc-to-close and top-layer rendering come for free).
 */
export const AuthPanel: React.FC<AuthPanelProps> = ({
  open,
  onClose,
  initialMode = "login",
  isSubmitting = false,
  errorMessage,
  onLogin,
  onRegister,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const fieldPrefix = useId();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [username, setUsername] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setMode(initialMode);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
    if (!open) {
      setPassword("");
      setShowPassword(false);
    }
  }, [open, initialMode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "login") {
      await onLogin(identifier, password);
    } else {
      await onRegister(username, identifier, password);
    }
  };

  const isLogin = mode === "login";

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        // Light-dismiss: clicks on the ::backdrop target the <dialog> itself
        if (e.target === e.currentTarget) onClose();
      }}
      aria-labelledby={`${fieldPrefix}-title`}
      className="m-auto max-h-[92dvh] w-[min(92vw,420px)] overflow-visible bg-transparent p-0 text-zinc-100 backdrop:bg-black/70 backdrop:backdrop-blur-sm open:motion-safe:animate-slide-in-up"
    >
      <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0c0c12] shadow-2xl shadow-black/70">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-400/60 to-transparent" />
        <div className="pointer-events-none absolute -top-24 left-1/2 h-48 w-72 -translate-x-1/2 rounded-full bg-indigo-500/20 blur-3xl" />

        <div className="relative p-6 sm:p-7">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-4 top-4 rounded-lg p-1.5 text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>

          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] p-2">
            <img
              src="/logo.png"
              alt="Zero Cloud"
              className="h-full w-full object-contain"
            />
          </span>

          <h2 id={`${fieldPrefix}-title`} className="mt-5 text-xl font-semibold tracking-tight text-white">
            {isLogin ? "Welcome back" : "Create your account"}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
            {isLogin
              ? "Sign in to see who's online and send files with one tap."
              : "Free forever. Send files to people instead of links."}
          </p>

          <div
            role="tablist"
            aria-label="Authentication mode"
            className="mt-6 grid grid-cols-2 rounded-xl border border-white/[0.08] bg-black/30 p-1 text-sm"
          >
            {(["login", "register"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={mode === tab}
                onClick={() => setMode(tab)}
                className={`rounded-lg py-1.5 font-medium transition-all ${
                  mode === tab
                    ? "bg-white/[0.08] text-white shadow-sm ring-1 ring-inset ring-white/10"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                {tab === "login" ? "Sign in" : "Sign up"}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {!isLogin ? (
              <AuthField
                id={`${fieldPrefix}-username`}
                label="Username"
                icon={<User className="h-4 w-4" />}
                type="text"
                required
                minLength={3}
                maxLength={24}
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="sineth"
              />
            ) : null}

            <AuthField
              id={`${fieldPrefix}-identifier`}
              label={isLogin ? "Email or username" : "Email"}
              icon={<Mail className="h-4 w-4" />}
              type={isLogin ? "text" : "email"}
              required
              autoComplete={isLogin ? "username" : "email"}
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={isLogin ? "you@example.com" : "you@example.com"}
            />

            <AuthField
              id={`${fieldPrefix}-password`}
              label="Password"
              icon={<Lock className="h-4 w-4" />}
              type={showPassword ? "text" : "password"}
              required
              minLength={6}
              autoComplete={isLogin ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              trailing={
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="rounded-lg p-1.5 text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-zinc-200"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              }
            />

            {errorMessage ? (
              <p
                role="alert"
                className="rounded-xl border border-rose-500/20 bg-rose-500/[0.06] px-3.5 py-2.5 text-xs text-rose-200"
              >
                {errorMessage}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={isSubmitting}
              className="group/btn inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-5 py-3 text-sm font-semibold text-white shadow-glow transition-all hover:brightness-110 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/30 disabled:cursor-wait disabled:opacity-70"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  {isLogin ? "Sign in" : "Create account"}
                  <ArrowRight className="h-4 w-4 transition-transform group-hover/btn:translate-x-0.5" />
                </>
              )}
            </button>
          </form>

          <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-[11px] text-zinc-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400/80" />
            We only store your username &amp; email — never your files.
          </p>
        </div>
      </div>
    </dialog>
  );
};
