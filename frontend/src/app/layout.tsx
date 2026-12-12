import type { Metadata } from "next";
import { AuthProvider } from "../auth/context";
import { MockProvider } from "../mocks/provider";
import { Shell } from "./shell";
import "./globals.css";

export const metadata: Metadata = { title: "ChessMind AI", description: "Your chess learning workspace" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="newui">
        <MockProvider>
          <AuthProvider>
            <Shell>{children}</Shell>
          </AuthProvider>
        </MockProvider>
      </body>
    </html>
  );
}
