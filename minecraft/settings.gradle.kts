// KuroBridge Java 多模块项目（root）
// 一个服务端平台 = 一个模块，共享 :core（纯逻辑，零服务端 API）
// 模块：core（纯逻辑）+ paper（Paper 及 Bukkit 系通用适配）+ fabric（Fabric mod）
rootProject.name = "kurobridge"

// 插件解析仓库：fabric-loom 只发布在 Fabric maven（Gradle Plugin Portal 无此插件），
// 须显式接入；既有 spotless/shadow 仍走 gradlePluginPortal（兜底），顺序不影响两者
pluginManagement {
    repositories {
        maven("https://maven.fabricmc.net/") {
            name = "Fabric"
        }
        gradlePluginPortal()
        mavenCentral()
    }
}

include("core", "paper", "fabric")
