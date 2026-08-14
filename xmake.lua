set_project("videots")
set_version("0.1.0")
set_languages("cxx23")
set_allowedmodes("debug", "release")
set_warnings("all", "extra")
add_rules("mode.debug", "mode.release")
add_rules("plugin.compile_commands.autoupdate", {outputdir = ".vscode"})


includes("xmake/modules/conan.lua")
conan_setup()

target("videots")
    set_kind("binary")
    add_files("src/main.cpp")
    add_packages("nlohmann_json", "spdlog")
target_end()


