import { useEffect, useState } from 'react';
import {
  createCorrectionRequest,
  decideTeacherStudentRequest,
  getMyLeaveRequests,
  getMyRequests,
  getSessions,
  getSessionStudents,
  getTeacherAttendance,
  getTeacherStudentRequests,
  markStudentAttendance,
  postClassSession,
  submitLeaveRequest
} from '../service/api';

const STATUS_OPTIONS = ['present', 'absent', 'late', 'excused'];

function TeacherPage({ user, showToast }) {
  const [activeTab, setActiveTab] = useState('sessions');

  // Shared class list & errors
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [permissionError, setPermissionError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Class Sessions state
  const [sessions, setSessions] = useState([]);
  const [selectedSessionId, setSelectedSessionId] = useState(null);
  const [sessionStudents, setSessionStudents] = useState([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [postClassId, setPostClassId] = useState('');
  const [postTitle, setPostTitle] = useState('');
  const [postStartTime, setPostStartTime] = useState('');
  const [postEndTime, setPostEndTime] = useState('');
  const [postingSession, setPostingSession] = useState(false);
  const [markingStudentId, setMarkingStudentId] = useState(null);
  const [studentRequests, setStudentRequests] = useState([]);
  const [decidingStudentReqId, setDecidingStudentReqId] = useState(null);

  // Attendance Corrections state
  const [selectedClassId, setSelectedClassId] = useState('');
  const [records, setRecords] = useState([]);
  const [myRequests, setMyRequests] = useState([]);
  const [selectedEntry, setSelectedEntry] = useState(null);
  const [proposedStatus, setProposedStatus] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Leave / Permission state
  const [leaves, setLeaves] = useState([]);
  const [leaveType, setLeaveType] = useState('leave');
  const [leaveTiming, setLeaveTiming] = useState('pre');
  const [leaveDate, setLeaveDate] = useState('');
  const [leaveReason, setLeaveReason] = useState('');
  const [submittingLeave, setSubmittingLeave] = useState(false);

  const loadSessionRoster = async (sessionId) => {
    if (!sessionId) {
      setSessionStudents([]);
      return;
    }
    setLoadingStudents(true);
    try {
      const data = await getSessionStudents(sessionId);
      setSessionStudents(data.students);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load class students.');
    } finally {
      setLoadingStudents(false);
    }
  };

  const loadData = async (classFilter = selectedClassId) => {
    setLoading(true);
    setError('');
    setPermissionError('');

    try {
      const [attendanceData, requestList, sessionList, studentReqList, leaveList] =
        await Promise.all([
          getTeacherAttendance(classFilter),
          getMyRequests(),
          getSessions(),
          getTeacherStudentRequests(),
          getMyLeaveRequests()
        ]);

      setClasses(attendanceData.classes);
      setRecords(attendanceData.records);
      setMyRequests(requestList);
      setSessions(sessionList);
      setStudentRequests(studentReqList);
      setLeaves(leaveList);

      if (sessionList.length > 0) {
        const currentStillExists = sessionList.some((s) => s.id === selectedSessionId);
        const targetSessionId = currentStillExists ? selectedSessionId : sessionList[0].id;
        setSelectedSessionId(targetSessionId);
        await loadSessionRoster(targetSessionId);
      } else {
        setSelectedSessionId(null);
        setSessionStudents([]);
      }
    } catch (err) {
      if (err.response?.status === 403) {
        setPermissionError(err.response?.data?.error || 'Permission denied.');
      } else {
        setError(err.response?.data?.error || 'Failed to load teacher data.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData('');
  }, []);

  const handlePostClass = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMessage('');
    setPostingSession(true);

    try {
      const startIso = new Date(postStartTime).toISOString();
      const endIso = new Date(postEndTime).toISOString();
      const res = await postClassSession(Number(postClassId), postTitle, startIso, endIso);
      setSuccessMessage(res.message);
      showToast(res.message, 'success');
      setPostClassId('');
      setPostTitle('');
      setPostStartTime('');
      setPostEndTime('');
      setSelectedSessionId(res.session.id);
      await loadData(selectedClassId);
      await loadSessionRoster(res.session.id);
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to post class session.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setPostingSession(false);
    }
  };

  const handleSelectSession = async (sessionId) => {
    setSelectedSessionId(sessionId);
    await loadSessionRoster(sessionId);
  };

  const handleMarkStudent = async (studentId, status) => {
    if (!selectedSessionId) return;
    setMarkingStudentId(studentId);
    setError('');
    setSuccessMessage('');
    try {
      const res = await markStudentAttendance(selectedSessionId, studentId, status);
      setSuccessMessage(res.message);
      const toastType =
        status === 'present' ? 'success' : status === 'excused' ? 'info' : 'warning';
      showToast(res.message, toastType);
      await loadSessionRoster(selectedSessionId);
      const attendanceData = await getTeacherAttendance(selectedClassId);
      setRecords(attendanceData.records);
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to mark attendance.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setMarkingStudentId(null);
    }
  };

  const handleDecideStudentRequest = async (requestId, decision) => {
    setDecidingStudentReqId(requestId);
    setError('');
    setSuccessMessage('');
    try {
      const res = await decideTeacherStudentRequest(requestId, decision);
      setSuccessMessage(res.message);
      showToast(res.message, decision === 'approved' ? 'success' : 'error');
      await loadData(selectedClassId);
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to update student request.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setDecidingStudentReqId(null);
    }
  };

  const handleClassChange = (e) => {
    const nextClassId = e.target.value;
    setSelectedClassId(nextClassId);
    setSelectedEntry(null);
    loadData(nextClassId);
  };

  const handleSelectEntry = (entry) => {
    setSelectedEntry(entry);
    const firstDifferent = STATUS_OPTIONS.find((s) => s !== entry.status) || 'present';
    setProposedStatus(firstDifferent);
    setReason('');
    setFormError('');
    setSuccessMessage('');
  };

  const handleSubmitCorrection = async (e) => {
    e.preventDefault();
    if (!selectedEntry) return;

    setFormError('');
    setSuccessMessage('');

    if (reason.trim().length < 3) {
      setFormError('Please enter a clear reason (at least 3 characters).');
      return;
    }

    setSubmitting(true);
    try {
      await createCorrectionRequest(selectedEntry.id, proposedStatus, reason.trim());
      const msg = `Request submitted for ${selectedEntry.student_name}: ${selectedEntry.status.toUpperCase()} -> ${proposedStatus.toUpperCase()}.`;
      setSuccessMessage(msg);
      showToast(msg, 'success');
      setSelectedEntry(null);
      setReason('');
      await loadData(selectedClassId);
    } catch (err) {
      const msg = err.response?.data?.error || 'Could not submit correction request.';
      if (err.response?.status === 403) {
        setPermissionError(msg);
      } else {
        setFormError(msg);
      }
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitLeave = async (e) => {
    e.preventDefault();
    if (leaveReason.trim().length < 3) {
      showToast('Please enter a clear reason (at least 3 characters).', 'error');
      return;
    }

    setSubmittingLeave(true);
    try {
      const res = await submitLeaveRequest(leaveType, leaveTiming, leaveDate, leaveReason.trim());
      showToast(res.message, 'success');
      setLeaveType('leave');
      setLeaveTiming('pre');
      setLeaveDate('');
      setLeaveReason('');
      await loadData(selectedClassId);
    } catch (err) {
      showToast(err.response?.data?.error || 'Could not submit leave request.', 'error');
    } finally {
      setSubmittingLeave(false);
    }
  };

  const activeSession = sessions.find((s) => s.id === selectedSessionId);

  return (
    <main className="page-shell">
      <div className="page-header">
        <div>
          <h1>Teacher Workspace</h1>
          <p className="muted-text">
            {user.schoolName} - Post classes, review student attendance timings, and request
            corrections for your assigned standards.
          </p>
        </div>

        <div className="filter-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sessions'}
            className={`tab-btn ${activeTab === 'sessions' ? 'active' : ''}`}
            onClick={() => setActiveTab('sessions')}
          >
            Class Sessions
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'corrections'}
            className={`tab-btn ${activeTab === 'corrections' ? 'active' : ''}`}
            onClick={() => setActiveTab('corrections')}
          >
            Correction Requests
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'leaves'}
            className={`tab-btn ${activeTab === 'leaves' ? 'active' : ''}`}
            onClick={() => setActiveTab('leaves')}
          >
            Leave / Permission
          </button>
        </div>
      </div>

      {permissionError && (
        <div className="alert alert-denied" role="alert">
          <strong>Permission Denied:</strong> {permissionError}
        </div>
      )}

      {error && (
        <div className="alert alert-error" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => loadData(selectedClassId)}
          >
            Retry
          </button>
        </div>
      )}

      {successMessage && (
        <div className="alert alert-success" role="status">
          {successMessage}
        </div>
      )}

      {activeTab === 'sessions' ? (
        <>
        <div className="teacher-grid">
          <section className="card">
            <div className="card-header">
              <h2>Post a Class</h2>
              <p className="muted-text">
                Select standard and class timing. Only students in that standard will see it.
              </p>
            </div>

            <form onSubmit={handlePostClass} className="stack-form">
              <div className="field">
                <label htmlFor="session-class">Standard / Class</label>
                <select
                  id="session-class"
                  value={postClassId}
                  onChange={(e) => setPostClassId(e.target.value)}
                  required
                >
                  <option value="">Select standard / class</option>
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="session-title">Subject / Class Title</label>
                <input
                  id="session-title"
                  type="text"
                  value={postTitle}
                  onChange={(e) => setPostTitle(e.target.value)}
                  placeholder="e.g. Mathematics - Period 1"
                  required
                />
              </div>

              <div className="time-row">
                <div className="field">
                  <label htmlFor="session-start">Start Time</label>
                  <input
                    id="session-start"
                    type="datetime-local"
                    value={postStartTime}
                    onChange={(e) => setPostStartTime(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="session-end">End Time</label>
                  <input
                    id="session-end"
                    type="datetime-local"
                    value={postEndTime}
                    onChange={(e) => setPostEndTime(e.target.value)}
                    required
                  />
                </div>
              </div>

              <button type="submit" className="btn btn-primary" disabled={postingSession}>
                {postingSession ? 'Posting...' : 'Post Class'}
              </button>
            </form>

            <div className="sub-section">
              <h3>Posted Classes</h3>
              {loading ? (
                <p className="muted-text">Loading posted classes...</p>
              ) : sessions.length === 0 ? (
                <div className="empty-box">No classes posted yet.</div>
              ) : (
                <div className="record-list">
                  {sessions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={`record-row session-pick ${
                        selectedSessionId === s.id ? 'selected' : ''
                      }`}
                      onClick={() => handleSelectSession(s.id)}
                    >
                      <div className="record-main">
                        <div className="record-title">
                          <strong>{s.title}</strong>
                          <span className="muted-chip">{s.class_name}</span>
                        </div>
                        <div className="record-sub">
                          <span>
                            {new Date(s.start_time).toLocaleString()} &ndash;{' '}
                            {new Date(s.end_time).toLocaleTimeString()}
                          </span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="card">
            <div className="card-header-row">
              <div>
                <h2>Student Attendance Monitor</h2>
                <p className="muted-text">
                  {activeSession
                    ? `${activeSession.title} (${activeSession.class_name})`
                    : 'Select a posted class to review student timings'}
                </p>
              </div>
              {activeSession && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => loadSessionRoster(activeSession.id)}
                >
                  Refresh
                </button>
              )}
            </div>

            {!activeSession ? (
              <div className="empty-box">Post or select a class session to see student timings.</div>
            ) : loadingStudents ? (
              <p className="muted-text">Loading student timings...</p>
            ) : sessionStudents.length === 0 ? (
              <div className="empty-box">No students enrolled in {activeSession.class_name}.</div>
            ) : (
              <div className="record-list">
                {sessionStudents.map((stu) => (
                  <div key={stu.student_id} className="history-card">
                    <div className="history-top">
                      <div>
                        <strong>{stu.student_name}</strong>{' '}
                        <span className="muted-chip">{stu.roll_number}</span>
                        <div className="audit-meta">
                          {stu.joined_at && (
                            <span>In: {new Date(stu.joined_at).toLocaleTimeString()}</span>
                          )}
                          {stu.left_at && (
                            <span>Out: {new Date(stu.left_at).toLocaleTimeString()}</span>
                          )}
                          {stu.joined_at && !stu.left_at && (
                            <span className="in-class-note">Currently inside class</span>
                          )}
                        </div>
                      </div>

                      <div className="record-actions">
                        <span className={`status-pill status-${stu.attendance_status}`}>
                          {stu.attendance_status === 'attended' ? 'Attended' : 'Not Attended'}
                        </span>
                        {stu.attendance_status === 'attended' && stu.timing_status !== 'not_attended' && (
                          <span className={`status-pill status-${stu.timing_status}`}>
                            {stu.timing_status.replace('_', ' ')}
                          </span>
                        )}
                        {stu.marked_status && (
                          <span className={`status-pill status-${stu.marked_status}`}>
                            Marked: {stu.marked_status}
                          </span>
                        )}
                      </div>
                    </div>

                    {stu.left_early_minutes > 0 && (
                      <div className="early-exit-banner">
                        Left class in middle: <strong>{stu.left_early_minutes} min</strong> before
                        class end
                      </div>
                    )}

                    <div className="mark-row">
                      <span className="muted-text">Set / change status:</span>
                      <div className="button-row">
                        {STATUS_OPTIONS.map((st) => (
                          <button
                            key={st}
                            type="button"
                            className={`btn btn-sm ${
                              stu.marked_status === st ? 'btn-primary' : 'btn-secondary'
                            }`}
                            disabled={markingStudentId === stu.student_id}
                            onClick={() => handleMarkStudent(stu.student_id, st)}
                          >
                            {st.charAt(0).toUpperCase() + st.slice(1)}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <section className="card">
          <div className="card-header">
            <h2>Student Correction Requests</h2>
            <p className="muted-text">
              Review requests sent by students in your classes. Approving updates their marked
              status; you can also adjust any status manually in the monitor above.
            </p>
          </div>

          {loading ? (
            <p className="muted-text">Loading student requests...</p>
          ) : studentRequests.length === 0 ? (
            <div className="empty-box">No student correction requests yet.</div>
          ) : (
            <div className="request-history-list">
              {studentRequests.map((reqItem) => {
                const isPending = reqItem.status === 'pending';
                const isBusy = decidingStudentReqId === reqItem.id;

                return (
                  <article key={reqItem.id} className="history-card">
                    <div className="history-top">
                      <div>
                        <strong>{reqItem.student_name}</strong>{' '}
                        <span className="muted-chip">{reqItem.roll_number}</span>
                        <div className="muted-text">
                          {reqItem.class_name} &middot; {reqItem.session_title}
                        </div>
                      </div>
                      <span className={`status-pill status-${reqItem.status}`}>
                        {reqItem.status}
                      </span>
                    </div>

                    <div className="comparison-inline">
                      <span>Current:</span>
                      <span className={`status-pill status-${reqItem.original_status}`}>
                        {reqItem.original_status}
                      </span>
                      <span>&rarr;</span>
                      <span>Proposed:</span>
                      <span className={`status-pill status-${reqItem.proposed_status}`}>
                        {reqItem.proposed_status}
                      </span>
                    </div>

                    <p className="reason-text">{reqItem.reason}</p>

                    {isPending ? (
                      <div className="button-row">
                        <button
                          type="button"
                          className="btn btn-sm btn-approve-inline"
                          disabled={isBusy}
                          onClick={() => handleDecideStudentRequest(reqItem.id, 'approved')}
                        >
                          {isBusy ? 'Saving...' : 'Approve'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-reject-inline"
                          disabled={isBusy}
                          onClick={() => handleDecideStudentRequest(reqItem.id, 'rejected')}
                        >
                          {isBusy ? 'Saving...' : 'Reject'}
                        </button>
                      </div>
                    ) : (
                      <div className="audit-meta">
                        <span>
                          Decided by {reqItem.decided_by_name || user.name} on{' '}
                          {new Date(reqItem.decided_at).toLocaleString()}
                        </span>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
        </>
      ) : activeTab === 'corrections' ? (
        <>
          <div className="teacher-grid">
            <section className="card">
              <div className="card-header-row">
                <div>
                  <h2>Submitted Attendance</h2>
                  <p className="muted-text">Only classes assigned to you are shown.</p>
                </div>

                <div className="filter-group">
                  <label htmlFor="class-filter">Assigned class</label>
                  <select id="class-filter" value={selectedClassId} onChange={handleClassChange}>
                    <option value="">All assigned classes ({classes.length})</option>
                    {classes.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {loading ? (
                <p className="muted-text">Loading assigned class attendance...</p>
              ) : records.length === 0 ? (
                <div className="empty-box">
                  No submitted attendance entries found for the selected class.
                </div>
              ) : (
                <div className="record-list">
                  {records.map((entry) => {
                    const isSelected = selectedEntry?.id === entry.id;
                    const hasPending = Boolean(entry.pending_request_id);

                    return (
                      <div
                        key={entry.id}
                        className={`record-row ${isSelected ? 'selected' : ''}`}
                      >
                        <div className="record-main">
                          <div className="record-title">
                            <strong>{entry.student_name}</strong>
                            <span className="muted-chip">{entry.roll_number}</span>
                          </div>
                          <div className="record-sub">
                            <span>{entry.class_name}</span>
                            <span>{entry.attendance_date}</span>
                          </div>
                        </div>

                        <div className="record-actions">
                          <span className={`status-pill status-${entry.status}`}>
                            {entry.status}
                          </span>

                          {hasPending ? (
                            <span className="pending-note">
                              Pending ({entry.pending_proposed_status})
                            </span>
                          ) : (
                            <button
                              type="button"
                              className={`btn btn-sm ${isSelected ? 'btn-primary' : 'btn-secondary'}`}
                              onClick={() => handleSelectEntry(entry)}
                            >
                              {isSelected ? 'Selected' : 'Request correction'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="card form-panel">
              <div className="card-header">
                <h2>Correction Request Form</h2>
                <p className="muted-text">
                  Select a student entry to compare statuses and submit a reason.
                </p>
              </div>

              {!selectedEntry ? (
                <div className="empty-box">
                  Choose an attendance row from the list and click{' '}
                  <strong>Request correction</strong> to start.
                </div>
              ) : (
                <form onSubmit={handleSubmitCorrection} className="stack-form">
                  <div className="selected-summary">
                    <div>
                      <strong>{selectedEntry.student_name}</strong> ({selectedEntry.roll_number})
                    </div>
                    <div className="muted-text">
                      {selectedEntry.class_name} &middot; {selectedEntry.attendance_date}
                    </div>
                  </div>

                  <div className="comparison-box">
                    <div className="comparison-col">
                      <span className="comparison-label">Current status</span>
                      <span className={`status-pill status-${selectedEntry.status}`}>
                        {selectedEntry.status}
                      </span>
                    </div>
                    <span className="comparison-arrow">&rarr;</span>
                    <div className="comparison-col">
                      <label htmlFor="proposed-status" className="comparison-label">
                        Proposed status
                      </label>
                      <select
                        id="proposed-status"
                        value={proposedStatus}
                        onChange={(e) => setProposedStatus(e.target.value)}
                      >
                        {STATUS_OPTIONS.filter((s) => s !== selectedEntry.status).map((status) => (
                          <option key={status} value={status}>
                            {status.charAt(0).toUpperCase() + status.slice(1)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="field">
                    <label htmlFor="correction-reason">Reason for correction</label>
                    <textarea
                      id="correction-reason"
                      rows={3}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Explain why the submitted attendance status should be changed..."
                      required
                    />
                  </div>

                  {formError && (
                    <div className="alert alert-error" role="alert">
                      {formError}
                    </div>
                  )}

                  <div className="button-row">
                    <button type="submit" className="btn btn-primary" disabled={submitting}>
                      {submitting ? 'Submitting...' : 'Submit request'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        setSelectedEntry(null);
                        setFormError('');
                      }}
                      disabled={submitting}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>

          <section className="card">
            <div className="card-header">
              <h2>My Correction Requests</h2>
              <p className="muted-text">Track pending requests and principal decisions.</p>
            </div>

            {loading ? (
              <p className="muted-text">Loading requests...</p>
            ) : myRequests.length === 0 ? (
              <div className="empty-box">
                You have not submitted any correction requests yet.
              </div>
            ) : (
              <div className="request-history-list">
                {myRequests.map((reqItem) => (
                  <article key={reqItem.id} className="history-card">
                    <div className="history-top">
                      <div>
                        <strong>{reqItem.student_name}</strong>{' '}
                        <span className="muted-chip">{reqItem.roll_number}</span>
                        <div className="muted-text">
                          {reqItem.class_name} &middot; {reqItem.attendance_date}
                        </div>
                      </div>
                      <span className={`status-pill status-${reqItem.status}`}>
                        {reqItem.status}
                      </span>
                    </div>

                    <div className="comparison-inline">
                      <span>Original:</span>
                      <span className={`status-pill status-${reqItem.original_status}`}>
                        {reqItem.original_status}
                      </span>
                      <span>&rarr;</span>
                      <span>Proposed:</span>
                      <span className={`status-pill status-${reqItem.proposed_status}`}>
                        {reqItem.proposed_status}
                      </span>
                    </div>

                    <p className="reason-text">{reqItem.reason}</p>

                    <div className="audit-meta">
                      <span>Requested: {new Date(reqItem.requested_at).toLocaleString()}</span>
                      {reqItem.decided_by_name && (
                        <span>
                          Decided by {reqItem.decided_by_name} on{' '}
                          {new Date(reqItem.decided_at).toLocaleString()}
                        </span>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      ) : (
        <div className="teacher-grid">
          <section className="card">
            <div className="card-header">
              <h2>Submit Leave / Permission</h2>
              <p className="muted-text">
                Submit a pre or post leave/permission request for principal approval.
              </p>
            </div>

            <form onSubmit={handleSubmitLeave} className="stack-form">
              <div className="time-row">
                <div className="field">
                  <label htmlFor="tch-leave-type">Type</label>
                  <select
                    id="tch-leave-type"
                    value={leaveType}
                    onChange={(e) => setLeaveType(e.target.value)}
                  >
                    <option value="leave">Leave</option>
                    <option value="permission">Permission</option>
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="tch-leave-timing">Timing</label>
                  <select
                    id="tch-leave-timing"
                    value={leaveTiming}
                    onChange={(e) => setLeaveTiming(e.target.value)}
                  >
                    <option value="pre">Pre (Advance)</option>
                    <option value="post">Post (After)</option>
                  </select>
                </div>
              </div>

              <div className="field">
                <label htmlFor="tch-leave-date">Date</label>
                <input
                  id="tch-leave-date"
                  type="date"
                  value={leaveDate}
                  onChange={(e) => setLeaveDate(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="tch-leave-reason">Reason</label>
                <textarea
                  id="tch-leave-reason"
                  rows={3}
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  placeholder="Enter reason for leave or permission..."
                  required
                />
              </div>

              <button type="submit" className="btn btn-primary" disabled={submittingLeave}>
                {submittingLeave ? 'Submitting...' : 'Submit Request'}
              </button>
            </form>
          </section>

          <section className="card">
            <div className="card-header">
              <h2>My Leave & Permission Requests</h2>
              <p className="muted-text">Principal approval status for your requests.</p>
            </div>

            {loading ? (
              <p className="muted-text">Loading requests...</p>
            ) : leaves.length === 0 ? (
              <div className="empty-box">No leave or permission requests submitted yet.</div>
            ) : (
              <div className="request-history-list">
                {leaves.map((lv) => (
                  <article key={lv.id} className="history-card">
                    <div className="history-top">
                      <div>
                        <strong>
                          {lv.timing.toUpperCase()} {lv.request_type.toUpperCase()}
                        </strong>{' '}
                        <span className="muted-chip">{lv.leave_date}</span>
                      </div>
                      <span className={`status-pill status-${lv.status}`}>{lv.status}</span>
                    </div>
                    <p className="reason-text">{lv.reason}</p>
                    <div className="audit-meta">
                      <span>Submitted: {new Date(lv.requested_at).toLocaleString()}</span>
                      {lv.decided_by_name && (
                        <span>
                          Decided by {lv.decided_by_name} on{' '}
                          {new Date(lv.decided_at).toLocaleString()}
                        </span>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

export default TeacherPage;
