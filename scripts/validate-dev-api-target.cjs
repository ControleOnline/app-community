function validateDevApiTarget({domain, api, socket}) {
  if (String(domain || '').replace(/\/$/, '') !== 'https://dev.controleonline.com') return;
  if (String(api || '').replace(/\/$/, '') !== 'https://d.controleonline.com' ||
      String(socket || '').replace(/\/$/, '') !== 'wss://d.controleonline.com') {
    throw new Error('Dev export requires d.controleonline.com for API and WebSocket');
  }
}
if (require.main === module) {
  validateDevApiTarget({domain: process.env.DEPLOY_DOMAIN, api: process.env.DEPLOY_API, socket: process.env.DEPLOY_SOCKET});
}
module.exports = {validateDevApiTarget};
