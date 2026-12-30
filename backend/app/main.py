from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.config import get_settings
from app.database import Base, SessionLocal, engine
from app.routers import (
    ai,
    analytics,
    auth,
    availability,
    complaints,
    drivers,
    inspections,
    permits,
    queue,
    safety,
    stands_fares,
    verify,
)
from app.routers.availability import ensure_live_status_seeded
from app.seed import ensure_demo_passengers_seeded, seed_database

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
        ensure_demo_passengers_seeded(db)
        ensure_live_status_seeded(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.VERSION,
    lifespan=lifespan,
)

origins = [o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins or ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=settings.UPLOAD_DIR), name="uploads")

app.include_router(auth.router)
app.include_router(drivers.router)
app.include_router(stands_fares.router)
app.include_router(permits.router)
app.include_router(verify.router)
app.include_router(inspections.router)
app.include_router(complaints.router)
app.include_router(analytics.router)
app.include_router(queue.router)
app.include_router(safety.router)
app.include_router(ai.router)
app.include_router(availability.router)


@app.get("/api/health")
def health_check():
    return {"status": "ok"}


@app.get("/api/health")
def health_check():
    return {"status": "ok", "service": "Shivamogga Smart Auto API", "version": settings.VERSION}
