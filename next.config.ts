import type { NextConfig } from "next";

// A static export (plain HTML, JS and CSS in out/), so the site can be hosted for free on GitHub Pages.
// The repo is the user site (AlexanderWeismannn.github.io), served from the domain root, so no basePath.
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
};

export default nextConfig;
