import { expect, test } from "@playwright/test";

test.describe("pr-proof dashboard (demo mode)", () => {
  test("displays demo mode banner, overview metrics, and repository list", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByTestId("demo-mode-badge")).toBeVisible();
    await expect(page.getByTestId("demo-mode-banner")).toContainText("Demo mode active");
    await expect(page.getByRole("heading", { name: "Verified Repositories" })).toBeVisible();

    const repoList = page.getByTestId("repo-list");
    await expect(repoList.getByRole("link")).toHaveCount(4);
    await expect(repoList).toContainText("florinandreas/pr-proof");
    await expect(repoList).toContainText("florinandreas/agent-sandbox");
  });

  test("filters repositories by search query and pass-rate health", async ({ page }) => {
    await page.goto("/");

    await page.getByLabel("Filter repositories").fill("agent-sandbox");
    await expect(page.getByTestId("repo-list").getByRole("link")).toHaveCount(1);
    await expect(page.getByTestId("repo-list")).toContainText("florinandreas/agent-sandbox");

    await page.getByLabel("Filter repositories").fill("");
    await page.getByRole("button", { name: "Healthy ≥85%" }).click();
    await expect(page.getByTestId("repo-list").getByRole("link")).toHaveCount(2);

    await page.getByRole("button", { name: "Needs attention" }).click();
    await expect(page.getByTestId("repo-list").getByRole("link")).toHaveCount(2);
  });

  test("navigates from repo list to repo history and filters reports by status", async ({ page }) => {
    await page.goto("/");

    await page.getByRole("link", { name: /florinandreas\/pr-proof/i }).click();
    await expect(page).toHaveURL(/\/repos\/florinandreas\/pr-proof$/);
    await expect(page.getByRole("heading", { name: "florinandreas/pr-proof" })).toBeVisible();
    await expect(page.getByRole("img", { name: /Pass-rate trend chart/i })).toBeVisible();

    const historyList = page.getByTestId("report-history-list");
    await expect(historyList.getByRole("link")).toHaveCount(8);

    await page.getByRole("button", { name: /^Failed/ }).click();
    await expect(historyList.getByRole("link")).toHaveCount(1);
    await expect(historyList).toContainText("PR #145");
  });

  test("opens report detail page, shows expanded failure details, and previews PR comment markdown", async ({
    page,
  }) => {
    await page.goto("/repos/florinandreas/agent-sandbox/reports/rpt_sbx_0058");

    await expect(
      page.getByRole("heading", { name: "Enforce seccomp profile on tool execution containers" }),
    ).toBeVisible();

    const checkList = page.getByTestId("check-results-list");
    await expect(checkList).toContainText("Sandbox Integration");
    await expect(checkList).toContainText("Command exceeded timeout of 30s");

    await page.getByRole("tab", { name: /PR comment markdown/i }).click();
    const preview = page.getByTestId("markdown-preview");
    await expect(preview).toContainText("<!-- pr-proof:report -->");
    await expect(preview).toContainText("## pr-proof: Verification failed");
  });

  test("toggles between light and dark theme and persists across reloads", async ({ page }) => {
    await page.goto("/");

    const html = page.locator("html");
    const initiallyDark = await html.evaluate((el) => el.classList.contains("dark"));

    const toggleButton = page.getByRole("button", {
      name: initiallyDark ? "Switch to light theme" : "Switch to dark theme",
    });
    await toggleButton.click();

    await expect(html).toHaveClass(initiallyDark ? /^(?!.*\bdark\b).*$/ : /\bdark\b/);

    await page.reload();
    await expect(html).toHaveClass(initiallyDark ? /^(?!.*\bdark\b).*$/ : /\bdark\b/);
  });

  test("renders without horizontal overflow on current viewport", async ({ page }) => {
    await page.goto("/");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
