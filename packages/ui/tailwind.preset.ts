/**
 * Shared Tailwind preset for @p2p-share/ui.
 * Consumed by apps/web and apps/desktop so every app renders the shared
 * components with identical motion tokens and elevation styles.
 */
const uiPreset = {
  theme: {
    extend: {
      keyframes: {
        "fade-in-up": {
          from: { opacity: "0", transform: "translateY(12px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "slide-in-up": {
          from: { opacity: "0", transform: "translateY(16px) scale(0.98)" },
          to: { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        shimmer: {
          from: { backgroundPosition: "-200% 0" },
          to: { backgroundPosition: "200% 0" },
        },
        flow: {
          from: { transform: "translateX(-100%)" },
          to: { transform: "translateX(500%)" },
        },
        "pulse-ring": {
          "0%": { transform: "scale(1)", opacity: "0.8" },
          "100%": { transform: "scale(1.6)", opacity: "0" },
        },
      },
      animation: {
        "fade-in-up": "fade-in-up 0.6s cubic-bezier(0.22, 1, 0.36, 1) both",
        "slide-in-up": "slide-in-up 0.4s cubic-bezier(0.22, 1, 0.36, 1) both",
        shimmer: "shimmer 2.2s linear infinite",
        flow: "flow 1.4s cubic-bezier(0.65, 0, 0.35, 1) infinite",
        "pulse-ring": "pulse-ring 1.8s cubic-bezier(0.22, 1, 0.36, 1) infinite",
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(129, 140, 248, 0.25), 0 10px 40px -10px rgba(99, 102, 241, 0.6)",
        "glow-emerald":
          "0 0 0 1px rgba(52, 211, 153, 0.25), 0 10px 40px -12px rgba(16, 185, 129, 0.55)",
      },
    },
  },
};

export default uiPreset;
