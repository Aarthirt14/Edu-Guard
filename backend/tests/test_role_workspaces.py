from datetime import datetime, timedelta
from app.models.student import Student, WeeklyRecord, RiskHistory
from app.models.intervention import Intervention, InterventionType, InterventionStatus
from app.models.settings import SystemSettings
from app.models.support_request import SupportRequest
from app.models.user import User


def test_dashboard_scope_all_roles_and_missing_values(client, db, headers):
    db.get(Student,'A1').counselor_id='counselor'
    db.get(Student,'B1').attendance=None
    db.add(SupportRequest(student_id='B1',category='Academic',message='Private request',submission_key='unique'))
    db.commit()
    expected={'admin':['B1','A1'],'faculty':['A1'],'student':['A1'],'counselor':['A1']}
    for role, ids in expected.items():
        response=client.get('/api/workspace/',headers=headers(role))
        assert response.status_code==200,response.text
        data=response.json()
        assert sorted(r['id'] for r in data['students'])==sorted(ids)
        assert data['counts']['students']==len(ids)
        if role=='faculty': assert data['counts']['open_requests']==0
    assert client.get('/api/workspace/').status_code==401
    db.get(User,'faculty').assigned_class=None
    db.commit()
    assert client.get('/api/workspace/',headers=headers('faculty')).json()['students']==[]


def test_live_thresholds_and_marks_drop_are_consistent(client,db,headers):
    s=db.get(Student,'A1');s.risk_score=80;s.attendance=65
    db.add_all([WeeklyRecord(student_id='A1',week_number=1,attendance_pct=70,ia_marks=32),WeeklyRecord(student_id='A1',week_number=2,attendance_pct=65,ia_marks=20)])
    db.commit()
    payload={'high_risk_threshold':90,'attendance_alert_threshold':70,'marks_drop_alert_percentage':25}
    assert client.put('/api/settings/thresholds',headers=headers('admin'),json=payload).status_code==200
    assert client.get('/api/students/high-risk',headers=headers('admin')).json()==[]
    assert client.get('/api/analytics/dashboard',headers=headers('admin')).json()['total_high_risk']==0
    row=client.get('/api/workspace/',headers=headers('faculty')).json()['students'][0]
    assert row['marks_drop_points']==30
    assert 'Attendance below threshold' in row['reasons'] and 'Marks dropped' in row['reasons']
    assert 'Model score needs review' not in row['reasons']
    payload['high_risk_threshold']=75
    client.put('/api/settings/thresholds',headers=headers('admin'),json=payload)
    assert len(client.get('/api/students/high-risk',headers=headers('admin')).json())==1
    assert client.get('/api/analytics/dashboard',headers=headers('admin')).json()['total_high_risk']==1
    payload['high_risk_threshold']=101
    assert client.put('/api/settings/thresholds',headers=headers('admin'),json=payload).status_code==422
    assert client.put('/api/settings/thresholds',headers=headers('faculty'),json=payload).status_code==403


def test_followup_queue_excludes_closed_and_other_owners(client,db,headers):
    for sid,owner,status in [('A1','counselor',InterventionStatus.active),('B1','admin',InterventionStatus.active),('A1','counselor',InterventionStatus.completed)]:
        db.add(Intervention(student_id=sid,type=InterventionType.counseling,assigned_by='admin',owner_id=owner,status=status,due_at=datetime.utcnow()-timedelta(days=1)))
    db.commit()
    data=client.get('/api/workspace/',headers=headers('counselor')).json()
    assert data['counts']['overdue']==1
    assert len(data['followups'])==1 and data['followups'][0]['student_name']=='One'
    assert client.get('/api/workspace/',headers=headers('admin')).json()['counts']['overdue']==2


def test_reports_have_distinct_contents_and_current_policy(client,db,headers,monkeypatch):
    from reportlab.platypus import SimpleDocTemplate
    from app.api.routes.reports import _make_aggregate_pdf
    captured=[]
    original=SimpleDocTemplate.build
    def capture(self,flowables,*a,**kw):
        captured.append(' '.join(x.getPlainText() for x in flowables if hasattr(x,'getPlainText')))
        return original(self,flowables,*a,**kw)
    monkeypatch.setattr(SimpleDocTemplate,'build',capture)
    db.add(SystemSettings(id=1,high_risk_threshold=91));db.commit()
    for route in ['analytics','monthly-trend']:
        response=client.get('/api/reports/'+route,headers=headers('admin'))
        assert response.status_code==200 and response.content.startswith(b'%PDF')
        assert client.get('/api/reports/'+route,headers=headers('student')).status_code==403
    assert 'Institution Risk Analytics' in captured[0] and 'Current overview' in captured[0]
    assert 'Monthly Risk Trend' in captured[1] and 'Current overview' not in captured[1]
    assert all('91/100' in text for text in captured)
    from app.services.analytics_service import get_analytics
    months=[r.month for r in get_analytics(db).risk_trend]
    assert len(set(months))==6
