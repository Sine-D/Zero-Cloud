/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  transpilePackages: ["@p2p-share/protocol", "@p2p-share/ui"],
};

export default nextConfig;
