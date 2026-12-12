import axios from 'axios';

const rawBase = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
const baseURL = rawBase ? (rawBase.endsWith('/api') ? rawBase : `${rawBase}/api`) : '/api';

const api = axios.create({
  baseURL
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('erp_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const loginUser = async (email, password) => {
  const res = await api.post('/auth/login', { email, password });
  return res.data;
};

export const getCurrentUser = async () => {
  const res = await api.get('/auth/me');
  return res.data.user;
};

export const getTeacherAttendance = async (classId = '') => {
  const res = await api.get('/attendance', {
    params: classId ? { classId } : {}
  });
  return res.data;
};

export const createCorrectionRequest = async (attendanceId, proposedStatus, reason) => {
  const res = await api.post('/requests', {
    attendanceId,
    proposedStatus,
    reason
  });
  return res.data;
};

export const getMyRequests = async () => {
  const res = await api.get('/requests/my');
  return res.data.requests;
};

export const getSchoolQueue = async (status = 'all') => {
  const res = await api.get('/requests', {
    params: { status }
  });
  return res.data.requests;
};

export const decideCorrectionRequest = async (requestId, decision) => {
  const res = await api.post(`/requests/${requestId}/decide`, { decision });
  return res.data;
};

export const postClassSession = async (classId, title, startTime, endTime) => {
  const res = await api.post('/sessions', {
    classId,
    title,
    startTime,
    endTime
  });
  return res.data;
};

export const getSessions = async () => {
  const res = await api.get('/sessions');
  return res.data.sessions;
};

export const getSessionStudents = async (sessionId) => {
  const res = await api.get(`/sessions/${sessionId}/students`);
  return res.data;
};

export const attendSession = async (sessionId) => {
  const res = await api.post(`/sessions/${sessionId}/attend`);
  return res.data;
};

export const leaveSession = async (sessionId) => {
  const res = await api.post(`/sessions/${sessionId}/leave`);
  return res.data;
};

export const markStudentAttendance = async (sessionId, studentId, status) => {
  const res = await api.post(`/sessions/${sessionId}/mark`, {
    studentId,
    status
  });
  return res.data;
};

export const submitStudentCorrection = async (sessionId, proposedStatus, reason) => {
  const res = await api.post(`/sessions/${sessionId}/correction`, {
    proposedStatus,
    reason
  });
  return res.data;
};

export const getTeacherStudentRequests = async () => {
  const res = await api.get('/sessions/student-requests');
  return res.data.requests;
};

export const decideTeacherStudentRequest = async (requestId, decision) => {
  const res = await api.post(`/sessions/student-requests/${requestId}/decide`, {
    decision
  });
  return res.data;
};

export const getSchoolTeachers = async () => {
  const res = await api.get('/manage/teachers');
  return res.data;
};

export const createSchoolTeacher = async (name, email, password, className) => {
  const res = await api.post('/manage/teachers', {
    name,
    email,
    password,
    className
  });
  return res.data;
};

export const removeSchoolTeacher = async (teacherId) => {
  const res = await api.delete(`/manage/teachers/${teacherId}`);
  return res.data;
};

export const getSchoolStudents = async () => {
  const res = await api.get('/manage/students');
  return res.data;
};

export const createSchoolStudent = async (name, email, password, rollNumber, classId) => {
  const res = await api.post('/manage/students', {
    name,
    email,
    password,
    rollNumber,
    classId
  });
  return res.data;
};

export const removeSchoolStudent = async (studentId) => {
  const res = await api.delete(`/manage/students/${studentId}`);
  return res.data;
};

export const getSchoolActivityLogs = async () => {
  const res = await api.get('/manage/logs');
  return res.data;
};

export const submitLeaveRequest = async (requestType, timing, leaveDate, reason) => {
  const res = await api.post('/leaves', {
    requestType,
    timing,
    leaveDate,
    reason
  });
  return res.data;
};

export const getMyLeaveRequests = async () => {
  const res = await api.get('/leaves/my');
  return res.data.leaves;
};

export const getSchoolLeaveRequests = async (status = 'all') => {
  const res = await api.get('/leaves', {
    params: { status }
  });
  return res.data.leaves;
};

export const decideLeaveRequest = async (leaveId, decision) => {
  const res = await api.post(`/leaves/${leaveId}/decide`, { decision });
  return res.data;
};

export default api;
