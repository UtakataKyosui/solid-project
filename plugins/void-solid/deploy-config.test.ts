import { expect, test } from "vite-plus/test";
import config from "../../void.config";

test("Cloudflare deployment declares routes and visibility for the existing Worker", () => {
  expect(config.cloudflare).toMatchObject({
    name: "solid-project",
    routes: [],
    workers_dev: true,
    preview_urls: true,
  });
});
