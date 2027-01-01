import type { Metadata } from "next";
import { connection } from "next/server";
import RootLayout from "./layout";
import NotFound from "./not-found";

export const metadata: Metadata = { title: "Page not found - DubGrid" };

// An address that matches no route. Rendered per request, since the proxy serves
// it with the nonce + 'strict-dynamic' CSP and a static document carries no nonce.
// It can't wait in not-found.tsx, which Next renders with every page: there it
// kept the public pages from ever being cached.
export default async function GlobalNotFound() {
  await connection();
  return (
    <RootLayout>
      <NotFound />
    </RootLayout>
  );
}
