function validateDevApiTarget({domain, api, socket}) {
  if (String(domain || '').replace(/\/$/, '') !== 'https://dev.controleonline.com') return;
  // An empty socket is allowed: realtime by Firebase only after the WebSocket shutdown (app-community#2436).
  const socketUrl = String(socket || '').trim().replace(/\/$/, '');
  if (String(api || '').replace(/\/$/, '') !== 'https://d.controleonline.com' ||
      (socketUrl !== '' && socketUrl !== 'wss://wss.d.controleonline.com')) {
    throw new Error('Dev export requires d.controleonline.com for the API and wss.d.controleonline.com for the WebSocket');
  }
}
if (require.main === module) {
  validateDevApiTarget({domain: process.env.DEPLOY_DOMAIN, api: process.env.DEPLOY_API, socket: process.env.DEPLOY_SOCKET});
}
module.exports = {validateDevApiTarget};
