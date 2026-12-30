// On Act is free to download with some paid features (the only freemium app). Every feature
// gate goes through here so the future subscription only has to supply the entitlement list.
export const ACT_FEATURES = Object.freeze({
  weight: 'free',
  activity: 'free',
  appointments: 'free',
  deviceSync: 'free',
  bodyComposition: 'premium',
  sleepInsights: 'premium',
});

export const isPremiumFeature = feature => ACT_FEATURES[feature] === 'premium';

export const isFeatureEnabled = (feature, entitlements = []) =>
  Object.hasOwn(ACT_FEATURES, feature) && (!isPremiumFeature(feature) || entitlements.includes(feature));
