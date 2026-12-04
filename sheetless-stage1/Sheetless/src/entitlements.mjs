// Shared entitlements helpers for Self vs Team account gating (Node + Browser).

export const TEAM_FEATURES = Object.freeze({
  'team.workspace': 'Team workspace and member management',
  'team.invite': 'Team invitations and shared library',
  'calling.host': 'Host live team call rooms',
  'calling.join': 'Join live team call rooms',
  'present.broadcast': 'Live presenter broadcast to team'
});

export function normalizeAccountType(raw, { defaultType = 'self' } = {}) {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'team' || val === 'pro' || val === 'enterprise') return 'team';
  if (val === 'self' || val === 'personal' || val === 'free') return 'self';
  return defaultType;
}

export function entitlementsFor(accountType) {
  const tier = normalizeAccountType(accountType);
  const isTeam = tier === 'team';
  return {
    accountType: tier,
    label: isTeam ? 'Team account' : 'Self account',
    features: {
      'team.workspace': isTeam,
      'team.invite': isTeam,
      'calling.host': isTeam,
      'calling.join': isTeam,
      'present.broadcast': isTeam
    }
  };
}

export function hasEntitlement(accountType, featureKey) {
  if (!featureKey || !Object.hasOwn(TEAM_FEATURES, featureKey)) return true;
  return entitlementsFor(accountType).features[featureKey] === true;
}
