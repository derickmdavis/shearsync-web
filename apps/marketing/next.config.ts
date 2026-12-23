import type { NextConfig } from "next";

const presentationHeaders = [
  {
    key: "Cache-Control",
    value: "public, max-age=0, must-revalidate",
  },
  {
    key: "X-Robots-Tag",
    value: "noindex, nofollow, noarchive",
  },
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      { source: "/presentation", headers: presentationHeaders },
      { source: "/presentation.html", headers: presentationHeaders },
    ];
  },
  async redirects() {
    return [
      {
        source: "/presentation.html",
        destination: "/presentation",
        permanent: false,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/presentation",
        destination: "/presentation.html",
      },
    ];
  },
};

export default nextConfig;
