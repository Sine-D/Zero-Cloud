import React, { useEffect, useRef, useState } from "react";

const FACEBOOK_URL =
  "https://www.facebook.com/share/1EghvB2FCb/?mibextid=wwXIfr";
const LINKEDIN_URL = "https://www.linkedin.com/in/sineth-dinsara/";

export const CreatorCreditFooter: React.FC = () => {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (!wrapperRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <footer className="relative z-20 border-t border-white/[0.05] py-6">
      <div className="mx-auto flex max-w-6xl items-center justify-center px-4 text-center sm:px-6 lg:px-8">
        <p className="text-xs text-zinc-400">
          &copy;{" "}
          <span suppressHydrationWarning>{new Date().getFullYear()}</span>{" "}
          ZeroCloud P2P &middot; Design &amp; Developed By{" "}
          <span ref={wrapperRef} className="relative inline-block">
            <button
              type="button"
              onClick={() => setOpen((prev) => !prev)}
              aria-expanded={open}
              aria-haspopup="true"
              className="cursor-pointer rounded-md px-1 py-0.5 transition-all hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/50"
            >
              <span className="bg-gradient-to-r from-indigo-300 via-white to-violet-300 bg-clip-text font-semibold text-transparent underline decoration-indigo-400/40 decoration-dotted underline-offset-4 transition-all hover:decoration-indigo-300">
                Sineth Dinsara
              </span>
            </button>

            {open ? (
              <span
                role="dialog"
                aria-label="Sineth Dinsara social profiles"
                className="absolute bottom-full left-1/2 z-50 mb-3 flex -translate-x-1/2 items-center gap-1.5 rounded-2xl border border-white/15 bg-[#0e0e15]/95 p-1.5 shadow-2xl shadow-black/80 backdrop-blur-xl motion-safe:animate-slide-in-up"
              >
                {/* Facebook */}
                <a
                  href={FACEBOOK_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setOpen(false)}
                  aria-label="Sineth Dinsara on Facebook"
                  title="Facebook"
                  className="group flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.06] bg-white/[0.03] text-zinc-300 transition-all hover:-translate-y-0.5 hover:border-[#1877F2]/50 hover:bg-[#1877F2]/20 hover:text-[#58A6FF]"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                    className="h-4 w-4 transition-transform group-hover:scale-110"
                  >
                    <path d="M22 12c0-5.523-4.477-10-10-10S2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.878v-6.987h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.988C18.343 21.128 22 16.991 22 12Z" />
                  </svg>
                </a>

                {/* LinkedIn */}
                <a
                  href={LINKEDIN_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setOpen(false)}
                  aria-label="Sineth Dinsara on LinkedIn"
                  title="LinkedIn"
                  className="group flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.06] bg-white/[0.03] text-zinc-300 transition-all hover:-translate-y-0.5 hover:border-[#0A66C2]/50 hover:bg-[#0A66C2]/20 hover:text-[#58A6FF]"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                    className="h-4 w-4 transition-transform group-hover:scale-110"
                  >
                    <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77Z" />
                  </svg>
                </a>

                {/* Pointer caret */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-b border-r border-white/15 bg-[#0e0e15]"
                />
              </span>
            ) : null}
          </span>
        </p>
      </div>
    </footer>
  );
};
