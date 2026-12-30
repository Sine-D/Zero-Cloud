import React, { Suspense } from "react";
import { TransferWorkspace } from "@/components/TransferWorkspace";

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center">
          <div className="inline-flex items-center gap-2.5 rounded-full border border-white/10 bg-white/[0.03] px-4 py-2 text-xs font-medium text-zinc-400">
            <span className="h-2 w-2 animate-pulse rounded-full bg-indigo-400" />
            Initializing WebRTC P2P studio…
          </div>
        </div>
      }
    >
      <TransferWorkspace />
    </Suspense>
  );
}
