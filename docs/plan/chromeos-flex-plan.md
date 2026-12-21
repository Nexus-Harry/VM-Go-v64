# ChromeOS Flex x86_64 安装向导计划

原版 Reven 已安装并从硬盘启动。C5 和 C6 在 `3c7e9a484` 通过下表的前台与 v64 挂起恢复验收。客户机自行进入 s2idle 后曾黑屏，预设保留实验性标记。

**完成条件：C0–C4 完成且 C5（GPU 2D）和 C6（GPU 3D）均通过。**
任一 GPU 专项未测、受阻或失败时，保留实验性标记和 `verified: false`。

在[虚拟机管理器](vm-manager-plan.md)的新建向导中增加 **ChromeOS Flex (x86_64)** 入口。
同一个文件选择器接受本地 `.bin` 和 `.zip`（含 `.bin.zip`）。BIN 直接使用，ZIP 自动解压，用户无需手动解压或再选一次文件。
用户设置 CPU 核心数、内存和目标盘容量，点击「创建并启动」。
向导负责准备虚拟 U 盘和空白硬盘，用户在 Flex 安装程序中选择试用或安装。安装完成后，
用户移除安装介质，以后从持久化硬盘启动。沿用 PC 模拟器和通用硬件设置，无需另建机器类型。

## C0　先用真实镜像跑通安装

测试样本为 `chromeos_16805.36.0_reven_recovery_stable-channel_RevenMPKeys-v11.bin.zip`。
包内唯一的 BIN 长 9,523,261,952 字节（约 8.87 GiB），包含 GPT、STATE、KERN-A/B、
ROOT-A/B 和 EFI-SYSTEM，EFI 分区中可见 `BOOTX64.EFI`。这些信息用于复现，不能据此认定
固件能启动它。测试使用本地文件，仓库和站点均不分发恢复镜像。

该样本的 ROOT-A 中，内核 6.12.94 的 `modules.builtin` 列出了 `virtio-gpu.ko`，
`/usr/lib64/dri/virtio_gpu_dri.so` 含 VirGL 和 llvmpipe 字符串。尚需验证 Chrome 实际选择的渲染器。
测试时检查[控制台](../../src/app/ui/console.js)是否在创建虚拟机前加载 WebGPU 渲染库，
以及[启动代码](../../src/browser/starter.js)是否成功获得 WebGPU 适配器。

仅为 C0 手动解压，在现有向导选择 **Install the system later → Linux (x86_64)**，
按下表调整硬件，在 **Settings → Add… → USB disk** 选择 BIN。仅挂载这一份安装介质和
一块新建空盘，避免安装程序擦除其他磁盘。保持原始 GPT 布局，不转换 ISO，不扩大安装镜像。

| 项目 | 首轮测试值 | 验证重点 |
| --- | --- | --- |
| CPU、内存 | x86_64，2 核，4096 MiB | 内核识别多核和 4 GiB 地址以上的扩展内存 |
| 主板、固件 | Q35、ACPI、[OVMF](../uefi.md)，关闭 Secure Boot | 固件能枚举 USB 设备并加载 x64 EFI 引导程序 |
| 安装介质 | [xHCI](../usb.md) USB 大容量存储，源文件只读 | 客户机识别为可移动盘，允许临时写入，源文件保持不变 |
| 安装目标 | hda，Q35 AHCI，32 GiB，浏览器持久化磁盘 | 安装器识别内部盘，关机后写入仍保留 |
| 显示 | [VirtIO-GPU + VirGL](../gpu-devices.md)，Graphics proxy 开启，Vulkan 关闭 | 分别记录 EFI 画面、内核接管显示、桌面和实际渲染器 |
| 网络、输入 | E1000 + Wisp、USB tablet、键盘 | 检查驱动、DHCP、DNS、联网及键鼠操作 |

按以下顺序记录结果，每次只改变一个变量。保存提交号、浏览器版本、宿主配置、镜像版本、
启动耗时、最后画面或日志和复现步骤，更新本节的验证记录。

1. 先验证 OVMF 能从 xHCI 启动。若没有自动引导，检查固件启动菜单中有无 USB 和 EFI 文件。
   区分设备未枚举、文件未加载和内核启动失败。若需手选，记录具体操作并在向导中提示。
2. 进入试用界面，验证键鼠、显示和联网。黑屏时记录最后可见画面和内核接管显示的阶段。
   在 `chrome://gpu` 核对 GL_RENDERER、合成、光栅化和 WebGL 状态，区分 VirGL 与软件渲染。
3. 选择安装，确认只有空白 AHCI 盘是内部目标。安装完成后关机，移除 USB，冷启动到首次设置。
   完成设置并修改一个可持久化的选项，关闭页面后重新打开，再次冷启动验证。
4. 若某一步失败，记录阻塞点和最小复现，优先修复对应的固件、设备或驱动兼容问题。
   仅进入 EFI 或试用界面时，预设仍标为实验性，不能标记安装已验证。

## C1　接入新建向导与预设

- 在 [guest_presets.js](../../src/app/guest_presets.js) 增加 `chromeos_flex`，复用
  `pc()` 和 Linux 客户机分类。按 C0 结果确定默认硬件，初始 `verified: false`。
  当前 `pc()` 通过 `tablet: true` 创建 USB 配置，需同时指定 `usb: "xhci"`。
- 在 [wizard.js](../../src/app/ui/wizard.js) 的 `SOURCES` 列表中，将 **ChromeOS Flex (x86_64)**
  紧接在 **Symbian** 下方、**Install the system later** 上方。选中后自动匹配预设，
  显示镜像名称、解压大小、核心数、RAM、目标盘容量及存储位置。返回上一步保留用户修改。
- ChromeOS Flex 入口只显示只读的 **VirtIO-GPU + VirGL**。不提供 GPU 下拉菜单、3D 开关或
  Vulkan 选项。其他系统和通用 Settings 保持原样。
- 预设固定 `display.adapter = "virtio_gpu"`、`display.proxy = true`、`display.vulkan = "none"`。
  沿用 Graphics proxy 加载 WebGPU 渲染库，保持客户机镜像不变，允许修复 v64 宿主图形实现。保持 GPU 级别自动选择，
  渲染器可用时预期为 `virgl43-hostmem`。若设备自动降到 `2d-blob`，提示未启用 3D 加速；
  若渲染库加载失败导致无法启动，显示具体错误。两种情况均不增加可选显卡。
- [Google 最低要求](https://support.google.com/chromeosflex/answer/11552529?hl=en)
  为 4 GB 内存和 16 GB 内部存储。向导采用 4096 MiB、16 GiB 作为建议下限，
  低于时提示风险。核心数、内存上限和步长沿用管理器校验。目标盘默认 32 GiB，
  不使用关机丢失内容的内存盘。
- 创建前分别列出「USB 安装源」和「将被擦除的新硬盘」。首版只创建新目标盘。
  创建成功只表示虚拟机已就绪，安装进度由客户机显示。

## C2　导入恢复镜像

1. 原始 BIN 优先复用本地文件引用和分段读取。浏览器不能保存文件句柄时，
   再次启动安装前允许重新选择文件。ZIP 参考 [Android 导入流程](android-images-plan.md)，
   复用 [ZIP64 流式读取](../../src/android/zip.js) 和 [GPT 解析](../../src/android/gpt.js)，
   先核对已有解析器对 Reven 的兼容性。只有一份 BIN 时自动选取并解压，多份 BIN 时才让用户明确选择。
2. 在专用 Worker 中将选定条目分块写入 OPFS 临时磁盘，按实际输出字节报告进度。
   校验解压长度与 CRC，限制输出不超过声明大小。文件长度、偏移和进度使用安全整数，
   禁止用 32 位位运算截断。避免一次性将整个镜像载入内存。
3. 两条路径共用镜像检查。验证扇区对齐、GPT 表和分区边界，识别 STATE、KERN-A、
   ROOT-A、EFI-SYSTEM，并检查 x64 EFI 启动文件。只把分区名作为格式线索，
   不以文件名、固定扇区号或固定版本判定兼容性。
4. 写入前估算可用配额，分开展示解压副本和目标盘的逻辑容量，说明稀疏盘实际占用会增长。
   处理空间不足、损坏、取消和页面中断。按本次导入 ID 清理未提交文件，启动时检查残留，
   保留已提交或被其他虚拟机引用的磁盘。新增 Worker 同步接入构建和调试入口。

## C3　保存配置与移除介质

通过 [vm_config.js](../../src/app/vm_config.js) 保存标准 PC 配置。
新硬盘使用 [browser_disks.js](../../src/app/browser_disks.js) 创建，写入
`disks[0]`，设为 `hda`、`read_write`。安装源放在 `usb.disks`，
设为 `read_only`、`write_protected: false`，使临时写入不会回写源文件。
持久化 UEFI 变量，验证重载后引导项仍可用。

- 首次启动优先从 USB 引导，具体方式以 C0 实测为准。用户试用、重启或安装中断时保留介质，
  不按重启次数猜测安装完成。
- 关机后提供「移除安装介质并从硬盘启动」，从已保存配置中解除该 USB 盘的挂载。
  保存成功后才允许清理无引用的 OPFS 解压副本，保留用户原文件、系统盘及 UEFI 变量。
- 硬盘启动失败时允许重新挂载恢复镜像，复用已有目标盘，不自动格式化或重新创建。

## C4　安装验收与回归

| 层次 | 通过条件 |
| --- | --- |
| 配置 | 扩展 [presets.mjs](../../tests/app/presets.mjs) 和 [vm_config.mjs](../../tests/app/vm_config.mjs)，核对默认值、用户覆盖、内存映射、USB 与 AHCI 的写入策略及保存后重载 |
| 导入 | 合成小型 GPT、ZIP64 和大偏移测试，覆盖截断、越界、错误架构、多 BIN、取消、配额不足及失败清理。另用本地真实 ZIP 核对解压结果与原 BIN 一致 |
| 向导 | 扩展 [wizard_test.html](../../tests/app/wizard_test.html)，验证连续顺序为 Symbian → ChromeOS Flex (x86_64) → Install the system later，BIN 和 ZIP 均只显示同一只读 GPU 项，返回、重试、创建及重新加载后配置一致，覆盖移除介质和重新挂载，回归 Linux、Android、iOS 创建流程 |
| 真机镜像 | BIN 和 ZIP 两条路径均能启动安装程序。完成安装、移除 USB、刷新页面和两次冷启动，确认数据保留且不再依赖安装源 |
| 兼容性 | 记录同一预设在有无 WebGPU 时的实际渲染器、降级或报错行为、联网条件和已知限制。分别报告可启动、可安装、可用桌面及硬件加速的验证结果 |

## C5　GPU 2D 显示与绘制验收（必测）

使用 C4 安装完成并移除 USB 的原版系统，保持入口的 **VirtIO-GPU + VirGL** 配置。
在客户机 Chrome 中运行测试页，同时观察宿主页面的最终画面。测试期间不修改客户机或宿主图形代码。

| 测试 | 通过条件 |
| --- | --- |
| 启动和显示模式 | 从冷启动到桌面均能正常显示。核对 EDID 和客户机可用模式，切换两种支持的分辨率再切回，调整宿主窗口大小后检查边缘、比例和坐标，无裁切或错位 |
| 光标与桌面 | 光标移动到四角并点击目标，热点与点击位置一致。反复拖动、遮挡、缩放窗口，滚动长页面并触发桌面动画，无持续黑屏、闪烁、花屏或残影 |
| Canvas 2D | 绘制已知色块、图片、文字、渐变、裁剪及半透明叠层。对确定性区域按预先约定的容差比对像素，文字和抗锯齿边缘对照参考图检查，宿主画面与客户机结果一致 |
| 重启与恢复 | 重启及挂起恢复后重跑光标和绘图检查，确认画面继续刷新，分辨率和输入映射正常 |

**C5 通过条件**：上表全部通过。保存分辨率、像素比对结果和宿主截图，记录异常出现的步骤。
无 WebGPU 时的降级仍归 C4 单独记录，不要求用户切换显卡。

## C6　GPU 3D 加速与稳定性验收（必测）

沿用 C5 的镜像、预设和测试环境。在客户机 Chrome 中运行 WebGL 测试，宿主浏览器负责执行
v64 的 WebGPU 渲染。分别收集两端的证据，避免把宿主支持 WebGPU 当作客户机已经使用 VirGL。

| 测试 | 通过条件 |
| --- | --- |
| 实际加速路径 | 保存客户机 `chrome://gpu` 报告，核对 GL_RENDERER、ANGLE 后端、Compositing、Rasterization、WebGL 和 WebGL2。结合宿主适配器信息及 WebGPU 执行记录，确认测试走 VirGL 和硬件 GPU，排除 llvmpipe、SwiftShader 等软件回退 |
| WebGL 1 和 2 | 分别创建上下文，编译并链接着色器，验证纹理采样、Framebuffer 离屏绘制、深度遮挡和透明混合。对已知结果执行 `readPixels` 比对，检查最终显示，无意外 GL 错误或上下文丢失 |
| 真实场景 | 固定 Three.js 版本和场景，在客户机连续绘制带纹理、光照、遮挡和透明物体的动画。与固定视角参考帧对比，调整窗口和切换前后台后仍正确显示 |
| 性能与稳定性 | 固定分辨率，预热后连续运行上述场景至少 30 分钟。记录 FPS、帧耗时中位数和 P95、宿主与客户机内存趋势。检查两端日志，无持续停帧、GPU 进程崩溃、设备丢失、未处理的 WebGPU 验证错误或可复现的内存泄漏 |

**C6 通过条件**：上表全部通过并有硬件加速证据。缺少渲染路径证据时记为未验证。
性能数据作为后续回归基线，首次验收不设跨设备统一 FPS 下限。

## 完成判定与记录

| 必测项 | 当前结果 | 验收证据 |
| --- | --- | --- |
| C5 GPU 2D | 通过（v64 挂起恢复） | 冷启动、切换分辨率和恢复后 Canvas 10/10、点击 4/4，滚动和遮挡重绘正常。原生 s2idle 另见下文 |
| C6 GPU 3D | 通过（前台连续运行） | WebGL 1/2 使用 VirGL，Three.js r170 连续 30 分钟，18.10 FPS，GX 错误和 GPU 进程崩溃均为 0 |

每次验收记录提交号、镜像版本、宿主 GPU、浏览器版本、虚拟机配置和复现步骤。
只有 C0–C4 完成且同一候选版本的 C5、C6 均通过，才可将预设改为 `verified: true` 并标记支持完成。
若只能试用、只能显示桌面或只能软件渲染，入口保留实验性标记并说明限制。
发布时将验证通过的配置、镜像版本和限制写入预设说明。

## 实测记录

- C0（基线 d8b4b5776，macOS 27.3，Node 25.6.0，Chrome 159.0.8154.108）：
  运行 `node tests/x64/chromeos_flex.mjs /path/to/reven.bin`，使用 RAM 写入层。
  OVMF 自动选择 Boot0001 USB，成功打开 crdybootx64.efi 和签名。设备报告
  `virgl43-hostmem`。该诊断只验证启动路径，安装持久化和客户机加速仍需另测。

- C1–C4：入口、自动解压、挂载与移除已实现。Chrome 159 实测空站点报告 10 GiB 配额，
  实际能创建 32 GiB 稀疏盘。目标盘根据 OPFS 实际分配结果判断，解压副本单独检查配额。
  两个虚拟核默认在同一调度线程运行，避免本机多线程 OVMF 启动阶段约 2.5 MIPS 的低速。
- 实测 `node tests/app/flex_image.mjs`、`tests/app/presets.mjs`、`tests/app/vm_config.mjs` 通过。
  通过 `node tests/app/browser_runner.mjs tests/app/flex_storage_test.html isolated=1 webgpu=1`
  验证保存失败回滚、空间不足、中断恢复和移除安装介质。向导 dialog、linux、uefi、ios_dialog、
  android_x86 回归通过。真实 ZIP 流式解压与 BIN 逐字节匹配（9,523,261,952 字节）。
  用 `tests/app/flex_test.html isolated=1 webgpu=1 image=/build/flex-test/reven.zip` 和同名 BIN
  分别验证向导创建配置并启动模拟器。此项仅检查启动。
- 使用 C6 宿主修复和原版 BIN 运行完整安装。目标是新的 OPFS 32 GiB AHCI 盘，
  2 核、4096 MiB。客户机 os_install_service 报告 `install succeeded`，随后自动关机。
  库中点击移除介质并启动，保存的 USB 磁盘数为 0，UEFI 变量文件为 540672 字节。
  第一次冷启动约 8 分钟后显示 1024×768 欢迎页，使用客户机电源菜单正常关机。
  重载后第二次冷启动也进入欢迎页。两次启动均确认没有挂载安装介质，系统盘及变量盘标识相同。
  E1000 原默认 relay 在此环境下只有出站流量，首次设置停在 Ethernet Connecting。
  关机时保存测试系统盘和变量盘，将副本的网络改为内置 Wisp，实测有双向流量，
  可以进入 Getting the device ready。新建 Flex 默认采用 Wisp，已有虚拟机保留原配置。

- C5（6c74d5e37）：独立 Chrome 实例中从真实 ZIP 启动，启动阶段将 iframe 和虚拟显示器从
  1280×900 调到 1024×768 再恢复到 1280×900。控制台报告和截图尺寸均随之改变。
  [Canvas 2D 测试页](../../tests/app/flex_2d.html) 在宿主 Chrome 自测通过 7 个像素点。
  客户机需要单独打开此页，检查四角点击、遮挡重绘、文字和动画，挂起恢复后重跑。
  宿主自测不计入客户机通过项。

- C6 初测：Apple Metal 3，宿主报告非回退适配器。客户机 Chrome 日志连续出现
  `eglCreateContext ES 3.0 failed with error EGL_BAD_ATTRIBUTE`、`init_success:0`
  和 `Software compositing fallback is unavailable`，未进入桌面。
  Mesa 在 host_feature_check_version ≥ 9 时对所有多重采样绑定检查格式位图。
  根据 [Mesa virgl_screen.c](https://gitlab.freedesktop.org/mesa/mesa/-/blob/main/src/gallium/drivers/virgl/virgl_screen.c)
  和 [ANGLE GenerateCaps](https://chromium.googlesource.com/angle/angle/+/main/src/libANGLE/renderer/gl/renderergl_utils.cpp)，
  ES 3.0 必需的非整数渲染缓冲格式需要支持至少 4 个样本。原位图只有颜色附件。
  经用户同意，修复 v64 端的 VirGL 多重采样位图，将 GX 已支持的深度和模板附件纳入。
  不修改恢复介质或客户机。
- C6 复测：使用修复后的宿主重新启动相同版本的原版 BIN，客户机 GPU 进程报告
  `init_success:1`。1280×900 欢迎页可操作，打开和关闭语言选择后 GX 记录 2786 次绘制、
  138 次呈现、0 个错误。仍需验证客户机浏览器的渲染器和 WebGL。

- C4 降级复测：Chrome 159 分别以 WebGPU 可用和禁用 GPU 的方式启动同一份关机副本。
  前者 `has_adapter_renderer()` 为 true，无提示。后者无适配器，返回 false，
  VirtIO-GPU 自动选择 `2d-blob`，控制台显示 ChromeOS Flex · 2D only。
  两次只检查模拟器就绪和降级提示，不能证明无 WebGPU 时可进入桌面。

### 首次设置与阻塞点（修复前）

- 网络默认值自 50448c222 起为 E1000 + Wisp。原版 ZIP 向导启动测试确认新配置使用
  `wisps://wisp.mercurywork.shop/v86/`。不迁移已创建的虚拟机。
- 从同一份关机后的系统盘和 UEFI 变量分别测试公共 Wisp 与仅限本机的 Wisp。
  1024×768 欢迎页选择 Get started，均可看到 Ethernet Connected，随后停在
  Can't reach Google。两次客户机日志均记录 `PSMDeviceStateRequest` 返回
  `net::ERR_SOCKET_NOT_CONNECTED (-15)`。公共中继接收超过 11 MB，本机中继接收超过 7 MB。
  尚未定位连接失败原因。未完成首次设置和桌面设置持久化验证。
- 安装时 1280×900 切到 1024×768，可操作安装按钮。硬盘启动后切回 1280×900 可重绘，
  但网络页文字与时钟出现局部残影。未在客户机运行 Canvas、WebGL、Three.js 或挂起恢复测试。
  宿主短测不能替代 C5/C6。预设保持实验性。

### 原版 Reven 16805.36.0 复测

- 宿主 Chrome 159.0.8154.108，Apple Metal 3 非回退适配器。使用上表配置、原版
  ZIP 和独立的 32 GiB 系统盘。此次安装阶段临时断网，首次排查曾将虚拟时钟调至
  0.25 倍。正式联网和图形复测使用默认时钟、公共 Wisp，未给客户机打补丁。
  访客模式关闭诊断发送，无账号登录。访客退出后数据会清除，不能验证登录用户的偏好持久化。
- `7aeb2fd2e` 修复设备检查。慢速客户机发出首批 TLS 数据前远端已关闭空闲连接。
  Flex 的 Wisp 在收到首批数据时才打开 443 流，并按接收窗口限制在途报文。
  复测日志从 07:06:33 开始设备检查，到 07:06:56 返回 No enrollment，进入访客桌面。
- `43723d4bd` 修复局部传输在 stride 为零时错误使用更新区域宽度的问题。
  以完整 mip 尺寸计算行和层间距后，网络页文字、时钟、菜单重绘未复现原有残影。
- 初次 30 分钟 Three.js 测试结束后发现 Wisp 在重连时可能向未就绪的连接发送数据，
  已关闭的连接还保留了约 1.78 GB 缓冲。分别由 `0fef502b2` 和 `c5fed5f8d` 修复。
- `c5fed5f8d` 从挂起状态恢复、重新挂载只读测试盘后，Canvas 7 个采样点通过（容差 2），
  四角重新点击 4/4。正常关机、重载并冷启动进入访客桌面后，1024×768 和 1280×900
  复测均为 4/4。滚动、拖动文件窗口遮挡后恢复、切换标签和动画均能继续刷新。
  冷启动首次打开 Canvas 曾在文字下方看到一条页面底色，切换分辨率后仍在，重载页面后消失。
- 客户机 Chrome 154.0.8037.154 的 `chrome://gpu` 显示 GaneshGL、ANGLE、Mesa 24.0.9、
  `virgl (v86 GX on WebGPU)`、OpenGL ES 3.1，Canvas、Compositing、WebGL 为硬件加速。
  Rasterization 为 Unavailable。Problems Detected 确认命中
  [Chromium 规则 137](https://chromium.googlesource.com/chromium/src/+/main/gpu/config/software_rendering_list.json#1017)，
  VirtIO-GPU（1af4:1050）不在 ChromeOS 图块栅格化的例外名单中。测试保留默认规则。
- 客户机 WebGL 1 与 2 都返回上述 VirGL 渲染器，着色器、离屏纹理、深度和混合检查通过，
  两次 readPixels 均为 RGBA (102, 0, 51, 187)。

### 最终图形复测（3c7e9a484）

1. `d1a531c0f` 补齐中继先关闭的情况。旧版两条已关闭的中继流合计保留 512 MiB，
   新版在 60 秒检查周期内根据 ACK 进度延长排空时间，无进度则释放。单测覆盖两端先关闭。
2. `3c7e9a484` 修复第一次打开 Canvas 时的透明带。4× MSAA 只画了 600×300 纹理的前
   228 行，整图解析误覆盖剩余 72 行。`(10,240)` 回读的 alpha 从 0 恢复为 255。
   新增三个采样点。使用同一系统盘正常冷启动后，首次打开即通过 10/10（通道容差 2）。
   在 1280×900 → 1024×768 → 1280×900 之间切换，两种大小均重新完成四角点击 4/4。
   检查中英文、梯度、白条、滚动、窗口拖动与遮挡。v64 的 Suspend 保存约 651 MB，
   恢复后重新挂载测试盘，从文件管理器重新打开页面，重新得到 10/10、4/4。
3. 冷启动后用默认 Wisp，在 1280×900、DPR 1 的前台运行 WebGL 1/2 与 Three.js r170。
   预热 10 秒，测量 1800 秒。测试工具每 3 分钟向测试机按下并释放 Shift，防止空闲休眠。
   帧率 18.10 FPS，帧耗时中位数 51.2 ms、P95 91.6 ms、最大 559.2 ms。固定视角五点
   复测通过。长测后重载动画，缩小窗口、切到 Canvas，再恢复窗口和 WebGL，画面继续刷新。
   客户机 GPU 进程崩溃 0 次，GX 错误 0 个，宿主未报告设备丢失或 WebGPU 验证错误。
4. 独立 Chrome 的进程 RSS 合计每分钟采样约 1.54–2.84 GiB（含共享页），宿主 JS 堆
   首、中、尾约 166、74、63 MB，Wisp 队列容量最低 8 KiB，未见旧连接持续累积。
   客户机页面可见的 JS 堆采样均为 10000000 字节，读数粒度有限，不能推断整机内存不变。
   本地原始记录在 `build/browser-test-output/flex-metrics.tsv`，截图前缀为 `flex-last-`
   和 `flex-fixed-`。这些文件是本次测试的本地产物。

**已知限制**　客户机自动休眠和 v64 菜单挂起分开记录。一次长测因客户机进入
`s2idle` 中断，没有计作通过。唤醒后 powerd 报告屏幕开启，GX 表面数为零，显示停在
Text 80×25，需重新启动虚拟机。请在离开前使用 v64 的 Suspend。恢复后的联网没有单独验证。
访客模式中可见 `chrome://flags/#enable-gpu-rasterization`，保持 Default，未验证强制启用。
本轮没有登录账号验证个人偏好持久化，不将预设升级为全面验证。

### 离线 GPU 验收

在仓库根目录执行以下命令，构建只包含测试页面的 FAT16 U 盘。

```sh
npm install --prefix build/flex-test --ignore-scripts three@0.170.0
node tests/app/flex_gpu_disk.mjs
```

安装完成、移除恢复介质并冷启动后，从 Devices 挂载 `build/flex-test/probes.img`。
在客户机的文件管理器中用 Chrome 打开 `CANVAS.HTM` 和 `WEBGL.HTM`。
后者内嵌 Three.js r170，默认预热 10 秒、测量 30 分钟，报告帧率、帧时间和可用的 JS 堆采样。
另行记录客户机 `chrome://gpu`、宿主内存与 WebGPU 日志。页面通过只覆盖其中的图形用例。

宿主测试页自检命令为 `node tests/app/browser_runner.mjs tests/app/flex_3d.html webgpu=1 smoke=1`。
此模式只执行短时测试，不能用于通过 C6。测试结束可删除临时目录 `build/flex-test` 中生成的依赖和测试盘。
