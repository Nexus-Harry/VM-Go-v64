// Prepare offline copies of the two C5/C6 fixtures. Attach the resulting USB
// disk only AFTER installation. Never attach extra disks to the installer.
// npm install --prefix build/flex-test --ignore-scripts three@0.170.0
// node tests/app/flex_gpu_disk.mjs
import fs from "node:fs";
import { build } from "esbuild";
import { make_fat16 } from "../smp/disk_fixture.mjs";

const html = fs.readFileSync("tests/app/flex_3d.html", "utf8");
const files = { "CANVAS.HTM": fs.readFileSync("tests/app/flex_2d.html") };
const script = /<script type="module">([\s\S]+?)<\/script>/;
const { outputFiles } = await build({
    stdin: { contents: html.match(script)[1], resolveDir: "tests/app" },
    bundle: true, format: "esm", write: false, minify: true, target: "es2022",
});
const page = html.replace(script, () => '<script type="module">' + outputFiles[0].text + '</script>');
files["WEBGL.HTM"] = Buffer.from(page);
fs.writeFileSync("build/flex-test/probes.img", make_fat16(files));
