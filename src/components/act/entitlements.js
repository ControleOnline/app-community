// Everything is free for now. Every feature gate goes through here, so a future paid plan only
// has to mark features as 'premium' and supply the entitlement list.
export const ACT_FEATURES = Object.freeze({
  weight: 'free',
  activity: 'free',
  appointments: 'free',
  deviceSync: 'free',
  bodyComposition: 'free',
  sleepInsights: 'free',
});

export const isPremiumFeature = feature => ACT_FEATURES[feature] === 'premium';

export const isFeatureEnabled = (feature, entitlements = []) =>
  Object.hasOwn(ACT_FEATURES, feature) && (!isPremiumFeature(feature) || entitlements.includes(feature));
