import axios from 'axios';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';

const api = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function getErrorMessage(error, fallback = 'An unexpected error occurred.') {
  if (error?.response?.data?.detail) {
    const detail = error.response.data.detail;
    return typeof detail === 'string' ? detail : JSON.stringify(detail);
  }
  if (error?.code === 'ECONNABORTED') {
    return 'Request timed out waiting for the backend. Please try again.';
  }
  if (error?.message === 'Network Error') {
    return `Cannot reach FastAPI backend at ${BASE_URL}. Verify the server is running.`;
  }
  return error?.message || fallback;
}

export default api;
