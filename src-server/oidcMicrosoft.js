import * as client from 'openid-client';
import { getAuthConfig } from './authConfig.js';

let _cachedConfig = null;
let _cachedConfigKey = '';

export async function getMicrosoftOidcConfig() {
  const cfg = getAuthConfig();
  if (!cfg.ssoEnabled) {
    throw new Error('Microsoft SSO is disabled (SSO_ENABLED=false).');
  }
  if (!cfg.msClientId || !cfg.msClientSecret || !cfg.msTenantId || !cfg.msRedirectUri) {
    throw new Error('Microsoft Entra ID SSO is enabled, but MS_CLIENT_ID, MS_CLIENT_SECRET, MS_TENANT_ID, or MS_REDIRECT_URI is not configured.');
  }

  const key = `${cfg.msTenantId}::${cfg.msClientId}::${cfg.msRedirectUri}`;
  if (_cachedConfig && _cachedConfigKey === key) {
    return { oidcConfig: _cachedConfig, authConfig: cfg };
  }

  const issuerUrl = new URL(`https://login.microsoftonline.com/${encodeURIComponent(cfg.msTenantId)}/v2.0`);
  const discovered = await client.discovery(
    issuerUrl,
    cfg.msClientId,
    cfg.msClientSecret
  );

  _cachedConfig = discovered;
  _cachedConfigKey = key;
  return { oidcConfig: discovered, authConfig: cfg };
}

export async function createMicrosoftAuthRequest() {
  const { oidcConfig, authConfig } = await getMicrosoftOidcConfig();
  const codeVerifier = client.randomPKCECodeVerifier();
  const codeChallenge = await client.calculatePKCECodeChallenge(codeVerifier);
  const state = client.randomState();
  const nonce = client.randomNonce();

  const authUrl = client.buildAuthorizationUrl(oidcConfig, {
    redirect_uri: authConfig.msRedirectUri,
    scope: 'openid profile email',
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256'
  });

  return {
    redirectUrl: authUrl.href,
    tx: { state, nonce, codeVerifier }
  };
}

export async function completeMicrosoftCallback(req, tx) {
  const { oidcConfig, authConfig } = await getMicrosoftOidcConfig();
  const callbackUrl = new URL(authConfig.msRedirectUri);
  const rawQueryIndex = (req.originalUrl || req.url || '').indexOf('?');
  if (rawQueryIndex !== -1) {
    callbackUrl.search = (req.originalUrl || req.url).slice(rawQueryIndex);
  }

  const tokens = await client.authorizationCodeGrant(oidcConfig, callbackUrl, {
    pkceCodeVerifier: tx.codeVerifier,
    expectedState: tx.state,
    expectedNonce: tx.nonce
  });

  const claims = tokens.claims();
  if (!claims) {
    throw new Error('No ID token claims returned from Microsoft Entra ID.');
  }

  const email = String(
    claims.email || claims.preferred_username || claims.upn || ''
  ).trim().toLowerCase();

  if (!email || !email.includes('@')) {
    throw new Error('Microsoft ID token did not include a valid user email claim.');
  }

  return {
    email,
    name: String(claims.name || '').trim()
  };
}
