local _conan = {
    manifest = nil,
    contract = nil,
    error = nil
}

local function _fail(message, ...)
    if _conan.error == nil then
        _conan.error = string.format(message, ...)
    end
end

local function _mapped_value(values, value, field, metadata)
    if value == nil then
        return nil
    end
    local mapped = values[value]
    if mapped == nil then
        _fail("Conan metadata '%s' uses unsupported %s '%s'.", metadata, field, tostring(value))
    end
    return mapped
end

local function _derive_contract(manifest, metadata)
    local plat = _mapped_value({
        Windows = "windows",
        Linux = "linux",
        Macos = "macosx"
    }, manifest.os, "os", metadata)
    local arch = _mapped_value({
        x86_64 = "x64",
        armv8 = "arm64",
        x86 = "x86",
        armv7 = "arm"
    }, manifest.arch, "arch", metadata)
    local mode = _mapped_value({
        Debug = "debug",
        Release = "release",
        RelWithDebInfo = "releasedbg"
    }, manifest.build_type, "build_type", metadata)

    local runtimes = nil
    if manifest.compiler == "msvc" and manifest.runtime and manifest.runtime_type then
        local runtime_key = manifest.runtime .. ":" .. manifest.runtime_type
        runtimes = _mapped_value({
            ["dynamic:Debug"] = "MDd",
            ["dynamic:Release"] = "MD",
            ["static:Debug"] = "MTd",
            ["static:Release"] = "MT"
        }, runtime_key, "compiler runtime", metadata)
    end

    if _conan.error ~= nil then
        return nil
    end
    return {
        plat = plat,
        arch = arch,
        mode = mode,
        runtimes = runtimes
    }
end

function conan_xmake_register_manifest(manifest)
    if _conan.manifest ~= nil then
        _fail("Multiple ABI manifests found")
        return
    end
    _conan.manifest = manifest
end

function conan_setup()
    option("conan_dir")
    set_default("build/conan")
    set_showmenu(true)
    set_description("Conan output directory (matches the -of flag in conan install)")
    option_end()

    local conan_dir = get_config("conan_dir") or "build/conan"
    local metadata = path.absolute(path.join(conan_dir, "gen", "conan_packages.lua"))

    if not os.isfile(metadata) then
        _fail("Conan metadata missing. Run: conan install . --build=missing -of %s", conan_dir)
    else
        includes(metadata)
        if type(_conan.manifest) ~= "table" then
            _fail("Invalid metadata: '%s'", metadata)
        else
            _conan.contract = _derive_contract(_conan.manifest, metadata)
        end
    end

    _conan.contract = _conan.contract or {
        plat = os.host(),
        arch = os.arch(),
        mode = "release"
    }

    rule("conan.metadata_contract")
    on_load(function(target)
        if _conan.error ~= nil then
            raise("%s", _conan.error)
        end
        local actual = {
            plat = target:plat(),
            arch = target:arch(),
            mode = get_config("mode")
        }
        for _, key in ipairs({"plat", "arch", "mode"}) do
            if actual[key] ~= _conan.contract[key] then
                raise("ABI mismatch: Xmake %s='%s', but Conan expected='%s'", key, actual[key], _conan.contract[key])
            end
        end
    end)
    rule_end()

    set_defaultplat(_conan.contract.plat)
    set_defaultarchs(_conan.contract.plat .. "|" .. _conan.contract.arch)
    set_defaultmode(_conan.contract.mode)
    if _conan.contract.runtimes then
        set_runtimes(_conan.contract.runtimes)
    end

    add_options("conan_dir")
    add_rules("conan.metadata_contract")
end

-- conan-setup task
task("conan-setup")
do
    set_menu({
        usage = "xmake conan-setup [options]",
        description = "Install Conan dependencies and link to Xmake.",
        options = {{'p', "profile", "kv", "default", "The conan profile to use"},
                   {'ph', "profile-host", "kv", nil, "The conan host profile to use"},
                   {'pb', "profile-build", "kv", nil, "The conan build profile to use"},
                   {'pa', "profile-all", "kv", nil, "The conan build and host profile to use"},
                   {'of', "output-folder", "kv", "build/conan", "The output directory for Conan (-of)"},
                   {'l', "lockfile", "kv", nil, "Use a specific lockfile"}}
    })

    on_run(function()
        import("core.base.option")
        local profile = option.get("profile")
        local profile_host = option.get("profile-host")
        local profile_build = option.get("profile-build")
        local profile_all = option.get("profile-all")
        local conan_dir = option.get("output-folder")
        local lockfile = option.get("lockfile")

        local args = {"install", "."}
        if profile_all then
            profile_build = profile_all
            profile_host = profile_all
        end
        if profile_build then
            table.insert(args, "--profile:build=" .. profile_build)
        end
        if profile_host then
            table.insert(args, "--profile:host=" .. profile_host)
        end
        if lockfile then
            table.insert(args, "--lockfile=" .. lockfile)
        end
        if not profile_build and not profile_host and profile then
            table.insert(args, "--profile=" .. profile)
        end
        table.insert(args, "--output-folder=" .. conan_dir)
        table.insert(args, "--build=missing")

        print("=> Running Conan...")
        print("conan " .. table.concat(args, " "))
        os.execv("conan", args)

        print("\n=> Configuring Xmake...")
        os.execv("xmake", {"f", "-c", "--conan_dir=" .. conan_dir})
        print("\n=> Setup Done! You can now run: xmake")
    end)
end
task_end()
