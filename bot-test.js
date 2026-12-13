const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const GAME_URL = "https://danyavidenin-jpg.github.io/-GTA-/";
const OUT = path.join(__dirname, "test-results");
fs.mkdirSync(OUT, { recursive: true });

const report = {
  bot: "MINI GTA — бот №1",
  url: GAME_URL,
  startedAt: new Date().toISOString(),
  checks: [],
  pageErrors: [],
  consoleErrors: [],
  failedRequests: [],
  result: "RUNNING"
};

function check(name, passed, details = "") {
  report.checks.push({ name, passed: !!passed, details });
  console.log(`${passed ? "PASS" : "FAIL"}: ${name}${details ? " — " + details : ""}`);
}

(async () => {
  let browser, context;
  try {
    browser = await chromium.launch({
      headless: true,
      args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl"]
    });
    context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
      recordVideo: { dir: OUT, size: { width: 390, height: 844 } }
    });
    const page = await context.newPage();
    page.on("pageerror", e => report.pageErrors.push(String(e)));
    page.on("console", m => {
      if (m.type() === "error") report.consoleErrors.push(m.text());
    });
    page.on("requestfailed", r => report.failedRequests.push({
      url: r.url(), error: r.failure()?.errorText || "request failed"
    }));

    console.log("Открываю MINI GTA...");
    const response = await page.goto(GAME_URL, {
      waitUntil: "domcontentloaded", timeout: 60000
    });
    check("Сайт открылся", !!response && response.ok(),
      response ? `HTTP ${response.status()}` : "нет ответа");
    await page.waitForTimeout(7000);

    check("Заголовок MINI GTA найден",
      await page.locator("#title").count() === 1 &&
      (await page.locator("#title").innerText()).includes("MINI GTA"));
    check("Создан элемент 3D canvas",
      await page.locator("#game canvas").count() > 0,
      "Наличие canvas не гарантирует идеальную работу графики.");
    await page.screenshot({ path: path.join(OUT, "01-start-screen.png") });

    const creative = page.locator("#creativeMode");
    check("Кнопка творческого режима найдена", await creative.count() === 1);
    if (await creative.count()) {
      await creative.click({ timeout: 10000 });
      await page.waitForTimeout(2500);
    }
    const startHidden = await page.locator("#start").evaluate(
      el => getComputedStyle(el).display === "none"
    ).catch(() => false);
    check("Запуск творческого режима сработал", startHidden,
      startHidden ? "стартовый экран закрылся" : "стартовый экран остался");
    await page.screenshot({ path: path.join(OUT, "02-after-start.png") });

    const forward = page.locator('[data-key="forward"]');
    check("Кнопка движения вперёд найдена", await forward.count() === 1);
    if (await forward.count()) {
      await forward.dispatchEvent("pointerdown", {
        pointerId: 1, pointerType: "touch", isPrimary: true,
        clientX: 100, clientY: 700, button: 0
      });
      await page.waitForTimeout(500);
      await forward.dispatchEvent("pointerup", {
        pointerId: 1, pointerType: "touch", isPrimary: true,
        clientX: 100, clientY: 700, button: 0
      });
      check("События нажатия кнопки движения отправлены", true);
    }

    check("Кнопка прыжка найдена", await page.locator("#jump").count() === 1);
    await page.locator("#jump").dispatchEvent("pointerdown").catch(() => {});

    const phone = page.locator("#phoneBtn");
    check("Кнопка телефона найдена", await phone.count() === 1);
    if (await phone.count()) {
      await phone.click();
      await page.waitForTimeout(400);
      const visible = await page.locator("#phonePanel").evaluate(
        el => getComputedStyle(el).display !== "none"
      ).catch(() => false);
      check("Телефон открывается", visible);
      await page.locator("#closePhone").click().catch(() => {});
    }

    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(OUT, "03-controls-check.png") });
    check("Нет необработанных ошибок JavaScript",
      report.pageErrors.length === 0,
      report.pageErrors.join(" | ") || "pageerror не обнаружены");

    report.result = report.checks.every(c => c.passed) ? "PASSED" : "ISSUES_FOUND";
  } catch (e) {
    report.result = "TEST_CRASHED";
    report.fatalError = String(e?.stack || e);
    console.error("Ошибка теста:", e);
  } finally {
    report.finishedAt = new Date().toISOString();
    if (context) await context.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
    fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 2));
    console.log("ИТОГ ТЕСТА:", report.result);
    if (report.result !== "PASSED") process.exitCode = 1;
  }
})();
