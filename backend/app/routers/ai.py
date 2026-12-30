from typing import Optional
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import User
from app.schemas import AIChatRequest
from app.security import get_optional_user
from app.services.ai_assistant import chat_with_groq

router = APIRouter(prefix="/api/ai", tags=["Groq AI Sahayaka"])


@router.get("/status")
def ai_status():
    settings = get_settings()
    key = (settings.GROQ_API_KEY or "").strip()
    return {
        "groq_configured": bool(key),
        "model": settings.GROQ_MODEL,
        "voice_supported": True,
    }


@router.post("/chat")
async def ai_chat(
    payload: AIChatRequest,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    history = [{"role": m.role, "content": m.content} for m in payload.history]
    return await chat_with_groq(
        db=db,
        message=payload.message,
        language=payload.language,
        history=history,
        user=current_user,
    )
