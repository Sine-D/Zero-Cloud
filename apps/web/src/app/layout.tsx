import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Zero Cloud",
  description:
    "Stream 10GB+ files and 4K videos directly between devices over encrypted WebRTC. No uploads, no cloud storage, no size limits.",
  openGraph: {
    title: "Zero Cloud — Send files of any size, 100% private",
    description:
      "Your files travel straight from your device to your receiver's — encrypted end-to-end, never uploaded or stored on any server.",
    type: "website",
    images: [{ url: "/logo.png", width: 512, height: 512, alt: "Zero Cloud" }],
  },
  twitter: {
    card: "summary",
    title: "Zero Cloud — Direct P2P File Transfer",
    description:
      "Send 10GB+ files straight between devices with zero cloud storage.",
    images: ["/logo.png"],
  },
};

export const viewport: Viewport = {
  themeColor: "#07070b",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-dvh bg-[#07070b] font-sans text-zinc-100 antialiased">
        {/* Ambient backdrop: soft aurora glows + masked engineering grid */}
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="absolute -top-[22rem] left-1/2 h-[42rem] w-[72rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(99,102,241,0.22),transparent)]" />
          <div className="absolute -right-40 top-1/3 h-[32rem] w-[32rem] rounded-full bg-[radial-gradient(closest-side,rgba(139,92,246,0.10),transparent)]" />
          <div className="absolute -left-40 bottom-0 h-[28rem] w-[28rem] rounded-full bg-[radial-gradient(closest-side,rgba(34,211,238,0.06),transparent)]" />
          <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.035)_1px,transparent_1px)] bg-[size:56px_56px] [mask-image:radial-gradient(ellipse_70%_50%_at_50%_0%,black,transparent)]" />
        </div>

        <div className="relative z-10 flex min-h-dvh flex-col">{children}</div>
        <Toaster theme="dark" position="bottom-right" richColors closeButton />
      </body>
    </html>
  );
}
