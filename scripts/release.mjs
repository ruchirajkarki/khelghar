import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  compareSemver,
  computeNextVersion,
  extractChangelogSection,
  parseConventionalCommit,
  parseSemver,
  prependChangelogSection,
  renderChangelogSection,
  updatePackageJsonVersion,
  validateReleaseState,
} from "./release-lib.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const PACKAGE_JSON_PATH = path.join(REPO_ROOT, "package.json");
const CHANGELOG_PATH = path.join(REPO_ROOT, "CHANGELOG.md");
const REPO_SLUG = process.env.GITHUB_REPOSITORY ?? "ruchirajkarki/khelghar";

function git(args) {
  return execFileSync("git", [...args], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  }).trim();
}

function gitRefExists(ref) {
  try {
    execFileSync("git", ["rev-parse", "--verify", "--quiet", ref], {
      cwd: REPO_ROOT,
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

function listSemverTags() {
  const raw = git(["tag", "--list", "v*"]);
  if (!raw) return [];
  return raw
    .split("\n")
    .map((t) => t.trim())
    .filter((t) => parseSemver(t) !== null)
    .sort((a, b) => {
      const sa = parseSemver(a);
      const sb = parseSemver(b);
      if (!sa || !sb) return 0;
      return compareSemver(sa, sb);
    });
}

function getLatestSemverTag() {
  const tags = listSemverTags();
  return tags.length > 0 ? tags[tags.length - 1] : null;
}

function resolveBaseRef(explicitBase) {
  if (explicitBase) {
    if (!gitRefExists(explicitBase)) {
      throw new Error(`Base git ref "${explicitBase}" does not exist.`);
    }
    return explicitBase;
  }
  const latestTag = getLatestSemverTag();
  if (latestTag) return latestTag;
  if (gitRefExists("origin/production")) return "origin/production";
  if (gitRefExists("production")) return "production";
  return null;
}

function readPackageVersion(ref) {
  try {
    const raw = ref
      ? git(["show", `${ref}:package.json`])
      : fs.readFileSync(PACKAGE_JSON_PATH, "utf8");
    const parsed = JSON.parse(raw);
    return typeof parsed.version === "string" ? parsed.version : null;
  } catch {
    return null;
  }
}

function readCommitsSince(baseRef) {
  const rangeArgs = baseRef ? [`${baseRef}..HEAD`] : ["HEAD"];
  const separator = "---KHELGHAR-COMMIT-END---";
  const fieldSep = "---KHELGHAR-FIELD---";
  const raw = git(["log", ...rangeArgs, `--format=%H${fieldSep}%B${separator}`]);
  if (!raw) return [];
  return raw
    .split(separator)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const idx = entry.indexOf(fieldSep);
      if (idx === -1) return parseConventionalCommit(entry);
      const sha = entry.slice(0, idx).trim();
      const message = entry.slice(idx + fieldSep.length).trim();
      return parseConventionalCommit(message, sha);
    })
    .reverse();
}

/** New Drizzle SQL migrations under apps/web/drizzle/*.sql since baseRef. */
function listChangedMigrations(baseRef) {
  if (!baseRef) return [];
  const raw = git([
    "diff",
    "--name-only",
    "--diff-filter=AR",
    `${baseRef}...HEAD`,
    "--",
    "apps/web/drizzle",
  ]);
  if (!raw) return [];
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /^apps\/web\/drizzle\/[^/]+\.sql$/.test(line))
    .map((line) => path.basename(line))
    .sort();
}

function getFlagValue(args, name) {
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (!arg) continue;
    if (arg === name) {
      const next = args[i + 1];
      if (!next || next.startsWith("--")) {
        throw new Error(`Flag ${name} requires a value`);
      }
      return next;
    }
    if (arg.startsWith(`${name}=`)) {
      return arg.slice(name.length + 1);
    }
  }
  return undefined;
}

function hasFlag(args, name) {
  return args.includes(name);
}

function buildCompareUrl(baseRef, nextVersion) {
  if (!baseRef) return undefined;
  const baseVersion = readPackageVersion(baseRef);
  const compareFrom = baseVersion
    ? `v${baseVersion.replace(/^v/, "")}`
    : baseRef.replace(/^origin\//, "");
  return `https://github.com/${REPO_SLUG}/compare/${compareFrom}...v${nextVersion}`;
}

function appendStepSummary(markdown) {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (!summaryPath) return;
  fs.appendFileSync(summaryPath, `${markdown.trimEnd()}\n\n`, "utf8");
}

function runPreview(args) {
  const baseRef = resolveBaseRef(getFlagValue(args, "--base"));
  const currentVersion = readPackageVersion();
  if (!currentVersion) throw new Error("Could not read version from package.json");

  const commits = readCommitsSince(baseRef);
  const migrations = listChangedMigrations(baseRef);
  const bumpArg = getFlagValue(args, "--bump") ?? "auto";
  const explicitVersion = getFlagValue(args, "--version");
  const { nextVersion, bumpApplied } = computeNextVersion(currentVersion, commits, {
    bump: bumpArg,
    explicitVersion,
  });

  const today = getFlagValue(args, "--date") ?? new Date().toISOString().slice(0, 10);
  const compareUrl = buildCompareUrl(baseRef, nextVersion);
  const section = renderChangelogSection(nextVersion, today, commits, {
    migrations,
    compareUrl,
    repoSlug: REPO_SLUG,
  });

  console.log(`Base ref:        ${baseRef ?? "(none)"}`);
  console.log(`Current version: ${currentVersion}`);
  console.log(`Proposed bump:   ${bumpApplied} -> ${nextVersion}`);
  console.log(`Commits scanned: ${commits.length}`);
  console.log(`New migrations:  ${migrations.length > 0 ? migrations.join(", ") : "none"}`);
  console.log("\n--- Changelog Preview ---\n");
  console.log(section.trimEnd());

  if (hasFlag(args, "--summary")) {
    appendStepSummary(
      [
        "### Unreleased Release Preview",
        "",
        `- **Base ref:** \`${baseRef ?? "(none)"}\``,
        `- **Current version:** \`${currentVersion}\``,
        `- **Next version:** \`${nextVersion}\` (\`${bumpApplied}\`)`,
        `- **Commits since base:** ${commits.length}`,
        `- **New Drizzle migrations:** ${migrations.length > 0 ? migrations.map((m) => `\`${m}\``).join(", ") : "none"}`,
        "",
        "<details><summary>Generated changelog preview</summary>",
        "",
        section.trimEnd(),
        "",
        "</details>",
      ].join("\n"),
    );
  }
}

function runPrepare(args) {
  const baseRef = resolveBaseRef(getFlagValue(args, "--base"));
  const currentVersion = readPackageVersion();
  if (!currentVersion) throw new Error("Could not read version from package.json");

  const bumpArg = getFlagValue(args, "--bump") ?? "auto";
  if (!["auto", "major", "minor", "patch"].includes(bumpArg)) {
    throw new Error(`Invalid --bump value "${bumpArg}". Expected auto|major|minor|patch.`);
  }
  const explicitVersion = getFlagValue(args, "--version");
  const dryRun = hasFlag(args, "--dry-run");
  const today = getFlagValue(args, "--date") ?? new Date().toISOString().slice(0, 10);

  const commits = readCommitsSince(baseRef);
  if (commits.length === 0 && !explicitVersion && bumpArg === "auto") {
    throw new Error("No commits found since base ref; nothing to release.");
  }

  const migrations = listChangedMigrations(baseRef);
  const { nextVersion, bumpApplied } = computeNextVersion(currentVersion, commits, {
    bump: bumpArg,
    explicitVersion,
  });
  if (nextVersion === currentVersion) {
    throw new Error(
      `Commits since ${baseRef ?? "start"} did not trigger a version bump (${bumpApplied}). Pass --bump patch|minor|major or --version X.Y.Z.`,
    );
  }

  const compareUrl = buildCompareUrl(baseRef, nextVersion);
  const section = renderChangelogSection(nextVersion, today, commits, {
    migrations,
    compareUrl,
    repoSlug: REPO_SLUG,
  });

  const existingChangelog = fs.existsSync(CHANGELOG_PATH)
    ? fs.readFileSync(CHANGELOG_PATH, "utf8")
    : "# Changelog\n\n<!-- git-cliff: end of header -->\n";
  const nextChangelog = prependChangelogSection(existingChangelog, section);
  const rawPkg = fs.readFileSync(PACKAGE_JSON_PATH, "utf8");
  const nextPkg = updatePackageJsonVersion(rawPkg, nextVersion);

  if (dryRun) {
    console.log(`[dry-run] Would bump package.json: ${currentVersion} -> ${nextVersion}`);
    console.log("[dry-run] Would prepend section:\n");
    console.log(section.trimEnd());
    return;
  }

  fs.writeFileSync(PACKAGE_JSON_PATH, nextPkg, "utf8");
  fs.writeFileSync(CHANGELOG_PATH, nextChangelog, "utf8");
  console.log(`Prepared v${nextVersion} (${bumpApplied}) in package.json and CHANGELOG.md.`);
}

function runBump(args) {
  const baseRef = resolveBaseRef(getFlagValue(args, "--base"));
  const currentVersion = readPackageVersion();
  if (!currentVersion) throw new Error("Could not read version from package.json");
  const bumpArg = getFlagValue(args, "--bump") ?? "auto";
  const explicitVersion = getFlagValue(args, "--version");
  const commits = readCommitsSince(baseRef);
  const { nextVersion, bumpApplied } = computeNextVersion(currentVersion, commits, {
    bump: bumpArg,
    explicitVersion,
  });
  console.log(JSON.stringify({ baseRef, currentVersion, nextVersion, bumpApplied }, null, 2));
}

function runExtractNotes(args) {
  const rawVersion = args.find((a) => !a.startsWith("-")) ?? readPackageVersion();
  if (!rawVersion) throw new Error("No version supplied and package.json has no version.");
  if (!fs.existsSync(CHANGELOG_PATH)) {
    throw new Error("CHANGELOG.md does not exist.");
  }
  const content = fs.readFileSync(CHANGELOG_PATH, "utf8");
  const notes = extractChangelogSection(content, rawVersion);
  if (!notes) {
    throw new Error(`No CHANGELOG.md section found for version ${rawVersion}.`);
  }
  process.stdout.write(`${notes}\n`);
}

function runValidate(args) {
  const baseRef = resolveBaseRef(getFlagValue(args, "--base"));
  const currentVersion = readPackageVersion();
  if (!currentVersion) throw new Error("Could not read version from package.json");
  const baseVersion = baseRef ? readPackageVersion(baseRef) : null;
  const changelogContent = fs.existsSync(CHANGELOG_PATH)
    ? fs.readFileSync(CHANGELOG_PATH, "utf8")
    : "";
  const result = validateReleaseState({
    currentVersion,
    baseVersion,
    latestTag: getLatestSemverTag(),
    existingTags: listSemverTags(),
    changelogContent,
  });
  for (const w of result.warnings) console.warn(`Warning: ${w}`);
  if (!result.valid) {
    for (const err of result.errors) console.error(`Error: ${err}`);
    process.exit(1);
  }
  console.log(`Release state valid for v${currentVersion}.`);
}

const [cmd, ...rest] = process.argv.slice(2);
switch (cmd) {
  case "preview":
    runPreview(rest);
    break;
  case "prepare":
    runPrepare(rest);
    break;
  case "bump":
    runBump(rest);
    break;
  case "extract-notes":
    runExtractNotes(rest);
    break;
  case "validate":
    runValidate(rest);
    break;
  default:
    console.error("Usage: node scripts/release.mjs <preview|prepare|bump|extract-notes|validate>");
    process.exit(1);
}
