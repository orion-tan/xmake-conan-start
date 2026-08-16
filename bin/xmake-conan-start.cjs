#!/usr/bin/env node

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const packageJson = require("../package.json");

const TEMPLATE_ENTRIES = [
  "conan",
  "src",
  "xmake",
  "conanfile.py",
  "xmake.lua",
];

const NPM_ONLY_BLOCK = /<!-- npm-only:start -->[\s\S]*?<!-- npm-only:end -->\s*/g;

function printHelp() {
  console.log(`xmake-conan-start ${packageJson.version}

Usage:
  npx xmake-conan-start@latest <project-directory>

Options:
  -h, --help       Show this help message
  -v, --version    Show the installed version`);
}

function parseArguments(args) {
  if (args.includes("--help") || args.includes("-h")) {
    return { action: "help" };
  }
  if (args.includes("--version") || args.includes("-v")) {
    return { action: "version" };
  }

  const options = args.filter((argument) => argument.startsWith("-") && argument !== "-");
  if (options.length > 0) {
    throw new Error(`Unknown option: ${options[0]}`);
  }
  if (args.length !== 1) {
    throw new Error("Expected exactly one project directory.");
  }

  return { action: "create", directory: args[0] };
}

function projectNames(targetDirectory) {
  const projectName = path.basename(targetDirectory);
  if (!/^[A-Za-z0-9][A-Za-z0-9._+-]*$/.test(projectName) || projectName.length > 50) {
    throw new Error(
      "Project name must be 1-50 characters and contain only letters, numbers, '.', '_', '+', or '-'.",
    );
  }

  const words = projectName.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const displayName = words
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("");
  const classStem = displayName.replace(/^[^A-Za-z_]+/, "") || "GeneratedProject";

  return {
    projectName,
    conanName: projectName.toLowerCase(),
    displayName,
    conanClassName: `${classStem}Conan`,
  };
}

function ensureTargetDirectory(targetDirectory) {
  if (!fs.existsSync(targetDirectory)) {
    fs.mkdirSync(targetDirectory, { recursive: true });
    return true;
  }

  if (!fs.statSync(targetDirectory).isDirectory()) {
    throw new Error(`Target path is not a directory: ${targetDirectory}`);
  }
  if (fs.readdirSync(targetDirectory).length > 0) {
    throw new Error(`Target directory is not empty: ${targetDirectory}`);
  }

  return false;
}

function transformText(relativePath, content, names) {
  if (relativePath === "conanfile.py") {
    return content
      .replaceAll("VideoTSConan", names.conanClassName)
      .replaceAll('name = "videots"', `name = "${names.conanName}"`);
  }

  let transformed = content
    .replaceAll("VideoTS", names.displayName)
    .replaceAll("videots", names.projectName);

  if (relativePath === "README.md") {
    transformed = transformed
      .replace(/^# xmake-conan-start\s*$/m, `# ${names.projectName}`)
      .replace(NPM_ONLY_BLOCK, "");
  }

  return transformed;
}

function transformProject(targetDirectory, names) {
  const textExtensions = new Set([".cpp", ".lua", ".md", ".py"]);
  const pending = [targetDirectory];

  while (pending.length > 0) {
    const directory = pending.pop();
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const absolutePath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        pending.push(absolutePath);
      } else if (textExtensions.has(path.extname(entry.name))) {
        const relativePath = path.relative(targetDirectory, absolutePath).replaceAll("\\", "/");
        const content = fs.readFileSync(absolutePath, "utf8");
        fs.writeFileSync(absolutePath, transformText(relativePath, content, names), "utf8");
      }
    }
  }
}

function createProject(directory) {
  const packageRoot = path.resolve(__dirname, "..");
  const targetDirectory = path.resolve(process.cwd(), directory);
  const names = projectNames(targetDirectory);
  const createdTarget = ensureTargetDirectory(targetDirectory);

  try {
    for (const entry of TEMPLATE_ENTRIES) {
      fs.cpSync(path.join(packageRoot, entry), path.join(targetDirectory, entry), {
        recursive: true,
        errorOnExist: true,
        force: false,
      });
    }
    fs.copyFileSync(path.join(packageRoot, "README.md"), path.join(targetDirectory, "README.md"));
    fs.copyFileSync(
      path.join(packageRoot, "template.gitignore"),
      path.join(targetDirectory, ".gitignore"),
    );
    transformProject(targetDirectory, names);
  } catch (error) {
    if (createdTarget) {
      fs.rmSync(targetDirectory, { recursive: true, force: true });
    }
    throw error;
  }

  console.log(`\nCreated ${names.projectName} in ${targetDirectory}\n`);
  console.log("Next steps:");
  console.log(`  cd ${directory}`);
  console.log("  conan profile detect  # first Conan use only");
  console.log("  xmake conan-setup --profile-all=default");
  console.log("  xmake");
  console.log(`  xmake run ${names.projectName}\n`);
}

function main(args = process.argv.slice(2)) {
  const command = parseArguments(args);
  if (command.action === "help") {
    printHelp();
  } else if (command.action === "version") {
    console.log(packageJson.version);
  } else {
    createProject(command.directory);
  }
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`\nError: ${error.message}\n`);
    console.error("Run with --help to see usage.");
    process.exitCode = 1;
  }
}

module.exports = { createProject, main, parseArguments, projectNames, transformText };
