import React, { useState } from "react";
import { LogIn, LogOut, UserCheck, UserPlus } from "lucide-react";

export interface AuthUser {
  userId: string;
  username: string;
  email: string;
}

export interface AuthPanelProps {
  user: AuthUser | null;
  isSubmitting?: boolean;
  errorMessage?: string | null;
  onLogin: (identifier: string, password: string) => Promise<void> | void;
  onRegister: (
    username: string,
    email: string,
    password: string
  ) => Promise<void> | void;
  onLogout: () => void;
}

export const AuthPanel: React.FC<AuthPanelProps> = ({
  user,
  isSubmitting = false,
  errorMessage,
  onLogin,
  onRegister,
  onLogout,
}) => {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  if (user) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-950/20 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
            <UserCheck className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-semibold text-zinc-100">
              Signed in as <span className="text-emerald-300">@{user.username}</span>
            </p>
            <p className="text-[11px] text-zinc-400">{user.email}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "login") {
      await onLogin(email, password);
    } else {
      await onRegister(username, email, password);
    }
  };

  return (
    <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-5 backdrop-blur-md">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-zinc-100">
            {mode === "login"
              ? "Sign in to see Online Peers"
              : "Create a ZeroCloud Account"}
          </h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Send P2P files directly to online users without copying room links.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-950 p-1 text-xs">
          <button
            type="button"
            onClick={() => setMode("login")}
            className={`rounded-lg px-3 py-1 font-medium transition-colors ${
              mode === "login"
                ? "bg-indigo-600 text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => setMode("register")}
            className={`rounded-lg px-3 py-1 font-medium transition-colors ${
              mode === "register"
                ? "bg-indigo-600 text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Register
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-3">
        {mode === "register" ? (
          <input
            type="text"
            required
            minLength={3}
            maxLength={24}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Username (e.g. sineth)"
            className="rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-indigo-500"
          />
        ) : null}

        <input
          type={mode === "register" ? "email" : "text"}
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={
            mode === "login" ? "Email or username" : "Email address"
          }
          className="rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-indigo-500"
        />

        <input
          type="password"
          required
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password (min 6 chars)"
          className="rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-indigo-500"
        />

        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-500 disabled:opacity-50"
        >
          {mode === "login" ? (
            <>
              <LogIn className="h-3.5 w-3.5" />
              {isSubmitting ? "Signing in..." : "Sign In"}
            </>
          ) : (
            <>
              <UserPlus className="h-3.5 w-3.5" />
              {isSubmitting ? "Creating..." : "Create Account"}
            </>
          )}
        </button>
      </form>

      {errorMessage ? (
        <p className="mt-2.5 text-xs text-rose-400">{errorMessage}</p>
      ) : null}
    </div>
  );
};
