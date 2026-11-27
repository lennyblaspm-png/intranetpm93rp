import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.discordapp.com",
        pathname: "/avatars/**",
        search: "",
      },
      {
        protocol: "https",
        hostname: "cdn.discordapp.com",
        pathname: "/guilds/*/users/*/avatars/**",
        search: "",
      },
    ],
  },
  experimental: {
    agentUpgrade: "security",
  },
};

export default nextConfig;
