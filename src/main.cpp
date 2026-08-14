#include <iostream>

#include <nlohmann/json.hpp>
#include <spdlog/spdlog.h>

int main() {
    const nlohmann::json build_info{
        {"application", "VideoTS"},
        {"status", "bootstrap-ready"},
    };
    spdlog::info("{}", build_info.dump());
    std::cout << "VideoTS build environment is ready.\n";
    return 0;
}
