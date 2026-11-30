/* Role workspaces use a server-scoped response, including the counselor's own caseload. */
const workspaceCopy = {
  admin: ['Institution workspace', 'See the gaps. Coordinate the next step.', 'Review coverage, direct support and keep student records current.'],
  counselor: ['Counselor workspace', 'A clear plan for every conversation.', 'Your assigned students and owned interventions. The shared inbox also includes unassigned requests.'],
  faculty: ['Faculty workspace', 'Turn class records into timely support.', 'Review your assigned class, fill data gaps and follow academic progress.'],
  student: ['Student workspace', 'Your progress. Your next step.', 'Check your recorded progress, see upcoming support and ask for help when you need it.']
};
let workspaceData = null;
let workspaceGeneration = 0;
const safeText = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const workspaceDate = value => value ? new Date(value.endsWith('Z') || /[+-]\d\d:\d\d$/.test(value) ? value : value + 'Z').toLocaleString([], {dateStyle:'medium',timeStyle:'short'}) : 'No deadline set';
const academicValue = value => value == null ? 'Not recorded' : `${Number(value).toFixed(0)}%`;

function workspaceAction(label, action, secondary = false) {
  return `<button class="btn ${secondary ? 'btn-outline' : 'btn-primary'}" data-workspace-action="${action}">${label}<span aria-hidden="true"> →</span></button>`;
}

async function refreshWorkspace() {
  const user = getCurrentUser();
  if (!user || !workspaceCopy[user.role]) return;
  const generation = ++workspaceGeneration;
  const page = document.getElementById('page-' + roleDefaultPage[user.role]);
  let root = document.getElementById('roleWorkspace');
  if (!root) {
    root = document.createElement('div'); root.id = 'roleWorkspace';
    page.prepend(root);
  }
  root.setAttribute('aria-busy','true');
  root.innerHTML = '<div class="workspace-state" role="status">Loading your workspace…</div>';
  try {
    const data = await fetchAPI('/api/workspace/');
    if (generation !== workspaceGeneration) return;
    workspaceData = data;
    renderWorkspace(data);
    if (data.role === 'student') renderStudentSupportCards();
  } catch (error) {
    if (generation !== workspaceGeneration) return;
    workspaceData = null;
    root.innerHTML = `<div class="workspace-state workspace-error" role="alert"><strong>Workspace could not load</strong><p>${safeText(error.message)}</p><button class="btn btn-outline" data-workspace-action="refresh">Try again</button></div>`;
  } finally { if (generation === workspaceGeneration) root.setAttribute('aria-busy','false'); }
}

function renderWorkspace(data) {
  const role = data.role, c = data.counts, copy = workspaceCopy[role];
  const isStudent = role === 'student';
  const student = data.students[0];
  const metrics = isStudent ? [
    ['Attendance',academicValue(student?.attendance),'Latest recorded attendance'],
    ['Internal marks',academicValue(student?.marks),'Normalised to a percentage'],
    ['Weekly records',student?.weeks ?? 0,'Observations on file'],
    ['Open requests',c.open_requests,'Your support conversations']
  ] : role === 'counselor' ? [
    ['My students',c.students,'Assigned to you or your interventions'],
    ['Open support',c.active_support,'Your pending and active interventions'],
    ['Overdue follow-ups',c.overdue,'Review due dates and next steps'],
    ['Inbox to review',c.open_requests,'Owned by you or unassigned']
  ] : [
    [role === 'faculty' ? 'Class size' : 'Students',c.students,data.scope || 'No class assigned'],
    ['Needs risk review',c.needs_review,`Model score ≥ ${data.thresholds.high_risk_threshold}/100`],
    ['Missing academics',c.missing_academics,'Attendance or marks not recorded'],
    ['Needs weekly data',c.insufficient_weeks,'Fewer than two weekly observations']
  ];
  const actions = isStudent ? workspaceAction('Ask for support','help') + workspaceAction('My conversations','inbox',true)
    : role === 'faculty' ? workspaceAction('Upload class records','upload') + workspaceAction('Academic support','academic',true)
    : role === 'counselor' ? workspaceAction('Review inbox','inbox') + workspaceAction('Manage sessions','sessions',true)
    : workspaceAction('Import student data','upload') + workspaceAction('View reports','reports',true);
  document.getElementById('roleWorkspace').innerHTML = `
    <div class="workspace-hero"><div><div class="workspace-eyebrow">${copy[0]}</div><h1>${copy[1]}</h1><p>${copy[2]}</p><div class="workspace-actions">${actions}</div></div><div class="workspace-stamp"><span class="workspace-orbit" aria-hidden="true">◎</span><strong>${safeText(data.scope || 'No class assigned')}</strong><small>Updated ${safeText(workspaceDate(data.generated_at))}</small><button class="workspace-refresh" data-workspace-action="refresh">↻ Refresh data</button></div></div>
    <div class="workspace-metrics">${metrics.map(([label,value,hint]) => `<article><span>${label}</span><strong>${safeText(value)}</strong><small>${safeText(hint)}</small></article>`).join('')}</div>
    <div class="workspace-columns"><section class="workspace-panel"><div class="workspace-panel-heading"><div class="workspace-eyebrow">${isStudent ? 'Coming up' : 'Next actions'}</div><h2>${isStudent ? 'Support appointments' : 'Follow-up queue'}</h2></div>${isStudent ? renderWorkspaceSessions(data.sessions) : renderWorkspaceFollowups(data.followups,role)}</section><section class="workspace-panel"><div class="workspace-panel-heading"><div class="workspace-eyebrow">${isStudent ? 'Your records' : 'Data quality'}</div><h2>${isStudent ? 'What happens next' : 'Make the evidence complete'}</h2></div><div class="workspace-panel-body"><p>${isStudent ? 'Your recorded attendance and marks appear above. Missing values mean a record has not been uploaded yet.' : `${c.missing_academics} student records are missing attendance or marks. ${c.insufficient_weeks} have fewer than two weekly observations.`}</p><p>${isStudent ? 'Use Ask for support to contact the team. Replies are available in this portal; email and SMS are unavailable.' : 'Model scores are synthetic demonstration outputs. Review student context before deciding on support; a score is not a dropout probability.'}</p>${!isStudent ? `<div class="workspace-policy">Attendance alert: below ${data.thresholds.attendance_alert_threshold}% · Marks drop: ${data.thresholds.marks_drop_alert_percentage} percentage points between the latest recorded assessments.</div>` : ''}</div></section></div>
    ${isStudent ? '' : `<section class="workspace-panel workspace-directory"><div class="workspace-panel-heading"><div><div class="workspace-eyebrow">${role === 'counselor' ? 'Your caseload' : 'Student records'}</div><h2>${role === 'faculty' ? 'Class overview' : 'Review and coverage'}</h2></div><label class="workspace-search">Search visible records<input id="workspaceSearch" type="search" placeholder="Name, ID or class" autocomplete="off"></label></div><div id="workspaceRows"></div><p class="workspace-footnote">${data.students_truncated ? 'Showing the first 100 records, ordered by review signals. Use existing risk filters for further review.' : 'Ordered by data gaps and review signals. Missing values are never treated as zero.'}</p></section>`}
  `;
  if (!isStudent) renderWorkspaceRows('');
}

function renderWorkspaceFollowups(rows, role) {
  if (!rows.length) return `<div class="workspace-empty"><span aria-hidden="true">✓</span><strong>No open follow-ups in this scope</strong><p>${role === 'counselor' ? 'Review the shared inbox for requests awaiting an owner.' : 'Recorded support plans will appear here with their next due dates.'}</p></div>`;
  return `<ul class="workspace-list">${rows.map(row => `<li><div><strong>${safeText(row.student_name)}</strong><p>${safeText(row.type)} · ${safeText(row.status)}</p><small>${safeText(workspaceDate(row.due_at))}</small></div><span class="workspace-tag ${row.overdue ? 'attention' : ''}">${row.overdue ? 'Overdue' : 'Follow-up'}</span>${['admin','counselor'].includes(role) ? `<button class="btn btn-outline btn-sm" data-workspace-action="followup:${row.id}">Review</button>` : ''}</li>`).join('')}</ul>`;
}
function renderWorkspaceSessions(rows) {
  if (!rows.length) return '<div class="workspace-empty"><span aria-hidden="true">◷</span><strong>No upcoming session recorded</strong><p>You can still ask the support team for help.</p></div>';
  return `<ul class="workspace-list">${rows.map(row => `<li><div><strong>${safeText(row.counselor_name)}</strong><p>${safeText(workspaceDate(row.scheduled_at))}</p></div><span class="workspace-tag">Scheduled</span></li>`).join('')}</ul>`;
}
function renderWorkspaceRows(search) {
  if (!workspaceData) return;
  const rows = workspaceData.students.filter(s => `${s.name} ${s.id} ${s.class_name}`.toLowerCase().includes(search.toLowerCase()));
  const target = document.getElementById('workspaceRows');
  if (!target) return;
  target.innerHTML = rows.length ? `<div class="workspace-table-scroll" tabindex="0" role="region" aria-label="Student coverage table"><table class="data-table"><thead><tr><th>Student</th><th>Attendance</th><th>Marks</th><th>Weeks</th><th>Review signals</th></tr></thead><tbody>${rows.map(s => `<tr><td><strong>${safeText(s.name)}</strong><small class="workspace-subtext">${safeText(s.id)} · ${safeText(s.class_name)}</small></td><td>${academicValue(s.attendance)}</td><td>${academicValue(s.marks)}</td><td>${s.weeks}</td><td>${s.reasons.length ? s.reasons.map(r=>`<span class="workspace-tag attention">${safeText(r)}</span>`).join(' ') : '<span class="workspace-tag">No current alert</span>'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="workspace-empty"><strong>No matching student records</strong><p>Try another search, or upload records for this scope.</p></div>';
}

async function workspaceNavigate(action) {
  const role = getCurrentUser()?.role;
  const routes = {upload:'upload-data',academic:'faculty-academic-support',sessions:'counseling-management',reports:'analytics'};
  if (action === 'refresh') return refreshWorkspace();
  if (action.startsWith('followup:')) {
    await fetchDashboardData(getCurrentUser());
    openFollowUp(Number(action.split(':')[1]));
    return;
  }
  if (routes[action]) return showPage(routes[action]);
  if (action === 'help') {
    showPage('student'); const input = document.getElementById('studentHelpMessage'); input?.scrollIntoView({block:'center',behavior:'smooth'}); input?.focus();
  }
  if (action === 'inbox') {
    showPage(roleDefaultPage[role]);
    renderStudentHelpRequests().then(()=>document.getElementById(role === 'student' ? 'studentHelpRequestList' : 'staffSupportInbox')?.scrollIntoView({block:'center',behavior:'smooth'}));
  }
}

document.addEventListener('click', e => {
  const action = e.target.closest('[data-workspace-action]');
  if (action) workspaceNavigate(action.dataset.workspaceAction);
});
document.addEventListener('input', e => { if (e.target.id === 'workspaceSearch') renderWorkspaceRows(e.target.value); });
document.addEventListener('DOMContentLoaded', () => {
  document.body.classList.add('workspace-app');
  document.querySelectorAll('.sidebar .nav-item').forEach(el => {
    el.tabIndex=0; el.setAttribute('role','button');
    el.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') {event.preventDefault();el.click();} });
  });
  const role = getCurrentUser()?.role;
  if (!role) return;
  document.body.dataset.role=role;
  document.getElementById('workspaceRoleLabel').textContent = `${role[0].toUpperCase()+role.slice(1)} workspace`;
  if (role === 'faculty' || role === 'student') {
    document.querySelector('.ai-assistant-btn').hidden=true;
    document.getElementById('aiChatFab')?.setAttribute('hidden','');
  }
  if (role === 'faculty') document.getElementById('workspaceInboxButton').hidden=true;
  refreshWorkspace();
});
