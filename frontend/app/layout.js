import "@fontsource-variable/mona-sans/wdth.css";
import "@fontsource-variable/big-shoulders/wght.css";
import "./globals.css";

export const metadata = {
  title: "Scooch and OpenGarage",
  description: "Watch films and play music together with friends, straight from your own devices.",
};
export const viewport = { themeColor: "#0b0d12", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
