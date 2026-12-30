import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ZeroCloud P2P — Zero-Storage File & Video Transfer",
  description:
    "Stream 10GB+ files and 4K videos directly peer-to-peer via WebRTC DataChannels and the File System Access API. Zero cloud uploads, zero database, $0 storage cost.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-zinc-950 font-sans text-zinc-100">
        {/* Ambient radial backdrop */}
        <div className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="absolute -top-40 left-1/2 h-[480px] w-[780px] -translate-x-1/2 rounded-full bg-indigo-600/10 blur-[130px]" />
          <div className="absolute bottom-0 right-0 h-[360px] w-[520px] rounded-full bg-sky-500/5 blur-[120px]" />
        </div>
        <div className="relative z-10">{children}</div>
      </body>
    </html>
  );
}
