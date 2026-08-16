# xmake-conan-start

一个使用 [xmake](https://xmake.io/) 构建、由 [Conan 2](https://conan.io/) 管理第三方依赖的 C++23 脚手架。

项目通过自定义 Conan generator 将依赖的头文件目录、库目录、链接库、宏定义和编译参数写入 Lua 元数据，再由 xmake 以 system package 的形式加载。Conan 仍是依赖和二进制 ABI 的唯一来源，xmake 负责目标定义、编译和运行。

当前仓库提供 Windows x64 + MSVC 的 Debug/Release host profile 和 Release build profile，示例依赖为 `nlohmann_json` 和 `spdlog`。

<!-- npm-only:start -->
## 使用 npx 创建项目

Node.js 18 及以上版本可直接运行：

```powershell
npx xmake-conan-start@latest my-project
cd my-project
```

生成器会按目录名同步修改 xmake project/target、Conan recipe 名称、Python recipe 类名和示例程序显示名称。目标目录必须不存在或为空，已有文件不会被覆盖。

查看 CLI 帮助：

```powershell
npx xmake-conan-start@latest --help
```

### 发布 npm 包

确认 npm 包内容和测试通过后发布：

```powershell
npm test
npm run pack:check
npm login
npm publish
```

后续版本先使用 `npm version patch`、`npm version minor` 或 `npm version major` 更新版本号，再执行 `npm publish`。包名 `xmake-conan-start` 当前在 npm registry 中可用，但首次发布前仍应再次确认。
<!-- npm-only:end -->

## 环境要求

- Python 3
- Conan 2
- xmake
- 支持 C++23 的 MSVC 工具链

本项目已使用以下环境验证：

- Conan 2.30.0
- xmake 3.0.9
- MSVC 19.50（Conan 中为 `compiler.version=195`）

先确认工具可用：

```powershell
conan --version
xmake --version
```

仓库内置 profile 中的 MSVC 版本必须与本机匹配。可以查看 Conan 默认 profile：

```powershell
conan profile show -pr default
```

如果尚未创建默认 profile：

```powershell
conan profile detect
```

然后按实际环境修改以下文件中的 `compiler.version`：

- `conan/profiles/host/_windows-msvc-base`
- `conan/profiles/b/windows-msvc`

例如 Visual Studio 2022 通常使用 `193`，本仓库当前配置为 `195`。

## 快速开始

### Release

```powershell
xmake conan-setup `
  --profile-host=conan/profiles/host/windows-msvc-release `
  --profile-build=conan/profiles/b/windows-msvc
xmake
xmake run videots
```

### Debug

```powershell
xmake conan-setup `
  --profile-host=conan/profiles/host/windows-msvc-debug `
  --profile-build=conan/profiles/b/windows-msvc
xmake
xmake run videots
```

运行成功后会输出类似内容：

```text
[YYYY-MM-DD HH:mm:ss.sss] [info] {"application":"VideoTS","status":"bootstrap-ready"}
VideoTS build environment is ready.
```

`conan-setup` 会依次执行：

1. `conan install`，并在缺包时从源码构建。
2. 生成 `build/conan/gen/conan_packages.lua`。
3. 清理旧的 xmake 配置缓存，再根据 Conan 元数据重新配置 xmake。

第三步用于保证 Debug/Release、架构和 MSVC runtime 与 Conan 一致。因此每次切换 Conan profile 都应重新执行 `xmake conan-setup`。该命令也会清除之前通过 `xmake f` 设置的其他选项，需要时请在 setup 完成后重新配置。

## 常用命令

查看 setup 参数：

```powershell
xmake conan-setup --help
```

使用同一个 Conan profile 作为 host 和 build profile：

```powershell
xmake conan-setup --profile-all=default
```

也可以使用 Conan 原生的 `--profile` 简写；仅当没有传入 `--profile-host`、`--profile-build` 或 `--profile-all` 时，该参数才会生效：

```powershell
xmake conan-setup --profile=default
```

一般建议分别指定 host 和 build profile：host profile 决定最终程序的 ABI，build profile 描述运行 Conan 构建工具的本机环境。

指定 Conan 输出目录：

```powershell
xmake conan-setup --output-folder=build/conan-release `
  --profile-host=conan/profiles/host/windows-msvc-release `
  --profile-build=conan/profiles/b/windows-msvc
```

使用 lockfile：

```powershell
xmake conan-setup --lockfile=conan.lock `
  --profile-host=conan/profiles/host/windows-msvc-release `
  --profile-build=conan/profiles/b/windows-msvc
```

清理编译产物：

```powershell
xmake clean
```

## 添加依赖

先在 `conanfile.py` 的 `requires` 中声明依赖：

```python
requires = (
    "nlohmann_json/3.12.0",
    "spdlog/1.15.3",
)
```

再把需要直接使用的包添加到 `xmake.lua` 对应 target：

```lua
add_packages("nlohmann_json", "spdlog")
```

最后重新生成依赖元数据并构建：

```powershell
xmake conan-setup --profile-host=conan/profiles/host/windows-msvc-release --profile-build=conan/profiles/b/windows-msvc
xmake
```

自定义 generator 会注册完整的 Conan host 依赖图，因此 `spdlog` 的 `fmt` 等传递依赖不需要在 target 中重复声明。

## ABI 一致性

`xmake/modules/conan.lua` 会从生成的 manifest 中读取以下信息：

- 操作系统与架构
- 构建类型
- MSVC runtime 类型（如 `/MD`、`/MDd`、`/MT`、`/MTd`）

配置与 Conan 元数据不一致时，构建会直接报 `ABI mismatch`，避免把 Debug/Release 或不同架构的库混用。

生成文件包含 Conan cache 的绝对路径，只适用于生成它的本机环境，不应提交到版本库。`build/` 已在 `.gitignore` 中忽略。

## 项目结构

```text
.
├── conan/
│   └── profiles/
│       ├── b/                  # Conan build profile
│       └── host/               # Debug/Release host profiles
├── src/main.cpp                # 示例程序
├── xmake/modules/conan.lua     # setup 任务与 ABI 校验
├── xmake/xmake_deps.py         # Conan 2 自定义 generator
├── conanfile.py                # Conan 依赖声明
└── xmake.lua                   # xmake 项目与 target 定义
```

## 当前范围

- 仓库内置 profile 仅覆盖 Windows x64 + MSVC。
- 项目只启用了 `debug` 和 `release` 两种 xmake mode。
- generator 包含 Windows、Linux、macOS 及常见架构的映射，但 Linux/macOS 尚未提供 profile 和持续验证。
- Conan 的 `compiler.version` 目前不会与 xmake 检测出的编译器版本自动比对，使用前必须确保 profile 与本机工具链一致。

## 排错

### `Conan metadata missing`

尚未生成依赖元数据，或 `conan_dir` 与安装输出目录不同。优先执行：

```powershell
xmake conan-setup --profile-host=conan/profiles/host/windows-msvc-release --profile-build=conan/profiles/b/windows-msvc
```

### `ABI mismatch`

当前 xmake 配置与最近一次 Conan install 的 profile 不一致。不要手动强制修改 mode；使用目标 profile 重新执行 `xmake conan-setup`。

### Conan 找不到兼容的二进制包

命令默认带有 `--build=missing`，Conan 会尝试从源码构建。若仍然失败，请先检查 profile 中的 `compiler.version`、`compiler.runtime`、`compiler.runtime_type` 和 `build_type` 是否符合本机工具链。
