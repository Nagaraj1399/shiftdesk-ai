import { test, expect } from "@playwright/test";

const APP_URL = process.env.E2E_BASE_URL || "http://localhost:3000";

test.describe("ShiftDesk AI Browser Voice E2E", () => {
  test.use({
    permissions: ["microphone"],
    launchOptions: {
      args: [
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
      ],
    },
  });

  test("routine query updates transcript without triggering ESCALATED banner", async ({ page }) => {
    await page.goto(APP_URL);
    await expect(page.getByText("ShiftDesk AI", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Check booking BK-1001" }).click();
    await expect(page.locator("[data-testid='escalation-banner']")).toHaveCount(0);
    await expect(page.getByText("BK-1001")).toBeVisible({ timeout: 10000 });
  });

  test("frustrated caller triggers ESCALATED banner within bounded latency", async ({ page }) => {
    await page.goto(APP_URL);
    const t0 = Date.now();

    await page.getByRole("button", { name: "Trigger A2A escalation" }).click();
    const banner = page.locator("[data-testid='escalation-banner']");
    await expect(banner).toBeVisible({ timeout: 10000 });
    await expect(banner).toContainText("ESCALATED");

    const latencyMs = Date.now() - t0;
    expect(latencyMs).toBeLessThan(10000);
  });

  test("websocket disconnect displays explicit reconnect error banner", async ({ page }) => {
    await page.routeWebSocket(/\/ws\/voice\//, (ws) => {
      ws.onMessage(() => {});
      ws.send(
        JSON.stringify({
          type: "sidecar",
          error: "disconnected",
          message: "Simulated mid-call websocket drop",
        })
      );
      ws.close();
    });

    await page.goto(APP_URL);
    await page.getByRole("button", { name: "Start Live Voice" }).click();

    const errorBanner = page.locator("[data-testid='voice-error-banner']");
    await expect(errorBanner).toBeVisible({ timeout: 5000 });
    await expect(errorBanner).toContainText("Reconnect Voice");
  });
});
