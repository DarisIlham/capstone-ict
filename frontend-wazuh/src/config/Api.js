import axios from "axios";

const HOST = import.meta.env.VITE_HOST;
const API_PORT = import.meta.env.VITE_API_PORT;
const SOCKET_PORT = import.meta.env.VITE_SOCKET_PORT;

const APP_BASE_PATH =
  import.meta.env.BASE_URL && import.meta.env.BASE_URL !== "/"
    ? import.meta.env.BASE_URL.replace(/\/$/, "")
    : "";

export const API_BASE_URL = `${window.location.origin}${APP_BASE_PATH}`;
export const SOCKET_URL = `http://${HOST}:${SOCKET_PORT}`;
export const LOGIN_PATH = `${APP_BASE_PATH}/login`;

export const getCsrfToken = () => {
  try {
    const cookie = document.cookie
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith("soc_csrf="));
    return cookie ? decodeURIComponent(cookie.slice("soc_csrf=".length)) : "";
  } catch {
    return "";
  }
};
const API = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

// Add credentials and CSRF protection to API requests.
API.interceptors.request.use(
  (config) => {
    const method = String(config.method || "get").toUpperCase();
    if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
      const csrfToken = getCsrfToken();
      if (csrfToken) config.headers["X-CSRF-Token"] = csrfToken;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Add response interceptor to handle errors
API.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Token expired, clear and redirect to login
      try {
        localStorage.removeItem("token");
        localStorage.removeItem("user");
        sessionStorage.removeItem("token");
        sessionStorage.removeItem("user");
      } catch {
        // abaikan
      }
      if (window.location.pathname !== LOGIN_PATH) {
        window.location.replace(LOGIN_PATH);
      }
    }
    return Promise.reject(error);
  }
);

export default API;
