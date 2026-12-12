import { useEffect, useState } from 'react';
import {
  createSchoolStudent,
  createSchoolTeacher,
  decideLeaveRequest,
  getSchoolActivityLogs,
  getSchoolLeaveRequests,
  getSchoolStudents,
  getSchoolTeachers,
  removeSchoolStudent,
  removeSchoolTeacher
} from '../service/api';

function PrincipalPage({ user, showToast }) {
  const [activeTab, setActiveTab] = useState('leaves');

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

  // Leave & Permission state
  const [leaves, setLeaves] = useState([]);
  const [leaveFilter, setLeaveFilter] = useState('pending');
  const [loadingLeaves, setLoadingLeaves] = useState(false);
  const [busyLeaveId, setBusyLeaveId] = useState(null);

  // Class & Activity Logs state
  const [sessionLogs, setSessionLogs] = useState([]);
  const [decisionLogs, setDecisionLogs] = useState([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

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

  const loadLeaves = async (filter = leaveFilter) => {
    setLoadingLeaves(true);
    try {
      const list = await getSchoolLeaveRequests(filter);
      setLeaves(list);
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to load leave requests.', 'error');
    } finally {
      setLoadingLeaves(false);
    }
  };

  const loadLogs = async () => {
    setLoadingLogs(true);
    try {
      const data = await getSchoolActivityLogs();
      setSessionLogs(data.sessionLogs || []);
      setDecisionLogs(data.decisions || []);
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to load school activity logs.', 'error');
    } finally {
      setLoadingLogs(false);
    }
  };

  useEffect(() => {
    loadPeople();
    loadLeaves('pending');
    loadLogs();
  }, []);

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

  const handleDecideLeave = async (leaveItem, decision) => {
    setBusyLeaveId(leaveItem.id);
    try {
      const res = await decideLeaveRequest(leaveItem.id, decision);
      showToast(res.message, decision === 'approved' ? 'success' : 'error');
      await loadLeaves(leaveFilter);
    } catch (err) {
      showToast(err.response?.data?.error || 'Could not update leave request.', 'error');
      if (err.response?.status === 409) {
        await loadLeaves(leaveFilter);
      }
    } finally {
      setBusyLeaveId(null);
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
            {user.schoolName} - Review correction requests and manage teachers and students.
          </p>
        </div>

        <div className="filter-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'leaves'}
            className={`tab-btn ${activeTab === 'leaves' ? 'active' : ''}`}
            onClick={() => setActiveTab('leaves')}
          >
            Leave & Permission
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'logs'}
            className={`tab-btn ${activeTab === 'logs' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('logs');
              loadLogs();
            }}
          >
            Class Logs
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

      {sharedCredential && (
        <div className="alert alert-success" role="status">
          <div>
            <strong>{sharedCredential.role} Account Created (Share Manually)</strong>
            <div>
              {sharedCredential.name} | Email: <code>{sharedCredential.email}</code> | Password:{' '}
              <code>{sharedCredential.password}</code>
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

      {activeTab === 'leaves' && (
        <>
          <div className="filter-tabs" role="tablist">
            {['pending', 'approved', 'rejected', 'all'].map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={leaveFilter === tab}
                className={`tab-btn ${leaveFilter === tab ? 'active' : ''}`}
                onClick={() => {
                  setLeaveFilter(tab);
                  loadLeaves(tab);
                }}
              >
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </button>
            ))}
          </div>

          {loadingLeaves ? (
            <section className="card">
              <p className="muted-text">Loading leave and permission requests...</p>
            </section>
          ) : leaves.length === 0 ? (
            <section className="card">
              <div className="empty-box">
                No {leaveFilter === 'all' ? '' : `${leaveFilter} `}leave or permission requests
                for {user.schoolName}.
              </div>
            </section>
          ) : (
            <div className="queue-list">
              {leaves.map((lv) => {
                const isPending = lv.status === 'pending';
                const isBusy = busyLeaveId === lv.id;

                return (
                  <article key={lv.id} className="card queue-card">
                    <div className="queue-card-header">
                      <div>
                        <div className="record-title">
                          <h2>{lv.user_name}</h2>
                          <span className={`role-badge role-${lv.user_role}`}>
                            {lv.user_role}
                          </span>
                          {lv.class_name && <span className="muted-chip">{lv.class_name}</span>}
                          {lv.roll_number && <span className="muted-chip">{lv.roll_number}</span>}
                        </div>
                        <p className="muted-text">
                          <strong>
                            {lv.timing.toUpperCase()} {lv.request_type.toUpperCase()}
                          </strong>{' '}
                          &middot; Date: {lv.leave_date}
                        </p>
                      </div>
                      <span className={`status-pill status-${lv.status}`}>{lv.status}</span>
                    </div>

                    <div className="reason-box">
                      <span className="comparison-label">Reason</span>
                      <p className="reason-text">{lv.reason}</p>
                      <div className="audit-meta">
                        <span>Submitted: {new Date(lv.requested_at).toLocaleString()}</span>
                      </div>
                    </div>

                    {isPending ? (
                      <div className="decision-split">
                        <div className="decision-zone">
                          <button
                            type="button"
                            className="btn btn-approve"
                            disabled={isBusy}
                            onClick={() => handleDecideLeave(lv, 'approved')}
                          >
                            {isBusy ? 'Saving...' : 'Approve'}
                          </button>
                        </div>
                        <div className="decision-divider" />
                        <div className="decision-zone">
                          <button
                            type="button"
                            className="btn btn-reject"
                            disabled={isBusy}
                            onClick={() => handleDecideLeave(lv, 'rejected')}
                          >
                            {isBusy ? 'Saving...' : 'Reject'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="decision-recorded">
                        <span>
                          Decided by <strong>{lv.decided_by_name || 'Principal'}</strong> on{' '}
                          {new Date(lv.decided_at).toLocaleString()}
                        </span>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {activeTab === 'logs' && (
        <div className="teacher-grid">
          <section className="card">
            <div className="card-header-row">
              <div>
                <h2>Class Posting & Student Attendance Log</h2>
                <p className="muted-text">
                  Posted classes and student attendance timings across {user.schoolName}.
                </p>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={loadLogs}>
                Refresh
              </button>
            </div>

            {loadingLogs ? (
              <p className="muted-text">Loading class logs...</p>
            ) : sessionLogs.length === 0 ? (
              <div className="empty-box">No classes posted yet.</div>
            ) : (
              <div className="queue-list">
                {sessionLogs.map((s) => (
                  <article key={s.id} className="history-card">
                    <div className="history-top">
                      <div>
                        <strong>{s.title}</strong>{' '}
                        <span className="muted-chip">{s.class_name}</span>
                        <div className="muted-text">
                          Teacher: {s.teacher_name} &middot;{' '}
                          {new Date(s.start_time).toLocaleString()} &ndash;{' '}
                          {new Date(s.end_time).toLocaleTimeString()}
                        </div>
                      </div>
                      <span className="muted-chip">{s.students.length} students</span>
                    </div>

                    {s.students.length === 0 ? (
                      <div className="muted-text">No students in this class.</div>
                    ) : (
                      <div className="record-list">
                        {s.students.map((stu) => (
                          <div key={stu.student_id} className="record-row">
                            <div className="record-main">
                              <div className="record-title">
                                <strong>{stu.student_name}</strong>
                                <span className="muted-chip">{stu.roll_number}</span>
                              </div>
                              <div className="record-sub">
                                {stu.joined_at && (
                                  <span>In: {new Date(stu.joined_at).toLocaleTimeString()}</span>
                                )}
                                {stu.left_at && (
                                  <span>Out: {new Date(stu.left_at).toLocaleTimeString()}</span>
                                )}
                                {stu.left_early_minutes > 0 && (
                                  <span className="early-exit-note">
                                    Left {stu.left_early_minutes} min early
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="record-actions">
                              <span className={`status-pill status-${stu.attendance_status}`}>
                                {stu.attendance_status === 'attended' ? 'Attended' : 'Not Attended'}
                              </span>
                              {stu.arrival_status && (
                                <span className={`status-pill status-${stu.arrival_status}`}>
                                  {stu.arrival_status.replace('_', ' ')}
                                </span>
                              )}
                              {stu.marked_status && (
                                <span className={`status-pill status-${stu.marked_status}`}>
                                  Marked: {stu.marked_status}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-header">
              <h2>Attendance Correction Decision Log</h2>
              <p className="muted-text">Final audit records for {user.schoolName}.</p>
            </div>

            {loadingLogs ? (
              <p className="muted-text">Loading audit records...</p>
            ) : decisionLogs.length === 0 ? (
              <div className="empty-box">No correction decisions recorded yet.</div>
            ) : (
              <div className="request-history-list">
                {decisionLogs.map((d) => (
                  <article key={d.id} className="history-card">
                    <div className="history-top">
                      <div>
                        <strong>{d.student_name}</strong>{' '}
                        <span className="muted-chip">{d.roll_number}</span>
                        <div className="muted-text">
                          {d.class_name} &middot; {d.attendance_date}
                        </div>
                      </div>
                      <span className={`status-pill status-${d.decision}`}>{d.decision}</span>
                    </div>
                    <div className="comparison-inline">
                      <span>{d.original_status}</span>
                      <span>&rarr;</span>
                      <span>{d.proposed_status}</span>
                      <span>| Final:</span>
                      <span className={`status-pill status-${d.final_attendance_status}`}>
                        {d.final_attendance_status}
                      </span>
                    </div>
                    <div className="audit-meta">
                      <span>Decided by {d.decided_by_name}</span>
                      <span>{new Date(d.decided_at).toLocaleString()}</span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'teachers' && (
        <div className="teacher-grid">
          <section className="card">
            <div className="card-header">
              <h2>Add Teacher</h2>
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

          <section className="card">
            <div className="card-header">
              <h2>School Teachers</h2>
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
          <section className="card">
            <div className="card-header">
              <h2>Create Student</h2>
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

          <section className="card">
            <div className="card-header">
              <h2>School Students</h2>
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
