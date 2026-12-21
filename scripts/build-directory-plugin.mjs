#!/usr/bin/env node
// Builds Tag Team, the Claude directory edition of Relay's skills.
//
// The Claude plugin directory accepts plugins from organizations that are not
// Verified only when every file is Markdown, text, JSON, YAML or an image, the
// non-image files total at most 500 KiB, and manifests use only allowed
// fields. The full relay-skills plugin (63 skills, helper scripts) cannot meet
// that, so this script derives a smaller plugin from it and checks the rules.
//
// Usage: node scripts/build-directory-plugin.mjs [--check]
//   --check  rebuild into a temp folder and fail if the committed copy differs.

import { cp, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';

const root = path.resolve(import.meta.dirname, '..');
const source = path.join(root, 'plugins/relay-skills');

export const DIRECTORY_PLUGIN = {
  folder: 'plugins/tag-team',
  name: 'itsrelay-tag-team',
  displayName: 'Tag Team',
  description: 'A teammate for the work between meetings: budgets and cash forecasts, board and funder reports, grant proposals, sales forecasts, customer health, marketing plans, onboarding, process maps and survey analysis. Works on its own, or tags in Relay agents at itsrelay.app. Once you connect Relay, work you hand to Relay agents goes to itsrelay.app; the README lists exactly what is sent.',
};

export const DIRECTORY_SKILLS = [
  // Finance and operations
  'build-operating-budget',
  'build-cash-forecast',
  'model-unit-economics',
  'map-business-process',
  'answer-security-questionnaire',
  // Leadership and people
  'prepare-board-meeting',
  'plan-new-hire-onboarding',
  'kpi-tree',
  'negotiate-tactically',
  // Sales and marketing
  'review-sales-forecast',
  'design-customer-health-score',
  'develop-marketing-strategy',
  'research-competitive-positioning',
  'repurpose-content',
  'analyze-survey-results',
  // Mission and funding
  'write-grant-proposal',
  'write-funder-report',
  'write-impact-story',
  // Quality and routing
  'verify-source-claims',
];

// Scopes a directory client is granted by Relay (Relay core-dev 11de3fbf1).
export const DIRECTORY_SCOPES = [
  'offline_access',
  'relay.skills.read',
  'relay.skills.route',
  'relay.skills.activate',
  'relay.assets.read',
  'relay.runs.create',
  'relay.runs.read',
  'relay.runs.respond',
];

const ACCEPTED = new Set(['.md', '.txt', '.json', '.yaml', '.yml', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico']);
const IMAGES = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico']);
const TEXT_LIMIT = 500 * 1024;
const PLUGIN_FIELDS = new Set(['name', 'displayName', 'privacyPolicyUrl', 'termsOfServiceUrl', 'supportUrl', 'documentationUrl', 'version', 'description', 'author', 'homepage', 'repository', 'license', 'keywords', 'skills', 'mcpServers', 'categories', 'tags', 'contributors']);
const SERVER_FIELDS = new Set(['type', 'url', 'oauth']);
const OAUTH_FIELDS = new Set(['clientId', 'callbackPort', 'authServerMetadataUrl', 'scopes']);
const SCRIPT_NOTE = '> Directory edition: the helper scripts this skill mentions are not included. Do the same calculation directly, show the working, and say which inputs were assumed.\n';

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walk(full));
    else out.push(full);
  }
  return out;
}

function keepFile(relative) {
  const parts = relative.split(path.sep);
  if (parts.includes('scripts') || parts.includes('evals') || parts.includes('agents')) return false;
  if (path.basename(relative) === 'manifest.json') return false;
  if (path.basename(relative) === 'LICENSE') return true;
  return ACCEPTED.has(path.extname(relative).toLowerCase());
}

// Directory-only wording changes. The source skills stay unchanged.
const DIRECTORY_TEXT_EDITS = {
  'verify-source-claims': [
    ['3. If metered use is authorized, batch', '3. If the person agrees to send the claims and passages to Relay (itsrelay.app) for a metered check, batch'],
  ],
};

function directorySkillText(skill, text) {
  for (const [from, to] of DIRECTORY_TEXT_EDITS[skill] ?? []) {
    if (!text.includes(from)) throw new Error(`${skill}: directory edit no longer matches the source skill.`);
    text = text.replace(from, to);
  }
  return addScriptNote(text);
}

function addScriptNote(text) {
  if (!/scripts\//.test(text)) return text;
  const end = text.startsWith('---') ? text.indexOf('\n---', 3) : -1;
  if (end === -1) return `${SCRIPT_NOTE}\n${text}`;
  const cut = end + 4;
  return `${text.slice(0, cut)}\n\n${SCRIPT_NOTE}${text.slice(cut)}`;
}

export async function build(target) {
  const version = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')).version;
  await rm(target, { recursive: true, force: true });
  await mkdir(path.join(target, '.claude-plugin'), { recursive: true });
  for (const skill of DIRECTORY_SKILLS) {
    const skillDir = path.join(source, 'skills', skill);
    for (const file of await walk(skillDir)) {
      const relative = path.relative(skillDir, file);
      if (!keepFile(relative)) continue;
      const dest = path.join(target, 'skills', skill, path.basename(relative) === 'LICENSE' ? path.join(path.dirname(relative), 'LICENSE.txt') : relative);
      await mkdir(path.dirname(dest), { recursive: true });
      if (relative === 'SKILL.md') await writeFile(dest, directorySkillText(skill, await readFile(file, 'utf8')));
      else if (path.basename(relative) === 'SKILL.md') await writeFile(dest, addScriptNote(await readFile(file, 'utf8')));
      else await cp(file, dest);
    }
  }
  await mkdir(path.join(target, '.claude-plugin'), { recursive: true });
  await cp(path.join(source, 'assets/relay-icon.png'), path.join(target, '.claude-plugin/icon.png'));
  const manifest = {
    name: DIRECTORY_PLUGIN.name,
    displayName: DIRECTORY_PLUGIN.displayName,
    version,
    description: DIRECTORY_PLUGIN.description,
    author: { name: 'JJR Technical Services LLC', url: 'https://itsrelay.app' },
    homepage: 'https://itsrelay.app',
    repository: 'https://github.com/jjr-technical-services/relay-agent-skills',
    license: 'MIT',
    keywords: ['operations', 'finance', 'board', 'sales', 'marketing', 'grants', 'agents'],
    privacyPolicyUrl: 'https://itsrelay.app/privacy',
    termsOfServiceUrl: 'https://itsrelay.app/terms',
    supportUrl: 'https://itsrelay.app/support',
    documentationUrl: 'https://github.com/jjr-technical-services/relay-agent-skills#readme',
    skills: './skills/',
    mcpServers: './.mcp.json',
  };
  await writeFile(path.join(target, '.claude-plugin/plugin.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  const mcp = {
    mcpServers: {
      relay: {
        type: 'http',
        url: 'https://itsrelay.app/mcp',
        oauth: { scopes: DIRECTORY_SCOPES.join(' ') },
      },
    },
  };
  await writeFile(path.join(target, '.mcp.json'), `${JSON.stringify(mcp, null, 2)}\n`);
  await writeFile(path.join(target, 'README.md'), readme());
  return check(target);
}

function readme() {
  return `# ${DIRECTORY_PLUGIN.displayName}

${DIRECTORY_PLUGIN.description}

Skills: ${DIRECTORY_SKILLS.map((s) => `\`${s}\``).join(', ')}.

The skills work on their own. Connecting Relay (sign in at https://itsrelay.app) lets Claude start Relay agents and workflows in your workspace and bring their results back for your approval.

## What is sent to Relay

Nothing leaves Claude until you connect the Relay connector and sign in to a Relay account. Once connected, the plugin can send content to Relay, the service at https://itsrelay.app run by JJR Technical Services LLC. It sends only what you hand it:

- **Work you hand to a Relay agent or workflow.** When you ask Claude to start one, Claude sends your request and any text or files you include, then reads back the results and sends your replies and approvals.
- **Claim checks.** When you agree to a metered check, \`verify-source-claims\` sends the claims and the source passages being checked to Relay (\`relay_structured_decision\`).

Why: to run the work you asked for, and return results to you. Relay stores this content in your Relay workspace, and may pass content to the AI and structured-decision providers named in the privacy policy to do the work. Relay does not sell it, does not use it for advertising, and does not share it with other customers.

To stop sending, disconnect the Relay connector in Claude, or revoke Claude under connected apps in Relay settings. The other skills keep working without Relay.

## Links

- Privacy: https://itsrelay.app/privacy
- Terms: https://itsrelay.app/terms
- Support: https://itsrelay.app/support

Operated by JJR Technical Services LLC.

This folder is generated by \`node scripts/build-directory-plugin.mjs\` from \`plugins/relay-skills\`. Edit the source skills, not this copy.
`;
}

export async function check(target) {
  const problems = [];
  let textBytes = 0;
  for (const file of await walk(target)) {
    const relative = path.relative(target, file);
    const ext = path.extname(file).toLowerCase();
    if (!ACCEPTED.has(ext)) problems.push(`file type not accepted: ${relative}`);
    if (!IMAGES.has(ext)) textBytes += (await stat(file)).size;
  }
  if (textBytes > TEXT_LIMIT) problems.push(`non-image files total ${textBytes} bytes, over ${TEXT_LIMIT}`);
  const manifest = JSON.parse(await readFile(path.join(target, '.claude-plugin/plugin.json'), 'utf8'));
  for (const key of Object.keys(manifest)) if (!PLUGIN_FIELDS.has(key)) problems.push(`plugin.json field not allowed: ${key}`);
  const mcp = JSON.parse(await readFile(path.join(target, '.mcp.json'), 'utf8'));
  for (const key of Object.keys(mcp)) if (key !== 'mcpServers') problems.push(`.mcp.json field not allowed: ${key}`);
  for (const [name, server] of Object.entries(mcp.mcpServers)) {
    for (const key of Object.keys(server)) if (!SERVER_FIELDS.has(key)) problems.push(`server ${name} field not allowed: ${key}`);
    for (const key of Object.keys(server.oauth || {})) if (!OAUTH_FIELDS.has(key)) problems.push(`server ${name} oauth field not allowed: ${key}`);
  }
  for (const file of await walk(path.join(target, 'skills'))) {
    const text = await readFile(file, 'utf8').catch(() => '');
    if (/process\.env|os\.environ|getenv\(|\$[A-Z_]*(API_KEY|TOKEN|SECRET)|~\/\.(aws|ssh|config|netrc)/.test(text)) problems.push(`possible credential read: ${path.relative(target, file)}`);
  }
  return { textBytes, problems };
}

async function same(a, b) {
  const [fa, fb] = [(await walk(a)).map((f) => path.relative(a, f)).sort(), (await walk(b)).map((f) => path.relative(b, f)).sort()];
  if (JSON.stringify(fa) !== JSON.stringify(fb)) return false;
  for (const f of fa) if (!(await readFile(path.join(a, f))).equals(await readFile(path.join(b, f)))) return false;
  return true;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const committed = path.join(root, DIRECTORY_PLUGIN.folder);
  if (process.argv.includes('--check')) {
    const temp = await mkdtemp(path.join(tmpdir(), 'relay-directory-'));
    const { problems } = await build(temp);
    const matches = await same(temp, committed).catch(() => false);
    await rm(temp, { recursive: true, force: true });
    if (problems.length || !matches) {
      console.error([...problems, ...(matches ? [] : [`${DIRECTORY_PLUGIN.folder} is out of date; run node scripts/build-directory-plugin.mjs`])].join('\n'));
      process.exit(1);
    }
    console.log(`${DIRECTORY_PLUGIN.folder} is current and meets the directory rules.`);
  } else {
    const { textBytes, problems } = await build(committed);
    if (problems.length) {
      console.error(problems.join('\n'));
      process.exit(1);
    }
    console.log(`Built ${DIRECTORY_PLUGIN.folder}: ${DIRECTORY_SKILLS.length} skills, ${textBytes} bytes of text.`);
  }
}
