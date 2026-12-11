/* Optional Live Firebase + Razorpay Integration Adapter */
(function (global) {
  'use strict';

  const CONFIG_KEY = 'mce_turf_live_config_v1';

  const DEFAULT_CONFIG = {
    enabled: false,
    firebaseConfig: {
      apiKey: '',
      authDomain: '',
      projectId: '',
      storageBucket: '',
      messagingSenderId: '',
      appId: ''
    },
    functionsBaseUrl: '',
    razorpayKeyId: ''
  };

  function getConfig() {
    try {
      const raw = localStorage.getItem(CONFIG_KEY);
      if (!raw) return { ...DEFAULT_CONFIG };
      return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
    } catch (_) {
      return { ...DEFAULT_CONFIG };
    }
  }

  function saveConfig(cfg) {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg));
  }

  function isLiveConfigured() {
    const cfg = getConfig();
    return Boolean(cfg.enabled && cfg.firebaseConfig && cfg.firebaseConfig.projectId && cfg.functionsBaseUrl);
  }

  async function callCloudFunction(name, payload, idToken) {
    const cfg = getConfig();
    if (!cfg.functionsBaseUrl) {
      throw new Error('Firebase Cloud Functions URL is not configured.');
    }
    const resp = await fetch(`${cfg.functionsBaseUrl.replace(/\/$/, '')}/${name}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {})
      },
      body: JSON.stringify(payload || {})
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || `Cloud Function ${name} failed (${resp.status})`);
    }
    return data;
  }

  global.MCEFirebaseAdapter = {
    getConfig,
    saveConfig,
    isLiveConfigured,
    callCloudFunction
  };
})(window);
