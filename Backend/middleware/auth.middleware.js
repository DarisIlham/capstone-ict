import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import pool from "../config/pg.js";
import { JWT_SECRET } from "../config/security.js";
import { isTokenRevoked } from "../services/tokenRevocationService.js";
import { clearAuthCookies, CSRF_COOKIE_NAME, SESSION_COOKIE_NAME } from "../utils/authCookies.js";

function wibDayStart(nowMs) {
  const WIB_OFFSET = 7 * 3600 * 1000;
  const DAY = 24 * 3600 * 1000;
  return Math.floor((nowMs + WIB_OFFSET) / DAY) * DAY - WIB_OFFSET;
}

function readCookie(req, name) {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;

  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    const value = part.slice(separator + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }

  return null;
}

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left || ""));
  const rightBuffer = Buffer.from(String(right || ""));
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

export function createVerifyToken({ userPool = pool, secret = JWT_SECRET, checkTokenRevoked = isTokenRevoked } = {}) {
  return async (req, res, next) => {
    try {
    const token = readCookie(req, SESSION_COOKIE_NAME);
    if (!token) {
      return res
        .status(401)
        .json({ message: "No token, authorization denied" });
    }

    // Verify token
    const decoded = jwt.verify(token, secret);
    if (!decoded) {
      return res.status(401).json({ message: "Invalid token format" });
    }
    if (await checkTokenRevoked(token)) {
      return res.status(401).json({ message: "Token has been revoked" });
    }

    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      const csrfCookie = readCookie(req, CSRF_COOKIE_NAME);
      const csrfHeader = req.get("X-CSRF-Token");
      if (
        !decoded.csrfToken ||
        !safeEqual(csrfCookie, decoded.csrfToken) ||
        !safeEqual(csrfHeader, decoded.csrfToken)
      ) {
        return res.status(403).json({ message: "CSRF validation failed" });
      }
    }

    if (decoded.loginAt && Number(decoded.loginAt) < wibDayStart(Date.now())) {
      clearAuthCookies(res);
      return res.status(401).json({ message: "Session expired at midnight, please login again" });
    }

    const userId = decoded.userId || decoded.id;
    const userEmail = decoded.email;

    if (!userId && !userEmail) {
      return res.status(401).json({ message: "Invalid token format" });
    }

    // Support legacy tokens that only stored email without userId.
    const q = userId
      ? 'SELECT * FROM users WHERE id = $1 LIMIT 1'
      : 'SELECT * FROM users WHERE email = $1 LIMIT 1';
    const r = await userPool.query(q, [userId || userEmail]);
    if (!r || !r.rows || r.rows.length === 0) {
      return res.status(401).json({ message: "User not found" });
    }
    const row = r.rows[0];
    const status = row.status || "active";
    if (status !== "active") {
      return res.status(403).json({ message: "Account is not active" });
    }

    // Password reset and administrator changes already update `updated_at`.
    // Tokens issued by this version carry `loginAt`, so reject a token that
    // predates a security-relevant account update without a schema migration.
    const loginAt = Number(decoded.loginAt);
    const updatedAt = new Date(row.updated_at).getTime();
    if (Number.isFinite(loginAt) && Number.isFinite(updatedAt) && loginAt < updatedAt) {
      return res.status(401).json({ message: "Session has been invalidated. Please login again" });
    }
    const user = {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
      status,
    };
    // Attach user to request
    req.user = user;
    req.authToken = token;
    req.authClaims = decoded;
    next();
    } catch (error) {
      if (error.name === "TokenExpiredError") {
        return res.status(401).json({ message: "Token has expired" });
      }
      if (error.name === "JsonWebTokenError") {
        return res.status(401).json({ message: "Invalid token" });
      }
      res.status(500).json({ message: "Server error" });
    }
  }
}

export const verifyToken = createVerifyToken();

/**
 * Middleware untuk mengecek apakah user memiliki role tertentu
 * @param {string|string[]} allowedRoles - Role yang diperbolehkan
 * @returns {Function} Middleware function
 */
export const requireRole = (allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: "User not authenticated" });
    }

    const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Only ${roles.join(", ")} can access this endpoint`,
      });
    }

    next();
  };
};
