import { execSync } from "node:child_process";
import fs from "node:fs";
import { chromium } from "@playwright/test";
const first = process.argv[2];
const flat = (v) =>
  typeof v === "string"
    ? v.split(/(?=<)/)
    : v && typeof v === "object"
      ? Object.values(v).flatMap(flat)
      : [String(v)];
for (const file of [
  "apps/web/src/features/help/pictures/pictures.json",
  "apps/web/src/features/guides/pictures/pictures.json",
  "apps/web/src/components/landing/captures/pictures.json",
  "apps/web/src/components/landing/captures/builder-stages.json",
]) {
  const was = JSON.parse(
    first
      ? fs.readFileSync(`${first}/${file}`)
      : execSync(`git show HEAD:${file}`, { maxBuffer: 1e9 }),
  );
  const now = JSON.parse(fs.readFileSync(file));
  for (const name of Object.keys(now)) {
    const [a, b] = [flat(was[name]), flat(now[name])];
    const pairs = a.map((x, i) => [x, b[i]]).filter(([x, y]) => x !== y);
    if (!pairs.length && a.length === b.length) continue;
    console.log(
      `${file.split("/").slice(-3).join("/")} ${name}: ${pairs.length} of ${a.length}, now ${b.length}`,
    );
    for (const pair of pairs.slice(0, 3))
      console.log("   " + pair.map((x) => String(x).slice(0, 220)).join("\n   -> "));
  }
}
if (!first) {
  const browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage();
  for (const name of ["staff-receipt-1", "staff-receipt-2"]) {
    const urls = ["app", "redrawn"].map(
      (kind) =>
        "data:image/png;base64," +
        fs.readFileSync(`/tmp/dubgrid-landing-pictures/light/${name}.${kind}.png`, "base64"),
    );
    console.log(
      name,
      await page.evaluate(async (urls) => {
        const [a, b] = await Promise.all(
          urls.map(async (src) => {
            const image = new Image();
            image.src = src;
            await image.decode();
            const c = document.createElement("canvas");
            c.width = image.width;
            c.height = image.height;
            const x = c.getContext("2d");
            x.drawImage(image, 0, 0);
            return x.getImageData(0, 0, c.width, c.height);
          }),
        );
        const cells = {};
        let tinted = 0;
        let total = 0;
        const samples = [];
        for (let i = 0; i < a.data.length; i += 4) {
          const d = [0, 1, 2].map((k) => Math.abs(a.data[i + k] - b.data[i + k]));
          if (Math.max(...d) <= 24) continue;
          total++;
          if (Math.max(...d) - Math.min(...d) > 20) tinted++;
          const x = (i / 4) % a.width,
            y = Math.floor(i / 4 / a.width);
          const key = `y${Math.floor(y / 20) * 20} x${Math.floor(x / 80) * 80}`;
          cells[key] = (cells[key] ?? 0) + 1;
          if (total % 150 === 0)
            samples.push(
              [x, y, [...a.data.slice(i, i + 3)].join(), [...b.data.slice(i, i + 3)].join()].join(
                " ",
              ),
            );
        }
        return JSON.stringify({
          size: [a.width, a.height, b.width, b.height],
          total,
          tinted,
          cells,
          samples: samples.slice(0, 20),
        });
      }, urls),
    );
  }
  await browser.close();
}
