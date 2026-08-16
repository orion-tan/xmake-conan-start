"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const cli = path.resolve(__dirname, "../bin/xmake-conan-start.cjs");
const packageJson = require("../package.json");

function run(args, cwd) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd,
    encoding: "utf8",
  });
}

function withTemporaryDirectory(callback) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "xmake-conan-start-"));
  try {
    callback(directory);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

test("prints help and version", () => {
  const help = run(["--help"], process.cwd());
  assert.equal(help.status, 0);
  assert.match(help.stdout, /npx xmake-conan-start@latest <project-directory>/);

  const version = run(["--version"], process.cwd());
  assert.equal(version.status, 0);
  assert.equal(version.stdout.trim(), packageJson.version);
});

test("creates a renamed project from the packaged template", () => {
  withTemporaryDirectory((directory) => {
    const result = run(["my-video-app"], directory);
    assert.equal(result.status, 0, result.stderr);

    const project = path.join(directory, "my-video-app");
    assert.equal(fs.existsSync(path.join(project, ".gitignore")), true);
    assert.equal(fs.existsSync(path.join(project, "package.json")), false);
    assert.match(fs.readFileSync(path.join(project, "xmake.lua"), "utf8"), /target\("my-video-app"\)/);
    assert.match(fs.readFileSync(path.join(project, "conanfile.py"), "utf8"), /class MyVideoAppConan/);
    assert.match(fs.readFileSync(path.join(project, "conanfile.py"), "utf8"), /name = "my-video-app"/);
    assert.match(fs.readFileSync(path.join(project, "src/main.cpp"), "utf8"), /MyVideoApp/);

    const readme = fs.readFileSync(path.join(project, "README.md"), "utf8");
    assert.match(readme, /^# my-video-app/m);
    assert.doesNotMatch(readme, /npm-only:start/);
    assert.doesNotMatch(readme, /npx xmake-conan-start@latest/);
  });
});

test("refuses to overwrite a non-empty directory", () => {
  withTemporaryDirectory((directory) => {
    const project = path.join(directory, "existing");
    fs.mkdirSync(project);
    fs.writeFileSync(path.join(project, "keep.txt"), "keep", "utf8");

    const result = run(["existing"], directory);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Target directory is not empty/);
    assert.equal(fs.readFileSync(path.join(project, "keep.txt"), "utf8"), "keep");
  });
});

test("rejects project names that cannot be used by the scaffold", () => {
  withTemporaryDirectory((directory) => {
    const result = run(["bad name"], directory);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Project name must be 1-50 characters/);
    assert.equal(fs.existsSync(path.join(directory, "bad name")), false);
  });
});
