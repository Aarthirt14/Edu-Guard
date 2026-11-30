"""Live alert policy. Settings affect triage, never the trained model weights."""
from app.models.settings import SystemSettings
from app.core.config import settings


def thresholds(db):
    row = db.get(SystemSettings, 1)
    return {"high_risk_threshold": row.high_risk_threshold if row else settings.HIGH_RISK_THRESHOLD,
            "attendance_alert_threshold": row.attendance_alert_threshold if row else 60,
            "marks_drop_alert_percentage": row.marks_drop_alert_percentage if row else 20}


def risk_level(score, threshold):
    return "unknown" if score is None else "high" if score >= threshold else "below_alert"
