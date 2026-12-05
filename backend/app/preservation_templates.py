"""Reusable preservation plans stored with the existing system configuration."""
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from . import models, system_settings
from .audit import log_event
from .auth import current_user
from .database import get_db
from .permissions import is_sys_admin
from .preservation_catalog import preservation_sources, source_key

router = APIRouter(prefix="/api/preservation/templates", tags=["preservation templates"])


class PreservationTemplateInput(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    description: str = Field(default="", max_length=4000)
    sources: list[str] = Field(min_length=1, max_length=100)


def template_by_name(name):
    if not name:
        return None
    return next((item for item in system_settings.load_system_settings().get("preservation_templates", [])
                 if item["name"] == name), None)


@router.get("")
def list_templates(user=Depends(current_user)):
    return system_settings.load_system_settings().get("preservation_templates", [])


def _save(payload, template_id, db, user, request):
    if not is_sys_admin(user):
        raise HTTPException(403, "Only system administrators can manage preservation templates")
    name = payload.name.strip()
    if not name:
        raise HTTPException(422, "Template name is required")
    enabled = {item["key"] for item in preservation_sources(enabled_only=True)}
    sources = sorted(set(payload.sources))
    if set(sources) - enabled:
        raise HTTPException(422, "Select enabled preservation sources")
    with system_settings._SETTINGS_LOCK:
        settings = system_settings.load_system_settings()
        templates = settings.get("preservation_templates", [])
        previous = next((item for item in templates if item["id"] == template_id), None)
        if template_id and previous is None:
            raise HTTPException(404, "Template not found")
        if any(item["name"].casefold() == name.casefold() and item["id"] != template_id for item in templates):
            raise HTTPException(409, "Template name already exists")
        if previous and previous["name"] != name:
            # Holds persist template names; retain the reference if it is in use.
            if db.query(models.CaseHold.id).filter(models.CaseHold.preservation_template_name == previous["name"]).first():
                raise HTTPException(409, "This template is assigned to a hold. Keep its name or create a new template.")
        result = {"id": template_id or uuid4().hex, "name": name,
                  "description": payload.description.strip(), "sources": sources,
                  "updated_at": datetime.now(timezone.utc).isoformat()}
        # Add newly planned sources for existing active holds, retaining any
        # status and provider history from earlier assignments.
        added = {source_key(key) for key in sources} - {source_key(key) for key in (previous or {}).get("sources", [])}
        if previous and added:
            from .case_holds import _apply_preservation_plan
            assigned = db.query(models.CaseHold).filter(
                models.CaseHold.preservation_template_name == previous["name"],
                models.CaseHold.status == "active",
            ).all()
            for hold in assigned:
                _apply_preservation_plan(db, hold, plan=result, source_keys=added)
            db.flush()
        settings["preservation_templates"] = [item for item in templates if item["id"] != template_id] + [result]
        system_settings.save_system_settings(settings)
        if previous and added:
            db.commit()
    log_event(db, action="system_preservation_template_update" if previous else "system_preservation_template_create",
              actor_id=user.id, target_type="preservation_template", request=request,
              details={"template_id": result["id"], "name": name, "sources": sources})
    return result


@router.post("", status_code=201)
def create_template(payload: PreservationTemplateInput, request: Request,
                    db: Session = Depends(get_db), user=Depends(current_user)):
    return _save(payload, None, db, user, request)


@router.put("/{template_id}")
def update_template(template_id: str, payload: PreservationTemplateInput, request: Request,
                    db: Session = Depends(get_db), user=Depends(current_user)):
    return _save(payload, template_id, db, user, request)



@router.delete("/{template_id}")
def delete_template(template_id: str, request: Request,
                    db: Session = Depends(get_db), user=Depends(current_user)):
    if not is_sys_admin(user):
        raise HTTPException(403, "Only system administrators can manage preservation templates")
    with system_settings._SETTINGS_LOCK:
        settings = system_settings.load_system_settings()
        templates = settings.get("preservation_templates", [])
        previous = next((item for item in templates if item["id"] == template_id), None)
        if previous is None:
            raise HTTPException(404, "Template not found")
        if db.query(models.CaseHold.id).filter(models.CaseHold.preservation_template_name == previous["name"]).first():
            raise HTTPException(409, "This preservation template is assigned to a hold. Change its assignment before deleting it.")
        settings["preservation_templates"] = [item for item in templates if item["id"] != template_id]
        system_settings.save_system_settings(settings)
    log_event(db, action="system_preservation_template_delete", actor_id=user.id,
              target_type="preservation_template", request=request,
              details={"template_id": template_id, "name": previous["name"]})
    return {"ok": True}
