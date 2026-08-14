from conan import ConanFile
import os
import sys

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from xmake.xmake_deps import XmakeDeps

class VideoTSConan(ConanFile):
    name = "videots"
    version = "0.1.0"
    package_type = "application"
    settings = "os", "arch", "compiler", "build_type"

    requires = (
        "nlohmann_json/3.12.0",
        "spdlog/1.15.3",
    )
    default_options = {
        "spdlog/*:shared": False,
        "spdlog/*:header_only": False,
        "spdlog/*:use_std_fmt": False,
    }

    def layout(self):
        self.folders.generators = "gen"

    def generate(self):
        XmakeDeps(self).generate()
