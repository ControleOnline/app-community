function validateDevApiTarget({domain, api, socket}) {
  if (String(domain || '').replace(/\/$/, '') !== 'https://dev.controleonline.com') return;
  if (String(api || '').replace(/\/$/, '') !== 'https://d.controleonline.com' ||
      String(socket || '').replace(/\/$/, '') !== 'wss://wss.d.controleonline.com') {
    throw new Error('Dev export requires d.controleonline.com for the API and wss.d.controleonline.com for the WebSocket');
  }
}
if (require.main === module) {
  validateDevApiTarget({domain: process.env.DEPLOY_DOMAIN, api: process.env.DEPLOY_API, socket: process.env.DEPLOY_SOCKET});
}
module.exports = {validateDevApiTarget};
