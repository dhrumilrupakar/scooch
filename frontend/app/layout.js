import "@fontsource-variable/mona-sans/wdth.css";
import "@fontsource-variable/big-shoulders/wght.css";
import "./globals.css";
import { Providers } from "@/components/Providers";

export const metadata = {
  title: "Scooch | Watch films and play music together",
  description: "Watch films and play music with friends, wherever they are, straight from your own devices.",
};
export const viewport = { themeColor: "#0b0d12", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }) {
  return <html lang="en"><body><Providers>{children}</Providers></body></html>;
}
