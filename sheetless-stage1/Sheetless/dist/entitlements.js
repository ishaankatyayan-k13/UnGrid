'use strict';
(() => {
  const TEAM_FEATURES = {
    'team.workspace': 'Team workspace and member management',
    'team.invite': 'Team invitations and shared library',
    'calling.host': 'Host live team call rooms',
    'calling.join': 'Join live team call rooms',
    'present.broadcast': 'Live presenter broadcast to team'
  };

  function normalizeAccountType(raw, defaultType = 'self') {
    const val = String(raw || '').trim().toLowerCase();
    if (val === 'team' || val === 'pro' || val === 'enterprise') return 'team';
    if (val === 'self' || val === 'personal' || val === 'free') return 'self';
    return defaultType;
  }

  function getEntitlements(accountType) {
    const tier = normalizeAccountType(accountType, 'self');
    const isTeam = tier === 'team';
    return {
      accountType: tier,
      label: isTeam ? 'Team account' : 'Self account',
      canUse(featureKey) {
        if (!featureKey || !Object.hasOwn(TEAM_FEATURES, featureKey)) return true;
        return isTeam;
      },
      lockReason(featureKey) {
        return this.canUse(featureKey) ? '' : 'Available for Team accounts';
      }
    };
  }

  window.SheetlessEntitlements = {
    TEAM_FEATURES,
    normalizeAccountType,
    getEntitlements
  };
})();
