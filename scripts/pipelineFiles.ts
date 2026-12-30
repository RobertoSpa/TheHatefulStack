import { type POLICY_PATHS } from './policies.ts'

// A text that the removal deletes, or a pair of the old text and the new text.
export type Edit = [before: RegExp | string, after: string] | RegExp | string
export type Edits = Record<string, Edit[]>

// A part of the policy folder that the app reads. It gets a file of its own in the root folder.
export type Move = { from: string; header: string; key?: string; to: string }

export type PipelineFiles = {
  // The text that leaves each shared file.
  edits: Edits
  moves: Move[]
  // The files and the folders that only this pipeline reads.
  paths: string[]
  // The word of the pipeline in the rule files, such as docs/agents/<word>.md.
  word: string
}

// The one table of the files of each pipeline. pnpm pipeline:remove reads it.
export const PIPELINE_FILES: Record<keyof typeof POLICY_PATHS, PipelineFiles> =
  {
    a11y: {
      edits: {
        'docs/agents/resilience.md': [
          ' Rule AINC-02 of `docs/agents/accessibility.md` adds a test for each defect that a user reports.',
        ],
        'docs/agents/security.md': [
          [
            /are in the section "The three layers" of .*/u,
            'are impossible, proven, and attested. The word `pending` marks a rule that has no full test.',
          ],
          ' rule ATT-04 of `docs/agents/accessibility.md`.',
        ],
        'eslint-rules/resilienceConfig.js': [
          /^import .* from '\.\/accessibilityConfig\.js'\n/mu,
          /,\s*\.\.\.a11y(?:Primitive)?Sinks\b/gu,
        ],
        'eslint.config.js': [
          /^import \{\n {2}a11yBlocks,[^}]*\} from .*\n/mu,
          '  ...a11yBlocks,\n',
          /,\s*\.\.\.a11y(?:Primitive)?Sinks\b/gu,
        ],
        'scripts/tokensCss.test.ts': [['a11y/tokens.yaml', 'tokens.yaml']],
        'scripts/tokensCss.ts': [['a11y/tokens.yaml', 'tokens.yaml']],
      },
      moves: [
        {
          from: 'a11y/tokens.yaml',
          header:
            '# The one place that holds a color. scripts/tokensCss.ts writes each theme to the CSS.\n',
          to: 'tokens.yaml',
        },
      ],
      paths: [
        '.github/workflows/accessibility.yml',
        'a11y',
        'docs/agents/accessibility.md',
        'e2e/axe.e2e.ts',
        'e2e/fuzz.e2e.ts',
        'e2e/golden.e2e.ts',
        'eslint-rules/accessibilityConfig.js',
        'scripts/a11y',
        'scripts/accessibility.ts',
      ],
      word: 'accessibility',
    },
    bundle: {
      edits: {
        '.githooks/pre-push': ['FAIL-03: '],
        'CLAUDE.md': ['`pnpm bundle:write`, '],
        'docs/agents/security.md': [
          ' The rules of this section apply to this file and to `docs/agents/bundle.md`.',
          / and `pnpm bundle:attest`/gu,
        ],
        'eslint.config.js': [
          "import { bundleBlocks } from './eslint-rules/bundleConfig.js'\n",
          '  ...bundleBlocks,\n',
        ],
        'scripts/build.ts': [["'bundle/policy.yaml'", "'build.yaml'"]],
        'scripts/prepr.ts': [/^ {2}\/\/ The write goes first, .*\n/mu],
        'vite.config.ts': [
          "import { bundleModules } from './scripts/bundle/viteBuild.ts'\n",
          '    bundleModules(),\n',
        ],
      },
      moves: [
        {
          from: 'bundle/policy.yaml',
          header:
            '# The settings of the Vite build. scripts/build.ts reads them.\n',
          key: 'build',
          to: 'build.yaml',
        },
      ],
      paths: [
        '.github/workflows/bundle.yml',
        'bundle',
        'docs/agents/bundle.md',
        'eslint-rules/bundleConfig.js',
        'scripts/bundle',
        'scripts/bundle.ts',
      ],
      word: 'bundle',
    },
    exposure: {
      edits: {
        '.claude/settings.json': [
          /,\n {10}\{\n[^}]*exposureExplainGate\.py[^}]*\}/gu,
        ],
        'docs/agents/security.md': [/^- \*\*CODE-04 .*\n/mu],
        'scripts/routes.test.ts': [", 'exposure'"],
        'vite.config.ts': [
          "import { exposurePreview } from './scripts/exposure/previewAdapter.ts'\n",
          '    exposurePreview(),\n',
        ],
      },
      moves: [],
      paths: [
        '.claude/hooks/exposureExplainGate.py',
        '.claude/hooks/exposureExplainGate_test.py',
        '.github/workflows/exposure.yml',
        'docs/agents/exposure.md',
        'e2e/exposure.e2e.ts',
        'exposure',
        'scripts/exposure',
        'scripts/exposure.ts',
      ],
      word: 'exposure',
    },
    resilience: {
      edits: {
        'docs/agents/bundle.md': [
          ' Each record of `resilience/routes.yaml` has one record in `routes`.',
        ],
        'docs/agents/timing.md': [
          ', because the fault suite of `docs/agents/resilience.md` asserts the core text of each route',
        ],
        'eslint.config.js': [
          /^import \{\n {2}allowSignInLibraries,[^}]*\} from .*\n/mu,
          /,\s*\.\.\.resilienceSinks\b/gu,
          ["['error', ...infrastructureSinks]", "'off'"],
          [
            '  ...resilienceBlocks,\n',
            "  { files: ['src/shared/ui/boundary.tsx'], rules: { 'react/no-set-state': 'off' } },\n  { files: ['src/shared/infrastructure/report.ts'], rules: { 'no-console': 'off' } },\n",
          ],
          ['const blocks = ts.config(', 'export default ts.config('],
          '\nexport default allowSignInLibraries(blocks, signInLibraries)\n',
        ],
      },
      moves: [],
      paths: [
        '.github/workflows/resilience.yml',
        'docs/agents/resilience.md',
        'e2e/fault.e2e.ts',
        'eslint-rules/mustUseResult.js',
        'eslint-rules/requireBoundary.js',
        'eslint-rules/requireFetchTimeout.js',
        'eslint-rules/requireFetchTimeout.test.js',
        'eslint-rules/resilienceConfig.js',
        'eslint-rules/resilienceConfig.test.js',
        'resilience',
        'scripts/resilience',
        'scripts/resilience.ts',
      ],
      word: 'resilience',
    },
    security: {
      edits: {
        '.claude/hooks/mergeGate.py': [
          'Rule REPO-02 in docs/agents/security.md. ',
          'REPO-02: ',
        ],
        '.claude/settings.json': [
          / {4}"Stop": \[\n[^\]]*signInGate\.py[^\]]*\]\n {6}\}\n {4}\],\n/u,
        ],
        '.githooks/pre-commit': [/^mise exec -- gitleaks .*\n/mu],
        '.githooks/pre-push': [
          /^# No source gives this value for the commit cap\.\n.*\n/mu,
          / {2}if \[ "\$remote_sha" = "\$ZERO" \]; then\n[\s\S]*?\n {2}done\n/u,
          ['remote_ref remote_sha <<<', 'remote_ref _ <<<'],
          'REPO-01: ',
          'HPT-05: ',
        ],
        '.github/workflows/ci.yml': [' aqua:gitleaks/gitleaks'],
        'docs/agents/accessibility.md': [
          / The step `Pull request rules` of .*? in CI\./u,
        ],
        'docs/agents/bundle.md': [
          ' the record and the fixed version of each dependency. It also owns',
          ' Rule CODE-08 of `docs/agents/security.md` holds for the build too.',
          /^Rules DEP-01 and DEP-15 .*\n\n/mu,
          ' Rule CODE-02 of `docs/agents/security.md` refuses `eval` and `new Function`.',
        ],
        'docs/agents/exposure.md': [
          / It owns the secrets of the source tree .*/u,
          / The step `Pull request rules` of .*? in CI\./u,
        ],
        'docs/agents/resilience.md': [
          [' rule CODE-05 of the security rules. A parser', ' a parser'],
          ['The sign-in names the safe', 'The first message names the safe'],
          / The step `Pull request rules` of .*? in CI\./u,
        ],
        'docs/agents/security.md': [
          [
            /^# Security pipeline\n[\s\S]*?(?=^## )/mu,
            '# Shared rules\n\nThis file holds the rules that each pipeline uses. The project has no security pipeline.\n\n',
          ],
          ['`security/deviations.yaml`', 'the file of `deviation.file`'],
          /^- \*\*REPO-0[345] .*\n/gmu,
          // The sections that no other pipeline names. The numbers of the other sections stay.
          /^## (?:The sign-in|[13-9]|Sources)\b[\s\S]*?(?=^## |(?![\s\S]))/gmu,
        ],
        'docs/agents/timing.md': [
          / The step `Pull request rules` of .*? in CI\./u,
        ],
        'eslint-rules/bundleConfig.js': [
          ' Rule CODE-02 of docs/agents/security.md refuses eval.',
        ],
        'eslint-rules/resilienceConfig.js': [
          "import { securitySinks } from './securityConfig.js'\n",
          /,\s*\.\.\.securitySinks\b/gu,
        ],
        'eslint.config.js': [
          "import { securityBlocks, securitySinks } from './eslint-rules/securityConfig.js'\n",
          '  ...securityBlocks,\n',
          /,\s*\.\.\.securitySinks\b/gu,
        ],
        'package.json': ['    "stops": "node scripts/stops.ts",\n'],
        'README.md': [
          ['These three steps', 'These two steps'],
          [/^2\. Turn on commit signing [\s\S]*?^3\. /mu, '2. '],
        ],
      },
      moves: [],
      paths: [
        '.claude/hooks/signInGate.py',
        '.claude/hooks/signInGate_test.py',
        '.github/workflows/security.yml',
        'eslint-rules/noFlagGroup.js',
        'eslint-rules/noFlagGroup.test.js',
        'eslint-rules/securityConfig.js',
        'knip.json',
        'osv-scanner.toml',
        'scripts/environmentSinks.test.ts',
        'scripts/namedChecks.test.ts',
        'scripts/namedChecks.ts',
        'scripts/security',
        'scripts/security.ts',
        'scripts/stops.ts',
        'security',
      ],
      word: 'security',
    },
    timing: {
      edits: {
        'docs/agents/accessibility.md': [/^- \*\*MOT-08 .*\n/mu],
        'scripts/routes.test.ts': [
          "'timing', ",
          ['scripts/timing.ts', 'scripts/exposure.ts'],
          ['fails the timing policy', 'fails the exposure policy'],
        ],
      },
      moves: [],
      paths: [
        '.github/workflows/timing.yml',
        'docs/agents/timing.md',
        'e2e/timing.e2e.ts',
        'scripts/timing',
        'scripts/timing.ts',
        'timing',
      ],
      word: 'timing',
    },
  }

const EACH = Object.keys(PIPELINE_FILES)

// Each file here stays until the last pipeline of its list leaves.
export const SHARED_FILES: Record<string, string[]> = {
  'docs/agents/security.md': EACH,
  'scripts/assetHash.ts': ['bundle', 'exposure'],
  'scripts/attest.ts': ['bundle', 'security'],
  'scripts/attestChecks.test.ts': ['a11y', 'bundle', 'security'],
  'scripts/attestChecks.ts': ['a11y', 'bundle', 'security'],
  'scripts/gateChecks.test.ts': ['bundle', 'exposure', 'timing'],
  'scripts/gateChecks.ts': ['bundle', 'exposure', 'timing'],
  'scripts/routes.test.ts': ['exposure', 'timing'],
  'scripts/stopChecks.test.ts': ['bundle', 'security'],
  'scripts/stopChecks.ts': ['bundle', 'security'],
  'scripts/suite.ts': ['a11y', 'exposure', 'resilience', 'timing'],
}

// The npm packages and the mise tools of the pipelines, with the same rule.
export const SHARED_PACKAGES: Record<string, string[]> = {
  '@axe-core/playwright': ['a11y'],
  '@guidepup/virtual-screen-reader': ['a11y'],
  'axe-core': ['a11y'],
  'colorjs.io': ['a11y'],
  'eslint-plugin-jsx-a11y': ['a11y'],
  'eslint-plugin-no-unsanitized': ['security'],
  'eslint-plugin-security': ['security'],
  'html-validate': ['a11y'],
  knip: ['security'],
  'smol-toml': ['security'],
}

export const SHARED_TOOLS: Record<string, string[]> = {
  'aqua:gitleaks/gitleaks': ['exposure', 'security'],
  'aqua:google/osv-scanner': ['security'],
  'aqua:rhysd/actionlint': ['security'],
  'aqua:suzuki-shunsuke/pinact': ['security'],
  'github:zizmorcore/zizmor': ['security'],
}
