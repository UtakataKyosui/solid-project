import { createFileRoute } from "@tanstack/solid-router";

import { PasskeyCard } from "../components/PasskeyCard";
import { RequireUser } from "../components/RequireUser";

export const Route = createFileRoute("/account")({
  head: () => ({ meta: [{ title: "アカウント - Solid App" }] }),
  component: () => (
    <main class="mx-auto flex max-w-md flex-col gap-4 p-6">
      <h1 class="text-2xl font-semibold">アカウント</h1>
      <RequireUser>
        <PasskeyCard />
      </RequireUser>
    </main>
  ),
});
