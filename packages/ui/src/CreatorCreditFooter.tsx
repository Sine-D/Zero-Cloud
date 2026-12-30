import React, { useEffect, useRef, useState } from "react";

const FACEBOOK_URL =
  "https://www.facebook.com/share/1EghvB2FCb/?mibextid=wwXIfr";
const LINKEDIN_URL = "https://www.linkedin.com/in/sineth-dinsara/";
const WHATSAPP_URL = "https://wa.me/94703287271";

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

                {/* WhatsApp */}
                <a
                  href={WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setOpen(false)}
                  aria-label="Sineth Dinsara on WhatsApp (+94 703287271)"
                  title="WhatsApp (+94 703287271)"
                  className="group flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.06] bg-white/[0.03] text-zinc-300 transition-all hover:-translate-y-0.5 hover:border-[#25D366]/50 hover:bg-[#25D366]/20 hover:text-[#25D366]"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                    className="h-4 w-4 transition-transform group-hover:scale-110"
                  >
                    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2Zm5.82 14.01c-.25.7-1.44 1.33-2 1.42-.52.08-1.18.11-1.9-.12-.44-.14-1-.33-1.72-.64-3.03-1.31-5-4.37-5.15-4.57-.15-.2-1.23-1.64-1.23-3.13 0-1.49.78-2.22 1.06-2.52.28-.3.61-.38.81-.38h.58c.19 0 .44-.07.69.53.25.6.86 2.1.94 2.25.08.15.13.33.03.53-.1.2-.15.33-.3.5-.15.18-.32.4-.45.53-.15.15-.31.31-.13.61.18.3.79 1.3 1.7 2.11 1.17 1.04 2.15 1.36 2.46 1.51.3.15.48.13.66-.08.18-.2.76-.88.96-1.18.2-.3.4-.25.68-.15.28.1 1.76.83 2.06.98.3.15.5.23.58.35.08.13.08.73-.17 1.43Z" />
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
