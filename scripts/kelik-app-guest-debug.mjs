import { _electron as electron } from "playwright-core";
import { execSync } from "node:child_process";
const out = "/home/hatch/workspace/your_files/kelik-stepbystep-proof-2026-12-15";
const app = await electron.launch({ executablePath: "/home/hatch/workspace/kelik/desktop/node_modules/electron/dist/electron",
  args: ["--no-sandbox", "/home/hatch/workspace/kelik/desktop"],
  env: { ...process.env, HOME: "/tmp/kelik-home" } });
const page = await app.firstWindow();
await page.waitForTimeout(4000);
console.log("CAMERA EVAL", await page.evaluate(() =>
  typeof handleCameraCommand === "function"
    ? handleCameraCommand("camera kholo", false) : "missing"));
await page.waitForTimeout(1000);
execSync(`ffmpeg -y -f x11grab -video_size 1600x1000 -i :99 -frames:v 1 ${out}/kelik-app-test-camera-eval-x11.png 2>/dev/null || ffmpeg -y -f x11grab -video_size 1600x1000 -i ${process.env.DISPLAY} -frames:v 1 ${out}/kelik-app-test-camera-eval-x11.png`);
await page.fill("#typeBox", "Open YouTube");
await page.press("#typeBox", "Enter");
for (let i = 0; i < 6; i++) {
  await page.waitForTimeout(10000);
  const wins = app.windows().map((w) => w.url());
  console.log("WAIT", (i + 1) * 10, "windows", JSON.stringify(wins));
  execSync(`ffmpeg -y -f x11grab -video_size 1600x1000 -i ${process.env.DISPLAY} -frames:v 1 ${out}/kelik-app-test-youtube-load-${(i + 1) * 10}s-x11.png 2>/dev/null`);
}
await app.close();
