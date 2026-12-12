import { useEffect, useState } from 'react';
import {
  attendSession,
  getMyLeaveRequests,
  getSessions,
  leaveSession,
  submitLeaveRequest,
  submitStudentCorrection
} from '../service/api';

const STATUS_OPTIONS = ['present', 'absent', 'late', 'excused'];

function StudentPage({ user, showToast }) {
  const [activeTab, setActiveTab] = useState('classes');
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  // Attendance correction state
  const [editingSessionId, setEditingSessionId] = useState(null);
  const [proposedStatus, setProposedStatus] = useState('present');
  const [reason, setReason] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);

  // Leave / Permission state
  const [leaves, setLeaves] = useState([]);
  const [leaveType, setLeaveType] = useState('leave');
  const [leaveTiming, setLeaveTiming] = useState('pre');
  const [leaveDate, setLeaveDate] = useState('');
  const [leaveReason, setLeaveReason] = useState('');
  const [submittingLeave, setSubmittingLeave] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [sessionList, leaveList] = await Promise.all([
        getSessions(),
        getMyLeaveRequests()
      ]);
      setSessions(sessionList);
      setLeaves(leaveList);
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to load student data.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAttend = async (sessionId) => {
    setBusyId(sessionId);
    setError('');
    try {
      const res = await attendSession(sessionId);
      const toastType = res.attendance.arrival_status === 'late' ? 'warning' : 'success';
      showToast(res.message, toastType);
      await loadData();
    } catch (err) {
      const msg = err.response?.data?.error || 'Could not attend class.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleGetOut = async (sessionId) => {
    setBusyId(sessionId);
    setError('');
    try {
      const res = await leaveSession(sessionId);
      const toastType = res.attendance.left_early_minutes > 0 ? 'warning' : 'info';
      showToast(res.message, toastType);
      await loadData();
    } catch (err) {
      const msg = err.response?.data?.error || 'Could not leave class.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenCorrection = (session) => {
    const firstDifferent =
      STATUS_OPTIONS.find((s) => s !== session.marked_status) || 'present';
    setEditingSessionId(session.id);
    setProposedStatus(firstDifferent);
    setReason('');
  };

  const handleSendCorrection = async (e, sessionId) => {
    e.preventDefault();
    if (reason.trim().length < 3) {
      showToast('Please enter a clear reason (at least 3 characters).', 'error');
      return;
    }

    setSubmittingReq(true);
    try {
      const res = await submitStudentCorrection(sessionId, proposedStatus, reason.trim());
      showToast(res.message, 'success');
      setEditingSessionId(null);
      setReason('');
      await loadData();
    } catch (err) {
      showToast(err.response?.data?.error || 'Could not send correction request.', 'error');
    } finally {
      setSubmittingReq(false);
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
      await loadData();
    } catch (err) {
      showToast(err.response?.data?.error || 'Could not submit leave request.', 'error');
    } finally {
      setSubmittingLeave(false);
    }
  };

  const activeClass = sessions.find((s) => s.joined_at && !s.left_at);

  return (
    <main className="page-shell">
      <div className="page-header">
        <div>
          <h1>Student Portal</h1>
          <p className="muted-text">
            {user.schoolName} &middot; {user.className || 'Assigned Class'} ({user.rollNumber})
          </p>
        </div>

        <div className="filter-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'classes'}
            className={`tab-btn ${activeTab === 'classes' ? 'active' : ''}`}
            onClick={() => setActiveTab('classes')}
          >
            My Classes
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

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {activeTab === 'classes' ? (
        <>
          {activeClass ? (
            <section className="card classroom-card">
              <div className="queue-card-header">
                <div>
                  <span className="status-pill status-on_time">In Class</span>
                  <h2 className="classroom-title">{activeClass.title}</h2>
                  <p className="muted-text">
                    {activeClass.class_name} &middot;{' '}
                    {new Date(activeClass.start_time).toLocaleString()} &ndash;{' '}
                    {new Date(activeClass.end_time).toLocaleTimeString()}
                  </p>
                </div>
                <span className={`status-pill status-${activeClass.arrival_status}`}>
                  {activeClass.arrival_status.replace('_', ' ')}
                </span>
              </div>

              <div className="teaching-stage">
                <div className="teaching-label">Teacher Teaching</div>
                <p className="teaching-teacher">{activeClass.teacher_name}</p>
                <p className="muted-text">
                  You joined at {new Date(activeClass.joined_at).toLocaleTimeString()}.
                </p>
              </div>

              <div className="classroom-actions">
                <button
                  type="button"
                  className="btn btn-reject"
                  disabled={busyId === activeClass.id}
                  onClick={() => handleGetOut(activeClass.id)}
                >
                  {busyId === activeClass.id ? 'Leaving...' : 'Get Out'}
                </button>
              </div>
            </section>
          ) : null}

          <section className="card">
            <div className="card-header-row">
              <div>
                <h2>Posted Classes for {user.className}</h2>
                <p className="muted-text">
                  Click Attend to join a posted class, or send a correction request if your marked
                  status needs review.
                </p>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={loadData}>
                Refresh
              </button>
            </div>

            {loading ? (
              <p className="muted-text">Loading classes...</p>
            ) : sessions.length === 0 ? (
              <div className="empty-box">
                No classes have been posted for {user.className} yet.
              </div>
            ) : (
              <div className="queue-list">
                {sessions.map((session) => {
                  const hasJoined =
                    session.attendance_status === 'attended' || Boolean(session.joined_at);
                  const hasLeft = Boolean(session.left_at);
                  const isEditing = editingSessionId === session.id;

                  return (
                    <article key={session.id} className="history-card">
                      <div className="history-top">
                        <div>
                          <strong>{session.title}</strong>{' '}
                          <span className="muted-chip">{session.class_name}</span>
                          <div className="muted-text">
                            Teacher: {session.teacher_name} &middot;{' '}
                            {new Date(session.start_time).toLocaleString()} &ndash;{' '}
                            {new Date(session.end_time).toLocaleTimeString()}
                          </div>
                        </div>

                        <div className="record-actions">
                          <span
                            className={`status-pill status-${hasJoined ? 'attended' : 'not_attended'}`}
                          >
                            {hasJoined ? 'Attended' : 'Not Attended'}
                          </span>
                          {session.arrival_status && (
                            <span className={`status-pill status-${session.arrival_status}`}>
                              {session.arrival_status.replace('_', ' ')}
                            </span>
                          )}
                          {session.marked_status && (
                            <span className={`status-pill status-${session.marked_status}`}>
                              Marked: {session.marked_status}
                            </span>
                          )}
                        </div>
                      </div>

                      {hasLeft && (
                        <div className="audit-meta">
                          <span>Joined: {new Date(session.joined_at).toLocaleTimeString()}</span>
                          <span>Left: {new Date(session.left_at).toLocaleTimeString()}</span>
                          {session.left_early_minutes > 0 && (
                            <span className="early-exit-note">
                              Left {session.left_early_minutes} min before class end
                            </span>
                          )}
                        </div>
                      )}

                      {session.student_request_status && (
                        <div className="audit-meta">
                          <span>
                            Correction request:{' '}
                            <strong className={`text-${session.student_request_status}`}>
                              {session.student_request_status.toUpperCase()}
                            </strong>{' '}
                            (Proposed: {session.student_request_proposed}) - "
                            {session.student_request_reason}"
                          </span>
                        </div>
                      )}

                      <div className="button-row">
                        {!hasJoined && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busyId === session.id}
                            onClick={() => handleAttend(session.id)}
                          >
                            {busyId === session.id ? 'Joining...' : 'Attend'}
                          </button>
                        )}

                        {session.marked_status &&
                          session.student_request_status !== 'pending' &&
                          !isEditing && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => handleOpenCorrection(session)}
                            >
                              Request Correction
                            </button>
                          )}
                      </div>

                      {isEditing && (
                        <form
                          onSubmit={(e) => handleSendCorrection(e, session.id)}
                          className="inline-correction-form"
                        >
                          <div className="comparison-inline">
                            <span>Current:</span>
                            <span className={`status-pill status-${session.marked_status}`}>
                              {session.marked_status}
                            </span>
                            <span>&rarr;</span>
                            <label htmlFor={`stu-prop-${session.id}`}>Proposed:</label>
                            <select
                              id={`stu-prop-${session.id}`}
                              value={proposedStatus}
                              onChange={(e) => setProposedStatus(e.target.value)}
                              className="compact-select"
                            >
                              {STATUS_OPTIONS.filter((s) => s !== session.marked_status).map((st) => (
                                <option key={st} value={st}>
                                  {st.charAt(0).toUpperCase() + st.slice(1)}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="field">
                            <label htmlFor={`stu-reason-${session.id}`}>Reason</label>
                            <textarea
                              id={`stu-reason-${session.id}`}
                              rows={2}
                              value={reason}
                              onChange={(e) => setReason(e.target.value)}
                              placeholder="Explain why your attendance should be updated..."
                              required
                            />
                          </div>

                          <div className="button-row">
                            <button
                              type="submit"
                              className="btn btn-primary btn-sm"
                              disabled={submittingReq}
                            >
                              {submittingReq ? 'Sending...' : 'Send Request'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setEditingSessionId(null)}
                              disabled={submittingReq}
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}
                    </article>
                  );
                })}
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
                  <label htmlFor="stu-leave-type">Type</label>
                  <select
                    id="stu-leave-type"
                    value={leaveType}
                    onChange={(e) => setLeaveType(e.target.value)}
                  >
                    <option value="leave">Leave</option>
                    <option value="permission">Permission</option>
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="stu-leave-timing">Timing</label>
                  <select
                    id="stu-leave-timing"
                    value={leaveTiming}
                    onChange={(e) => setLeaveTiming(e.target.value)}
                  >
                    <option value="pre">Pre (Advance)</option>
                    <option value="post">Post (After)</option>
                  </select>
                </div>
              </div>

              <div className="field">
                <label htmlFor="stu-leave-date">Date</label>
                <input
                  id="stu-leave-date"
                  type="date"
                  value={leaveDate}
                  onChange={(e) => setLeaveDate(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="stu-leave-reason">Reason</label>
                <textarea
                  id="stu-leave-reason"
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

export default StudentPage;
