[![Discord](https://img.shields.io/badge/Discord-join%20the%20chat-5865F2?logo=discord&logoColor=white)](https://discord.gg/re5CY3MbfW)

# v64

v64 extends [v86](https://github.com/copy/v86) to run 32-bit and 64-bit x86 and
ARM virtual machines in your browser. Its [JIT compiler](docs/ir-design.md) translates guest
code to WebAssembly at runtime. Compatible guests can use WebGPU for 3D graphics.

**[Open the v64 demo](https://v64-2ys.pages.dev)** · [VM manager guide](docs/vm-manager.md)

Choose **New virtual machine…**, select your own installation image or firmware,
and configure the CPU, memory and disk. You can keep disks in the browser and
suspend a VM to resume it later.

## Retro Gaming Site

[Play classic PC games](https://retrogaming.dpdns.org/) including Heroes of
Might and Magic III, StarCraft, Diablo II and Warcraft III. The site runs
Windows 98 and XP on v64 and uses the [graphics proxy](docs/glbridge.md) to
render DirectDraw, Direct3D and OpenGL games with WebGPU.

## Operating systems and devices

| Platform | Guest systems |
| --- | --- |
| PC | [DOS](docs/dos.md), [Windows 3.x](docs/windows-31x.md), [Windows 9x](docs/windows-9x.md), [Windows NT through 11](docs/windows-nt.md), Linux, Android-x86 and [ChromeOS Flex](docs/plan/chromeos-flex-plan.md) |
| ARM | Linux and Android on [ARM32](docs/arm32.md) and [ARM64](docs/aarch64.md) |
| [iPhone](docs/ios.md) | iPhone 4 (GSM) and 4s with iOS 6.1.3, plus iOS 9.3.6 on the 4s |
| Nokia | [5800 XpressMusic](docs/symbian-5800-release-regression.md) with S60 5th Edition and [N8](docs/symbian-n8-belle-reference.md) with Nokia Belle Refresh |

## Emulated hardware

- **PC** — `i440fx` with IDE or [`q35`](docs/q35.md) with [AHCI](docs/ahci.md).
  Devices include [USB](docs/usb.md) controllers, [network cards](docs/networking.md)
  and [sound cards](docs/sound.md).
- **ARM** — [`virt`](docs/virt.md) with GICv3, PCIe and VirtIO devices, or
  `ranchu` for Android Emulator images.
- **[Graphics](docs/gpu-devices.md)** — Bochs VGA (`bochs_vga`), GeForce 6800 GT
  (`geforce_6800`, experimental), VMware SVGA II (`vmware_svga`) and VirtIO-GPU
  (`virtio_gpu`). VirtIO-GPU supports OpenGL via VirGL and Vulkan via Venus.
- **[Storage](docs/plan/disk-image-formats-plan.md)** — RAW, QCOW2, VHD, VHDX,
  VDI and VMDK disks, plus OVA import. See [disk persistence](docs/plan/disk-persistence-plan.md)
  for write-back options.

## How to build, run and embed

Install Make, Rust with rustup, Clang, Java, Node.js 24 with npm and Python 3.
From the repository root, build the PC emulator and start the development server.

```sh
rustup target add wasm32-unknown-unknown
make all
python3 tools/dev-server.py
```

Open [localhost:8000](http://localhost:8000). Use `make pages` to build the
full site in `build/pages/`, including the image import workers and ARM builds.

To embed v64, start with the [basic HTML example](examples/basic.html).
The API keeps the original `V86` name. See the [TypeScript definitions](v86.d.ts),
[save and restore example](examples/save_restore.html) and [more examples](examples/).

Run `make ci-tests` for tests that need no guest disk images. See the
[testing guide](tests/Readme.md) for integration tests and prerequisites.

## License and credits

v64 builds on the work of the [v86 contributors](https://github.com/copy/v86)
and uses the [Simplified BSD License](LICENSE). Third-party code retains its
own licenses, including [SoftFloat](lib/softfloat/softfloat.c), [Zstandard](lib/zstd/LICENSE),
[QEMU tests](tests/qemu/), [kvm-unit-tests](tests/kvm-unit-tests/) and
[QEMU-derived floppy code](LICENSE.MIT).
