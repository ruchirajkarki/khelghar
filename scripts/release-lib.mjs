export const HEADER_END_MARKER = "<!-- git-cliff: end of header -->";

const SEMVER_REGEX =
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

const CONVENTIONAL_HEADER_REGEX = /^([a-zA-Z][a-zA-Z0-9_-]*)(?:\(([^)\r\n]+)\))?(!)?:\s*(.+)$/;
const PR_SUFFIX_REGEX = /\s*\(#([0-9]+)\)$/;

const NON_BUMPING_TYPES = new Set(["chore", "ci", "docs", "style", "test", "build"]);
const MINOR_BUMP_TYPES = new Set(["feat"]);
const PATCH_BUMP_TYPES = new Set(["fix", "perf", "revert", "security"]);

const SECTION_ORDER = [
  "Breaking Changes",
  "Added",
  "Fixed",
  "Security",
  "Performance",
  "Changed",
  "Removed",
  "Documentation",
  "Dependencies",
];

/** Parse a SemVer 2.0.0 version string (with optional leading `v`). */
export function parseSemver(input) {
  const trimmed = input.trim();
  const match = SEMVER_REGEX.exec(trimmed);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split(".") : [],
    build: match[5] ? match[5].split(".") : [],
  };
}

/** Format a parsed SemVer back into canonical `MAJOR.MINOR.PATCH` (+ suffixes if present). */
export function formatSemver(ver) {
  let base = `${ver.major}.${ver.minor}.${ver.patch}`;
  if (ver.prerelease.length > 0) base += `-${ver.prerelease.join(".")}`;
  if (ver.build.length > 0) base += `+${ver.build.join(".")}`;
  return base;
}

/** Compare two SemVer objects per SemVer 2.0.0 (`-1 | 0 | 1`). */
export function compareSemver(a, b) {
  if (a.major !== b.major) return a.major < b.major ? -1 : 1;
  if (a.minor !== b.minor) return a.minor < b.minor ? -1 : 1;
  if (a.patch !== b.patch) return a.patch < b.patch ? -1 : 1;
  if (a.prerelease.length === 0 && b.prerelease.length === 0) return 0;
  if (a.prerelease.length === 0) return 1;
  if (b.prerelease.length === 0) return -1;
  const max = Math.max(a.prerelease.length, b.prerelease.length);
  for (let i = 0; i < max; i += 1) {
    const ai = a.prerelease[i];
    const bi = b.prerelease[i];
    if (ai === undefined) return -1;
    if (bi === undefined) return 1;
    if (ai === bi) continue;
    const aNum = /^\d+$/.test(ai);
    const bNum = /^\d+$/.test(bi);
    if (aNum && bNum) return Number(ai) < Number(bi) ? -1 : 1;
    if (aNum !== bNum) return aNum ? -1 : 1;
    return ai < bi ? -1 : 1;
  }
  return 0;
}

/** Parse a raw commit message (Conventional Commits supported, plain messages preserved). */
export function parseConventionalCommit(rawMessage, sha) {
  const normalized = rawMessage.replace(/\r\n/g, "\n").trim();
  const [firstLine = "", ...restLines] = normalized.split("\n");
  const header = firstLine.trim();
  const body = restLines.join("\n").trim();

  const isMerge = /^Merge (pull request|branch|remote-tracking branch)\b/i.test(header);
  const isReleaseOrSync =
    /^chore\((?:release|sync)\):/i.test(header) || /^Sync production\b/i.test(header);

  const match = CONVENTIONAL_HEADER_REGEX.exec(header);
  if (!match) {
    return {
      sha,
      rawMessage,
      header,
      type: null,
      scope: null,
      subject: header,
      breaking: false,
      isMerge,
      isReleaseOrSync,
    };
  }

  const type = (match[1] ?? "").toLowerCase();
  const scope = match[2] ? match[2].trim() : null;
  const bang = Boolean(match[3]);
  const subject = (match[4] ?? "").trim();
  const breaking = bang || /^BREAKING[ -]CHANGE:\s*/m.test(body);

  return {
    sha,
    rawMessage,
    header,
    type,
    scope,
    subject,
    breaking,
    isMerge,
    isReleaseOrSync,
  };
}

function applySemverBump(base, level) {
  if (level === "major") {
    return { major: base.major + 1, minor: 0, patch: 0, prerelease: [], build: [] };
  }
  if (level === "minor") {
    return { major: base.major, minor: base.minor + 1, patch: 0, prerelease: [], build: [] };
  }
  return { major: base.major, minor: base.minor, patch: base.patch + 1, prerelease: [], build: [] };
}

/**
 * Compute the next SemVer version from commits and/or explicit flags.
 * Pre-1.0 (`0.y.z`) breaking changes bump `MINOR` so `1.0.0` remains intentional.
 */
export function computeNextVersion(currentVersion, commits, options = {}) {
  const current = parseSemver(currentVersion);
  if (!current) {
    throw new Error(`Invalid current SemVer version: "${currentVersion}"`);
  }

  if (options.explicitVersion) {
    const target = parseSemver(options.explicitVersion);
    if (!target || target.prerelease.length > 0 || target.build.length > 0) {
      throw new Error(
        `Explicit release version must be clean MAJOR.MINOR.PATCH SemVer, got "${options.explicitVersion}"`,
      );
    }
    if (compareSemver(target, current) <= 0) {
      throw new Error(
        `Explicit version ${formatSemver(target)} must be strictly greater than current version ${formatSemver(current)}`,
      );
    }
    return { nextVersion: formatSemver(target), bumpApplied: "explicit" };
  }

  const bumpMode = options.bump ?? "auto";
  if (bumpMode !== "auto") {
    const next = applySemverBump(current, bumpMode);
    return { nextVersion: formatSemver(next), bumpApplied: bumpMode };
  }

  let level = null;
  for (const commit of commits) {
    if (commit.isMerge || commit.isReleaseOrSync) continue;
    if (commit.breaking) {
      level = current.major === 0 ? (level === "major" ? "major" : "minor") : "major";
      continue;
    }
    if (!commit.type) {
      if (!level) level = "patch";
      continue;
    }
    if (MINOR_BUMP_TYPES.has(commit.type)) {
      if (level !== "major") level = "minor";
      continue;
    }
    if (PATCH_BUMP_TYPES.has(commit.type)) {
      if (!level) level = "patch";
      continue;
    }
    if (NON_BUMPING_TYPES.has(commit.type)) continue;
    if (!level) level = "patch";
  }

  if (!level) {
    return { nextVersion: formatSemver(current), bumpApplied: "none" };
  }
  return { nextVersion: formatSemver(applySemverBump(current, level)), bumpApplied: level };
}

function classifyCommitSection(commit) {
  if (commit.isMerge || commit.isReleaseOrSync) return null;
  if (commit.breaking) return "Breaking Changes";
  switch (commit.type) {
    case "feat":
      return "Added";
    case "fix":
      return "Fixed";
    case "security":
      return "Security";
    case "perf":
      return "Performance";
    case "refactor":
    case "ui":
    case "style":
      return "Changed";
    case "revert":
      return "Removed";
    case "docs":
      return "Documentation";
    case "chore":
      return commit.scope?.startsWith("deps") ? "Dependencies" : null;
    case "ci":
    case "test":
    case "build":
      return null;
    default:
      return "Changed";
  }
}

function formatCommitBullet(commit, repoSlug) {
  let subject = commit.subject.trim();
  let prSuffix = "";
  const prMatch = PR_SUFFIX_REGEX.exec(subject);
  if (prMatch?.[1]) {
    const prNum = prMatch[1];
    subject = subject.replace(PR_SUFFIX_REGEX, "").trim();
    prSuffix = repoSlug
      ? ` ([#${prNum}](https://github.com/${repoSlug}/pull/${prNum}))`
      : ` (#${prNum})`;
  }
  const normalizedSubject =
    subject.length > 0 ? subject.charAt(0).toUpperCase() + subject.slice(1) : commit.header;
  const scopePrefix = commit.scope ? `**${commit.scope}:** ` : "";
  const breakingBadge = commit.breaking ? "[**breaking**] " : "";
  return `- ${scopePrefix}${breakingBadge}${normalizedSubject}${prSuffix}`;
}

/** Render a Keep a Changelog 1.1.0 release section for a set of commits. */
export function renderChangelogSection(version, dateIso, commits, options = {}) {
  const parsed = parseSemver(version);
  if (!parsed) {
    throw new Error(`Invalid SemVer version for changelog: "${version}"`);
  }
  const cleanVersion = formatSemver(parsed);
  const grouped = new Map();

  for (const commit of commits) {
    const group = classifyCommitSection(commit);
    if (!group) continue;
    const bullet = formatCommitBullet(commit, options.repoSlug);
    const existing = grouped.get(group);
    if (existing) existing.push(bullet);
    else grouped.set(group, [bullet]);
  }

  const lines = [`## [${cleanVersion}] - ${dateIso}`];

  if (options.migrations && options.migrations.length > 0) {
    lines.push("", "### Database Migrations", "");
    for (const migration of options.migrations) {
      lines.push(`- \`${migration}\` (forward-only; verify before deploy)`);
    }
  }

  let renderedGroups = 0;
  for (const group of SECTION_ORDER) {
    const bullets = grouped.get(group);
    if (!bullets || bullets.length === 0) continue;
    renderedGroups += 1;
    lines.push("", `### ${group}`, "", ...bullets);
  }

  if (renderedGroups === 0 && (!options.migrations || options.migrations.length === 0)) {
    lines.push("", "### Changed", "", "- Internal maintenance and verification updates.");
  }

  if (options.compareUrl) {
    lines.push("", `[Compare changes](${options.compareUrl})`);
  }

  return `${lines.join("\n")}\n`;
}

/** Prepend a rendered release section beneath the `CHANGELOG.md` header marker. */
export function prependChangelogSection(existingContent, newSection) {
  const headingMatch = /^## \[([^\]]+)\]/m.exec(newSection);
  if (headingMatch?.[1]) {
    const escapedVersion = headingMatch[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`^## \\[${escapedVersion}\\](?:\\s|$)`, "m").test(existingContent)) {
      throw new Error(`CHANGELOG.md already contains a section for version ${headingMatch[1]}`);
    }
  }

  const normalizedExisting = existingContent.replace(/\r\n/g, "\n");
  const normalizedSection = newSection.trim();
  const markerIndex = normalizedExisting.indexOf(HEADER_END_MARKER);

  if (markerIndex !== -1) {
    const before = normalizedExisting.slice(0, markerIndex + HEADER_END_MARKER.length);
    const after = normalizedExisting.slice(markerIndex + HEADER_END_MARKER.length).trimStart();
    return after
      ? `${before}\n\n${normalizedSection}\n\n${after}`
      : `${before}\n\n${normalizedSection}\n`;
  }

  const firstReleaseIndex = normalizedExisting.search(/^## \[/m);
  if (firstReleaseIndex !== -1) {
    const before = normalizedExisting.slice(0, firstReleaseIndex).trimEnd();
    const after = normalizedExisting.slice(firstReleaseIndex).trimStart();
    return `${before}\n\n${normalizedSection}\n\n${after}`;
  }

  const trimmed = normalizedExisting.trimEnd();
  return trimmed ? `${trimmed}\n\n${normalizedSection}\n` : `${normalizedSection}\n`;
}

/** Extract the markdown body of `## [<version>]` from `CHANGELOG.md`. */
export function extractChangelogSection(changelogContent, version) {
  const cleanVersion = version.trim().replace(/^v/, "");
  if (!cleanVersion) return null;

  const lines = changelogContent.replace(/\r\n/g, "\n").split("\n");
  const escapedVersion = cleanVersion.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const headerPattern = new RegExp(`^## \\[${escapedVersion}\\](?:\\s+-\\s+.*)?\\s*$`);

  const startIdx = lines.findIndex((line) => headerPattern.test(line));
  if (startIdx === -1) return null;

  const bodyLines = [];
  for (let i = startIdx + 1; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    if (/^## \[/.test(line)) break;
    if (/^\[[^\]]+\]:\s*https?:\/\//.test(line)) break;
    if (/^<!--\s*generated by git-cliff\s*-->$/.test(line.trim())) break;
    bodyLines.push(line);
  }

  const body = bodyLines.join("\n").trim();
  return body.length > 0 ? body : null;
}

/** Replace only the top-level `"version"` value in `package.json`. */
export function updatePackageJsonVersion(rawPackageJson, nextVersion) {
  const parsed = parseSemver(nextVersion);
  if (!parsed) {
    throw new Error(`Invalid SemVer version: "${nextVersion}"`);
  }
  const cleanVersion = formatSemver(parsed);
  let replaced = false;
  const updated = rawPackageJson.replace(
    /^([ \t]*"version"[ \t]*:[ \t]*)"([^"]+)"/m,
    (_fullMatch, prefix) => {
      replaced = true;
      return `${prefix}"${cleanVersion}"`;
    },
  );
  if (!replaced) {
    throw new Error('Could not find top-level "version" field in package.json');
  }
  return updated;
}

/** Validate `package.json` version, git tags, and matching `CHANGELOG.md` entry. */
export function validateReleaseState(input) {
  const errors = [];
  const warnings = [];

  const current = parseSemver(input.currentVersion);
  if (!current || current.prerelease.length > 0 || current.build.length > 0) {
    errors.push(
      `Root package.json version must be clean MAJOR.MINOR.PATCH SemVer, got "${input.currentVersion}".`,
    );
  }

  const cleanVersion = current ? formatSemver(current) : input.currentVersion.trim();
  const expectedTag = `v${cleanVersion}`;
  if (input.existingTags.includes(expectedTag)) {
    errors.push(`Tag ${expectedTag} already exists in git history.`);
  }

  if (input.baseVersion && current) {
    const base = parseSemver(input.baseVersion);
    if (base && compareSemver(current, base) <= 0) {
      errors.push(
        `Root package.json version (${cleanVersion}) must be strictly greater than base version (${formatSemver(base)}).`,
      );
    }
  }

  if (input.latestTag && current) {
    const latest = parseSemver(input.latestTag);
    if (latest && compareSemver(current, latest) <= 0) {
      errors.push(
        `Root package.json version (${cleanVersion}) must be strictly greater than latest tag ${input.latestTag}.`,
      );
    }
  }

  const notes = extractChangelogSection(input.changelogContent, cleanVersion);
  if (!notes) {
    errors.push(
      `CHANGELOG.md must contain a non-empty "## [${cleanVersion}] - YYYY-MM-DD" section.`,
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
