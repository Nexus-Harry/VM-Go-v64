// C0 boot diagnostic, not a pass/fail GPU test. Run from the repository root:
// node tests/x64/chromeos_flex.mjs /path/to/reven.bin
// All guest writes stay in RAM. Ctrl-C stops the VM and its renderer.
import fs from "node:fs";
import { V86 } from "../../src/main.js";
import { PictureSink, save_png } from "../lib/picture_sink.mjs";
import { ReadOnlyOverlayDisk } from "../smp/disk_fixture.mjs";
import { create_remote_renderer } from "./gpu_remote_renderer.mjs";

const media = new ReadOnlyOverlayDisk(process.argv[2]);
const out = fs.mkdtempSync("build/flex-boot-");
console.log("Diagnostics:", out);
const file = out + "/empty.raw";
const fd = fs.openSync(file, "wx");
fs.ftruncateSync(fd, 32 * 2 ** 30);
fs.closeSync(fd);
const target = new ReadOnlyOverlayDisk(file);
fs.unlinkSync(file);
const screen = new PictureSink();
const renderer = await create_remote_renderer();
const vm = new V86({
    firmware: { type: "uefi", code: { url: "bios/ovmf-code.fd" }, vars: { url: "bios/ovmf-vars.fd" }, debug_console: true },
    cpu_type: "x86_64", cpu_cores: 2, experimental_smp_jit: true, machine_type: "q35", hpet: true, smbus: true, acpi: true,
    memory_size: 2 ** 31, extended_memory_size: 2 ** 31, net_device: { type: "e1000", relay_url: "fetch" },
    graphics_adapter: "virtio_gpu", graphics_adapter_test: { renderer: renderer.renderer }, screen_adapter: screen,
    hda: target, usb: { controller: "xhci", tablet: true, mass_storage: [{ id: "flex", image: { buffer: media } }] },
    autostart: true, log_level: 0,
});
for(const event of ["serial0-output-byte", "debug-console-output-byte"])
{
    vm.add_listener(event, byte => process.stdout.write(String.fromCharCode(byte)));
}
let closing = false;
async function stop(code)
{
    if(closing) return;
    closing = true;
    await vm.stop();
    await renderer.close();
    process.exit(code);
}
process.on("SIGINT", () => stop(0));
vm.add_listener("emulator-error", e => { console.error(e); stop(1); });
vm.add_listener("emulator-ready", () => {
    console.log("Renderer", renderer.webgpu, vm.v86.cpu.devices.graphics_adapter.device.virtio_gpu.level);
    setInterval(() => {
        vm.v86.cpu.devices.display.request_frame(true);
        console.log("IP", (vm.v86.cpu.instruction_pointer[0] >>> 0).toString(16), "instructions", vm.get_instruction_counter(), "screen", screen.width, screen.height);
        save_png(screen, out, "screen");
        if(fs.existsSync(out + "/stop")) stop(0);
    }, 10000);
});
