import { useQuery } from "@tanstack/solid-query";
import { createFileRoute } from "@tanstack/solid-router";

import Counter from "../components/Counter";
import { Badge } from "../components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import NativeInfo from "../components/NativeInfo";
import { PasskeyCard } from "../components/PasskeyCard";
import { currentUserQuery } from "../lib/queries";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "Home - Solid App" }] }),
  component: Home,
});

function Home() {
  // The session read: on the server it suspends the surrounding boundary until
  // the data lands; on the client it is a cache hit (hydrated, or refreshed by
  // PasskeyCard after a sign-in or sign-out).
  const me = useQuery(currentUserQuery);

  return (
    <main class="mx-auto flex max-w-md flex-col gap-4 p-6">
      <header class="flex items-center justify-between">
        <h1 class="text-2xl font-semibold">Hello Solid!</h1>
        <Badge variant={me.data ? "default" : "secondary"}>{me.data ? "Signed in" : "Guest"}</Badge>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Counter</CardTitle>
          <CardDescription>Solid の Signal によるカウンター</CardDescription>
        </CardHeader>
        <CardContent>
          <Counter />
        </CardContent>
      </Card>

      <NativeInfo />

      <PasskeyCard />
    </main>
  );
}
