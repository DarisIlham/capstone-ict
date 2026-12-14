import { IS_PRODUCTION } from "../config/security.js";

export const SESSION_COOKIE_NAME = "soc_session";
export const CSRF_COOKIE_NAME = "soc_csrf";

function cookieOptions() {
  return {
    path: "/",
    sameSite: IS_PRODUCTION ? "none" : "lax",
    secure: IS_PRODUCTION,
  };
}

export function setAuthCookies(res, { token, csrfToken, expiresAt, rememberMe }) {
  const maxAge = Math.max(0, expiresAt - Date.now());
  const sessionOptions = { ...cookieOptions(), httpOnly: true };
  const csrfOptions = { ...cookieOptions(), httpOnly: false };

  if (rememberMe) {
    sessionOptions.maxAge = maxAge;
    csrfOptions.maxAge = maxAge;
  }

  res.cookie(SESSION_COOKIE_NAME, token, sessionOptions);
  res.cookie(CSRF_COOKIE_NAME, csrfToken, csrfOptions);
}

export function clearAuthCookies(res) {
  res.clearCookie(SESSION_COOKIE_NAME, { ...cookieOptions(), httpOnly: true });
  res.clearCookie(CSRF_COOKIE_NAME, { ...cookieOptions(), httpOnly: false });
}