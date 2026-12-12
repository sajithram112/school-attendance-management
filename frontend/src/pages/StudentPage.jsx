import { useEffect, useState } from 'react';
import {
  attendSession,
  getSessions,
  leaveSession,
  submitStudentCorrection
} from '../service/api';

const STATUS_OPTIONS = ['present', 'absent', 'late', 'excused'];

function StudentPage({ user, showToast }) {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  // Student correction form state
  const [editingSessionId, setEditingSessionId] = useState(null);
  const [proposedStatus, setProposedStatus] = useState('present');
  const [reason, setReason] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);

  const loadSessions = async () => {
    setLoading(true);
    setError('');
    try {
      const list = await getSessions();
      setSessions(list);
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to load posted classes.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSessions();
  }, []);

  const handleAttend = async (sessionId) => {
    setBusyId(sessionId);
    setError('');
    try {
      const res = await attendSession(sessionId);
      const toastType = res.attendance.arrival_status === 'late' ? 'warning' : 'success';
      showToast(res.message, toastType);
      await loadSessions();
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
      await loadSessions();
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
      await loadSessions();
    } catch (err) {
      showToast(err.response?.data?.error || 'Could not send correction request.', 'error');
    } finally {
      setSubmittingReq(false);
    }
  };

  const activeClass = sessions.find((s) => s.joined_at && !s.left_at);

  return (
    <main className="page-shell">
      <div className="page-header">
        <div>
          <h1>Student Class Portal</h1>
          <p className="muted-text">
            {user.schoolName} &middot; {user.className || 'Assigned Class'} ({user.rollNumber})
          </p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={loadSessions}>
          Refresh classes
        </button>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {activeClass ? (
        <section className="card classroom-card" aria-label="Inside class session">
          <div className="queue-card-header">
            <div>
              <span className="status-pill status-on_time">In Class</span>
              <h2 className="classroom-title">{activeClass.title}</h2>
              <p className="muted-text">
                {activeClass.class_name} &middot; {new Date(activeClass.start_time).toLocaleString()}{' '}
                &ndash; {new Date(activeClass.end_time).toLocaleTimeString()}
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

      <section className="card" aria-labelledby="student-classes-heading">
        <div className="card-header">
          <h2 id="student-classes-heading">Posted Classes for {user.className}</h2>
          <p className="muted-text">
            Click Attend to join a posted class. If your marked status is incorrect, send a
            correction request with a reason to your teacher.
          </p>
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
              const hasJoined = session.attendance_status === 'attended' || Boolean(session.joined_at);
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
                        (Proposed: {session.student_request_proposed}) &mdash; &ldquo;
                        {session.student_request_reason}&rdquo;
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

                    {session.marked_status && session.student_request_status !== 'pending' && !isEditing && (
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
                        <span aria-hidden="true">&rarr;</span>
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
    </main>
  );
}

export default StudentPage;
