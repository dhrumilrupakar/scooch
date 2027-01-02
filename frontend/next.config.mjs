import path from "node:path";
import { fileURLToPath } from "node:url";

const security = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin" }, // other sites learn our address (Google and YouTube insist), never which room
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
];

export default {
  poweredByHeader: false,
  turbopack: { root: path.dirname(fileURLToPath(import.meta.url)) },
  headers: async () => [{ source: "/(.*)", headers: security }],
  // On Vercel, vercel.json sends /api to FastAPI. Everywhere else, forward it to the local server.
  rewrites: async () =>
    process.env.VERCEL
      ? []
      : [{ source: "/api/:path*", destination: `${process.env.API_URL || "http://127.0.0.1:8000"}/api/:path*` }],
};
