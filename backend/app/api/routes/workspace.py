"""Role-scoped dashboard data. No browser-side filtering of private records."""
from datetime import datetime
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session, selectinload
from app.db.database import get_db
from app.models.student import Student
from app.models.user import User, UserRole
from app.models.intervention import Intervention, InterventionStatus, InterventionType
from app.models.support_request import SupportRequest
from app.models.counseling_session import CounselingSession
from app.services.auth_service import get_current_user
from app.services.threshold_service import thresholds

router = APIRouter(prefix="/workspace", tags=["Workspace"])


@router.get("/")
def overview(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    policy = thresholds(db)
    query = db.query(Student)
    if user.role == UserRole.student:
        query = query.filter(Student.user_id == user.id)
    elif user.role == UserRole.faculty:
        query = query.filter(Student.class_name == user.assigned_class) if user.assigned_class else query.filter(False)
    elif user.role == UserRole.counselor:
        owned = db.query(Intervention.student_id).filter(Intervention.owner_id == user.id)
        query = query.filter((Student.counselor_id == user.id) | Student.id.in_(owned))
    students = query.options(selectinload(Student.weekly_records)).all()
    ids = [s.id for s in students]
    ivs = db.query(Intervention).filter(Intervention.student_id.in_(ids)).all()
    if user.role == UserRole.counselor:
        ivs = [i for i in ivs if i.owner_id == user.id]
    if user.role == UserRole.faculty:
        ivs = [i for i in ivs if i.type == InterventionType.academic_support]
    active = [i for i in ivs if i.status != InterventionStatus.completed]
    now = datetime.utcnow()
    overdue = [i for i in active if i.due_at and i.due_at.replace(tzinfo=None) < now]
    sessions = db.query(CounselingSession).filter(CounselingSession.student_id.in_(ids), CounselingSession.status == "Active", CounselingSession.scheduled_at >= now)
    if user.role == UserRole.counselor:
        sessions = sessions.filter(CounselingSession.counselor_id == user.id)
    requests = db.query(SupportRequest).filter(SupportRequest.status != "Resolved")
    if user.role == UserRole.student:
        requests = requests.filter(SupportRequest.student_id.in_(ids))
    elif user.role == UserRole.counselor:
        requests = requests.filter((SupportRequest.owner_id == user.id) | SupportRequest.owner_id.is_(None))
    elif user.role == UserRole.faculty:
        requests = requests.filter(False)
    rows = []
    for s in students:
        records = sorted(s.weekly_records, key=lambda r: r.week_number)
        marks = [r.ia_marks * 2.5 for r in records if r.ia_marks is not None]
        drop = marks[-2] - marks[-1] if len(marks) > 1 else None
        reasons = []
        if s.attendance is None: reasons.append("Attendance not recorded")
        if s.marks is None: reasons.append("Marks not recorded")
        if len(records) < 2: reasons.append("Needs two weekly records")
        if s.attendance is not None and s.attendance < policy['attendance_alert_threshold']: reasons.append("Attendance below threshold")
        if drop is not None and drop >= policy['marks_drop_alert_percentage']: reasons.append("Marks dropped")
        if s.risk_score is not None and s.risk_score >= policy['high_risk_threshold']: reasons.append("Model score needs review")
        rows.append({"id":s.id,"name":s.name,"class_name":s.class_name,"attendance":s.attendance,"marks":s.marks,
                     "risk_score":s.risk_score,"weeks":len(records),"marks_drop_points":drop,"reasons":reasons})
    rows.sort(key=lambda r: (-len(r['reasons']), -(r['risk_score'] or 0), r['id']))
    names = {s.id:s.name for s in students}
    return {"role":user.role.value,"scope":"My caseload" if user.role == UserRole.counselor else user.assigned_class if user.role == UserRole.faculty else "My progress" if user.role == UserRole.student else "Institution overview",
            "thresholds":policy,"generated_at":now.isoformat()+"Z",
            "counts":{"students":len(students),"needs_review":sum(s.risk_score is not None and s.risk_score >= policy['high_risk_threshold'] for s in students),
                      "missing_academics":sum(s.attendance is None or s.marks is None for s in students),
                      "insufficient_weeks":sum(len(s.weekly_records)<2 for s in students),
                      "active_support":len(active),"academic_support":sum(i.type == InterventionType.academic_support for i in active),"overdue":len(overdue),"open_requests":requests.count()},
            "students":rows[:100],"students_truncated":len(rows)>100,
            "followups":[{"id":i.id,"student_name":names[i.student_id],"type":i.type.value,"status":i.status.value,"due_at":i.due_at,"overdue":i in overdue} for i in sorted(active,key=lambda i:i.due_at.replace(tzinfo=None) if i.due_at else datetime.max)[:8]],
            "sessions":[{"student_name":names[s.student_id],"counselor_name":s.counselor_name,"scheduled_at":s.scheduled_at} for s in sessions.order_by(CounselingSession.scheduled_at).limit(5).all()]}
