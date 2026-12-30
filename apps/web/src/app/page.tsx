import React, { Suspense } from "react";
import { Radio, Shield } from "lucide-react";
import { TransferWorkspace } from "@/components/TransferWorkspace";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-between px-4 py-8 sm:px-6 lg:px-8">
      <div>
        {/* Top Navigation / Brand Header */}
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-500/40 bg-indigo-500/15 shadow-lg shadow-indigo-500/10">
              <Radio className="h-5 w-5 text-indigo-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-zinc-100">
                  ZeroCloud <span className="text-indigo-400">P2P</span>
                </h1>
                <span className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                  WebRTC v1
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Zero-Storage Direct File &amp; 4K Video Streaming
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900/70 px-3.5 py-1.5 text-xs text-zinc-300">
            <Shield className="h-3.5 w-3.5 text-emerald-400" />
            <span>No Database · No Cloud Uploads · 1-to-1 Encrypted</span>
          </div>
        </header>

        {/* Client P2P Transfer Workspace */}
        <Suspense
          fallback={
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-8 text-center text-sm text-zinc-400">
              Initializing WebRTC P2P engine...
            </div>
          }
        >
          <TransferWorkspace />
        </Suspense>
      </div>

      {/* Footer */}
      <footer className="mt-12 border-t border-zinc-900 pt-6 text-center text-xs text-zinc-500">
        ZeroCloud P2P · Built with WebRTC DataChannels, File System Access API,
        Next.js App Router &amp; Tauri v2
      </footer>
    </main>
  );
}
