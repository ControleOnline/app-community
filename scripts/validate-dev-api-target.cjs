function validateDevApiTarget({domain, api}) {
  if (String(domain || '').replace(/\/$/, '') !== 'https://dev.controleonline.com') return;
  if (String(api || '').replace(/\/$/, '') !== 'https://d.controleonline.com') {
    throw new Error('Dev export requires d.controleonline.com for the API');
  }
}
if (require.main === module) {
  validateDevApiTarget({domain: process.env.DEPLOY_DOMAIN, api: process.env.DEPLOY_API});
}
module.exports = {validateDevApiTarget};
