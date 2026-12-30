"""Add public disaster reporting, AI analysis, rescue missions, live tracking, notifications, and audit logs.

Revision ID: 0001_public_rescue
Revises:
Create Date: 2026-12-30
"""
from alembic import op
import sqlalchemy as sa

revision = "0001_public_rescue"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing = set(inspector.get_table_names())

    if "public_disaster_reports" not in existing:
        op.create_table(
            "public_disaster_reports",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("report_id", sa.String(length=32), nullable=False, unique=True),
            sa.Column("tracking_token_hash", sa.String(length=128), nullable=False),
            sa.Column("disaster_type", sa.String(length=32), nullable=False),
            sa.Column("description", sa.Text(), nullable=False),
            sa.Column("latitude", sa.Float(), nullable=False),
            sa.Column("longitude", sa.Float(), nullable=False),
            sa.Column("address", sa.String(length=500), nullable=True),
            sa.Column("reported_severity", sa.Float(), nullable=False),
            sa.Column("verified_severity", sa.Float(), nullable=True),
            sa.Column("severity_reason", sa.Text(), nullable=True),
            sa.Column("affected_people", sa.Integer(), nullable=True),
            sa.Column("injured_people", sa.Integer(), nullable=True),
            sa.Column("reporter_name", sa.String(length=120), nullable=True),
            sa.Column("reporter_contact", sa.String(length=60), nullable=True),
            sa.Column("additional_info", sa.Text(), nullable=True),
            sa.Column("attachments_json", sa.JSON(), nullable=True),
            sa.Column("status", sa.String(length=32), nullable=False),
            sa.Column("status_reason", sa.Text(), nullable=True),
            sa.Column("priority_score", sa.Float(), nullable=True),
            sa.Column("analysis_status", sa.String(length=20), nullable=False),
            sa.Column("precision_restricted", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("linked_disaster_id", sa.Integer(), sa.ForeignKey("disasters.id"), nullable=True),
            sa.Column("duplicate_of_report_id", sa.Integer(), sa.ForeignKey("public_disaster_reports.id"), nullable=True),
            sa.Column("assigned_coordinator_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("verified_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )

    if "disaster_analyses" not in existing:
        op.create_table(
            "disaster_analyses",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("report_id", sa.Integer(), sa.ForeignKey("public_disaster_reports.id"), nullable=False, unique=True),
            sa.Column("suggested_severity", sa.Float(), nullable=False),
            sa.Column("priority_score", sa.Float(), nullable=False),
            sa.Column("recommended_resources_json", sa.JSON(), nullable=True),
            sa.Column("recommended_personnel", sa.Integer(), nullable=True),
            sa.Column("recommended_team_type", sa.String(length=100), nullable=True),
            sa.Column("risk_factors_json", sa.JSON(), nullable=True),
            sa.Column("reasoning", sa.Text(), nullable=True),
            sa.Column("potential_duplicates_json", sa.JSON(), nullable=True),
            sa.Column("nearby_context_json", sa.JSON(), nullable=True),
            sa.Column("is_advisory", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )

    if "field_teams" not in existing:
        op.create_table(
            "field_teams",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("team_code", sa.String(length=32), nullable=False, unique=True),
            sa.Column("team_name", sa.String(length=120), nullable=False),
            sa.Column("leader_name", sa.String(length=120), nullable=False),
            sa.Column("leader_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("team_strength", sa.Integer(), nullable=False),
            sa.Column("specialization", sa.String(length=120), nullable=False),
            sa.Column("vehicle_type", sa.String(length=100), nullable=True),
            sa.Column("available_equipment_json", sa.JSON(), nullable=True),
            sa.Column("availability_status", sa.String(length=32), nullable=False),
            sa.Column("current_latitude", sa.Float(), nullable=True),
            sa.Column("current_longitude", sa.Float(), nullable=True),
            sa.Column("location_accuracy", sa.Float(), nullable=True),
            sa.Column("last_location_update", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )

    if "rescue_missions" not in existing:
        op.create_table(
            "rescue_missions",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("mission_id", sa.String(length=32), nullable=False, unique=True),
            sa.Column("report_id", sa.Integer(), sa.ForeignKey("public_disaster_reports.id"), nullable=False),
            sa.Column("team_id", sa.Integer(), sa.ForeignKey("field_teams.id"), nullable=False),
            sa.Column("assigned_by_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("status", sa.String(length=32), nullable=False),
            sa.Column("instructions", sa.Text(), nullable=True),
            sa.Column("rejection_reason", sa.Text(), nullable=True),
            sa.Column("completion_notes", sa.Text(), nullable=True),
            sa.Column("is_live_tracking_active", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("precision_restricted", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("assigned_at", sa.DateTime(), nullable=False),
            sa.Column("accepted_at", sa.DateTime(), nullable=True),
            sa.Column("dispatched_at", sa.DateTime(), nullable=True),
            sa.Column("started_at", sa.DateTime(), nullable=True),
            sa.Column("arrived_at", sa.DateTime(), nullable=True),
            sa.Column("rescue_started_at", sa.DateTime(), nullable=True),
            sa.Column("completed_at", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )

    if "mission_resources" not in existing:
        op.create_table(
            "mission_resources",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("mission_id", sa.Integer(), sa.ForeignKey("rescue_missions.id"), nullable=False),
            sa.Column("resource_id", sa.Integer(), sa.ForeignKey("resources.id"), nullable=False),
            sa.Column("allocated_quantity", sa.Float(), nullable=False),
            sa.Column("returned_quantity", sa.Float(), nullable=False),
            sa.Column("status", sa.String(length=32), nullable=False),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )

    if "team_location_history" not in existing:
        op.create_table(
            "team_location_history",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("mission_id", sa.Integer(), sa.ForeignKey("rescue_missions.id"), nullable=False),
            sa.Column("team_id", sa.Integer(), sa.ForeignKey("field_teams.id"), nullable=False),
            sa.Column("latitude", sa.Float(), nullable=False),
            sa.Column("longitude", sa.Float(), nullable=False),
            sa.Column("accuracy", sa.Float(), nullable=True),
            sa.Column("recorded_at", sa.DateTime(), nullable=False),
        )

    if "mission_status_history" not in existing:
        op.create_table(
            "mission_status_history",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("mission_id", sa.Integer(), sa.ForeignKey("rescue_missions.id"), nullable=False),
            sa.Column("previous_status", sa.String(length=32), nullable=True),
            sa.Column("new_status", sa.String(length=32), nullable=False),
            sa.Column("changed_by_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("remarks", sa.Text(), nullable=True),
            sa.Column("timestamp", sa.DateTime(), nullable=False),
        )

    if "notifications" not in existing:
        op.create_table(
            "notifications",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("recipient_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("recipient_role", sa.String(length=32), nullable=True),
            sa.Column("notification_type", sa.String(length=64), nullable=False),
            sa.Column("title", sa.String(length=160), nullable=False),
            sa.Column("message", sa.Text(), nullable=False),
            sa.Column("entity_type", sa.String(length=64), nullable=True),
            sa.Column("entity_id", sa.String(length=64), nullable=True),
            sa.Column("read_status", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )

    if "audit_logs" not in existing:
        op.create_table(
            "audit_logs",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("action", sa.String(length=100), nullable=False),
            sa.Column("entity_type", sa.String(length=64), nullable=False),
            sa.Column("entity_id", sa.String(length=64), nullable=False),
            sa.Column("details_json", sa.JSON(), nullable=True),
            sa.Column("timestamp", sa.DateTime(), nullable=False),
        )

    if "resource_requests" not in existing:
        op.create_table(
            "resource_requests",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("mission_id", sa.Integer(), sa.ForeignKey("rescue_missions.id"), nullable=True),
            sa.Column("report_id", sa.Integer(), sa.ForeignKey("public_disaster_reports.id"), nullable=True),
            sa.Column("requested_by_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("resource_type", sa.String(length=32), nullable=False),
            sa.Column("resource_name", sa.String(length=200), nullable=False),
            sa.Column("requested_quantity", sa.Float(), nullable=False),
            sa.Column("reason", sa.Text(), nullable=True),
            sa.Column("status", sa.String(length=32), nullable=False),
            sa.Column("reviewed_by_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("review_notes", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )


def downgrade():
    for tbl in (
        "resource_requests",
        "audit_logs",
        "notifications",
        "mission_status_history",
        "team_location_history",
        "mission_resources",
        "rescue_missions",
        "field_teams",
        "disaster_analyses",
        "public_disaster_reports",
    ):
        op.drop_table(tbl)
