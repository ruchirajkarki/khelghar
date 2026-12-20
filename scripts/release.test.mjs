import assert from "node:assert/strict";
import test from "node:test";
import {
  computeNextVersion,
  extractChangelogSection,
  parseConventionalCommit,
  parseSemver,
  prependChangelogSection,
  renderChangelogSection,
  updatePackageJsonVersion,
  validateReleaseState,
} from "./release-lib.mjs";

test("parseSemver and computeNextVersion handle pre-1.0 conventional and plain commits", () => {
  assert.deepEqual(parseSemver("v0.1.0"), {
    major: 0,
    minor: 1,
    patch: 0,
    prerelease: [],
    build: [],
  });

  const feat = parseConventionalCommit("feat(web): add full-screen stage (#42)");
  const fix = parseConventionalCommit("fix: keep board square");
  const plain = parseConventionalCommit("One voice and chat for every online game");
  const ciOnly = parseConventionalCommit("chore: tidy scripts");

  assert.equal(computeNextVersion("0.1.0", [ciOnly]).bumpApplied, "none");
  assert.equal(computeNextVersion("0.1.0", [fix]).nextVersion, "0.1.1");
  assert.equal(computeNextVersion("0.1.0", [plain]).nextVersion, "0.1.1");
  assert.equal(computeNextVersion("0.1.0", [fix, feat]).nextVersion, "0.2.0");

  const breaking = parseConventionalCommit("feat!: redesign lobby");
  assert.equal(computeNextVersion("0.2.0", [breaking]).nextVersion, "0.3.0");
  assert.equal(computeNextVersion("1.2.0", [breaking]).nextVersion, "2.0.0");
});

test("renderChangelogSection, prependChangelogSection, and extractChangelogSection round-trip", () => {
  const commits = [
    parseConventionalCommit("feat(web): full-screen games with sidebar (#12)"),
    parseConventionalCommit("fix: preserve Pixi canvas on toggle"),
    parseConventionalCommit("Merge pull request #11 from origin/foo"),
  ];
  const section = renderChangelogSection("0.2.0", "2026-12-20", commits, {
    migrations: ["0003_admin.sql"],
    compareUrl: "https://github.com/ruchirajkarki/khelghar/compare/v0.1.0...v0.2.0",
    repoSlug: "ruchirajkarki/khelghar",
  });

  assert.match(section, /### Database Migrations/);
  assert.match(section, /0003_admin\.sql/);
  assert.match(section, /### Added/);
  assert.match(section, /\*\*web:\*\* Full-screen games with sidebar/);
  assert.match(section, /### Fixed/);
  assert.doesNotMatch(section, /Merge pull request/);

  const base =
    "# Changelog\n\n<!-- git-cliff: end of header -->\n\n## [0.1.0] - 2026-12-20\n\n### Added\n\n- Initial release.\n";
  const next = prependChangelogSection(base, section);
  const extracted = extractChangelogSection(next, "0.2.0");
  assert.ok(extracted);
  assert.match(extracted, /\*\*web:\*\* Full-screen games with sidebar/);
  assert.doesNotMatch(extracted, /Initial release/);
});

test("updatePackageJsonVersion and validateReleaseState verify release readiness", () => {
  const updatedPkg = updatePackageJsonVersion(
    '{\n  "name": "khelghar",\n  "version": "0.1.0"\n}\n',
    "0.2.0",
  );
  assert.match(updatedPkg, /"version": "0\.2\.0"/);

  const ok = validateReleaseState({
    currentVersion: "0.2.0",
    baseVersion: "0.1.0",
    latestTag: "v0.1.0",
    existingTags: ["v0.1.0"],
    changelogContent: "## [0.2.0] - 2026-12-20\n\n### Added\n\n- Full-screen games.\n",
  });
  assert.equal(ok.valid, true, ok.errors.join("; "));

  const duplicate = validateReleaseState({
    currentVersion: "0.1.0",
    baseVersion: "0.1.0",
    latestTag: "v0.1.0",
    existingTags: ["v0.1.0"],
    changelogContent: "## [0.1.0] - 2026-12-20\n\n### Added\n\n- Initial.\n",
  });
  assert.equal(duplicate.valid, false);
});
