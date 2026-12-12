import { useEffect, useState } from 'react';
import {
  createSchoolStudent,
  createSchoolTeacher,
  decideCorrectionRequest,
  getSchoolQueue,
  getSchoolStudents,
  getSchoolTeachers,
  removeSchoolStudent,
  removeSchoolTeacher
} from '../service/api';

function PrincipalPage({ user, showToast }) {
  const [activeTab, setActiveTab] = useState('queue');

  // Queue state
  const [requests, setRequests] = useState([]);
  const [statusFilter, setStatusFilter] = useState('pending');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [permissionError, setPermissionError] = useState('');
  const [outcomeBanner, setOutcomeBanner] = useState(null);

  // Teacher & Student management state
  const [teachers, setTeachers] = useState([]);
  const [students, setStudents] = useState([]);
  const [classes, setClasses] = useState([]);
  const [loadingPeople, setLoadingPeople] = useState(false);

  const [teacherName, setTeacherName] = useState('');
  const [teacherEmail, setTeacherEmail] = useState('');
  const [teacherPassword, setTeacherPassword] = useState('');
  const [teacherClassName, setTeacherClassName] = useState('');
  const [savingTeacher, setSavingTeacher] = useState(false);

  const [studentName, setStudentName] = useState('');
  const [studentEmail, setStudentEmail] = useState('');
  const [studentPassword, setStudentPassword] = useState('');
  const [studentRoll, setStudentRoll] = useState('');
  const [studentClassId, setStudentClassId] = useState('');
  const [savingStudent, setSavingStudent] = useState(false);

  const [sharedCredential, setSharedCredential] = useState(null);

  const loadQueue = async (filter = statusFilter) => {
    setLoading(true);
    setError('');
    setPermissionError('');

    try {
      const list = await getSchoolQueue(filter);
      setRequests(list);
    } catch (err) {
      if (err.response?.status === 403) {
        setPermissionError(err.response?.data?.error || 'Permission denied.');
      } else {
        setError(err.response?.data?.error || 'Failed to load school correction queue.');
      }
    } finally {
      setLoading(false);
    }
  };

  const loadPeople = async () => {
    setLoadingPeople(true);
    try {
      const [teacherRes, studentRes] = await Promise.all([
        getSchoolTeachers(),
        getSchoolStudents()
      ]);
      setTeachers(teacherRes.teachers);
      setStudents(studentRes.students);
      setClasses(studentRes.classes);
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to load school directory.', 'error');
    } finally {
      setLoadingPeople(false);
    }
  };

  useEffect(() => {
    loadQueue('pending');
    loadPeople();
  }, []);

  const handleFilterChange = (nextFilter) => {
    setStatusFilter(nextFilter);
    loadQueue(nextFilter);
  };

  const handleDecision = async (requestItem, decision) => {
    setBusyId(requestItem.id);
    setError('');
    setPermissionError('');
    setOutcomeBanner(null);

    try {
      const res = await decideCorrectionRequest(requestItem.id, decision);
      setOutcomeBanner({
        type: decision === 'approved' ? 'approved' : 'rejected',
        message: res.message,
        request: res.request
      });
      showToast(res.message, decision === 'approved' ? 'success' : 'error');
      await loadQueue(statusFilter);
    } catch (err) {
      const msg =
        err.response?.data?.error ||
        (err.response?.status === 409
          ? 'This request was already decided. The queue has been refreshed.'
          : 'Failed to record decision.');
      if (err.response?.status === 403) {
        setPermissionError(msg);
      } else if (err.response?.status === 409) {
        setError(msg);
        await loadQueue(statusFilter);
      } else {
        setError(msg);
      }
      showToast(msg, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateTeacher = async (e) => {
    e.preventDefault();
    setSavingTeacher(true);
    try {
      const res = await createSchoolTeacher(
        teacherName,
        teacherEmail,
        teacherPassword,
        teacherClassName
      );
      showToast(res.message, 'success');
      setSharedCredential({
        role: 'Teacher',
        name: res.teacher.name,
        email: res.teacher.email,
        password: teacherPassword
      });
      setTeacherName('');
      setTeacherEmail('');
      setTeacherPassword('');
      setTeacherClassName('');
      await loadPeople();
    } catch (err) {
      showToast(err.response?.data?.error || 'Could not add teacher.', 'error');
    } finally {
      setSavingTeacher(false);
    }
  };

  const handleRemoveTeacher = async (teacher) => {
    try {
      const res = await removeSchoolTeacher(teacher.id);
      showToast(res.message, 'warning');
      await loadPeople();
      await loadQueue(statusFilter);
    } catch (err) {
      showToast(err.response?.data?.error || 'Could not remove teacher.', 'error');
    }
  };

  const handleCreateStudent = async (e) => {
    e.preventDefault();
    setSavingStudent(true);
    try {
      const res = await createSchoolStudent(
        studentName,
        studentEmail,
        studentPassword,
        studentRoll,
        Number(studentClassId)
      );
      showToast(res.message, 'success');
      setSharedCredential({
        role: 'Student',
        name: res.student.name,
        email: res.student.email,
        password: studentPassword
      });
      setStudentName('');
      setStudentEmail('');
      setStudentPassword('');
      setStudentRoll('');
      setStudentClassId('');
      await loadPeople();
    } catch (err) {
      showToast(err.response?.data?.error || 'Could not create student.', 'error');
    } finally {
      setSavingStudent(false);
    }
  };

  const handleRemoveStudent = async (student) => {
    try {
      const res = await removeSchoolStudent(student.id);
      showToast(res.message, 'warning');
      await loadPeople();
    } catch (err) {
      showToast(err.response?.data?.error || 'Could not remove student.', 'error');
    }
  };

  const handleCopyCredentials = async () => {
    if (!sharedCredential) return;
    const text = `${sharedCredential.role} Login (${user.schoolName})\nName: ${sharedCredential.name}\nEmail: ${sharedCredential.email}\nPassword: ${sharedCredential.password}`;
    try {
      await navigator.clipboard.writeText(text);
      showToast('Credentials copied to clipboard.', 'info');
    } catch {
      showToast('Copy manually from the credentials box.', 'info');
    }
  };

  return (
    <main className="page-shell">
      <div className="page-header">
        <div>
          <h1>Principal Portal</h1>
          <p className="muted-text">
            {user.schoolName} &mdash; Review correction requests and manage teachers and students.
          </p>
        </div>

        <div className="filter-tabs" role="tablist" aria-label="Principal sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'queue'}
            className={`tab-btn ${activeTab === 'queue' ? 'active' : ''}`}
            onClick={() => setActiveTab('queue')}
          >
            Approval Queue
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'teachers'}
            className={`tab-btn ${activeTab === 'teachers' ? 'active' : ''}`}
            onClick={() => setActiveTab('teachers')}
          >
            Teachers ({teachers.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'students'}
            className={`tab-btn ${activeTab === 'students' ? 'active' : ''}`}
            onClick={() => setActiveTab('students')}
          >
            Students ({students.length})
          </button>
        </div>
      </div>

      {permissionError && (
        <div className="alert alert-denied" role="alert">
          <strong>Permission Denied:</strong> {permissionError}
        </div>
      )}

      {sharedCredential && activeTab !== 'queue' && (
        <div className="alert alert-success" role="status">
          <div>
            <strong>
              {sharedCredential.role} Account Created &mdash; Share Manually
            </strong>
            <div>
              {sharedCredential.name} &middot; Email: <code>{sharedCredential.email}</code> &middot;
              Password: <code>{sharedCredential.password}</code>
            </div>
          </div>
          <div className="button-row">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleCopyCredentials}
            >
              Copy
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setSharedCredential(null)}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {activeTab === 'queue' && (
        <>
          <div className="filter-tabs" role="tablist" aria-label="Filter queue by status">
            {['pending', 'approved', 'rejected', 'all'].map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab}
                className={`tab-btn ${statusFilter === tab ? 'active' : ''}`}
                onClick={() => handleFilterChange(tab)}
              >
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </button>
            ))}
          </div>

          {error && (
            <div className="alert alert-error" role="alert">
              <span>{error}</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => loadQueue(statusFilter)}
              >
                Refresh
              </button>
            </div>
          )}

          {outcomeBanner && (
            <div
              className={`alert ${
                outcomeBanner.type === 'approved' ? 'alert-success' : 'alert-rejected-outcome'
              }`}
              role="status"
            >
              <div>
                <strong>
                  {outcomeBanner.type === 'approved'
                    ? 'Decision Confirmed — Approved'
                    : 'Decision Confirmed — Rejected'}
                </strong>
                <div>{outcomeBanner.message}</div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setOutcomeBanner(null)}
              >
                Dismiss
              </button>
            </div>
          )}

          {loading ? (
            <section className="card">
              <p className="muted-text">Loading requests for {user.schoolName}...</p>
            </section>
          ) : requests.length === 0 ? (
            <section className="card">
              <div className="empty-box">
                No {statusFilter === 'all' ? '' : `${statusFilter} `}correction requests found for{' '}
                <strong>{user.schoolName}</strong>.
              </div>
            </section>
          ) : (
            <div className="queue-list">
              {requests.map((item) => {
                const isPending = item.status === 'pending';
                const isBusy = busyId === item.id;

                return (
                  <article key={item.id} className="card queue-card">
                    <div className="queue-card-header">
                      <div>
                        <div className="record-title">
                          <h2>{item.student_name}</h2>
                          <span className="muted-chip">{item.roll_number}</span>
                        </div>
                        <p className="muted-text">
                          {item.class_name} &middot; Attendance Date: {item.attendance_date}
                        </p>
                      </div>
                      <span className={`status-pill status-${item.status}`}>{item.status}</span>
                    </div>

                    <div className="comparison-box" aria-label="Current vs proposed attendance status">
                      <div className="comparison-col">
                        <span className="comparison-label">
                          {isPending ? 'Current status' : 'Original status'}
                        </span>
                        <span className={`status-pill status-${item.original_status}`}>
                          {item.original_status}
                        </span>
                      </div>
                      <span className="comparison-arrow" aria-hidden="true">
                        &rarr;
                      </span>
                      <div className="comparison-col">
                        <span className="comparison-label">Proposed status</span>
                        <span className={`status-pill status-${item.proposed_status}`}>
                          {item.proposed_status}
                        </span>
                      </div>
                      {!isPending && (
                        <div className="comparison-col final-col">
                          <span className="comparison-label">Final attendance</span>
                          <span className={`status-pill status-${item.current_attendance_status}`}>
                            {item.current_attendance_status}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="reason-box">
                      <span className="comparison-label">Teacher reason</span>
                      <p className="reason-text">{item.reason}</p>
                      <div className="audit-meta">
                        <span>Requested by {item.requested_by_name}</span>
                        <span>Submitted: {new Date(item.requested_at).toLocaleString()}</span>
                      </div>
                    </div>

                    {isPending ? (
                      <div className="decision-split">
                        <div className="decision-zone">
                          <button
                            type="button"
                            className="btn btn-approve"
                            disabled={isBusy}
                            onClick={() => handleDecision(item, 'approved')}
                          >
                            {isBusy ? 'Saving...' : 'Approve correction'}
                          </button>
                          <span className="decision-hint">
                            Updates attendance to <strong>{item.proposed_status}</strong>
                          </span>
                        </div>

                        <div className="decision-divider" aria-hidden="true" />

                        <div className="decision-zone">
                          <button
                            type="button"
                            className="btn btn-reject"
                            disabled={isBusy}
                            onClick={() => handleDecision(item, 'rejected')}
                          >
                            {isBusy ? 'Saving...' : 'Reject request'}
                          </button>
                          <span className="decision-hint">
                            Leaves attendance as <strong>{item.original_status}</strong>
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="decision-recorded">
                        <span>
                          Decided by <strong>{item.decided_by_name || 'Principal'}</strong> on{' '}
                          {new Date(item.decided_at).toLocaleString()}
                        </span>
                        {item.decision_record_id && (
                          <span className="muted-chip">Audit Record #{item.decision_record_id}</span>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {activeTab === 'teachers' && (
        <div className="teacher-grid">
          <section className="card" aria-labelledby="add-teacher-heading">
            <div className="card-header">
              <h2 id="add-teacher-heading">Add Teacher</h2>
              <p className="muted-text">
                Create a teacher account with a specific email and password to share manually.
              </p>
            </div>

            <form onSubmit={handleCreateTeacher} className="stack-form">
              <div className="field">
                <label htmlFor="t-name">Full Name</label>
                <input
                  id="t-name"
                  type="text"
                  value={teacherName}
                  onChange={(e) => setTeacherName(e.target.value)}
                  placeholder="e.g. Kavya Rao"
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="t-email">Email</label>
                <input
                  id="t-email"
                  type="email"
                  value={teacherEmail}
                  onChange={(e) => setTeacherEmail(e.target.value)}
                  placeholder="e.g. kavya.oak@school.test"
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="t-pass">Password (to share)</label>
                <input
                  id="t-pass"
                  type="text"
                  value={teacherPassword}
                  onChange={(e) => setTeacherPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  minLength={6}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="t-class">Assign New Class / Standard (optional)</label>
                <input
                  id="t-class"
                  type="text"
                  value={teacherClassName}
                  onChange={(e) => setTeacherClassName(e.target.value)}
                  placeholder="e.g. Grade 8 - A"
                />
              </div>

              <button type="submit" className="btn btn-primary" disabled={savingTeacher}>
                {savingTeacher ? 'Adding...' : 'Add Teacher'}
              </button>
            </form>
          </section>

          <section className="card" aria-labelledby="teacher-list-heading">
            <div className="card-header">
              <h2 id="teacher-list-heading">School Teachers</h2>
              <p className="muted-text">Teachers in {user.schoolName}.</p>
            </div>

            {loadingPeople ? (
              <p className="muted-text">Loading teachers...</p>
            ) : teachers.length === 0 ? (
              <div className="empty-box">No teachers found.</div>
            ) : (
              <div className="record-list">
                {teachers.map((t) => (
                  <div key={t.id} className="record-row">
                    <div className="record-main">
                      <strong>{t.name}</strong>
                      <div className="record-sub">
                        <span>{t.email}</span>
                        <span>{t.assigned_classes || 'No class assigned'}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-reject-inline"
                      onClick={() => handleRemoveTeacher(t)}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'students' && (
        <div className="teacher-grid">
          <section className="card" aria-labelledby="add-student-heading">
            <div className="card-header">
              <h2 id="add-student-heading">Create Student</h2>
              <p className="muted-text">
                Create a student login with a specific email and password to share manually.
              </p>
            </div>

            <form onSubmit={handleCreateStudent} className="stack-form">
              <div className="field">
                <label htmlFor="s-name">Full Name</label>
                <input
                  id="s-name"
                  type="text"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="e.g. Riya Kapoor"
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="s-email">Email</label>
                <input
                  id="s-email"
                  type="email"
                  value={studentEmail}
                  onChange={(e) => setStudentEmail(e.target.value)}
                  placeholder="e.g. riya.oak@school.test"
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="s-pass">Password (to share)</label>
                <input
                  id="s-pass"
                  type="text"
                  value={studentPassword}
                  onChange={(e) => setStudentPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  minLength={6}
                  required
                />
              </div>

              <div className="time-row">
                <div className="field">
                  <label htmlFor="s-roll">Roll Number</label>
                  <input
                    id="s-roll"
                    type="text"
                    value={studentRoll}
                    onChange={(e) => setStudentRoll(e.target.value)}
                    placeholder="e.g. 5A-09"
                    required
                  />
                </div>

                <div className="field">
                  <label htmlFor="s-class">Standard / Class</label>
                  <select
                    id="s-class"
                    value={studentClassId}
                    onChange={(e) => setStudentClassId(e.target.value)}
                    required
                  >
                    <option value="">Select class</option>
                    {classes.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button type="submit" className="btn btn-primary" disabled={savingStudent}>
                {savingStudent ? 'Creating...' : 'Create Student'}
              </button>
            </form>
          </section>

          <section className="card" aria-labelledby="student-list-heading">
            <div className="card-header">
              <h2 id="student-list-heading">School Students</h2>
              <p className="muted-text">Students in {user.schoolName}.</p>
            </div>

            {loadingPeople ? (
              <p className="muted-text">Loading students...</p>
            ) : students.length === 0 ? (
              <div className="empty-box">No students found.</div>
            ) : (
              <div className="record-list">
                {students.map((s) => (
                  <div key={s.id} className="record-row">
                    <div className="record-main">
                      <div className="record-title">
                        <strong>{s.name}</strong>
                        <span className="muted-chip">{s.roll_number || 'No roll'}</span>
                      </div>
                      <div className="record-sub">
                        <span>{s.email}</span>
                        <span>{s.class_name || 'Unassigned'}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-reject-inline"
                      onClick={() => handleRemoveStudent(s)}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

export default PrincipalPage;
