#!/usr/bin/env node
// Prints the Cloudflare Pages PATCH body that points a project at the shared
// build (app-community#2142). The Cloudflare token only works from
// gateway-oracle, which has no node, so the body is piped to curl there:
//   node scripts/web-build/cloudflare-pages-config.cjs app-staging | ssh gateway-oracle \
//     'curl -s -X PATCH -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: application/json" \
//      --data @- https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/pages/projects/app-staging'
// Apply it only after the branch the project builds contains scripts/web-build.
const manifest = require('./cloudflare-pages-projects.json');

function pagesConfig(project) {
  const site = manifest.projects[project];
  if (!site) throw new Error(`Unknown Pages project "${project}" (known: ${Object.keys(manifest.projects).join(', ')})`);
  const {branch, ...siteVars} = site;
  const vars = {...manifest.env_vars, ...siteVars};
  const envVars = Object.fromEntries(Object.entries(vars).map(([name, value]) => [name, {type: 'plain_text', value: String(value)}]));
  return {
    production_branch: branch,
    build_config: {build_command: manifest.build_command, destination_dir: manifest.destination_dir, root_dir: ''},
    deployment_configs: {production: {env_vars: envVars}, preview: {env_vars: envVars}},
  };
}

if (require.main === module) {
  try {
    process.stdout.write(JSON.stringify(pagesConfig(process.argv[2])) + '\n');
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

module.exports = {pagesConfig};
