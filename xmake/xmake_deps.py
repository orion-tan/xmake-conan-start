"""Conan 2 generator for xmake system-package metadata."""
from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any

try:
    from conan.tools.files import save
except ImportError:
    save = None

_PROFILE_CONF = "user.xmake_conan:profile"
_SETTINGS = (
    ("os", "os"),
    ("arch", "arch"),
    ("compiler", "compiler"),
    ("compiler.version", "compiler_version"),
    ("build_type", "build_type"),
)
_CPP_INFO_FIELDS = (
    ("includedirs", "includedirs"),
    ("libdirs", "linkdirs"),
    ("libs", "links"),
    ("system_libs", "syslinks"),
    ("defines", "defines"),
    ("cflags", "cflags"),
    ("cxxflags", "cxxflags"),
    ("sharedlinkflags", "shflags"),
    ("exelinkflags", "ldflags"),
    ("frameworkdirs", "frameworkdirs"),
    ("frameworks", "frameworks"),
    ("bindirs", "bindirs"),
)

class XmakeDepsError(ValueError):
    pass

def _lua_string(value: str) -> str:
    escaped: list[str] = ['"']
    for character in value:
        codepoint = ord(character)
        if character == '"': escaped.append(r'\"')
        elif character == "\\": escaped.append(r"\\")
        elif character == "\n": escaped.append(r"\n")
        elif character == "\r": escaped.append(r"\r")
        elif character == "\t": escaped.append(r"\t")
        elif codepoint < 32 or codepoint == 127: escaped.append(f"\\{codepoint:03d}")
        else: escaped.append(character)
    escaped.append('"')
    return "".join(escaped)

def lua_literal(value: Any, *, indent: int = 0) -> str:
    if value is None: return "nil"
    if isinstance(value, bool): return "true" if value else "false"
    if isinstance(value, (int, float)): return str(value)
    if isinstance(value, str): return _lua_string(value)
    if isinstance(value, (list, tuple)):
        if not value: return "{}"
        child_indent = indent + 4
        items = [f"{' ' * child_indent}{lua_literal(item, indent=child_indent)}," for item in value]
        return "{\n" + "\n".join(items) + f"\n{' ' * indent}}}"
    if isinstance(value, Mapping):
        if not value: return "{}"
        child_indent = indent + 4
        items = []
        for key in sorted(value):
            serialized = lua_literal(value[key], indent=child_indent)
            items.append(f"{' ' * child_indent}[{_lua_string(key)}] = {serialized},")
        return "{\n" + "\n".join(items) + f"\n{' ' * indent}}}"
    raise XmakeDepsError(f"Unsupported type {type(value).__name__}")

@dataclass(frozen=True)
class PackageMetadata:
    name: str
    reference: str
    version: str
    dependencies: tuple[str, ...]
    values: Mapping[str, tuple[str, ...]]

def _settings_manifest(conanfile: Any) -> dict[str, str]:
    settings = conanfile.settings
    os_name = str(settings.get_safe("os") or "Any").lower()
    arch_name = str(settings.get_safe("arch") or "Any").lower()
    compiler = str(settings.get_safe("compiler") or "Any").lower()
    build_type = str(settings.get_safe("build_type") or "Any").lower()
    default_profile = f"{os_name}-{arch_name}-{compiler}-{build_type}"

    # 支持 fallback 自动推断
    profile = conanfile.conf.get(_PROFILE_CONF, default=default_profile, check_type=str)
    
    manifest: dict[str, str] = {"profile": profile}
    for conan_key, manifest_key in _SETTINGS:
        value = settings.get_safe(conan_key)
        if value is not None:
            manifest[manifest_key] = str(value)
    
    runtime = settings.get_safe("compiler.runtime")
    if runtime: manifest["runtime"] = str(runtime)
    runtime_type = settings.get_safe("compiler.runtime_type")
    if runtime_type: manifest["runtime_type"] = str(runtime_type)

    return manifest

class XmakeDeps:
    filename = "conan_packages.lua"

    def __init__(self, conanfile: Any):
        self._conanfile = conanfile

    def _collect(self) -> tuple[dict[str, str], list[PackageMetadata]]:
        packages = {}

        # 初始化队列，将所有直接依赖加入队列
        queue = [dep for _, dep in self._conanfile.dependencies.host.items()]
        visited = set()

        # 递归收集
        while queue:
            dependency = queue.pop(0)
            reference = str(getattr(dependency, "ref", ""))
            name = str(getattr(getattr(dependency, "ref", None), "name", ""))
            
            # 去重处理
            if not name or name in visited:
                continue
            visited.add(name)
            
            # 将当前依赖的下级依赖全部压入队列
            queue.extend([dep for _, dep in dependency.dependencies.direct_host.items()])
            
            cpp_info = dependency.cpp_info.aggregated_components()
            values = {
                xmake_field: tuple(str(x).replace("\\", "/") for x in getattr(cpp_info, conan_field, ()) or [])
                for conan_field, xmake_field in _CPP_INFO_FIELDS
            }
            direct_dependencies = [str(getattr(dep.ref, "name")) for _, dep in dependency.dependencies.direct_host.items()]
            
            version = getattr(dependency.ref, "version", None)
            packages[name] = PackageMetadata(
                name=name, reference=reference, version=str(version) if version else reference,
                dependencies=tuple(direct_dependencies), values=values,
            )

        manifest = _settings_manifest(self._conanfile)
        return manifest, list(packages.values())

        # for _, dependency in self._conanfile.dependencies.host.items():
        #     reference = str(getattr(dependency, "ref", ""))
        #     name = str(getattr(getattr(dependency, "ref", None), "name", ""))
        #     if not name: continue
            
        #     cpp_info = dependency.cpp_info.aggregated_components()
        #     values = {
        #         xmake_field: tuple(str(x).replace("\\", "/") for x in getattr(cpp_info, conan_field, ()) or [])
        #         for conan_field, xmake_field in _CPP_INFO_FIELDS
        #     }
        #     direct_dependencies = [str(getattr(dep.ref, "name")) for _, dep in dependency.dependencies.direct_host.items()]
            
        #     version = getattr(dependency.ref, "version", None)
        #     packages[name] = PackageMetadata(
        #         name=name, reference=reference, version=str(version) if version else reference,
        #         dependencies=tuple(direct_dependencies), values=values,
        #     )

        # manifest = _settings_manifest(self._conanfile)
        # return manifest, list(packages.values())

    def render(self) -> str:
        manifest, packages = self._collect()
        lines = ["-- Generated by XmakeDeps. Do not edit.", "conan_xmake_register_manifest({"]
        for k, v in manifest.items():
            lines.append(f"    {k} = {lua_literal(v)},")
        lines.append("})")
        lines.append("")
        
        for package in packages:
            lines.append(f"package({_lua_string(package.name)})")
            lines.append('    set_kind("library")')
            if package.dependencies:
                deps = ", ".join(_lua_string(name) for name in package.dependencies)
                lines.append(f"    add_deps({deps}, {{system = true}})")
            
            lines.extend([
                "    on_fetch(function (_, opt)",
                "        assert(opt.system, 'Conan metadata only')",
                f"        return {lua_literal({'version': package.version, **{k: list(v) for k, v in package.values.items()}}, indent=8)}",
                "    end)",
                "package_end()", ""
            ])
            lines.append(f"add_requires({_lua_string(package.name)}, {{system = true}})")
        return "\n".join(lines)

    def generate(self) -> None:
        if save is None: return
        generators_folder = Path(self._conanfile.generators_folder).resolve()
        output = (generators_folder / self.filename).resolve()
        save(self._conanfile, str(output), self.render(), encoding="utf-8")
