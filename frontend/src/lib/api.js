import axios from "axios";

const BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

export const api = axios.create({ baseURL: BASE });

// Attach token to every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("access_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Auto-refresh on 401
api.interceptors.response.use(
  (res) => res,
  async (err) => {
    const original = err.config;
    if (err.response?.status === 401 && !original._retry) {
      original._retry = true;
      const refresh = localStorage.getItem("refresh_token");
      if (refresh) {
        try {
          const { data } = await axios.post(`${BASE}/api/auth/refresh`, {
            refresh_token: refresh,
          });
          localStorage.setItem("access_token",  data.access_token);
          localStorage.setItem("refresh_token", data.refresh_token);
          original.headers.Authorization = `Bearer ${data.access_token}`;
          return api(original);
        } catch {
          localStorage.clear();
          window.location.href = "/";
        }
      }
    }
    return Promise.reject(err);
  }
);

export const authAPI = {
  register:   (body) => api.post("/api/auth/register", body),
  login:      (body) => api.post("/api/auth/login", body),
  me:         ()     => api.get("/api/auth/me"),
  onboarding: ()     => api.get("/api/auth/onboarding"),
  changePw:   (body) => api.post("/api/auth/change-password", body),
};

export const candidateAPI = {
  createProfile: (body) => api.post("/api/candidates/profile", body),
  updateProfile: (body) => api.put("/api/candidates/profile", body),
  myProfile:     ()     => api.get("/api/candidates/profile/me"),
  uploadResume:  (file) => {
    const fd = new FormData();
    fd.append("file", file);
    return api.post("/api/candidates/profile/resume", fd);
  },
  skipResume:    () => api.post("/api/candidates/profile/resume/skip"),
  list: (params) => api.get("/api/candidates/", { params }),
  get:  (id)     => api.get(`/api/candidates/${id}`),
};

export const employerAPI = {
  createProfile: (body) => api.post("/api/employers/profile", body),
  myProfile:     ()     => api.get("/api/employers/profile/me"),
  createJob:     (body) => api.post("/api/employers/jobs", body),
  listJobs:      ()     => api.get("/api/employers/jobs"),
  getJob:        (id)   => api.get(`/api/employers/jobs/${id}`),
  uploadLogo:    (file) => {
    const fd = new FormData();
    fd.append("file", file);
    return api.post("/api/employers/profile/logo", fd);
  },
  skipLogo:      () => api.post("/api/employers/profile/logo/skip"),
};

export const interviewAPI = {
  schedule: (body) => api.post("/api/interviews/schedule", body),
  start:    (id)   => api.post(`/api/interviews/${id}/start`),
  complete: (id)   => api.post(`/api/interviews/${id}/complete`),
  flag:     (id, type, severity) =>
    api.post(`/api/interviews/${id}/flag`, null, { params: { flag_type: type, severity } }),
  get:  (id) => api.get(`/api/interviews/${id}`),
  list: (p)  => api.get("/api/interviews/", { params: p }),
  employerList: (p) => api.get("/api/interviews/employer", { params: p }),
};

export const questionsAPI = {
  list:         (jobId) => api.get("/api/questions/", { params: { job_posting_id: jobId } }),
  withAnswers:  (jobId) => api.get("/api/questions/with-answers", { params: { job_posting_id: jobId } }),
  regenerate:   (jobId) => api.post(`/api/questions/regenerate/${jobId}`),
};

export const mediaAPI = {
  videoBlob: (interviewId) =>
    api.get(`/api/media/video/${interviewId}`, { responseType: "blob" }),
  uploadChunk: (interviewId, chunkIndex, blob) => {
    const fd = new FormData();
    fd.append("file", blob);
    return api.post("/api/media/video-chunk", fd, {
      params: { interview_id: interviewId, chunk_index: chunkIndex },
    });
  },
  finalize: (interviewId) => api.post(`/api/media/video-finalize/${interviewId}`),
};

export const analyticsAPI = {
  summary:         (jobId) => api.get("/api/analytics/summary",  { params: { job_posting_id: jobId } }),
  rankings:        (jobId) => api.get("/api/analytics/rankings", { params: { job_posting_id: jobId } }),
  domainBreakdown: (jobId) => api.get("/api/analytics/domain-breakdown", { params: { job_posting_id: jobId } }),
  emotionTrends:   (jobId) => api.get("/api/analytics/emotion-trends",   { params: { job_posting_id: jobId } }),
  decision: (id, decision) =>
    api.patch(`/api/analytics/interviews/${id}/decision`, null, { params: { decision } }),
};
